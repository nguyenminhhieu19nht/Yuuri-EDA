## Tiếng Việt

Yuuri-EDA tiếp nối Echapic Art. Bản beta tập trung vào chỉnh ảnh từ ảnh gốc với Qwen Image 2.1.

- Chọn ảnh hoặc thử ảnh mẫu, kéo thanh so sánh và chuyển giữa Ảnh, Vùng chọn, Chỉnh AI và Kết quả.
- Chỉnh màu, thử bộ lọc, cắt khung, hoàn tác và lưu PNG/JPEG ngay trên thiết bị.
- Gán vai trò cho từng ảnh tham chiếu, giữ vùng đã tô khi thêm ảnh và chọn mức thay đổi 40%, 66% hoặc 88%.
- Phân tích bằng VLM tùy chọn và tự điều chỉnh theo VRAM. Thiết bị cấu hình thấp nên bắt đầu ở 512 px với chế độ Nhanh.

Tải mã nguồn, giải nén và chạy `Setup-Yuuri-EDA.bat`. Nếu đã có bản portable, sao lưu dữ liệu và giữ thư mục `ComfyUI_windows_portable` cạnh bộ cài. Trọng số mô hình được tải riêng. [Hướng dẫn](https://github.com/nguyenminhhieu19nht/Yuuri-EDA/blob/v2.0.0-beta/docs/SETUP.md)

ControlNet vẫn tắt trên ComfyUI 0.45.0 do lỗi tương thích. Đã thử giao diện di động bằng trình duyệt giả lập kích thước màn hình. Chưa xác nhận trên điện thoại thật.

## English

Yuuri-EDA continues Echapic Art. This beta focuses on image-to-image editing with Qwen Image 2.1.

- Import a photo or try the sample, drag the comparison slider and switch between Photos, Mask, Edit with AI and Result.
- Adjust colour, preview filters, crop, undo and save PNG/JPEG locally.
- Give each reference a role, keep the painted mask when adding photos and choose 40%, 66% or 88% edit strength.
- Optional VLM analysis and VRAM-aware automatic settings. Start at 512 px with Fast on smaller GPUs.

Download the source archive, extract it and run `Setup-Yuuri-EDA.bat`. For existing portable installs, back up your data and keep `ComfyUI_windows_portable` beside setup. Model weights download separately. [Setup guide](https://github.com/nguyenminhhieu19nht/Yuuri-EDA/blob/v2.0.0-beta/docs/SETUP.md#english)

ControlNet remains disabled on ComfyUI 0.45.0 due to an upstream incompatibility. The mobile interface was tested in browser emulation. Physical phone testing is pending.
