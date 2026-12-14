# Yuuri-EDA · Hướng dẫn sản phẩm / Product guide

**v2.0.0-beta** · [Tiếng Việt](#tiếng-việt) · [English](#english) · [GitHub](https://github.com/nguyenminhhieu19nht/Yuuri-EDA)

## Tiếng Việt

Yuuri-EDA giúp bạn chỉnh ảnh trên máy Windows qua trình duyệt máy tính hoặc điện thoại. Bạn có thể cân sáng và cắt ảnh ngay trong trình duyệt, rồi dùng Qwen Image 2.1 trên máy tính để vẽ lại một vùng, thay nền hoặc mở rộng khung hình. Hai cách chỉnh này có thể dùng riêng hoặc nối tiếp nhau.

[Cài đặt](SETUP.md) · [Tham khảo tính năng](FEATURES.md) · [Xem giao diện](UI.md) · [Lịch sử phiên bản](../CHANGELOG.md)

### Chọn cách làm theo bức ảnh

| Bạn muốn làm gì? | Bắt đầu ở đâu? |
| --- | --- |
| Cứu một ảnh ngược sáng | Thêm ảnh → **Chỉnh ảnh** → nâng Vùng tối, hạ Vùng sáng, so với bản gốc và lưu PNG. Không cần chạy Qwen. |
| Đổi màu một chiếc cốc | Chọn **M · Thủ công**, tô chiếc cốc và mô tả màu mới. Dùng Chia đôi để kiểm tra quai cốc và bóng đổ. |
| Lấy chất liệu từ ảnh khác | Chọn **Ghép ảnh**. Đặt ảnh cần sửa trước, thêm ảnh tham chiếu sau, tô vùng cần thay và ghi rõ chi tiết muốn lấy từ ảnh thứ hai. |
| Áp dụng một yêu cầu cho nhiều ảnh | Chọn **Xử lý theo lượt**. Thử trên một ảnh trước khi đưa cả album vào hàng đợi. |
| Tạo bản nháp khi chưa có ảnh | Chọn **T · Tạo ảnh từ văn bản**, chọn tỷ lệ và nhập mô tả. Tiếp tục chỉnh bản nháp ở chế độ Thủ công. |

### Thử đổi màu cốc

1. Sau khi [cài đặt](SETUP.md), chạy `Start-Yuuri-EDA.bat` và mở [trình chỉnh sửa trên máy tính](http://127.0.0.1:8188/mobile). Chọn **M** và thêm ảnh có chiếc cốc trên bàn.
2. Nếu cần căn lại khung, mở **Chỉnh ảnh**, cắt ảnh rồi chọn **Sửa tiếp ở thẻ mới**. Bản PNG vừa chỉnh trở thành ảnh gốc của thẻ mới.
3. Trong **Vùng chỉnh sửa → Công cụ**, tô phần men cốc. Dùng Tẩy để bỏ vùng bàn lọt vào giữa quai. Tắt **Bảo vệ vùng tô** để chỉnh bên trong vùng vừa chọn.
4. Nhập “Đổi lớp men cốc thành xanh ngọc nhạt. Giữ nguyên hình dáng, ánh phản chiếu, bàn gỗ và bóng đổ.” Chọn **Nhanh** để thử và chạy chỉnh sửa.
5. Mở **Kết quả → Chia đôi**. Nếu màu lan ra mặt bàn, sửa vùng tô. Nếu cốc biến dạng, thử hạ Denoise. Chọn **Seed → Dùng lần trước** để so sánh từng thay đổi. Tải bản ưng ý hoặc mở **Chỉnh kết quả** để cân sáng lần cuối.

### Ảnh đi đâu khi bạn chỉnh?

| Thành phần | Vai trò và nơi lưu |
| --- | --- |
| Trình duyệt | Hiển thị giao diện, xử lý các thanh chỉnh ảnh, chuẩn bị mask và dựng quy trình cho ComfyUI. Cài đặt, nháp mask và tệp album có thể nằm trong bộ nhớ của trình duyệt trên từng thiết bị. |
| `custom_nodes/local_mobile_editor/` | Phục vụ `/mobile` và `/editor`. Các API `/mobile/*` hỗ trợ chọn vùng, phân tích và đánh giá. Thư mục `data/` của node đang chạy chứa nhật ký và báo cáo cục bộ. |
| ComfyUI trên PC | Nhận tác vụ qua `/prompt`, quản lý hàng đợi và lịch sử. Các thư mục `models/`, `input/` và `output/` trong bản ComfyUI đang chạy chứa model, bản tải lên và kết quả. |
| Công cụ tùy chọn | SAM 3.1 chọn vật thể, BiRefNet tách nền và mô hình thị giác–ngôn ngữ (VLM) qua Ollama hỗ trợ lập kế hoạch hoặc đánh giá. Mỗi công cụ cần model tương ứng. |

Với mask hoặc khung mở rộng, trình duyệt chuẩn bị ảnh và mask cùng kích thước. ComfyUI dùng `LoadImageMask`, `VAEEncode` và `SetLatentNoiseMask` để giới hạn vùng vẽ lại. Khi chỉnh bằng mask thông thường, trình duyệt có thể ghép lại phần ảnh gốc được bảo vệ sau bước khớp màu. Vì thế ảnh tải từ giao diện có thể khác tệp thô trong `output/`.

### Truy cập và lưu trữ

- **Trên điện thoại**, mở đường dẫn `/mobile` qua Tailscale Serve trên mạng riêng. Khi chạy AI, điện thoại gửi ảnh đã chọn và yêu cầu đến PC. PC phải đang chạy. Có thể thêm ứng dụng vào màn hình chính nếu trình duyệt hỗ trợ.
- **Trên máy chủ**, giữ ComfyUI tại `127.0.0.1`. Khóa token và mật khẩu là tùy chọn và chỉ bảo vệ một phần các đường dẫn. Không mở cổng ComfyUI ra Internet. Xem [bảo mật](../SECURITY.md).
- **Trước khi dọn dữ liệu**, tải ảnh cần giữ. Xóa dữ liệu trình duyệt có thể làm mất bản nháp trên thiết bị đó. Dọn đầu ra trên máy chủ có thể xóa ảnh đã vẽ. Tùy chọn ẩn prompt chỉ áp dụng cho nhật ký của trình chỉnh sửa.

## English

Yuuri-EDA lets you edit photos on a Windows PC from a desktop or phone browser. Adjust exposure and crop in the browser, then use Qwen Image 2.1 on the PC to repaint a region, replace a background or extend the frame. You can use either workflow on its own or combine them.

[Setup](SETUP.md#english) · [Feature reference](FEATURES.md#english) · [Interface tour](UI.md#english) · [Release history](../CHANGELOG.md)

### Choose a workflow for your photo

| What would you like to do? | Where to start |
| --- | --- |
| Recover a backlit photo | Add an image → **Adjust photo** → raise Shadows, lower Highlights, compare with the original and save a PNG. No Qwen run is needed. |
| Recolour a mug | Choose **M · Manual**, paint over the mug and describe the new colour. Use Split to check the handle and shadow. |
| Borrow a texture from another image | Choose **Combine images**. Put the photo to edit first, add the reference next, paint the target area and specify what to take from the second image. |
| Apply one request to several photos | Choose **Separate edits**. Try one photo before queuing the entire album. |
| Start a draft without a photo | Choose **T · Text-to-Image**, pick a ratio and enter a description. Continue editing the draft in Manual mode. |

### Try recolouring a mug

1. After [setup](SETUP.md#english), run `Start-Yuuri-EDA.bat` and open the [editor on the PC](http://127.0.0.1:8188/mobile). Select **M** and add a photo of a mug on a table.
2. To reframe it first, open **Adjust photo**, crop and select **Edit in new tab**. The adjusted PNG becomes the new tab’s source.
3. Under **Region and framing → Tools**, paint the glaze. Use Eraser to clear the table visible through the handle. Leave **Protect painted area** off to edit inside your selection.
4. Enter “Change the glaze to pale turquoise. Keep the shape, reflections, wooden table and cast shadow unchanged.” Select **Fast** for a test and run the edit.
5. Open **Results → Split**. If colour spills onto the table, refine the mask. If the mug changes shape, try lowering Denoise. Select **Seed → Use last** to compare one change at a time. Download your favourite or open **Adjust result** for a final exposure correction.

### Where does your image go?

| Component | Role and storage |
| --- | --- |
| Browser | Displays the interface, processes adjustment sliders, prepares masks and builds the ComfyUI workflow. Settings, mask drafts and album files can live in browser storage on each device. |
| `custom_nodes/local_mobile_editor/` | Serves `/mobile` and `/editor`. The `/mobile/*` APIs support selection, analysis and review. The running node’s `data/` directory holds local journals and reports. |
| ComfyUI on the PC | Receives jobs via `/prompt` and manages the queue and history. The active ComfyUI installation stores models, uploads and results in `models/`, `input/` and `output/`. |
| Optional tools | SAM 3.1 selects objects, BiRefNet isolates backgrounds and a vision-language model (VLM) via Ollama helps plan or review edits. Each tool requires its corresponding model. |

For masking or outpainting, the browser prepares a matching image and mask. ComfyUI uses `LoadImageMask`, `VAEEncode` and `SetLatentNoiseMask` to constrain repainting. For ordinary masked edits, the browser can composite protected areas from the source back into the image after colour matching. A download from the editor can therefore differ from the raw file in `output/`.

### Access and storage

- **On a phone**, open `/mobile` through Tailscale Serve on your private network. When you run an AI edit, the phone sends the selected image and request to the PC. Keep the PC running. You can add the app to your home screen in supported browsers.
- **On the server**, keep ComfyUI on `127.0.0.1`. The optional token and password locks cover only some routes. Keep ComfyUI ports off the public Internet. See [security](../SECURITY.md).
- **Before cleanup**, download images you want to keep. Clearing browser storage can remove drafts on that device. Cleaning server outputs can delete rendered images. Prompt hiding applies only to the editor’s journal.
