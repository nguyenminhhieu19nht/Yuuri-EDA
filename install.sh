#!/usr/bin/env bash
# Yuuri-EDA v2.0.0-beta - macOS/Linux helper
#
# NOT VERIFIED on macOS or Linux. The tested path is Windows Portable +
# python_embeded. This script detects the hardware, writes editor-config.json,
# installs a minimal ComfyUI checkout, copies the custom nodes and prints the
# next steps.
#
# Usage:
#   bash install.sh
#   bash install.sh --dir ComfyUI
#   bash install.sh --skip-venv
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMFY_DIR="${ROOT}/ComfyUI"
SKIP_VENV=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir) COMFY_DIR="${2:?--dir requires a ComfyUI path}"; shift 2 ;;
    --skip-venv) SKIP_VENV=1; shift ;;
    -h|--help)
      sed -n '2,12p' "$0"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "Missing dependency: $1" >&2; exit 1; }
}

need python3

echo "Yuuri-EDA v2.0.0-beta installer (macOS/Linux helper)"
echo "Repository: ${ROOT}"
echo "ComfyUI:    ${COMFY_DIR}"
echo
echo "NOTE: macOS/Linux support is UNVERIFIED. The tested path is Windows"
echo "      portable install; treat this script as a starting point."
echo

if [[ ! -f "${COMFY_DIR}/main.py" ]]; then
  need git
  git clone --depth 1 --branch v0.45.0 https://github.com/Comfy-Org/ComfyUI.git "${COMFY_DIR}"
fi
COMFY_DIR="$(cd "${COMFY_DIR}" && pwd)"
if [[ ! -f "${COMFY_DIR}/requirements.txt" ]] || ! grep -q 'class TextEncodeQwenImage21' "${COMFY_DIR}/comfy_extras/nodes_qwen.py"; then
  echo "Missing ComfyUI requirements or Qwen Image 2.1 support. Check --dir or restore ComfyUI v0.45.0." >&2
  exit 1
fi

if [[ "${SKIP_VENV}" -eq 0 ]]; then
  if [[ ! -d "${COMFY_DIR}/venv" ]]; then
    echo "Creating a virtual environment..."
    python3 -m venv "${COMFY_DIR}/venv"
  fi
  # shellcheck disable=SC1091
  source "${COMFY_DIR}/venv/bin/activate"
  python3 -m pip install -r "${COMFY_DIR}/requirements.txt"
  echo "Check that the installed PyTorch build supports your GPU."
fi
python3 "${ROOT}/launcher.py" --runtime "${COMFY_DIR}" --sync-nodes

# --- Hardware detection --------------------------------------------------
# Same module as Windows: python launcher.py --detect prints JSON. Parsing is
# done with Python so the script keeps working without jq.
echo "Detecting hardware..."
DETECT_JSON="$(python3 "${ROOT}/launcher.py" --runtime "${COMFY_DIR}" --detect --write-config)"
printf '%s' "${DETECT_JSON}" | python3 -c '
import json, sys

d = json.load(sys.stdin)
gpu = d.get("gpu") or {}
vram = gpu.get("vram_gb")
ram = d.get("ram_gb")
disk = d.get("free_disk_gb")
comfy = d.get("comfyui") or {}
ollama = d.get("ollama") or {}
if ollama.get("running"):
    ollama_state = "running"
elif ollama.get("installed"):
    ollama_state = "installed"
else:
    ollama_state = "not installed"
fmt = lambda value, suffix: ("%g %s" % (value, suffix)) if value is not None else "unknown"
print("Hardware summary")
print("  GPU:     %s" % (gpu.get("name") or "not detected"))
print("  VRAM:    %s" % (fmt(vram, "GB") if vram is not None else "unknown"))
print("  RAM:     %s" % fmt(ram, "GB"))
print("  Disk:    %s" % (fmt(disk, "GB free") if disk is not None else "unknown"))
print("  ComfyUI: %s" % ("found" if comfy.get("present") else "missing"))
print("  Ollama:  %s" % ollama_state)
print("  Tier:    %s" % d.get("tier", "balanced"))
for warning in d.get("warnings", []):
    print("WARNING: %s" % warning)
c = d.get("config") or {}
print("Wrote %s" % d.get("config_path", "editor-config.json"))
print("  tier %s | resolution %s | speed %s" % (
    c.get("tier"), c.get("resolution"), c.get("speed")))
print("  private token: saved without display")
'
echo

echo "Creating model folders..."
mkdir -p "${COMFY_DIR}/models/diffusion_models" \
         "${COMFY_DIR}/models/text_encoders" \
         "${COMFY_DIR}/models/vae" \
         "${COMFY_DIR}/models/background_removal" \
         "${COMFY_DIR}/models/model_patches"

cat <<'EOF'

Next steps
----------
1. Download the Qwen Image 2.1 files from https://huggingface.co/Comfy-Org/Qwen-Image-2.1
   into the matching subfolders under ComfyUI/models:
   - diffusion_models/qwen_image_2.1_turbo_int8_convrot.safetensors
   - text_encoders/qwen3vl_8b_int8_convrot.safetensors
   - vae/qwen_image_2.1_vae_bf16.safetensors

2. Optional tools (SAM 3.1, BiRefNet, ControlNet):
   - Use scripts/fetch-models.ps1 on Windows with PowerShell.
   - On macOS/Linux, see scripts/fetch-models.ps1 for URLs and SHA-256 hashes.
   - SAM 3.1 goes to models/diffusion_models for UNETLoader.
   - ControlNet stays disabled (controlnet_ready: false) on ComfyUI 0.45.0.

3. Start with the commands below.

4. Remote access:
   Use Tailscale Serve only. Never Funnel, never --listen 0.0.0.0.
   ComfyUI has no login, so remote access is an RCE risk.

EOF
printf 'python3 %q --runtime %q --check\n' "${ROOT}/launcher.py" "${COMFY_DIR}"
printf 'python3 %q --runtime %q\n' "${ROOT}/launcher.py" "${COMFY_DIR}"
