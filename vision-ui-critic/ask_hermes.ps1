param(
    [Parameter(Mandatory = $false)][string]$B64,
    [switch]$Probe
)
# Called from the Linux laptop over ssh: ssh windows "powershell -File ask_hermes.ps1 <base64 packet>"
# Base64 because a multi-line prompt does not survive PowerShell quoting on an ssh command line.
$exe = (Get-Command hermes -ErrorAction SilentlyContinue).Source
if (-not $exe) { $exe = Join-Path $env:LOCALAPPDATA "hermes\bin\hermes.exe" }
if ($Probe) { "probe-ok exe=$exe exists=$(Test-Path $exe) pid=$PID"; exit 0 }
if (-not (Test-Path $exe)) { "hermes not found at $exe"; exit 2 }
if (-not $B64) { "no packet supplied"; exit 2 }
$q = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($B64))
# One-shot prints only the final text. Hooks accepted and yolo because nobody is watching a TTY.
& $exe --oneshot $q --accept-hooks --yolo
