# DS_AITA_Lab 项目管理

本项目从第 1 周到第 20 周分为六个阶段。第 1 至 2 周先确定资产管理边界、视觉方向与工程规范。

## 维护看板

- [board_data.json](board_data.json) 是任务状态、阶段进度和验收结果的唯一数据源。修改任务时保留字段名、列 ID 和任务 ID，同步更新任务及项目的 `updatedAt`。JSON 使用 UTF-8 无 BOM。
- [任务卡](tasks/) 供派发时阅读。修改目标、交付物或验收项后，同步对应 Markdown。TASK-101 至 TASK-501 是阶段占位任务，`taskFile` 暂为预留路径。拆解时用[模板](tasks/_TEMPLATE.md)创建卡片。
- [ai_eval_matrix.json](ai_eval_matrix.json) 记录七项 AI 评测。用同一任务、设备和输出标准对照，计入人工返修时间。未测项目保留 `qualityScore: null`，在 `notes` 中注明原因或证据路径。

任务依次经历 `backlog` → `ready` → `dispatched` → `pm_review` → `user_acceptance` → `done`。PM 在派发后记录实际 `sessionId`，依据可复现的检查结果逐项更新 `qaGates`。用户验收后再归档。脚本只返回派发结果，看板由 PM 更新。

## 通过 Windows PowerShell 5.1 派发

从项目根目录执行。先检查命令和输出路径，确认任务卡已写明可修改的目录与禁止操作，再移除 `-DryRun`。

```powershell
$dispatch = '.\Tools\PM_Dispatch\dispatch_codex.ps1'
powershell -ExecutionPolicy Bypass -File $dispatch -TaskId TEST -PromptText 'hello' -DryRun
powershell -ExecutionPolicy Bypass -File $dispatch -TaskId TASK-002 -PromptFile '.\ProjectManagement\tasks\TASK-002.md' -DryRun
powershell -ExecutionPolicy Bypass -File $dispatch -TaskId TEST -PromptText 'Review project naming.' -Sandbox read-only -DryRun
```

- `-PromptFile` 接受 UTF-8 文件，与 `-PromptText` 二选一。提示词通过标准输入传递。试运行只打印 JSON，不启动 Codex，也不写日志。
- 默认工作目录是项目根目录。用 `-WorkDir` 指定其他已有目录，`-Model` 指定模型。默认使用 `--approve-for-me`，只读任务使用 `-s read-only`。额外写入目录可用 `-ExtraAddDir` 传入路径数组。
- 正式派发前确认工作目录已纳入 Git。使用 `-Worktree` 需要已有提交，Codex 会创建独立工作树。
- 实际执行后，标准输出 JSON 包含任务号、会话 ID、退出码、秒数、最终答复路径和完整日志路径。未取到会话 ID 时返回空字符串。脚本传递 Codex 退出码。
- `logs/*.log` 为本地完整记录，`logs/*_last.md` 为默认最终答复，可用 `-OutputFile` 改写路径。提交前检查答复中是否有敏感信息。

## 资产溯源

Git 管理工程代码、配置、工具与项目文档。根目录下的 `Content/`、`ArtSource/` 和 `AI_Sandbox/` 均排除在 Git 之外。AI 试验在沙盒进行，正式源资产在 `ArtSource/` 对应资产目录保存 `manifest.json`。

以下为符合[清单规范](schemas/manifest.schema.json)的示例，工具和版本请替换为实际值。种子可用整数或非空文本，时间须含时区。没有后处理时填空数组。

```json
{
  "asset_id": "SM_Basalt_001",
  "task_id": "TASK-004",
  "zone": "03_Environment",
  "source_tool": "ExampleGenerator",
  "model_version": "1.0",
  "prompt": "风化的柱状玄武岩，表面有细密裂纹",
  "seed": 42,
  "created_at": "2026-12-15T14:00:00+08:00",
  "post_process_steps": ["清理非流形边", "展开 UV"],
  "ue_target_path": "/Game/Environment/Rocks/SM_Basalt_001",
  "qa_status": "draft"
}
```

```powershell
python Tools\PM_Dispatch\validate_manifest.py --help
python Tools\PM_Dispatch\validate_manifest.py .\ArtSource\03_Environment\SM_Basalt_001\manifest.json
python Tools\PM_Dispatch\validate_manifest.py .\ArtSource
```

校验器只用 Python 3 标准库，按本项目 Schema 使用的规则检查文件。目录模式递归查找 `manifest.json`。退出码 0 表示全部通过，1 表示存在错误，2 表示参数或规范错误、目录内没有清单等情况。校验成功后仍需人工确认资产质量。
