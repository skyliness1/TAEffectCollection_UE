# Windows PowerShell 5.1. Keep this script ASCII so it also loads without a BOM.
[CmdletBinding(DefaultParameterSetName = 'Text')]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9_.-]*$')]
    [string]$TaskId,

    [Parameter(Mandatory, ParameterSetName = 'File')]
    [string]$PromptFile,

    [Parameter(Mandatory, ParameterSetName = 'Text')]
    [string]$PromptText,

    [string]$WorkDir,
    [ValidateSet('read-only', 'workspace-write')]
    [string]$Sandbox = 'workspace-write',
    [switch]$Worktree,
    [string]$Model,
    [string]$OutputFile,
    [string[]]$ExtraAddDir,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$utf8 = [System.Text.UTF8Encoding]::new($false)

function Find-CodexExecutable {
    $command = Get-Command codex -CommandType Application -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -like '*.exe' } | Select-Object -First 1
    if ($command) { return $command.Path }
    if ($env:LOCALAPPDATA) {
        $pattern = Join-Path $env:LOCALAPPDATA 'OpenAI\Codex\bin\*\codex.exe'
        $installed = Get-ChildItem -Path $pattern -File -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($installed) { return $installed.FullName }
    }
    throw 'codex.exe not found on PATH or in %LOCALAPPDATA%\OpenAI\Codex\bin\*. Install Codex or add its bin directory to PATH.'
}

function Resolve-DispatchDirectory([string]$Path) {
    $dir = Get-Item -LiteralPath $Path
    if (-not ($dir -is [IO.DirectoryInfo])) { throw "Expected a directory: $Path" }
    return $dir.FullName
}

# ProcessStartInfo on .NET Framework takes a single Windows command line.
function ConvertTo-WindowsArgument([string]$Value) {
    if ($Value -match '^[^\s"]+$') { return $Value }
    $escaped = $Value -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1'
    return '"' + $escaped + '"'
}

$codexPath = Find-CodexExecutable
$projectRoot = Resolve-DispatchDirectory (Join-Path $PSScriptRoot '..\..')
if ($WorkDir) { $WorkDir = Resolve-DispatchDirectory $WorkDir }
else { $WorkDir = $projectRoot }
if ($PSCmdlet.ParameterSetName -eq 'File') {
    $PromptText = [IO.File]::ReadAllText((Get-Item -LiteralPath $PromptFile).FullName, $utf8)
}
if ([string]::IsNullOrWhiteSpace($PromptText)) { throw 'The prompt is empty.' }

$logDir = Join-Path $projectRoot 'ProjectManagement\logs'
$base = Join-Path $logDir ($TaskId + '_' + (Get-Date -Format 'yyyyMMdd_HHmmss_fff'))
$logFile = $base + '.log'
if ($OutputFile) {
    $OutputFile = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile)
} else {
    $OutputFile = $base + '_last.md'
}
if ($OutputFile -eq $logFile) { throw 'OutputFile must differ from the transcript path.' }

$cli = @('exec', '-C', $WorkDir, '--color', 'never')
if ($Sandbox -eq 'workspace-write') {
    $cli += '--approve-for-me'
} else {
    $cli += @('-s', 'read-only')
}
if ($Worktree) { $cli += '--worktree' }
if ($Model) { $cli += @('-m', $Model) }
foreach ($dir in $ExtraAddDir) { $cli += @('--add-dir', (Resolve-DispatchDirectory $dir)) }
$cli += @('-o', $OutputFile, '-')

$summary = [ordered]@{
    taskId = $TaskId
    sessionId = ''
    exitCode = 0
    durationSec = 0
    outputFile = $OutputFile
    logFile = $logFile
}
if ($DryRun) {
    $summary['dryRun'] = $true
    $summary['codexPath'] = $codexPath
    $summary['arguments'] = $cli
    $summary | ConvertTo-Json -Depth 3 -Compress
    exit 0
}

[void][IO.Directory]::CreateDirectory($logDir)
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($OutputFile))
$process = [Diagnostics.Process]::new()
$info = $process.StartInfo
$info.FileName = $codexPath
$info.WorkingDirectory = $WorkDir
$info.Arguments = ($cli | ForEach-Object { ConvertTo-WindowsArgument $_ }) -join ' '
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
$info.RedirectStandardInput = $true
$info.RedirectStandardOutput = $true
$info.RedirectStandardError = $true
$info.StandardOutputEncoding = $utf8
$info.StandardErrorEncoding = $utf8

$timer = [Diagnostics.Stopwatch]::StartNew()
$log = [IO.StreamWriter]::new($logFile, $false, $utf8)
try {
    [void]$process.Start()
    # Read both pipes concurrently. Codex writes its session header to stderr.
    $streams = @($process.StandardOutput, $process.StandardError)
    $pending = @($streams[0].ReadLineAsync(), $streams[1].ReadLineAsync())
    try {
        $bytes = $utf8.GetBytes($PromptText)
        $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
    } finally {
        $process.StandardInput.Close()
    }
    $log.AutoFlush = $true
    while ($pending.Count) {
        $i = [Threading.Tasks.Task]::WaitAny([Threading.Tasks.Task[]]$pending)
        $line = $pending[$i].GetAwaiter().GetResult()
        if ($null -eq $line) {
            if ($pending.Count -eq 1) { break }
            $streams = @($streams[1 - $i])
            $pending = @($pending[1 - $i])
            continue
        }
        $log.WriteLine($line)
        if (!$summary.sessionId -and $line -match '^\s*session\s+id\s*:\s*([a-z0-9_-]+)') {
            $summary.sessionId = $Matches[1]
        }
        $pending[$i] = $streams[$i].ReadLineAsync()
    }
    $process.WaitForExit()
    $summary.exitCode = $process.ExitCode
} finally {
    $log.Dispose()
    $process.Dispose()
    $timer.Stop()
}
$summary.durationSec = [Math]::Round($timer.Elapsed.TotalSeconds, 3)
$summary | ConvertTo-Json -Compress
exit $summary.exitCode
