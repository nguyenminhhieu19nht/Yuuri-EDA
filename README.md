# Yuuri-EDA · v2.0.0-beta

[Tiếng Việt](#tiếng-việt) · [English](#english) · [中文](#中文) · [GitHub Pages](https://nguyenminhhieu19nht.github.io/Yuuri-EDA/) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

## Tiếng Việt

**Chỉnh ảnh trên PC Windows của bạn.** Yuuri-EDA kết hợp các công cụ chỉnh màu trong trình duyệt với ComfyUI và Qwen Image 2.1. Giao diện lấy cảm hứng từ thiết kế của Apple, tự điều chỉnh cho màn hình máy tính và điện thoại.

[![Studio Yuuri-EDA trên máy tính](docs/images/editor-desktop.png)](docs/UI.md)

1. Giải nén bản sao lưu đầy đủ. Trong thư mục `ComfyUI`, chạy `Setup-Yuuri-EDA.bat`. Nếu dùng mã nguồn từ Git, trình cài đặt sẽ tải môi trường chạy và các mô hình cần thiết.
2. Nếu chưa khởi động trong lúc cài, chạy `Start-Yuuri-EDA.bat`. Mở [studio trên PC](http://127.0.0.1:8188/mobile).
3. Bấm **Thử với ảnh này** hoặc **Chọn ảnh**. Trong **Chỉnh ảnh**, điều chỉnh phơi sáng, tương phản, độ ấm, vùng tối và độ bão hòa. Cắt hoặc xoay ảnh, sau đó xuất PNG/JPEG hoặc mở bản đã chỉnh trong tab mới.
4. Trong **Vùng chọn**, tô chi tiết cần sửa. Mở **Chỉnh AI**, mô tả kết quả rồi chạy. Dùng cùng một seed để so sánh hai yêu cầu với Qwen.

[![Chỉnh ảnh ngay trên thiết bị](docs/images/adjust.png)](docs/FEATURES.md)

Ollama với `qwen2.5vl:3b` hỗ trợ phân tích ảnh. Để dùng điện thoại, xem hướng dẫn Tailscale Serve trước khi chia sẻ máy chủ. Cả hai đều tùy chọn.

[Cài đặt](docs/SETUP.md) · [Sản phẩm](docs/PRODUCT.md) · [Tính năng](docs/FEATURES.md) · [Giao diện](docs/UI.md) · [Điện thoại](remote-access/README.md) · [Bảo mật](SECURITY.md)

## English

**Edit photos on your Windows PC.** Yuuri-EDA pairs browser-based colour adjustments with ComfyUI and Qwen Image 2.1. Its Apple-inspired studio adapts to desktop and phone screens.

1. Extract the full backup. Run `Setup-Yuuri-EDA.bat` in the `ComfyUI` folder. For a Git checkout, setup downloads the required runtime and models.
2. If you skipped launch during setup, run `Start-Yuuri-EDA.bat`. Open [the studio on your PC](http://127.0.0.1:8188/mobile).
3. Click **Edit this photo** or **Choose photos**. Open **Adjust photo** to change exposure, contrast, warmth, shadows and saturation. Crop or rotate, then export a PNG/JPEG or open the adjusted copy in a new tab.
4. Paint the target in **Mask**. Open **Edit with AI**, describe the result and run. Keep the seed fixed when comparing two Qwen prompts.

Ollama with `qwen2.5vl:3b` supports image analysis. For phone access, read the Tailscale Serve guide before sharing your server. Both integrations are optional.

[Setup](docs/SETUP.md#english) · [Product](docs/PRODUCT.md#english) · [Features](docs/FEATURES.md#english) · [Studio tour](docs/UI.md#english) · [Phone access](remote-access/README.md#english) · [Security](SECURITY.md#english)

## 中文

Yuuri-EDA 是运行在 Windows 电脑上的本地照片编辑器。运行 `Setup-Yuuri-EDA.bat` 完成安装，之后用 `Start-Yuuri-EDA.bat` 启动。打开 [工作室](http://127.0.0.1:8188/mobile)，在浏览器中调整照片，或用 Qwen 编辑选区。参阅 [安装指南](docs/SETUP.md#中文) 和 [历史版中文指南](https://github.com/nguyenminhhieu19nht/Yuuri-EDA/blob/v1.0.7/docs/PRODUCT.md#中文)。

## Credits

Ảnh mẫu / Sample photo · [Lago di Braies, Unsplash](https://images.unsplash.com/photo-1470770841072-f978cf4d019e) · [Unsplash License](https://unsplash.com/license). Ảnh được lưu cục bộ. The app serves a local WebP copy.

[ComfyUI](https://github.com/Comfy-Org/ComfyUI) · [Qwen Image 2.1](https://huggingface.co/Comfy-Org/Qwen-Image-2.1) · [SAM 3.1](https://huggingface.co/Comfy-Org/sam3.1) · [BiRefNet](https://huggingface.co/Comfy-Org/BiRefNet) · [Ollama](https://ollama.com/) · [Tailscale](https://tailscale.com/)

Mã nguồn Yuuri-EDA dùng giấy phép MIT. Mỗi mô hình có giấy phép riêng. / The editor uses the MIT license. Model weights have their own licenses.
