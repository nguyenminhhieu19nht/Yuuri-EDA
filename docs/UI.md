# Yuuri-EDA · Hướng dẫn giao diện / Interface tour

**v2.0.0-beta** · [Tiếng Việt](#tiếng-việt) · [English](#english) · [Thực hành](PRODUCT.md) · [Walkthrough](PRODUCT.md#english)

## Tiếng Việt

### Màn hình chào

Trên màn hình **Studio ảnh**, nhấn **Chọn ảnh**, kéo thả hoặc dán ảnh từ bộ nhớ tạm. Khi nhập ảnh, bạn chuyển sang không gian chỉnh sửa với ảnh ở vị trí trung tâm.

- Muốn thử trước? Kéo thanh chia trên ảnh hồ để so sánh **Gốc** và **Rực rỡ**, rồi chọn **Thử với ảnh này**.
- Chưa có ảnh? Chọn **Tạo ảnh từ chữ**, đặt tỷ lệ và mô tả cảnh muốn vẽ. Qwen tạo bản nháp để bạn chỉnh tiếp ở chế độ **Thủ công**.

![Không gian chỉnh sửa trên máy tính](images/editor-desktop.png)

### Bốn bước chỉnh sửa

1. **Ảnh gốc** — Thêm, dán hoặc sắp xếp lại ảnh. Đặt ảnh muốn sửa lên đầu. Chọn **Chỉnh ảnh** để cân sáng, chỉnh màu hoặc cắt ảnh trong trình duyệt.
2. **Vùng chỉnh sửa** — Dùng Cọ, Tẩy hoặc Chạm vùng để tạo mask. Mở **Công cụ**, **Mức độ**, **Khung hình** hoặc **Nền** khi cần tinh chỉnh.
3. **Yêu cầu chỉnh sửa** — Chuyển giữa Thủ công, Trực tiếp, Tự động và Tạo ảnh từ văn bản bằng huy hiệu chế độ. Viết prompt và negative prompt, thêm nhóm ảnh tham chiếu, đặt độ phân giải và tốc độ. Phân tích VLM hoặc xem trước khi duyệt là tùy chọn.
4. **Kết quả** — Xem ảnh Sau, Trước hoặc Chia đôi; đánh giá ảnh, mở công thức, chỉnh kết quả hoặc tải ảnh. Album nhiều ảnh có thể tải theo lô.

### Chọn mức chỉnh ngay trên ảnh

Ở chế độ **Thủ công**, mở một ảnh hoặc chọn **Ghép ảnh**. Chọn **Tinh chỉnh · 40%** để bật khóa chủ thể và bố cục, **Đổi chất liệu · 66%** để chỉ giữ khóa chủ thể hoặc **Sáng tạo · 88%** để mở cả hai khóa. Kiểm tra lại trong **Mức độ** trước khi chạy.

Nếu có nhiều ảnh ở chế độ **Xử lý theo lượt**, chọn **Dùng ảnh 2+ làm tham chiếu** để chuyển sang **Ghép ảnh**. Mở danh sách vai trò của từng ảnh phụ. Ví dụ, chọn **Bảng màu** cho ảnh 2 và **Chất liệu** cho ảnh 3. Chỉ bật tùy chọn cho VLM xem thêm ảnh khi muốn dùng chúng để phân tích và bộ nhớ cho phép. Xem [chi tiết về ảnh tham chiếu](FEATURES.md#ảnh-tham-chiếu-và-album).

### Dùng trên điện thoại

Các thẻ xếp dọc theo độ rộng màn hình. Thanh dưới cùng giúp bạn chuyển nhanh giữa **Ảnh gốc**, **Yêu cầu** và **Kết quả**. Dùng hai ngón tay để thu phóng khi tô mask và công cụ Bàn tay để di chuyển ảnh. Giữ thẻ trình duyệt mở để theo dõi tiến độ khi chạy từ xa. PC đảm nhận việc chạy model.

<img src="images/editor-mobile.png" width="330" alt="Giao diện chỉnh sửa trên điện thoại">

### Một vài thao tác nhanh

- **Seed → Dùng lần trước** — tạo lại với seed gần nhất để so sánh cách diễn đạt hoặc mức Denoise.
- **Chia đôi** — kéo đường phân cách để so ảnh kết quả với ảnh gốc. Nút Trước/Sau cũng đổi ảnh đang hiển thị.
- **Bỏ qua ảnh này** — chuyển sang ảnh tiếp theo trong album. Chọn **Dừng tất cả** để kết thúc cả lô.
- **Chỉnh kết quả** — mở thanh sáng/màu/cắt cho ảnh đã vẽ; có thể lưu PNG hoặc đưa vào thẻ chỉnh mới.
- **`i`** — mở hướng dẫn ngữ cảnh ngay tại các khu vực có hỗ trợ.

### Tìm tùy chọn trong Cài đặt

| Mục | Tùy chọn |
| --- | --- |
| Chung | Tiếng Việt, tiếng Anh hoặc tiếng Trung, bảng màu sáng/tối, ảnh đại diện, hình nền và mẹo |
| Tạo ảnh | Độ phân giải, tốc độ, lô album, định dạng và chất lượng xuất |
| VLM | Phân tích, phản biện và duyệt prompt |
| Vùng chọn | Cỡ cọ, độ nhạy khi chạm và độ mềm viền mask |
| Hướng dẫn | Tra cứu cách dùng các công cụ |
| Chạy ngầm | Đồng bộ trạng thái và thông báo cục bộ |
| Dữ liệu | Phần cứng, máy chủ, bảo mật, quyền riêng tư và dọn dung lượng |

## English

### Welcome screen

On the **Photo Studio** screen, tap **Choose photos**, drag in a photo or paste from the clipboard. Importing a photo opens the editing workspace with the image front and centre.

- Want to try the sample? Drag the divider on the lake photo to compare **Original** and **Vivid**, then select **Edit this photo**.
- Starting without a photo? Choose **Create from text**, pick a ratio and describe the scene. Qwen creates a draft that you can continue editing in **Manual** mode.

![Desktop editing workspace](images/editor-desktop.png)

### Four editing steps

1. **Source images** — Add, paste or reorder images. Put the photo you want to edit first. Choose **Adjust photo** to balance light, adjust colour or crop in the browser.
2. **Region and framing** — Use Brush, Eraser or Tap region to create a mask. Open **Tools**, **Strength**, **Framing** or **Background** when you need finer control.
3. **Edit request** — Switch between Manual, Direct, Automatic and Text-to-Image from the mode badge. Enter positive and negative prompts, add reference groups, and set resolution and speed. VLM analysis and review are optional.
4. **Results** — View After, Before or Split; review the image, open recipes, adjust the result or download it. Albums support batch downloads.

### Choose an edit profile

In **Manual** mode, open a single image or choose **Combine images**. Select **Retouch · 40%** to lock both the subject and layout, **Restyle · 66%** to lock only the subject or **Reimagine · 88%** to release both locks. Check the settings under **Strength** before running.

With multiple images in **Separate edits**, choose **Use images 2+ as references** to switch to **Combine images**. Open the role selector for each extra image. For example, pick **Palette** for image 2 and **Texture** for image 3. Enable the VLM checkbox only if you want the planner to see extra images when memory permits. See [reference details](FEATURES.md#references-and-albums).

### Using a phone

Cards stack vertically to fit the screen. The bottom bar jumps to **Source**, **Prompt** and **Results**. Pinch to zoom while masking and use the Hand tool to pan. Keep the browser tab open to monitor progress during remote runs. The PC runs the models.

<img src="images/editor-mobile.png" width="330" alt="Mobile editing interface">

### Quick actions

- **Seed → Use last** — reuse the most recent seed to compare prompt wording or denoise settings.
- **Split** — drag the divider to compare the result and source. Before and After also switch the displayed image.
- **Skip this image** — move to the next image in the album. Choose **Stop all** to end the whole batch.
- **Adjust result** — open light, colour and crop sliders for the rendered image; save a PNG or send it to a new edit tab.
- **`i`** — open contextual help wherever it is available.

### Find a control in Settings

| Panel | Options |
| --- | --- |
| General | Vietnamese, English or Chinese, light/dark palettes, avatar, app background and tips |
| Create | Resolution, speed, album batches, export format and quality |
| VLM | Analysis, critique and prompt approval |
| Region | Brush size, tap tolerance and mask feathering |
| Guide | Search for instructions on using tools |
| Background | Status sync and local notifications |
| Data | Hardware, server, security, privacy and storage cleanup |
