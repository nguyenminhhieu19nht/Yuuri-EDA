# Yuuri-EDA v2.0.0-beta. Complete backups need neither downloads nor extraction.
$ErrorActionPreference = 'Stop'
$portable = Join-Path $PSScriptRoot 'ComfyUI_windows_portable'
$runtime = Join-Path $portable 'ComfyUI'
$python = Join-Path $portable 'python_embeded\python.exe'
$launcher = Join-Path $PSScriptRoot 'launcher.py'

function Test-PortableRuntime {
    foreach ($file in @('python_embeded\python.exe', 'python_embeded\pythonw.exe', 'ComfyUI\main.py', 'ComfyUI\comfy\cli_args.py')) {
        if (-not (Test-Path -LiteralPath (Join-Path $portable $file) -PathType Leaf)) { return $false }
    }
    return $true
}

if (-not (Test-PortableRuntime)) {
    $extractor = Join-Path $PSScriptRoot 'downloads\7zr.exe'
    if (-not (Test-Path -LiteralPath $extractor -PathType Leaf)) { throw 'Restore downloads\7zr.exe from the release.' }
    if ((Get-FileHash -LiteralPath $extractor -Algorithm SHA256).Hash -ne 'e80db2dad715a6c5adabe292d31ed54e11f4e9b99ca349827b50573b175891bc') {
        throw 'SHA-256 mismatch for downloads\7zr.exe.'
    }
    $name = 'ComfyUI_windows_portable_nvidia_cu126.7z'
    $archive = Join-Path $PSScriptRoot "downloads\$name"
    $url = "https://github.com/Comfy-Org/ComfyUI/releases/download/v0.45.0/$name"
    $sha = 'e7d1be2bd81deec3f46a89e29b8c6826f45c05609f29d6681d7876f687d69d29'
    $bytes = 1962803660
    $candidate = $archive
    if (-not (Test-Path -LiteralPath $archive -PathType Leaf)) {
        $candidate = "$archive.part"
    }
    if (-not (Test-Path -LiteralPath $candidate) -or (Get-Item -LiteralPath $candidate).Length -lt $bytes) {
        Write-Host 'Downloading ComfyUI v0.45.0 (NVIDIA CUDA 12.6)...'
        & curl.exe --disable --fail --location --retry 5 --continue-at - --output $candidate $url
        if ($LASTEXITCODE -ne 0) { throw 'Runtime download failed. Run setup again to resume.' }
    }
    if ((Get-Item -LiteralPath $candidate).Length -ne $bytes -or (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash -ne $sha) {
        throw "Invalid runtime archive. Move aside $candidate before retrying."
    }
    if ($candidate -ne $archive) { Move-Item -LiteralPath $candidate -Destination $archive }
    # The archive contains its own ComfyUI_windows_portable directory. Skip existing files.
    & $extractor x $archive "-o$PSScriptRoot" -aos -bsp0
    if ($LASTEXITCODE -ne 0 -or -not (Test-PortableRuntime)) { throw 'Portable runtime extraction failed.' }
} else {
    Write-Host "Using existing portable runtime: $portable"
}

$qwen = Join-Path $runtime 'comfy_extras\nodes_qwen.py'
if (-not (Test-Path -LiteralPath $qwen -PathType Leaf) -or
    -not (Select-String -LiteralPath $qwen -SimpleMatch 'class TextEncodeQwenImage21' -Quiet)) {
    throw 'This ComfyUI runtime lacks Qwen Image 2.1 support. Back up your data and restore ComfyUI v0.45.0 before upgrading.'
}
& $python -s -c "import torch; print('PyTorch', torch.__version__, 'CUDA', torch.version.cuda); print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'WARNING: CUDA unavailable. Check your NVIDIA driver before launching.')"
if ($LASTEXITCODE -ne 0) { throw 'Portable Python or PyTorch is incomplete. Check the portable backup.' }
& $python -s $launcher --runtime $runtime --sync-nodes
if ($LASTEXITCODE -ne 0) { throw 'Yuuri-EDA custom node sync failed.' }
