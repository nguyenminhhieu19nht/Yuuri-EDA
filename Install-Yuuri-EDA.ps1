<#
.SYNOPSIS
    Install or restore Yuuri-EDA v2.0.0-beta on Windows.
.DESCRIPTION
    Reuses an extracted portable backup, or downloads and verifies ComfyUI,
    syncs bundled node code without touching runtime data, installs required
    models and writes a private editor config without displaying its token.
.PARAMETER SkipModels
    Skip Qwen model downloads (runtime and node setup still run).
.PARAMETER Tier
    Pick optional model defaults: saver, balanced or pro.
.PARAMETER AuthToken
    Optional initial token. Existing runtime tokens always take priority.
.PARAMETER NoStart
    Do not offer to start ComfyUI after setup.
#>
[CmdletBinding()]
param(
    [switch]$SkipModels,
    [ValidateSet('saver', 'balanced', 'pro')][string]$Tier = '',
    [string]$AuthToken = '',
    [switch]$NoStart,
    [switch]$Help
)
$ErrorActionPreference = 'Stop'
if ($Help) { Get-Help $PSCommandPath -Detailed; return }

Write-Host 'Yuuri-EDA v2.0.0-beta setup' -ForegroundColor Green
$prepare = Join-Path $PSScriptRoot 'prepare-runtime.ps1'
& $prepare

$python = Join-Path $PSScriptRoot 'ComfyUI_windows_portable\python_embeded\python.exe'
$launcher = Join-Path $PSScriptRoot 'launcher.py'
$runtime = Join-Path $PSScriptRoot 'ComfyUI_windows_portable\ComfyUI'
$argsToLauncher = @($launcher, '--runtime', $runtime, '--detect', '--write-config')
if ($Tier) { $argsToLauncher += @('--tier', $Tier.ToLowerInvariant()) }
$previousToken = $env:YUURI_EDA_AUTH_TOKEN
try {
    if ($AuthToken) { $env:YUURI_EDA_AUTH_TOKEN = $AuthToken }
    $raw = (& $python -s @argsToLauncher | Out-String).Trim()
    $exitCode = $LASTEXITCODE
} finally {
    $env:YUURI_EDA_AUTH_TOKEN = $previousToken
}
if ($exitCode -ne 0) { throw "Hardware/config setup failed ($exitCode). Check portable Python and editor-config.json." }
try { $hardware = $raw | ConvertFrom-Json } catch { throw 'Could not read the hardware summary. No token was displayed.' }

$gpu = if ($hardware.gpu) { $hardware.gpu.name } else { 'Not detected' }
Write-Host "GPU: $gpu | RAM: $($hardware.ram_gb) GB | disk: $($hardware.free_disk_gb) GB free"
Write-Host "Tier: $($hardware.config.tier) | Resolution: $($hardware.config.resolution) | Speed: $($hardware.config.speed)"
foreach ($warning in $hardware.warnings) { Write-Warning $warning }
Write-Host "Private configuration saved at $(Join-Path $PSScriptRoot 'editor-config.json')"

if (-not $SkipModels) {
    $fetch = Join-Path $PSScriptRoot 'scripts\fetch-models.ps1'
    & $fetch -Model qwen
    try { & $fetch -Tier $hardware.config.tier }
    catch { Write-Warning 'Some optional models are incomplete. Re-run scripts\fetch-models.ps1 to resume.' }
} else {
    Write-Host 'Model downloads skipped. Run .\scripts\fetch-models.ps1 -Model qwen when ready.'
}

if (-not $NoStart -and (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'Start-Yuuri-EDA.bat'))) {
    $answer = Read-Host 'Start ComfyUI now? [y/N]'
    if ($answer -match '^(?i:y|yes)$') {
        Start-Process -FilePath (Join-Path $PSScriptRoot 'Start-Yuuri-EDA.bat') -WorkingDirectory $PSScriptRoot
    }
} else {
    Write-Host 'Run .\Start-Yuuri-EDA.bat when ready.'
}
Write-Host 'Setup complete.' -ForegroundColor Green
