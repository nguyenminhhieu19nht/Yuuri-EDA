# Yuuri-EDA · v2.0.0-beta

[Tiếng Việt](#tiếng-việt) · [English](#english) · [中文](#中文)

## Tiếng Việt

### Cài trên Windows

Bản portable dùng Windows 64 bit và GPU NVIDIA có trình điều khiển hỗ trợ CUDA 12.6. Chừa dung lượng cho môi trường chạy, mô hình và ảnh xuất. Khi cài từ Git, cần Internet để tải các tệp lớn.

- **Có bản sao lưu đầy đủ** — Giải nén toàn bộ, giữ nguyên `ComfyUI_windows_portable` cạnh `Setup-Yuuri-EDA.bat`. Chạy tệp `.bat` đó trong thư mục `ComfyUI`. Nếu đã có đủ mô hình, có thể chạy `.\Setup-Yuuri-EDA.bat -SkipModels` trong PowerShell.
- **Cài từ Git** — Mở PowerShell và chạy các lệnh sau.

```powershell
git clone https://github.com/nguyenminhhieu19nht/Yuuri-EDA.git
Set-Location Yuuri-EDA
.\Setup-Yuuri-EDA.bat
```

Trình cài đặt dùng lại môi trường portable nếu có, đồng bộ các node, nhận diện phần cứng và lưu `editor-config.json`. Mặc định, trình cài đặt tải Qwen Turbo, bộ mã hóa văn bản và VAE cùng các mô hình phụ theo cấu hình máy. Giữ tệp cấu hình ở chế độ riêng tư.

### Mở studio

Chọn `y` khi trình cài đặt hỏi có khởi động hay không. Các lần sau, chạy `Start-Yuuri-EDA.bat`. Mở [studio](http://127.0.0.1:8188/mobile) trên PC. [Giao diện node ComfyUI](http://127.0.0.1:8188/) dùng cùng máy chủ. Đóng tab không tắt máy chủ.

**Phân tích ảnh tùy chọn** — Cài [Ollama](https://ollama.com/), mở ứng dụng rồi chạy `ollama pull qwen2.5vl:3b`. Dùng `ollama list` để kiểm tra. Địa chỉ mặc định là `http://127.0.0.1:11434/v1`. Có thể dùng **Trực tiếp** để bỏ qua bước phân tích.

**Điện thoại** — Xem [Tailscale Serve](../remote-access/README.md) và [bảo mật](../SECURITY.md). Trên điện thoại, `127.0.0.1` trỏ đến chính điện thoại.

### Khi gặp lỗi

- **Tải gián đoạn** — Chạy lại trình cài đặt. Nếu chỉ thiếu Qwen, chạy `.\scripts\fetch-models.ps1 -Model qwen` trong PowerShell ở thư mục gốc.
- **Không mở được studio** — Kiểm tra xem máy chủ đã chạy trên cổng 8188 chưa. Khi máy chủ đã dừng, dùng `Start-Yuuri-EDA-Console.bat` để đọc lỗi khởi động.
- **Thiếu bộ nhớ GPU** — Giảm độ phân giải, thử từng ảnh một và đóng ứng dụng khác đang dùng GPU.
- **Giao diện cũ sau khi nâng cấp** — Dừng máy chủ, chạy lại thiết lập với `-SkipModels` nếu đã có đủ mô hình, khởi động lại rồi tải lại trang.

## English

### Install on Windows

The portable build targets 64-bit Windows and an NVIDIA GPU with a CUDA 12.6-compatible driver. Allow disk space for the runtime, weights and exported photos. A Git install needs internet access for the initial large downloads.

- **Full backup** — Extract everything, keeping `ComfyUI_windows_portable` alongside `Setup-Yuuri-EDA.bat`. Run that batch file in the `ComfyUI` folder. If all models are present, you can run `.\Setup-Yuuri-EDA.bat -SkipModels` in PowerShell.
- **Git checkout** — Run these commands in PowerShell.

```powershell
git clone https://github.com/nguyenminhhieu19nht/Yuuri-EDA.git
Set-Location Yuuri-EDA
.\Setup-Yuuri-EDA.bat
```

Setup reuses an existing portable runtime, syncs the nodes, detects hardware and saves `editor-config.json`. By default it downloads Qwen Turbo, the text encoder and VAE, plus optional models selected for the hardware tier. Keep the config private.

### Open the studio

Answer `y` at the setup launch prompt. For later sessions, run `Start-Yuuri-EDA.bat`. Open [the studio](http://127.0.0.1:8188/mobile) on your PC. The [ComfyUI graph](http://127.0.0.1:8188/) shares the server. Closing the tab leaves the server running.

**Optional image analysis** — Install and open [Ollama](https://ollama.com/), then run `ollama pull qwen2.5vl:3b`. Check with `ollama list`. The default endpoint is `http://127.0.0.1:11434/v1`. Choose **Direct** to skip analysis.

**Phone access** — Read the [Tailscale Serve guide](../remote-access/README.md#english) and [security notes](../SECURITY.md#english). On a phone, `127.0.0.1` refers to the phone itself.

### Troubleshooting

- **Interrupted download** — Rerun setup. If only Qwen is missing, run `.\scripts\fetch-models.ps1 -Model qwen` in PowerShell from the project root.
- **Studio unavailable** — Check whether the server is running on port 8188. With the server stopped, use `Start-Yuuri-EDA-Console.bat` to read startup errors.
- **Out of GPU memory** — Lower the resolution, try one photo at a time and close other GPU-intensive apps.
- **Old interface after upgrading** — Stop the server, rerun setup with `-SkipModels` if all weights are present, restart and refresh the page.

## 中文

完整备份解压后，在 `ComfyUI` 目录运行 `Setup-Yuuri-EDA.bat`。已有模型时可加 `-SkipModels`。从 Git 安装时，在仓库根目录运行同一个安装程序以下载运行环境和模型。用 `Start-Yuuri-EDA.bat` 启动并打开 [工作室](http://127.0.0.1:8188/mobile)。手机访问请先阅读 [安全说明](../SECURITY.md#中文)。
