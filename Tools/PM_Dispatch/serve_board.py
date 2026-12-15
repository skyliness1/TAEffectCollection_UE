#!/usr/bin/env python3
"""
DS_AITA_Lab — Local Offline Visual Kanban & AI Evaluation Dashboard Server
Pure Python 3 standard library implementation (zero external dependencies).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import mimetypes
import os
import tempfile
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

# Resolve repository root from Tools/PM_Dispatch/serve_board.py
SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
PM_DIR = REPO_ROOT / "ProjectManagement"
BOARD_STATIC_DIR = PM_DIR / "board"
BOARD_DATA_PATH = PM_DIR / "board_data.json"
EVAL_MATRIX_PATH = PM_DIR / "ai_eval_matrix.json"

MAX_BODY_BYTES = 10 * 1024 * 1024  # 10 MB safety limit

ARTSOURCE_SUBFOLDERS = [
    ("01_Concept", "定版原画 / Moodboard / 角色三视图"),
    ("02_Terrain", "16-bit 高度场与侵蚀遮罩源文件"),
    ("03_Environment", "山石/废墟/植被 .blend、FBX/USD、Master PBR"),
    ("04_VFX_Weather", "体积云/漏斗云 .vdb、Flowmap 源文件"),
    ("05_Characters", "角色 .blend、面部 SDF、服装贴图源文件"),
]

UE_SUBFOLDERS = [
    "Maps",
    "Environments",
    "Materials",
    "Textures",
    "VFX",
    "Weather",
    "Characters",
    "Blueprints",
    "PCG",
    "LookDev",
]

FALLBACK_BOARD_DATA: dict[str, Any] = {
    "project": {
        "name": "DS_AITA_Lab",
        "title": "UE 5.8 Technical Art & AI Workflow Portfolio",
        "currentPhase": "Phase 0",
        "gitRemote": "Git (Code / Config / PM / Tools)",
        "svnRepo": "file:///D:/VCS_Repos/TAEffectCollection_SVN",
    },
    "phases": [
        {"id": "Phase 0", "name": "基础设施与双仓管线", "weeks": "Week 0", "status": "in_progress"},
        {"id": "Phase 1", "name": "世界观概念与四区地形基建", "weeks": "Week 1-3", "status": "planned"},
        {"id": "Phase 2", "name": "环境资产工业化与 PCG 生态", "weeks": "Week 4-7", "status": "planned"},
        {"id": "Phase 3", "name": "风格化角色与面部/材质管线", "weeks": "Week 8-11", "status": "planned"},
        {"id": "Phase 4", "name": "体积气象、Niagara 特效与动态光照", "weeks": "Week 12-16", "status": "planned"},
        {"id": "Phase 5", "name": "性能 Profiling、镜头运镜与作品集交付", "weeks": "Week 17-20", "status": "planned"},
    ],
    "tasks": [],
    "_fallback": True,
}

FALLBACK_EVAL_DATA: dict[str, Any] = {
    "project": "DS_AITA_Lab",
    "updated_at": None,
    "entries": [],
    "_fallback": True,
}


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def atomic_write_json(target_path: Path, payload: Any) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    fd, tmp_name = tempfile.mkstemp(
        prefix=f".{target_path.name}.",
        suffix=".tmp",
        dir=str(target_path.parent),
    )
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(serialized)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, target_path)
    except Exception:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def load_json_or_fallback(path: Path, fallback: dict[str, Any]) -> Any:
    if not path.is_file():
        return fallback
    try:
        with path.open("r", encoding="utf-8-sig") as handle:
            return json.load(handle)
    except (OSError, json.JSONDecodeError) as exc:
        err_copy = dict(fallback)
        err_copy["_error"] = f"Failed to parse {path.name}: {exc}"
        return err_copy


def scan_directory(root: Path, count_manifests: bool = False) -> dict[str, Any]:
    """Recursively count files, total bytes, and manifest.json files while skipping .svn."""
    if not root.exists():
        return {
            "exists": False,
            "file_count": 0,
            "total_bytes": 0,
            "total_mb": 0.0,
            "manifest_count": 0,
        }

    file_count = 0
    total_bytes = 0
    manifest_count = 0

    for dirpath, dirnames, filenames in os.walk(root):
        # Exclude SVN metadata directories and hidden cache folders
        dirnames[:] = [d for d in dirnames if d.lower() != ".svn"]
        for fname in filenames:
            fpath = Path(dirpath) / fname
            try:
                size = fpath.stat().st_size
            except OSError:
                continue
            file_count += 1
            total_bytes += size
            if count_manifests and fname.lower() == "manifest.json":
                manifest_count += 1

    return {
        "exists": True,
        "file_count": file_count,
        "total_bytes": total_bytes,
        "total_mb": round(total_bytes / (1024 * 1024), 3),
        "manifest_count": manifest_count,
    }


def build_assets_summary() -> dict[str, Any]:
    ai_sandbox_dir = REPO_ROOT / "AI_Sandbox"
    art_source_dir = REPO_ROOT / "ArtSource"
    content_dir = REPO_ROOT / "Content"
    ds_aita_dir = content_dir / "DS_AITA"

    sandbox_stats = scan_directory(ai_sandbox_dir, count_manifests=True)

    art_total = scan_directory(art_source_dir, count_manifests=True)
    art_subfolders = []
    for folder_name, desc in ARTSOURCE_SUBFOLDERS:
        stats = scan_directory(art_source_dir / folder_name, count_manifests=True)
        stats["name"] = folder_name
        stats["description"] = desc
        stats["path"] = f"ArtSource/{folder_name}"
        art_subfolders.append(stats)

    ds_aita_total = scan_directory(ds_aita_dir, count_manifests=True)
    content_total = scan_directory(content_dir, count_manifests=False)
    ue_subfolders = []
    for folder_name in UE_SUBFOLDERS:
        stats = scan_directory(ds_aita_dir / folder_name, count_manifests=False)
        stats["name"] = folder_name
        stats["path"] = f"Content/DS_AITA/{folder_name}"
        ue_subfolders.append(stats)

    return {
        "generated_at": utc_now_iso(),
        "repo_root": str(REPO_ROOT),
        "svn_repo": "file:///D:/VCS_Repos/TAEffectCollection_SVN",
        "zones": {
            "ai_sandbox": {
                "label": "AI_Sandbox",
                "vcs": "Unversioned (Git & SVN Ignored)",
                "path": str(ai_sandbox_dir),
                **sandbox_stats,
            },
            "art_source": {
                "label": "ArtSource",
                "vcs": "Local SVN (trunk/ArtSource)",
                "path": str(art_source_dir),
                "has_svn": (art_source_dir / ".svn").is_dir(),
                "has_manifest_template": (art_source_dir / "manifest.template.json").is_file(),
                **art_total,
                "subfolders": art_subfolders,
            },
            "content_ds_aita": {
                "label": "Content/DS_AITA",
                "vcs": "Local SVN (trunk/Content)",
                "path": str(ds_aita_dir),
                "has_svn": (content_dir / ".svn").is_dir(),
                "content_total_files": content_total["file_count"],
                "content_total_mb": content_total["total_mb"],
                **ds_aita_total,
                "subfolders": ue_subfolders,
            },
        },
    }


def resolve_safe_pm_file(raw_path: str) -> Path | None:
    """Resolve a task file path strictly within ProjectManagement/ to prevent traversal."""
    if not raw_path or "\x00" in raw_path:
        return None
    normalized = raw_path.replace("\\", "/").strip().lstrip("/")
    if not normalized:
        return None

    pm_root = PM_DIR.resolve()
    candidates = [
        (REPO_ROOT / normalized).resolve(),
        (pm_root / normalized).resolve(),
    ]
    for candidate in candidates:
        try:
            candidate.relative_to(pm_root)
        except ValueError:
            continue
        return candidate
    return None


class DashboardRequestHandler(BaseHTTPRequestHandler):
    server_version = "DS_AITA_Board/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Clean concise stderr logging
        ts = dt.datetime.now().strftime("%H:%M:%S")
        msg = format % args
        print(f"[{ts}] {self.address_string()} {msg}", flush=True)

    def send_json(self, status: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, status: int, data: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def read_json_body(self) -> tuple[Any | None, str | None]:
        length_header = self.headers.get("Content-Length")
        if not length_header:
            return None, "Missing Content-Length header"
        try:
            length = int(length_header)
        except ValueError:
            return None, "Invalid Content-Length header"
        if length <= 0 or length > MAX_BODY_BYTES:
            return None, f"Invalid payload size: {length}"

        raw = self.rfile.read(length)
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            return None, f"Invalid JSON payload: {exc}"
        return parsed, None

    def do_GET(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        route = parsed.path

        if route == "/api/health":
            self.send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "service": "DS_AITA_Lab_Board",
                    "repo_root": str(REPO_ROOT),
                    "timestamp": utc_now_iso(),
                },
            )
            return

        if route == "/api/board":
            data = load_json_or_fallback(BOARD_DATA_PATH, FALLBACK_BOARD_DATA)
            self.send_json(HTTPStatus.OK, data)
            return

        if route == "/api/eval":
            data = load_json_or_fallback(EVAL_MATRIX_PATH, FALLBACK_EVAL_DATA)
            self.send_json(HTTPStatus.OK, data)
            return

        if route == "/api/assets_summary":
            self.send_json(HTTPStatus.OK, build_assets_summary())
            return

        if route == "/api/task":
            qs = urllib.parse.parse_qs(parsed.query)
            raw_path = qs.get("path", [""])[0]
            if not raw_path:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing 'path' query parameter"})
                return
            resolved = resolve_safe_pm_file(raw_path)
            if resolved is None:
                self.send_json(
                    HTTPStatus.FORBIDDEN,
                    {"error": "Path traversal denied; path must reside inside ProjectManagement/"},
                )
                return
            if not resolved.is_file():
                self.send_json(
                    HTTPStatus.NOT_FOUND,
                    {"error": f"Task file not found: {raw_path}"},
                )
                return
            try:
                content = resolved.read_text(encoding="utf-8-sig")
            except OSError as exc:
                self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})
                return
            rel_display = resolved.relative_to(REPO_ROOT).as_posix()
            self.send_json(
                HTTPStatus.OK,
                {
                    "path": rel_display,
                    "content": content,
                },
            )
            return

        # Serve static assets from ProjectManagement/board/
        self.serve_static(route)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        route = parsed.path

        if route == "/api/board":
            payload, err = self.read_json_body()
            if err is not None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": err})
                return
            if not isinstance(payload, dict):
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Board payload must be a JSON object"})
                return
            payload.pop("_fallback", None)
            payload.pop("_error", None)
            try:
                atomic_write_json(BOARD_DATA_PATH, payload)
            except OSError as exc:
                self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})
                return
            self.send_json(HTTPStatus.OK, {"ok": True, "updated_at": utc_now_iso()})
            return

        if route == "/api/eval":
            payload, err = self.read_json_body()
            if err is not None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": err})
                return
            if not isinstance(payload, (dict, list)):
                self.send_json(
                    HTTPStatus.BAD_REQUEST,
                    {"error": "Eval payload must be a JSON object or array"},
                )
                return
            if isinstance(payload, dict):
                payload.pop("_fallback", None)
                payload.pop("_error", None)
            try:
                atomic_write_json(EVAL_MATRIX_PATH, payload)
            except OSError as exc:
                self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})
                return
            self.send_json(HTTPStatus.OK, {"ok": True, "updated_at": utc_now_iso()})
            return

        self.send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown API endpoint: {route}"})

    def serve_static(self, route: str) -> None:
        if route in ("", "/"):
            rel = "index.html"
        else:
            rel = urllib.parse.unquote(route).lstrip("/")

        static_root = BOARD_STATIC_DIR.resolve()
        candidate = (static_root / rel).resolve()
        try:
            candidate.relative_to(static_root)
        except ValueError:
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Access denied"})
            return

        if not candidate.is_file():
            self.send_json(HTTPStatus.NOT_FOUND, {"error": f"Static file not found: {rel}"})
            return

        mime, _ = mimetypes.guess_type(str(candidate))
        if mime is None:
            mime = "application/octet-stream"
        if mime.startswith("text/") or mime in ("application/javascript", "application/json", "image/svg+xml"):
            mime = f"{mime}; charset=utf-8"

        try:
            data = candidate.read_bytes()
        except OSError as exc:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})
            return

        self.send_bytes(HTTPStatus.OK, data, mime)


def main() -> None:
    parser = argparse.ArgumentParser(description="DS_AITA_Lab Local Kanban Dashboard Server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Bind port (default: 8765)")
    args = parser.parse_args()

    # Ensure common web MIME types are registered consistently on Windows
    mimetypes.add_type("text/css", ".css")
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("image/svg+xml", ".svg")

    server = ThreadingHTTPServer((args.host, args.port), DashboardRequestHandler)
    print(f"DS_AITA_Lab Dashboard running at http://{args.host}:{args.port}", flush=True)
    print(f"Serving static files from: {BOARD_STATIC_DIR}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down dashboard server...", flush=True)
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
