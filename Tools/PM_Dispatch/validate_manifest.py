"""Validate asset provenance using the keywords in the project's manifest schema."""

import argparse
import json
import math
import re
import sys
from datetime import datetime
from pathlib import Path

SCHEMA = (Path(__file__).resolve().parents[2] / "ProjectManagement" /
          "schemas" / "manifest.schema.json")
TIMESTAMP = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-9]{2}"
    r"(?:\.[0-9]+)?(?:[Zz]|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])"
)


def reject_constant(value):
    raise ValueError("invalid JSON number: " + value)


def read_json(path):
    with path.open(encoding="utf-8-sig") as stream:
        return json.load(stream, parse_constant=reject_constant)


def valid_time(value):
    if not TIMESTAMP.fullmatch(value):
        return False
    try:
        datetime.strptime(value[:19].upper(), "%Y-%m-%dT%H:%M:%S")
        return True
    except ValueError:
        return False


def errors(value, rule, schema, field="$"):
    """Interpret the small subset used here. Reject unknown constraints."""
    supported = {"$schema", "$defs", "title", "$ref", "type", "required",
                 "properties", "items", "enum", "pattern", "format", "anyOf"}
    unknown = set(rule) - supported
    if unknown:
        raise ValueError("unsupported schema keys: " + ", ".join(sorted(unknown)))
    if "$ref" in rule:
        ref = rule["$ref"]
        if not ref.startswith("#/$defs/"):
            raise ValueError("unsupported schema reference: " + ref)
        yield from errors(value, schema["$defs"][ref.split("/")[-1]], schema, field)
    if "anyOf" in rule:
        alternatives = [list(errors(value, choice, schema, field))
                        for choice in rule["anyOf"]]
        if all(alternatives):
            yield " OR ".join(group[0] for group in alternatives)
        return
    kind = rule.get("type")
    types = {"object": dict, "array": list, "string": str, "integer": int}
    if kind and type(value) is not types[kind]:
        if not (kind == "integer" and isinstance(value, float)
                and math.isfinite(value) and value.is_integer()):
            yield f"{field}: expected {kind}"
            return
    if "enum" in rule and value not in rule["enum"]:
        yield f"{field}: expected one of {', '.join(rule['enum'])}"
    if "pattern" in rule and not re.search(rule["pattern"], value):
        yield f"{field}: must match {rule['pattern']!r}"
    if "format" in rule:
        if rule["format"] != "date-time":
            raise ValueError("unsupported format: " + rule["format"])
        if not valid_time(value):
            yield f"{field}: expected a date-time with timezone, e.g. 2026-12-15T08:00:00+08:00"
    for key in rule.get("required", []):
        if key not in value:
            yield f"{field}.{key}: missing required field"
    for key, child in rule.get("properties", {}).items():
        if key in value:
            yield from errors(value[key], child, schema, f"{field}.{key}")
    if "items" in rule:
        for i, item in enumerate(value):
            yield from errors(item, rule["items"], schema, f"{field}[{i}]")


def main():
    parser = argparse.ArgumentParser(description="Validate AI asset provenance manifests.")
    parser.add_argument("path", type=Path, help="JSON file or directory to scan recursively for manifest.json")
    args = parser.parse_args()
    try:
        schema = read_json(SCHEMA)
        paths = sorted(args.path.rglob("manifest.json")) if args.path.is_dir() else [args.path]
        if not paths:
            parser.error(f"no manifest.json files found under {args.path}")
        failed = 0
        for path in paths:
            try:
                problems = list(errors(read_json(path), schema, schema))
            except (OSError, ValueError) as exc:
                problems = [str(exc)]
            if problems:
                failed += 1
                for problem in problems:
                    print(f"{path}: {problem}", file=sys.stderr)
        print(f"Checked {len(paths)} manifest(s), {failed} failed.")
        return int(failed > 0)
    except (OSError, KeyError, ValueError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    sys.exit(main())
