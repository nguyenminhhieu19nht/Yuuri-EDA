# Yuuri-EDA · Tính năng và thiết lập / Features and settings

**v2.0.0-beta** · [Tiếng Việt](#tiếng-việt) · [English](#english) · [GitHub](https://github.com/nguyenminhhieu19nht/Yuuri-EDA)

## Tiếng Việt

[Cài đặt](SETUP.md) · [Bài thực hành](PRODUCT.md) · [Giao diện](UI.md)

Màn hình chào **Studio ảnh** có hai lựa chọn chính là **Chọn ảnh** và **Tạo ảnh từ chữ**. Bạn cũng có thể thử với ảnh hồ có sẵn. Sau khi nhập ảnh, không gian chỉnh sửa tập trung vào ảnh chính. Bạn có thể chỉnh màu ngay trong trình duyệt hoặc chọn một vùng để AI vẽ lại.

### Chỉnh ảnh trong trình duyệt

Mở **Chỉnh ảnh** cho ảnh đầu tiên hoặc **Chỉnh kết quả** cho ảnh vừa vẽ. Các thao tác dưới đây chạy trong trình duyệt mà không gửi tác vụ vẽ mới.

| Nhóm | Cách dùng |
| --- | --- |
| Ánh sáng | Chỉnh phơi sáng, tương phản, vùng sáng, vùng tối và tối viền. Biểu đồ độ sáng phản ánh ảnh xem trước. |
| Màu | Chỉnh độ ấm, sắc độ, độ bão hòa và độ rực. Chọn Tự nhiên, Trong trẻo, Phim, Biển xanh hoặc Đơn sắc để thay thiết lập màu và sáng mà giữ khung cắt. |
| Khung | Xoay từng 90°, lật ngang, cắt sâu và kéo ảnh để căn lại. Có tỷ lệ gốc, 1:1, 4:5, 5:4, 3:2, 2:3, 16:9 và 9:16. |
| So sánh | **Xem gốc** tạm bỏ hiệu chỉnh màu và sáng trong khung hiện tại. Nhấp đúp thanh trượt để đưa về 0. Có thể hoàn tác tối đa 60 thay đổi trong lần mở này. |
| Xuất | **Lưu PNG** hoặc **Sửa tiếp ở thẻ mới**. Ảnh lớn được thu nhỏ để vừa khoảng 12 triệu điểm ảnh và cạnh dài 8.192 px. Xem kích thước hiển thị trước khi lưu. Đóng bảng sẽ bỏ các thay đổi chưa lưu. |

### Bốn chế độ AI

| Nút | Chế độ | Khi sử dụng |
| --- | --- | --- |
| M | Thủ công | Tự chọn mask, mức độ, khung hình và nền. Có thể dùng VLM để dự đoán và duyệt prompt. |
| D | Trực tiếp | Gửi yêu cầu thẳng tới model ảnh, bỏ qua dự đoán, phân tích và duyệt bằng VLM. |
| A | Tự động | Để VLM đề xuất mức độ, độ phân giải, tốc độ và chi tiết cần giữ theo ảnh và yêu cầu. |
| T | Tạo ảnh từ văn bản | Chọn tỷ lệ và mô tả để Qwen vẽ ảnh nháp, sau đó chỉnh tiếp ở chế độ M. |

### Ba mức chỉnh nhanh trong chế độ Thủ công

Với một ảnh hoặc khi **Ghép ảnh**, mỗi lựa chọn đặt Denoise, khóa chủ thể và khóa cấu trúc cùng lúc. Chọn một mức sẽ tắt tùy chọn để VLM tự chọn độ mạnh. Bạn vẫn có thể chỉnh lại trong **Mức độ**.

| Lựa chọn | Denoise | Khóa chủ thể | Khóa cấu trúc | Ví dụ |
| --- | ---: | --- | --- | --- |
| Tinh chỉnh | 40% | Bật | Bật | Sửa chi tiết nhỏ trên cốc |
| Đổi chất liệu | 66% | Bật | Tắt | Đổi men bóng thành men mờ |
| Sáng tạo | 88% | Tắt | Tắt | Thử kiểu dáng cốc mới |

### Ảnh tham chiếu và album

- **Ghép ảnh** dùng nhiều ảnh cho một kết quả. Ảnh đầu là ảnh cần sửa. Có thể kết hợp mask với ảnh tham chiếu và thêm nhóm ảnh phụ có chỉ dẫn riêng. Khi vượt số đầu vào còn trống trong 16 vị trí của model, ứng dụng ghép ảnh phụ thành bảng thu nhỏ nên có thể mất chi tiết.
- **Vai trò của ảnh phụ** cho biết cần lấy đặc điểm nào từ từng ảnh. Chọn Tham chiếu, Phong cách, Bảng màu, Chất liệu, Nhận diện, Tư thế, Bố cục, Nét vẽ, Phông nền, Trang phục hoặc Đồ vật. Vai trò đi cùng ảnh khi bạn đổi thứ tự.
- **Cho VLM xem thêm ảnh tham chiếu** mặc định tắt. Qwen vẫn dùng ảnh phụ khi ghép. Bật tùy chọn để VLM đã cấu hình có thể xem thêm ảnh khi lập kế hoạch, tùy giới hạn máy chủ và bộ nhớ. Tùy chọn bị khóa trong chế độ Trực tiếp hoặc khi tắt các vai VLM. Nếu cần ghép ảnh thành bảng thu nhỏ, trình lập kế hoạch bỏ qua các ảnh phụ.
- **Xử lý theo lượt** tạo tác vụ riêng cho mỗi ảnh. **Tuần tự** chạy từng ảnh. **Album** giới hạn số tác vụ trong cửa sổ ở 1, 2, 4, 8 hoặc 16. Mặc định là 2, cuốn chiếu. Đây là giới hạn hàng đợi, không phải số ảnh GPU vẽ đồng thời.
- **Cuốn chiếu** nạp ảnh tiếp theo khi có chỗ. **Từng đợt** chờ hết nhóm hiện tại. Dùng **Bỏ qua ảnh này** hoặc dừng cả lô khi cần. Tệp album có thể được lưu trong IndexedDB của trình duyệt.
- **Tải kết quả** dưới dạng PNG, JPG hoặc WebP. Với nhiều ảnh, có thể tải ZIP hoặc tải từng ảnh không nén ZIP. Trình duyệt có thể hỏi quyền tải nhiều tệp.

### Vùng chọn, độ mạnh và màu

1. **Công cụ** có Cọ, Tẩy, Bàn tay, hoàn tác, làm lại, bám biên, co và giãn vùng. **Chạm vùng** lan theo màu gần điểm chạm. **Vật thể (SAM)** cần SAM 3.1. Bật **Bảo vệ vùng tô** để đảo vùng sửa sang bên ngoài.
2. **Mức độ** có các mốc Denoise 35%, 55%, 75% và 100%. Giá trị cao cho phép thay đổi nhiều hơn. Khi dùng KSampler, mức sàn là 20% với mask hoặc mở rộng khung và 35% trong trường hợp còn lại.
3. **Khóa** hướng dẫn giữ cấu trúc, chủ thể, ánh sáng tối, màu da hoặc trang phục. Khóa nét dùng ảnh biên Canny làm tham chiếu. Không cần bật ControlNet cho cách này. Khóa không đảm bảo giữ chính xác khuôn mặt hoặc chữ.
4. **Giữ màu gốc** hỗ trợ khớp bảng màu CIELAB hoặc lấy màu hay độ sáng từ ảnh gốc. Khi chỉnh bằng mask, ứng dụng lấy mẫu màu quanh viền rồi ghép phần được bảo vệ sau khi chỉnh màu. Bước ghép này không áp dụng cho mở rộng khung.
5. **Khung hình** mở rộng ảnh và vẽ thêm vào viền mới. **Nền** nhận mô tả cảnh thay thế. Nếu đã cài BiRefNet, dùng Tách nền AI để tạo mask nền, rồi kiểm tra lại các mép tóc và vật mảnh.

### Điều khiển lượt chạy

- **Seed** nhận số nguyên từ `0` đến `9007199254740991`. Chọn **Dùng lần trước** để so sánh các mức chỉnh hoặc xóa số để lấy giá trị ngẫu nhiên. Giữ seed giúp giảm biến thiên, không bảo đảm ảnh giống hệt trên mọi cấu hình.
- **Tốc độ** gồm Nhanh (Turbo, 8 bước), Cân bằng (Turbo, 12 bước) và Tối đa (Base, 25 bước). Khi thiếu VRAM, thử giảm độ phân giải và chạy tuần tự. Có thể xem cấu hình phần cứng trong **Cài đặt → Dữ liệu**.
- **VLM** cần model thị giác–ngôn ngữ tương thích trong Ollama. Có thể dự đoán rủi ro, xem phân tích của ba vai, sửa prompt trước khi vẽ và đánh giá kết quả. Hãy kiểm tra ảnh trực tiếp trước khi dựa vào điểm đánh giá.
- **Kho thư viện** cho phép tạo, nhóm và bật các module prompt. Tác vụ lấy tài liệu từ web là tùy chọn riêng và cần kết nối mạng. **Kho công thức** gợi ý các lượt chạy có điểm cao trong nhật ký cục bộ.

### Dữ liệu và quyền riêng tư

Trong **Cài đặt → Dữ liệu**, có thể ẩn prompt trong nhật ký từng lượt, tự xóa bản tải lên của trình chỉnh sửa sau khi chạy, tắt lưu nháp mask, xem các yêu cầu mạng gần đây và bật chế độ ngoại tuyến. Thời gian, thiết lập và điểm vẫn có thể được ghi khi ẩn prompt.

Mục **Bảo mật** có khóa token và mật khẩu tùy chọn. Chúng không bao phủ toàn bộ ComfyUI. Xem [hướng dẫn bảo mật](../SECURITY.md) trước khi truy cập từ xa. Mục **Dọn dẹp dữ liệu** tách dung lượng máy chủ và trình duyệt. Kiểm tra từng nhóm và sao lưu ảnh cần giữ trước khi xóa vĩnh viễn.

### Cài đặt, giao diện và phục hồi

- **Cài đặt** gom ngôn ngữ, theme, tips, ảnh nền, mặc định tab mới, lô album, định dạng/chất lượng xuất, vai VLM, công cụ mask, chạy nền, phần cứng và dữ liệu. Một số mục chỉ xuất hiện khi công cụ tương ứng sẵn sàng.
- **Giao diện** có theme sáng/tối, tìm kiếm bảng màu, nhập bảng màu bằng JSON, hướng dẫn tra cứu và tips có thể bật/tắt. Theme thay đổi màu giao diện, không áp hiệu ứng lên ảnh.
- **Tab và nháp** giữ trạng thái chỉnh riêng theo tab; mask và tệp album dùng lưu trữ trình duyệt khi được bật. Trình duyệt hoặc hệ điều hành có thể xóa dữ liệu trang web, nên tải ảnh kết quả cần giữ về máy.
- **Hàng đợi album** gửi lần lượt các yêu cầu ảnh lên server; Album đặt kích thước cửa sổ và chiến lược cuốn chiếu/từng đợt. Việc đặt cửa sổ lớn hơn không chạy đồng thời nhiều lần vẽ trên GPU.

### Giới hạn và an toàn khi dùng

- Model có thể thay đổi chi tiết ngoài ý muốn; mask, prompt và seed không bảo đảm kết quả hoàn toàn giống ảnh gốc. Kiểm tra các mép mask, chữ và chi tiết nhỏ trước khi dùng ảnh.
- Khóa giữ cấu trúc/chủ thể là chỉ dẫn cho model. PuLID/InstantID không được cung cấp cho Qwen Image 2.1 trong cấu hình này; dùng ảnh tham chiếu, mask và khóa chủ thể khi phù hợp.
- **Line / khóa nét** gửi bản đồ Canny như ảnh tham chiếu cấu trúc. Đây không phải ControlNet. Tích hợp Qwen DiffSynth ControlNet Canny vẫn bị tắt do không tương thích trong môi trường ComfyUI đã kiểm tra.
- Chế độ ngoại tuyến chặn các yêu cầu ngoài thiết bị do editor ghi nhận; các dịch vụ cục bộ cần thiết như ComfyUI và Ollama vẫn được sử dụng. Cài đặt và tải model ban đầu cần kết nối mạng.
- Nếu dùng điện thoại, giữ ComfyUI chỉ nghe trên loopback và dùng Tailscale Serve. Token/password không xác thực mọi route của ComfyUI. Không dùng port forwarding hay Tailscale Funnel; xem [SECURITY.md](../SECURITY.md) trước khi bật truy cập từ xa.

### Kiểm thử hiệu năng có sẵn

Tài liệu v1.0.7 ghi nhận các thời gian dưới đây trên **RTX 3050 Laptop 6 GB** khi model đã được nạp. Chưa đo lại các tác vụ này trên v2.0.0-beta.

| Tác vụ | Thời gian đo được |
| --- | ---: |
| Image-to-image 512 px · Nhanh / Cân bằng / Tối đa | 78,5 / 112,2 / 150,9 giây |
| Image-to-image 768 px · Nhanh / Cân bằng / Tối đa | 96,6 / 133,8 / 223,6 giây |
| Inpaint mask 768 px · Cân bằng | 148,8 giây |
| SAM 3.1 / BiRefNet | 9,0 / 4,6 giây |

Các con số thay đổi theo VRAM còn trống, khởi tạo model, loại mask, số ảnh tham chiếu, mức độ và phiên bản backend. Chế độ Tối đa dùng model Base 25 bước và có thể rất chậm trên GPU 6 GB.

## English

[Setup](SETUP.md#english) · [Hands-on example](PRODUCT.md#english) · [Interface tour](UI.md#english)

The **Photo Studio** welcome screen offers **Choose photos** and **Create from text**. You can also try the sample lake photo. After import, the editing workspace puts the main photo front and centre. Adjust colour in the browser or select an area for AI repainting.

### Browser adjustments

Open **Adjust photo** for the first source or **Adjust result** for the rendered image. The following controls run in the browser without starting a new generation job.

| Group | How to use it |
| --- | --- |
| Light | Tune exposure, contrast, highlights, shadows and vignette. The luminance histogram reflects the preview. |
| Colour | Adjust warmth, tint, saturation and vibrance. Choose Natural, Airy, Film, Marine or Noir to replace tone and colour settings while keeping your crop. |
| Framing | Rotate in 90° steps, mirror horizontally, zoom into the crop and drag to reframe. Choose the original ratio, 1:1, 4:5, 5:4, 3:2, 2:3, 16:9 or 9:16. |
| Compare | **Original** temporarily bypasses tone and colour adjustments inside the current crop. Double-click a slider to reset it to zero. Undo up to 60 changes while the panel is open. |
| Export | **Save PNG** or **Edit in new tab**. Large images scale down to fit approximately 12 megapixels and 8,192 px on the long edge. Check the displayed dimensions before saving. Closing the panel discards unsaved changes. |

### Four AI modes

| Badge | Mode | When to use it |
| --- | --- | --- |
| M | Manual | Choose the mask, strength, framing and background. Optionally use VLM forecasting and prompt approval. |
| D | Direct | Send the request straight to the image model, skipping VLM forecasting, analysis and approval. |
| A | Automatic | Let the VLM suggest strength, resolution, speed and details to preserve based on the image and request. |
| T | Text-to-Image | Pick a ratio and describe a draft for Qwen to draw, then continue in M mode. |

### Three quick profiles in Manual mode

With a single photo or **Combine images**, each profile sets Denoise, the subject lock and the structure lock together. Choosing a profile turns off VLM strength selection. You can still fine-tune the settings under **Strength**.

| Profile | Denoise | Subject lock | Structure lock | Example |
| --- | ---: | --- | --- | --- |
| Retouch | 40% | On | On | Refine a small detail on a mug |
| Restyle | 66% | On | Off | Change a glossy glaze to matte |
| Reimagine | 88% | Off | Off | Try a new mug shape |

### References and albums

- **Combine images** uses several images for one result. The first photo is the one to edit. You can combine a mask with references and add reference groups with their own instructions. When references exceed the available slots among the model’s 16 inputs, the editor packs them into contact sheets, which can lose fine detail.
- **Reference roles** specify what to borrow from each extra image. Choose Reference, Style, Palette, Texture, Identity, Pose, Structure, Line art, Background, Outfit or Object. The role follows the image when you reorder it.
- **Allow the VLM to see extra references** is off by default. Qwen still uses the references for the combined edit. Opt in to let the configured VLM see extra images during planning, subject to server and memory limits. The checkbox is unavailable in Direct mode or with VLM roles off. When contact sheets are needed, the planner skips the extra images.
- **Separate edits** creates one job per image. **Classic** runs one at a time. **Album** limits the active window to 1, 2, 4, 8 or 16 jobs. The default is 2 with sliding scheduling. The window limits queued work, not simultaneous GPU renders.
- **Sliding** adds another image when a slot opens. **Wave** waits for the current group to finish. Skip the current image or stop the batch as needed. Album files can be stored in the browser’s IndexedDB.
- **Download results** as PNG, JPG or WebP. For multiple images, download a ZIP or save individual photos without a ZIP. The browser may request permission for multiple downloads.

### Selection, strength and colour

1. **Tools** includes Brush, Eraser, Hand, undo, redo, edge snapping, shrink and expand. **Tap region** grows a selection around similar colours. **Object (SAM)** requires SAM 3.1. Enable **Protect painted area** to edit outside the selection.
2. **Strength** offers Denoise presets at 35%, 55%, 75% and 100%. Higher settings allow larger changes. With KSampler the effective floor is 20% for a mask or outpainting and 35% otherwise.
3. **Locks** guide the model to preserve structure, identity, dark lighting, skin tone or clothing. The line lock uses a Canny edge image as a reference without requiring ControlNet. Locks cannot guarantee exact faces or lettering.
4. **Colour fidelity** supports CIELAB palette matching or blending colour or luminosity from the original. For masked edits, the app samples colours around the boundary and composites protected areas after colour adjustment. This compositing step does not apply to outpainting.
5. **Framing** extends the canvas and fills the new border. **Background** accepts a description of a replacement scene. With BiRefNet installed, use AI cutout to create a background mask, then check hair and thin edges.

### Run controls

- **Seed** accepts integers from `0` to `9007199254740991`. Choose **Use last** to compare adjustments or clear the field for a random value. A fixed seed reduces variation without guaranteeing identical images across configurations.
- **Speed** offers Fast (Turbo, 8 steps), Balanced (Turbo, 12 steps) and Maximum (Base, 25 steps). If VRAM is tight, try a lower resolution and sequential processing. Check the hardware profile under **Settings → Data**.
- **VLM** requires a compatible vision-language model in Ollama. You can forecast risks, inspect three-role analysis, edit the proposed prompt before rendering and review the result. Inspect the image yourself before relying on a score.
- **Library** lets you create, group and enable prompt modules. Fetching web references is a separate opt-in task that requires network access. **Prompt recipes** suggests high-scoring runs from the local journal.

### Data and privacy

Under **Settings → Data**, hide prompts in the run journal, automatically remove editor uploads after a run, disable mask drafts, inspect recent network requests or enable offline mode. Timing, settings and scores can still be recorded when prompt text is hidden.

**Security** offers optional token and password locks. They cover only part of ComfyUI. Read the [security guide](../SECURITY.md) before connecting remotely. **Storage & permanent cleanup** separates server and browser usage. Check each category and back up images you want to keep before permanent deletion.

### Settings, interface and recovery

- **Settings** groups language, themes, tips, app background, new-tab defaults, album batches, export format/quality, VLM roles, mask tools, background sync, hardware and data. Some controls appear only when their corresponding tool is available.
- **Appearance** offers light/dark themes, palette search, JSON palette import, a searchable guide and optional rotating tips. Themes change the interface, not the image.
- **Tabs and drafts** keep edit state per tab; masks and album files use browser storage when enabled. A browser or operating system can clear site data, so download results you need to keep.
- **Album queueing** submits image requests to the server in sequence. Album mode sets the window size and sliding/wave strategy. A larger window does not render multiple GPU jobs simultaneously.

### Limits and safe use

- A model can change details you did not intend to change. Masks, prompts and seeds cannot guarantee an exact match to the source. Inspect mask edges, lettering and small details before using a result.
- Structure and identity locks are model instructions. PuLID/InstantID are not provided for Qwen Image 2.1 in this configuration; use reference images, masks and identity guidance where appropriate.
- **Line / structural edge lock** provides a Canny map as a structural reference image. It is not ControlNet. The Qwen DiffSynth ControlNet Canny integration remains disabled because it is incompatible with the tested ComfyUI environment.
- Offline mode blocks external requests made by the editor; required local services such as ComfyUI and Ollama remain available. Initial setup and model downloads require a network connection.
- For phone access, keep ComfyUI on loopback and use Tailscale Serve. Token/password locks do not authenticate every ComfyUI route. Avoid port forwarding and Tailscale Funnel; read [SECURITY.md](../SECURITY.md) before enabling remote access.

### Available performance measurements

The v1.0.7 documentation recorded these timings on an **RTX 3050 Laptop 6 GB** with the model already loaded. These tasks have yet to be remeasured for v2.0.0-beta.

| Task | Measured time |
| --- | ---: |
| Image-to-image 512 px · Fast / Balanced / Maximum | 78.5 / 112.2 / 150.9 s |
| Image-to-image 768 px · Fast / Balanced / Maximum | 96.6 / 133.8 / 223.6 s |
| 768 px masked inpaint · Balanced | 148.8 s |
| SAM 3.1 / BiRefNet | 9.0 / 4.6 s |

Timings vary with available VRAM, model warm-up, mask type, reference count, strength and backend version. Maximum uses the 25-step Base model and can be very slow on a 6 GB GPU.
