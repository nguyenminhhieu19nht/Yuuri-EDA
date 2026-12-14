# Legacy entry point. Preserve named and positional arguments.
[CmdletBinding()]
param(
    [switch]$SkipModels,
    [ValidateSet('saver', 'balanced', 'pro')][string]$Tier = '',
    [string]$AuthToken = '',
    [switch]$NoStart,
    [switch]$Help
)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'Install-Yuuri-EDA.ps1') @PSBoundParameters
