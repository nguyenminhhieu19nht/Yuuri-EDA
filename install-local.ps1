# Install the portable runtime, bundled nodes and required Qwen models.
param([switch]$WithBaseModel, [switch]$SkipModels)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'prepare-runtime.ps1')
if (-not $SkipModels) {
    $models = @('qwen')
    if ($WithBaseModel) { $models += 'base' }
    & (Join-Path $PSScriptRoot 'scripts\fetch-models.ps1') -Model $models
}
