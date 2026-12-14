# Yuuri-EDA v2.0.0-beta - model downloader
#
#   qwen        Required turbo diffusion, text encoder and VAE
#   base        Optional non-turbo diffusion model
#   sam         SAM 3.1 tap-to-mask (UNETLoader -> models/diffusion_models)
#   birefnet    BiRefNet background removal (models/background_removal)
#   controlnet  Qwen Image Canny DiffSynth patch (models/model_patches)
#
# Usage:
#   .\scripts\fetch-models.ps1                 # all three optional tools
#   .\scripts\fetch-models.ps1 -Model qwen     # required models
#   .\scripts\fetch-models.ps1 -Model sam
#   .\scripts\fetch-models.ps1 -Tier saver     # tier defaults (saver/balanced/pro)
#   .\scripts\fetch-models.ps1 -Model sam,birefnet -DryRun
#   .\scripts\fetch-models.ps1 -Root "D:\ComfyUI" -VerifyHash
#
# The script checks the expected byte size, resumes with a .part file when
# curl.exe is available, and never leaves a partial file at the final path.
# hashes are SHA-256 from the official Comfy-Org repositories.

[CmdletBinding()]
param(
    [ValidateSet("all", "sam", "birefnet", "controlnet", "qwen", "base")]
    [string[]]$Model = @("all"),
    # Tier defaults, used only when -Model is not passed explicitly.
    [ValidateSet("saver", "balanced", "pro")]
    [string]$Tier = "",
    # Point this at the runtime's ComfyUI folder, not the repo root.
    [string]$Root = "",
    [switch]$DryRun,
    [switch]$Force,
    [switch]$VerifyHash
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $Root) {
    $Root = Join-Path $repoRoot "ComfyUI_windows_portable\ComfyUI"
}
if (-not $DryRun -and -not (Test-Path -LiteralPath (Join-Path $Root 'main.py') -PathType Leaf) -and
        -not (Test-Path -LiteralPath (Join-Path $Root 'models') -PathType Container)) {
    throw "ComfyUI folder not found: $Root. Run prepare-runtime.ps1 first, or pass -Root pointing at the ComfyUI folder."
}
$Root = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Root)

# Tier defaults keep the 2.26 GB ControlNet (disabled on ComfyUI 0.45.0) for
# pro machines only. An explicit -Model always wins.
$TierModels = @{
    saver    = @("sam", "birefnet")
    balanced = @("sam", "birefnet")
    pro      = @("all")
}
if ($Tier -and -not $PSBoundParameters.ContainsKey("Model")) {
    $Model = $TierModels[$Tier]
}

$Models = @(
    [pscustomobject]@{
        Key   = "sam"
        Name  = "SAM 3.1 multiplex fp16"
        Url   = "https://huggingface.co/Comfy-Org/sam3.1/resolve/main/checkpoints/sam3.1_multiplex_fp16.safetensors"
        Dir   = "diffusion_models"
        File  = "sam3.1_multiplex_fp16.safetensors"
        Bytes = 1745546848
        Sha   = "9ba99c92703c2e8b4f47de2d34a539bb8e18923049e238b780d70dbe6368eb03"
        Note  = "The editor loads this with UNETLoader from models/diffusion_models."
    },
    [pscustomobject]@{
        Key   = "birefnet"
        Name  = "BiRefNet background removal"
        Url   = "https://huggingface.co/Comfy-Org/BiRefNet/resolve/main/background_removal/birefnet.safetensors"
        Dir   = "background_removal"
        File  = "birefnet.safetensors"
        Bytes = 444473596
        Sha   = "9ab37426bf4de0567af6b5d21b16151357149139362e6e8992021b8ce356a154"
        Note  = "Used by POST /mobile/background-cutout."
    },
    [pscustomobject]@{
        Key   = "controlnet"
        Name  = "Qwen Image Canny DiffSynth ControlNet"
        Url   = "https://huggingface.co/Comfy-Org/Qwen-Image-DiffSynth-ControlNets/resolve/main/split_files/model_patches/qwen_image_canny_diffsynth_controlnet.safetensors"
        Dir   = "model_patches"
        File  = "qwen_image_canny_diffsynth_controlnet.safetensors"
        Bytes = 2266838080
        Sha   = "16f54f5c3c84cb213eba98d304e7486816a39b2891715c662024f40192093429"
        Note  = "Installed but disabled until ComfyUI fixes the Wan21 5D/4D bug."
    }
)

if ($Model -contains 'all') { $Model += @('sam', 'birefnet', 'controlnet') }
if ($Model -contains 'qwen' -or $Model -contains 'base') {
    $metadata = Get-Content -Raw -LiteralPath (Join-Path $repoRoot 'downloads\model-metadata.json') -Encoding UTF8 | ConvertFrom-Json
    $paths = @()
    if ($Model -contains 'qwen') {
        $paths += @('diffusion_models/qwen_image_2.1_turbo_int8_convrot.safetensors',
                    'text_encoders/qwen3vl_8b_int8_convrot.safetensors',
                    'vae/qwen_image_2.1_vae_bf16.safetensors')
    }
    if ($Model -contains 'base') { $paths += 'diffusion_models/qwen_image_2.1_int8_convrot.safetensors' }
    foreach ($path in $paths) {
        $file = $metadata | Where-Object path -EQ $path
        if ($file.lfs.oid -notmatch '^[0-9a-f]{64}$' -or $file.size -le 0) { throw "Missing model metadata: $path" }
        $dirName, $fileName = $path.Split('/')
        $Models += [pscustomobject]@{
            Key   = if ($path -like '*/qwen_image_2.1_int8_*') { 'base' } else { 'qwen' }
            Name  = $fileName
            Url   = "https://huggingface.co/Comfy-Org/Qwen-Image-2.1/resolve/main/$path"
            Dir   = $dirName
            File  = $fileName
            Bytes = [long]$file.size
            Sha   = $file.lfs.oid
        }
    }
}

function Format-Size([long]$Bytes) {
    if ($Bytes -ge 1GB) { return ("{0:N2} GB" -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ("{0:N0} MB" -f ($Bytes / 1MB)) }
    return ("{0} B" -f $Bytes)
}

function Get-Curl {
    $cmd = Get-Command curl.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

$curl = Get-Curl
if (-not $curl -and -not $DryRun) {
    Write-Warning "curl.exe was not found; falling back to Invoke-WebRequest (no resume)."
}

$selected = @($Models | Where-Object { $Model -contains $_.Key })
$plannedBytes = 0L
foreach ($item in $selected) { $plannedBytes += $item.Bytes }
Write-Host ""
Write-Host ("Planned download size: {0} for {1} item(s)." -f (Format-Size $plannedBytes), $selected.Count)

$failed = @()
$results = @()
$neededBytes = 0L
foreach ($item in $selected) {
    $dir = Join-Path $Root (Join-Path "models" $item.Dir)
    $dest = Join-Path $dir $item.File
    $part = "$dest.part"
    Write-Host ""
    Write-Host "== $($item.Name)"
    Write-Host "   $($item.Url)"
    Write-Host "   -> $dest"
    Write-Host "   expected $(Format-Size $item.Bytes) ($($item.Bytes) bytes)"
    if ($item.Note) { Write-Host "   note: $($item.Note)" }

    $status = "pending"
    $download = $true
    if (Test-Path -LiteralPath $dest) {
        $actual = (Get-Item -LiteralPath $dest).Length
        if ($actual -eq $item.Bytes) {
            if ($VerifyHash) {
                Write-Host "   checking SHA-256 ..." -NoNewline
                $hash = (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash.ToLower()
                if ($hash -eq $item.Sha) {
                    Write-Host " OK"
                    $status = "present (verified)"
                    $download = $false
                } else {
                    Write-Host " MISMATCH"
                    if (-not $Force) {
                        $failed += $item.Name
                        $status = "hash mismatch"
                        $download = $false
                    }
                }
            } else {
                Write-Host "   already present with the expected size (use -VerifyHash to check the digest)."
                $status = "present"
                $download = $false
            }
        } elseif (-not $Force) {
            Write-Warning "   size mismatch: found $actual bytes, expected $($item.Bytes). Re-run with -Force to replace."
            $failed += $item.Name
            $status = "size mismatch"
            $download = $false
        }
    }

    if ($download) { $neededBytes += $item.Bytes }
    if ($download -and $DryRun) {
        Write-Host "   dry run: would download."
        $status = "dry run"
        $download = $false
    }

    if ($download) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        try {
            $complete = (Test-Path -LiteralPath $part) -and (Get-Item -LiteralPath $part).Length -eq $item.Bytes
            if ($Force -and (Test-Path -LiteralPath $part)) {
                Remove-Item -LiteralPath $part
                $complete = $false
            }
            if (-not $complete -and $curl) {
                & $curl --disable --fail --location --retry 3 --retry-delay 2 --continue-at - --output $part $item.Url
                if ($LASTEXITCODE -ne 0) { throw "curl exited with $LASTEXITCODE" }
            } elseif (-not $complete) {
                Invoke-WebRequest -Uri $item.Url -OutFile $part -UseBasicParsing
            }
            $actual = (Get-Item -LiteralPath $part).Length
            if ($actual -ne $item.Bytes) {
                throw "size mismatch after download: $actual bytes, expected $($item.Bytes). The .part file is kept for resume."
            }
            $hash = (Get-FileHash -LiteralPath $part -Algorithm SHA256).Hash
            if ($hash -ne $item.Sha) {
                Remove-Item -LiteralPath $part -Force -ErrorAction SilentlyContinue
                throw 'SHA-256 mismatch. The incomplete file was removed; retry the download.'
            }
            # A different setup process may have installed the file while we downloaded.
            if ($Force -and [IO.File]::Exists($dest)) {
                [IO.File]::Replace($part, $dest, [System.Management.Automation.Language.NullString]::Value)
            } else {
                [IO.File]::Move($part, $dest)
            }
            Write-Host "   done: $(Format-Size $actual)"
            $status = "downloaded"
        } catch {
            Write-Warning "   failed: $($_.Exception.Message)"
            $failed += $item.Name
            $status = "failed"
        }
    }

    $results += [pscustomobject]@{
        Name   = $item.Name
        Size   = Format-Size $item.Bytes
        Status = $status
    }
}

Write-Host ""
Write-Host ("Download needed: {0}." -f (Format-Size $neededBytes))
Write-Host "Summary"
$results | Format-Table -AutoSize | Out-String | Write-Host
if ($failed.Count) {
    throw "Some models failed: $($failed -join ', ')"
}
if ($DryRun) { Write-Host 'Dry run complete. No files changed.'; return }
Write-Host "All selected models are in place."
Write-Host "Restart ComfyUI if it was already running, then check /mobile/config -> tools."
