# Changelog

All notable changes to Yuuri-EDA. Newest first. Each release is written **English → Tiếng Việt → 中文**.

---

## Yuuri-EDA v2.0.0-beta — 2026-12-14

### English

**Image-to-image editing on Windows and mobile, from the first adjustment to the final mask.**

- Echapic Art becomes **Yuuri-EDA**. The v1.x history and tags are preserved.
- Adjust exposure, colour and crop on a source or result. Preview the original, undo changes, save a PNG or continue in a new tab.
- Reuse a Qwen seed, combine references with a mask and protect original pixels from global colour shifts.
- Fixed image-request translation settings, per-job prompt-journal privacy, and stale VLM scene analysis reuse across different edit requests.
- Updated app identity and server/manifest version to `2.0.0-beta`.
- Portable runtime and ~29 GB of model weights remain local and excluded from Git.

### Tiếng Việt

**Chỉnh ảnh image-to-image trên Windows và điện thoại, từ cân màu đến tô mask.**

- Đổi tên Echapic Art thành **Yuuri-EDA**, giữ lịch sử Git và tag các bản v1.x.
- Chỉnh phơi sáng, màu và khung ảnh cho cả ảnh nguồn lẫn kết quả. Xem lại bản gốc, hoàn tác, lưu PNG hoặc tiếp tục ở thẻ mới.
- Dùng lại seed của Qwen, ghép nhiều ảnh tham chiếu với mask và giữ màu gốc tại vùng được bảo vệ.
- Sửa tùy chọn dịch prompt ảnh, quyền riêng tư không ghi prompt theo từng lượt và cache phân tích cảnh VLM bị cũ khi đổi yêu cầu chỉnh.
- Cập nhật nhận diện ứng dụng và phiên bản server/manifest thành `2.0.0-beta`.
- Runtime portable và khoảng 29 GB model vẫn nằm tại máy, được loại khỏi Git.

### 中文

**在电脑和手机上使用图生图、调色和蒙版。**

- Echapic Art 更名为 **Yuuri-EDA**，保留 v1.x Git 历史和旧版标签。
- 调整曝光、色彩及构图，查看原图，撤销操作，保存 PNG 或在新标签页中继续编辑。
- 重用 Qwen 种子，合并多张参考图和蒙版，保留受保护区域的原色。
- 修复图像请求翻译开关、逐任务提示词日志隐私选项，以及不同编辑请求间复用过期 VLM 场景分析的问题。
- 应用标识与服务器/清单版本更新为 `2.0.0-beta`。
- 便携运行时和约 29 GB 模型仍保留在本机并从 Git 排除。

## v1.0.7 — 2026-12-09

### English

**Stable album queue, prompt & anatomy library, an opt-in web reference distiller, and a batch of mandatory UI/UX fixes.**

- **Serialized, retrying uploads.** Uploads now run one image at a time with a unique UUID filename and retry up to three times with 1.5 s → 3 s → 5 s backoff on a network error or HTTP 429/502/503, so a slow phone link no longer drops an album.
- **Independent Blob copies.** When images enter a tab, each `File` is read into a detached `Blob`/`File` before it is stored in IndexedDB `album-files`, so Android Chrome / Cốc Cốc revoking the original picker handle minutes later cannot break a queued run.
- **Run modes: Classic vs Album.** `batchMode` adds **Classic** (sequential, window = 1, the stable pre-1.0.6 behaviour) and **Album** (a window). The album window default drops from 16 to **2** for 6 GB VRAM, still selectable at 1 / 2 / 4 / 8 / 16. An in-panel explainer updates live for Classic / Sliding / Wave and makes clear that Sliding and Wave only apply when Window > 1.
- **Clear all source images.** A new **Clear all** button beside the Source images title wipes `tab.images`, `tab.states`, `tab.temps`, the tab's `album-files` IndexedDB records and the file picker.
- **Dark lighting, skin-tone and garment locks.** The app now measures mean luminance and a crude skin-tone CIELAB before the VLM plans the edit. A dark/low-key scene adds a hard "preserve dark low-key ambient lighting, do NOT brighten the scene or turn a dark room into daylight" constraint, the original skin tone is locked ("keep exact original skin tone, no pink/yellow/tan shift"), and stockings/hosiery plus all unmentioned garments stay intact. `_compose_prompt` and `VLM_SYSTEM` are tightened so the scene, body size and accessories cannot drift outside the request.
- **Line blueprint / structural edge lock (`lineGuide`).** A toggle asks the VLM to describe the anatomical proportions and contour lines first, and a real `Canny` edge map of the source is fed to the Qwen encoder as an extra structural reference image. This keeps anatomy and garment contours locked **without** touching the broken `QwenImageDiffsynthControlnet` (still `controlnet_ready: false`).
- **Mask seam fix.** The feather blur now scales 12–20 px with the image (up to 40 px via a new **Mask feather** slider), the VLM studies the pixels around the mask boundary, and `refineResult()` adds **Boundary-Ring CIELAB Harmonization**: it samples a ~20 px ring just outside the mask on the original and pulls the inside region's L*, a*, b* toward it so skin/background meet seamlessly.
- **Prompt & knowledge module library (`knowledge.py`).** A local store at `data/knowledge-library.json` with reference images under `data/library-refs/`, seeded with six built-in categories (people & portraits, medical anatomy, dark lighting & original skin, garments/hosiery, 2D/anime, 3D/PBR). Each module has `id`, `name`, `category`, `variables`, `visual_spec`, `positive_rules`, `negative_rules` and `reference_images`. Named **groups** apply several modules in one tap; create/edit/duplicate/delete modules and groups; **AI picks modules** lets the VLM read the image + prompt and choose.
- **Opt-in web reference harvester.** Off by default (`LCIM_WEB_SEARCH=0`) and 100% separate from the editing flow. In its own dialog, after the user allows web search: `POST /mobile/library/web-search` downloads 4–12 sample images (DuckDuckGo / Wikimedia Commons, MIME + size checked, private-network/SSRF host block), the user ticks the ones they like or lets the VLM choose, and `POST /mobile/library/distill` turns them into a finished module (`visual_spec` + positive/negative rules + saved samples) to edit, name and group.
- **UI/UX fixes.** When the progress strip is hidden, the Run button and the Stop / Skip / Hard-stop buttons are hidden together, leaving only **Show progress**. The Hard stop button shows plain text with **no icon**. The **View VLM reasoning** sheet re-fetches the trace from `/mobile/vlm-trace` when the client is empty and, in Direct mode or with the roles off, explains why and offers **Analyze VLM now**. `downloadAllResults` gains a **Download all to Photos (no ZIP)** path that fetches each image with the auth header and clicks a per-image `<a download>` 400 ms apart, plus `navigator.share({ files })`. The result frame gets `+ − ⤢` **zoom**, pinch/pan and double-tap reset applied to Before/After/Split together, and the **Split** toggle is a compact button on the Before/After bar (default off). Autotune traces are now stored so the reasoning view can show them.
- **Storage & permanent cleanup.** **Settings → Data** gains a **Storage & permanent cleanup** panel: it reads `GET /mobile/storage/stats` and lists each item with its live file count and size — temp inputs (`input/` + `temp/`), rendered outputs (`output/Qwen_Image_2.1/` + `output/lcim-*`), the run journal + VLM trace, error reports + `audit.log`, downloaded references/custom modules, and system caches — plus the four browser stores (album `album-files`, mask drafts, app background/cache, tabs & customisation). Each item has its own **Delete permanently** button, and **Clean all data (everything to date)** runs a two-step confirmation to purge all six disk targets and four browser stores, keeping AI models, the ComfyUI core and `auth-config.json`/`auth-token.txt`. New `POST /mobile/storage/purge` refuses with **409** while the GPU is busy, and every disk path is `Path.resolve()`-checked to stay inside `REPO_ROOT`/`COMFY_ROOT` (no path traversal). A startup sweep removes editor temp uploads older than 6 hours and empties `temp/`; the journal and audit log stay size-rotated.

**Technical audit and limits**

- ControlNet Canny stays locked (`controlnet_ready: false`); `lineGuide` uses the `Canny` node as a reference image, never `QwenImageDiffsynthControlnet`.
- Web search is disabled until `LCIM_WEB_SEARCH=1`; it only talks to allow-listed hosts and blocks private/loopback/link-local addresses.
- `cleanup_temp` never deletes a queued image: uploads happen per job and only settled/named temp files are removed.

### Tiếng Việt

**Hàng đợi album ổn định, kho module prompt & giải phẫu, tác vụ chưng cất tham chiếu từ Internet tùy chọn, và loạt sửa lỗi UI/UX bắt buộc.**

- **Upload tuần tự, có thử lại.** Ảnh được tải lên từng cái một với tên UUID duy nhất, tự thử lại tối đa 3 lần (1,5 s → 3 s → 5 s) khi lỗi mạng hoặc HTTP 429/502/503, nên mạng điện thoại chậm không làm rơi album.
- **Bản sao Blob độc lập.** Khi nạp vào tab, mỗi `File` được đọc sang `Blob`/`File` tách rời trước khi lưu vào IndexedDB `album-files`, nên Android Chrome/Cốc Cốc thu hồi quyền đọc `File` gốc sau vài phút cũng không làm hỏng lượt chờ.
- **Chế độ chạy: Tuần tự vs Album.** `batchMode` thêm **Tuần tự** (cửa sổ = 1, hành vi ổn định trước v1.0.6) và **Album** (cửa sổ). Cửa sổ Album mặc định hạ từ 16 xuống **2** cho 6 GB VRAM, vẫn chọn 1 / 2 / 4 / 8 / 16. Hộp giải thích trong bảng cập nhật động cho Tuần tự / Cuốn chiếu / Từng đợt và nói rõ Cuốn chiếu/Từng đợt chỉ áp dụng khi Cửa sổ > 1.
- **Xóa tất cả ảnh nguồn.** Nút **Xóa tất cả** cạnh tiêu đề Ảnh gốc xóa `tab.images`, `tab.states`, `tab.temps`, bản ghi `album-files` của tab và reset `<input type="file">`.
- **Khóa ánh sáng tối, màu da & trang phục.** App đo độ sáng trung bình và tông da (CIELAB) trước khi VLM lập kế hoạch. Cảnh tối/low-key chèn ràng buộc cứng giữ ánh sáng tối (cấm làm sáng/biến thành ban ngày), khóa đúng tông da gốc (cấm lệch hồng/vàng/rám) và giữ nguyên vớ/tất cùng mọi trang phục không được yêu cầu sửa. `_compose_prompt` và `VLM_SYSTEM` được siết để bối cảnh, kích cỡ cơ thể và phụ kiện không tự đổi.
- **Vẽ Line / Khóa nét cấu trúc (`lineGuide`).** Toggle yêu cầu VLM mô tả tỷ lệ giải phẫu và đường nét trước, đồng thời ảnh biên `Canny` của ảnh gốc được đưa vào encoder Qwen làm ảnh tham chiếu cấu trúc. Khóa giải phẫu và viền trang phục **mà không** đụng `QwenImageDiffsynthControlnet` đang lỗi (vẫn `controlnet_ready: false`).
- **Sửa khớp mask.** Viền mềm co giãn 12–20 px theo ảnh (tới 40 px qua thanh **Độ mềm viền mask**), VLM phân tích vùng tiếp giáp quanh mask, và `refineResult()` thêm **Boundary-Ring CIELAB Harmonization**: lấy mẫu vành đai ~20 px sát ngoài mask trên ảnh gốc rồi kéo L*, a*, b* của vùng trong mask về đó để da/nền liền mạch.
- **Kho Thư viện Module Prompt & Tri thức (`knowledge.py`).** Lưu tại `data/knowledge-library.json`, ảnh mẫu dưới `data/library-refs/`, có sẵn 6 danh mục (con người & chân dung, giải phẫu y khoa, ánh sáng tối & màu da, trang phục/vớ tất, 2D/anime, 3D/PBR). Mỗi module có `id`, `name`, `category`, `variables`, `visual_spec`, `positive_rules`, `negative_rules`, `reference_images`. **Nhóm** áp nhiều module một chạm; tạo/sửa/nhân bản/xóa module và nhóm; **AI tự chọn module** để VLM đọc ảnh + prompt và chọn.
- **Học từ Internet (tùy chọn).** Mặc định TẮT (`LCIM_WEB_SEARCH=0`) và tách 100% khỏi luồng chỉnh ảnh. Trong dialog riêng, sau khi người dùng cho phép: `POST /mobile/library/web-search` tải 4–12 ảnh mẫu (DuckDuckGo / Wikimedia Commons, kiểm tra MIME + dung lượng, chặn mạng nội bộ/SSRF), người dùng tick ảnh ưng ý hoặc để VLM chọn, rồi `POST /mobile/library/distill` biến chúng thành module hoàn chỉnh (visual_spec + quy tắc cần/tránh + ảnh mẫu) để sửa, đặt tên và xếp nhóm.
- **Sửa lỗi UI/UX.** Khi ẩn tiến độ, nút Chạy và nút Dừng / Bỏ qua / Dừng tất cả cùng ẩn, chỉ còn **Hiện tiến độ**. Nút Dừng tất cả chỉ còn chữ, **không icon**. Mục **Xem suy luận VLM** tự tải lại trace từ `/mobile/vlm-trace` khi client trống, và ở chế độ Trực tiếp/tắt 3 vai sẽ nêu lý do + nút **Phân tích VLM ngay**. `downloadAllResults` thêm **Tải tất cả về Ảnh (Không nén ZIP)** tải từng ảnh kèm auth header và bấm `<a download>` cách 400 ms, kèm `navigator.share({ files })`. Khung kết quả có **zoom** `+ − ⤢`, pinch/pan và double-tap reset áp đồng bộ Trước/Sau/Chia đôi; nút **Chia đôi** thu gọn trên thanh Trước/Sau (mặc định tắt). Trace autotune nay được lưu để xem trong suy luận.
- **Dọn dẹp dữ liệu & tối ưu dung lượng.** **Cài đặt → Dữ liệu** có thêm khu **Dọn dẹp dữ liệu & Tối ưu dung lượng**: đọc `GET /mobile/storage/stats` và liệt kê từng mục kèm số file và dung lượng thực tế — ảnh tạm (`input/` + `temp/`), ảnh kết quả (`output/Qwen_Image_2.1/` + `output/lcim-*`), nhật ký chạy + trace VLM, báo cáo lỗi + `audit.log`, ảnh tham chiếu/module tự tạo, cache hệ thống — cùng 4 kho trình duyệt (album `album-files`, nháp mask, hình nền/cache, tab & tùy chỉnh). Mỗi mục có nút **Xóa vĩnh viễn** riêng; **Dọn sạch tất cả dữ liệu (Từ trước tới nay)** mở hộp xác nhận 2 bước để xóa 6 mục trên ổ đĩa + 4 kho trình duyệt, vẫn giữ model AI, ComfyUI lõi và `auth-config.json`/`auth-token.txt`. Route mới `POST /mobile/storage/purge` trả **409** khi GPU đang bận, và mọi đường dẫn đĩa đều được `Path.resolve()` kiểm tra nằm trong `REPO_ROOT`/`COMFY_ROOT` (chặn path traversal). Cơ chế tự dọn khi khởi động xóa file tạm editor cũ hơn 6 giờ và làm sạch `temp/`; nhật ký và audit vẫn xoay vòng theo dung lượng.

**Audit kỹ thuật và giới hạn**

- ControlNet Canny vẫn khóa (`controlnet_ready: false`); `lineGuide` dùng node `Canny` làm ảnh tham chiếu, không dùng `QwenImageDiffsynthControlnet`.
- Học từ Internet tắt tới khi đặt `LCIM_WEB_SEARCH=1`; chỉ nói chuyện với host trong allow-list và chặn địa chỉ nội bộ/loopback/link-local.
- `cleanup_temp` không bao giờ xóa ảnh đang chờ: upload theo từng job và chỉ xóa file đã xong/được nêu tên.

### 中文

**稳定的相册队列、提示词与解剖模块库、可选的网络参考提炼器，以及一批必需的 UI/UX 修复。**

- **串行且带重试的上传。** 一次只上传一张图，使用唯一 UUID 文件名，遇到网络错误或 HTTP 429/502/503 时按 1.5 s → 3 s → 5 s 重试最多三次，慢网络不再丢失相册。
- **独立 Blob 副本。** 图片进入标签时先读成独立的 `Blob`/`File` 再写入 IndexedDB `album-files`，Android Chrome / Cốc Cốc 几分钟后收回原 File 句柄也不会破坏排队中的任务。
- **运行模式：顺序 vs 相册。** `batchMode` 新增 **顺序**（窗口 = 1，1.0.6 前的稳定行为）与 **相册**（窗口）。相册默认窗口从 16 降到 **2**（6 GB 显存安全），仍可选 1 / 2 / 4 / 8 / 16。面板内说明随 顺序/滑动/分波 实时更新，并说明滑动与分波仅在窗口 > 1 时生效。
- **清除全部原图。** 原图标题旁的 **全部清除** 按钮清空 `tab.images`、`tab.states`、`tab.temps`、该标签的 `album-files` 记录并重置文件选择框。
- **暗光、肤色与服装锁定。** 规划前测量平均亮度与粗略肤色 CIELAB。暗调/low-key 场景强制保留暗光（禁止提亮或变成白天），锁定原始肤色（禁止偏粉/黄/棕），并保留丝袜及所有未被要求修改的服装配饰。`_compose_prompt` 与 `VLM_SYSTEM` 收紧，场景、体型与配饰不得越界。
- **描线 / 结构边缘锁定（`lineGuide`）。** 开关让 VLM 先描述解剖比例与轮廓，并把源图的真实 `Canny` 边缘图作为附加结构参考图送入 Qwen 编码器；锁定解剖与服装轮廓且 **不** 触碰仍损坏的 `QwenImageDiffsynthControlnet`（仍 `controlnet_ready: false`）。
- **遮罩接缝修复。** 羽化模糊随图像在 12–20 px 间缩放（新增 **遮罩羽化** 滑块可到 40 px），VLM 分析遮罩边界像素，`refineResult()` 增加 **边界环 CIELAB 协调**：在遮罩外侧约 20 px 采样并在原图上把内部区域的 L*、a*、b* 拉回，使皮肤/背景无缝衔接。
- **提示词与知识模块库（`knowledge.py`）。** 存储于 `data/knowledge-library.json`，参考图在 `data/library-refs/`，内置 6 类（人物与肖像、医学解剖、暗光与原始肤色、服装/丝袜、2D/动漫、3D/PBR）。每个模块含 `id`、`name`、`category`、`variables`、`visual_spec`、`positive_rules`、`negative_rules`、`reference_images`。**组** 可一键应用多个模块；可新建/编辑/复制/删除模块与组；**AI 选模块** 让 VLM 读取图像+提示词后选择。
- **可选的网络参考采集。** 默认关闭（`LCIM_WEB_SEARCH=0`），与修图流程 100% 分离。在独立对话框中，用户允许联网后：`POST /mobile/library/web-search` 下载 4–12 张样图（DuckDuckGo / Wikimedia Commons，校验 MIME 与大小，封锁内网/SSRF 主机），用户勾选喜欢的或让 VLM 选择，再由 `POST /mobile/library/distill` 提炼为完整模块（visual_spec + 正/负规则 + 保存样图）供编辑、命名和分组。
- **UI/UX 修复。** 隐藏进度时，运行按钮与 停止 / 跳过 / 全部停止 一并隐藏，仅留 **显示进度**。全部停止按钮只显示文字，**无图标**。**查看 VLM 推理** 在客户端为空时自动从 `/mobile/vlm-trace` 重新拉取；在直接模式或三角色关闭时说明原因并提供 **立即分析 VLM**。`downloadAllResults` 增加 **全部下载到相册（不打包 ZIP）**：带鉴权头逐张拉取并每隔 400 ms 触发 `<a download>`，并支持 `navigator.share({ files })`。结果框新增 `+ − ⤢` **缩放**、双指缩放/拖动与双击复位，同步作用于 前/后/分割；**分割** 开关收为 前/后 栏上的小按钮（默认关闭）。自动调参的 trace 现已保存以便在推理面板查看。
- **存储清理与永久删除。** **设置 → 数据** 新增 **存储清理与永久删除** 面板：读取 `GET /mobile/storage/stats` 并列出每项的文件数与真实大小 — 临时输入（`input/` + `temp/`）、已渲染输出（`output/Qwen_Image_2.1/` + `output/lcim-*`）、运行日志 + VLM 推理、错误报告 + `audit.log`、下载的参考图/自定义模块、系统缓存 — 以及四个浏览器存储（相册 `album-files`、遮罩草稿、应用背景/缓存、标签与自定义）。每项都有独立的 **永久删除** 按钮；**清除全部数据（至今为止）** 经两步确认后清除 6 个磁盘目标与 4 个浏览器存储，保留 AI 模型、ComfyUI 核心与 `auth-config.json`/`auth-token.txt`。新增 `POST /mobile/storage/purge` 在 GPU 繁忙时返回 **409**，且每个磁盘路径都经 `Path.resolve()` 校验必须位于 `REPO_ROOT`/`COMFY_ROOT` 内（阻断路径穿越）。启动清扫会删除超过 6 小时的编辑器临时文件并清空 `temp/`；日志与审计仍按大小轮转。

**技术审计与限制**

- ControlNet Canny 仍锁定（`controlnet_ready: false`）；`lineGuide` 用 `Canny` 节点作参考图，绝不使用 `QwenImageDiffsynthControlnet`。
- 网络搜索需 `LCIM_WEB_SEARCH=1` 才启用；只访问白名单主机并封锁私网/回环/链路本地地址。
- `cleanup_temp` 绝不删除排队中的图片：按任务上传，只删除已完成/被点名的临时文件。

---

## v1.0.6 — 2026-12-09

### English

**The Album Engine: one tab holds a whole album, a sliding or wave window of separate edits, one-tap Skip and two-tap Hard stop, a two-lane pacer and a server-side ZIP.**

- **Album Engine.** In Separate edits mode one tab now holds an album of any number of images. The original `File`s live in IndexedDB (`album-files`, key `tab.id:index`) so a reload keeps them, while `save()` strips every thumbnail and bitmap so a 400-image album cannot fill `sessionStorage`. Above 400 images the reload snapshot is flagged rather than stored.
- **Sliding and Wave.** `batchWindow` defaults to 16 and `batchStrategy` to `sliding` (keep the window full; each finished image starts the next). `wave` runs a block, drains it, then starts the next block. Both are selectable on `#album-panel` and in **Settings → Create**; the window offers 4 / 8 / 16.
- **Lazy 128 px thumbnails and a paginated grid.** Thumbnails are built with `createImageBitmap`, at most three at a time, closed immediately and cached in a RAM `Map`. The album grid pages 60 images at a time and shows seven states: `waiting | queued | drawing | done | skipped | stopped | error`. Tapping a cell opens the Before/After viewer.
- **Per-job uploads.** The dispatcher uploads each image right before its own graph instead of uploading the whole album up front, so the server never holds hundreds of temp files at once.
- **Two-lane pacer.** `security.py` rate-limits uploads at 30/min and heavy GPU routes at 12/min. The client paces `upload` at ≥2400 ms and `heavy` (`/prompt`, VLM, ZIP) at ≥5600 ms, on automatically when the editor is opened from another device (`authState.local === false`) and off on loopback. The `#set-batch-pace` switch forces it on or off.
- **Skip this image (`#skip-run`).** One tap cancels that image's upload/VLM or interrupts exactly its GPU job via `POST /mobile/batch-control {action:"skip"}`; the cell becomes `skipped` and the next image starts.
- **Hard stop (`#hard-stop`).** Two taps within two seconds set `globalHardStop`, abort every `fetch`, close the dispatcher, wipe the queue, interrupt the GPU, close the VLM socket (Ollama `keep_alive: 0`) and clean temp files via `POST /mobile/batch-control {action:"hard_stop"}`. Unfinished images become `stopped`; finished images are kept.
- **Batch ZIP.** `POST /mobile/batch-album` registers an album (bounded registry, 30-minute TTL) and `GET /mobile/batch-zip?album=<token>` streams a `.zip` in 256 KB chunks, deleting the temp file in `finally`. Albums with 20 results or fewer still zip in the browser.
- **Security and temp hygiene.** `/mobile/batch-zip` is a heavy route and accepts `?token=`, so a phone can download straight through `<a href>`. `prepared-*` and `mask-*` files are deleted after each image; `editor-*` is kept until the album ends so `/mobile/vlm-review` can still read the original.
- **Approval Gate warning.** An album of more than five images with Approval Gate on now warns you to switch to Direct (`D`) or turn off per-image approval so the batch does not stall.

**Technical audit and limits**

- ControlNet Canny stays locked (`controlnet_ready: false`); the album path uses the same graph as a single edit.
- The album keeps Files in IndexedDB; a browser in private mode or a full quota falls back to running without reload restore.
- `wave` only starts a new block once the previous block has fully drained.

### Tiếng Việt

**Album Engine: một tab giữ cả album, cửa sổ Cuốn chiếu hoặc Từng đợt của các lượt chỉnh sửa riêng, bỏ qua một chạm và dừng tất cả hai chạm, pacer 2 làn và ZIP phía máy chủ.**

- **Album Engine.** Ở chế độ Xử lý theo lượt, một tab giữ album bao nhiêu ảnh cũng được. `File` gốc nằm trong IndexedDB (`album-files`, khóa `tab.id:index`) nên reload không mất, còn `save()` bỏ mọi thumbnail và bitmap nên album 400 ảnh không làm phình `sessionStorage`. Trên 400 ảnh, bản lưu reload được cảnh báo thay vì lưu.
- **Cuốn chiếu và Từng đợt.** `batchWindow` mặc định 16 và `batchStrategy` mặc định `sliding` (giữ đầy cửa sổ; ảnh xong thì nạp ảnh kế). `wave` chạy một khối, xong cả khối mới sang khối kế. Chọn được trên `#album-panel` và trong **Cài đặt → Tạo ảnh**; cửa sổ có 4 / 8 / 16.
- **Thumbnail 128 px lười và lưới phân trang.** Thumbnail tạo bằng `createImageBitmap`, tối đa ba luồng một lúc, đóng ngay và cache trong `Map` RAM. Lưới album phân trang 60 ảnh, hiện bảy trạng thái: `waiting | queued | drawing | done | skipped | stopped | error`. Chạm ô để mở viewer Trước/Sau.
- **Upload theo từng job.** Dispatcher tải từng ảnh ngay trước graph của nó thay vì tải cả album lúc đầu, nên máy chủ không giữ hàng trăm file tạm cùng lúc.
- **Pacer 2 làn.** `security.py` giới hạn upload 30/phút và route GPU nặng 12/phút. Client đặt nhịp `upload` ≥2400 ms và `heavy` (`/prompt`, VLM, ZIP) ≥5600 ms, tự bật khi mở từ thiết bị khác (`authState.local === false`) và tắt trên loopback. Công tắc `#set-batch-pace` ép bật hoặc tắt.
- **Bỏ qua ảnh này (`#skip-run`).** Một chạm hủy upload/VLM của ảnh đó hoặc ngắt đúng job GPU của nó qua `POST /mobile/batch-control {action:"skip"}`; ô chuyển `skipped` và ảnh kế tiếp chạy.
- **Dừng tất cả (`#hard-stop`).** Hai chạm trong hai giây bật `globalHardStop`, hủy mọi `fetch`, đóng băng dispatcher, dọn queue, ngắt GPU, đóng socket VLM (Ollama `keep_alive: 0`) và dọn file tạm qua `POST /mobile/batch-control {action:"hard_stop"}`. Ảnh chưa xong chuyển `stopped`; ảnh đã xong được giữ.
- **ZIP theo lô.** `POST /mobile/batch-album` đăng ký album (registry có giới hạn, TTL 30 phút) và `GET /mobile/batch-zip?album=<token>` stream `.zip` theo khối 256 KB, xóa file tạm trong `finally`. Album từ 20 kết quả trở xuống vẫn gói trong trình duyệt.
- **Bảo mật và dọn file tạm.** `/mobile/batch-zip` là route nặng và nhận `?token=`, nên điện thoại tải trực tiếp qua `<a href>`. File `prepared-*` và `mask-*` xóa sau mỗi ảnh; `editor-*` giữ đến khi lô kết thúc để `/mobile/vlm-review` vẫn đọc được ảnh gốc.
- **Cảnh báo Approval Gate.** Album trên năm ảnh mà Approval Gate đang bật sẽ nhắc chuyển sang Trực tiếp (`D`) hoặc tắt duyệt từng ảnh để lô không bị kẹt.

**Audit kỹ thuật và giới hạn**

- ControlNet Canny vẫn khóa (`controlnet_ready: false`); nhánh album dùng đúng graph như một lượt đơn.
- Album giữ File trong IndexedDB; trình duyệt chế độ riêng tư hoặc hết quota sẽ chạy mà không khôi phục được sau reload.
- `wave` chỉ bắt đầu khối mới khi khối trước đã xong hoàn toàn.

### 中文

**相册引擎：一个标签页容纳整本相册、逐张编辑的滑动窗口或分波、一次点击跳过与两次点击全部停止、双层限速器与服务器端 ZIP。**

- **相册引擎。** 在逐张处理模式下，一个标签页可容纳任意数量的图片。原始 `File` 保存在 IndexedDB（`album-files`，键 `tab.id:index`）中，刷新不丢失；`save()` 去除所有缩略图与位图，400 张相册也不会撑爆 `sessionStorage`。超过 400 张时只标记刷新快照而不存储。
- **滑动窗口与分波。** `batchWindow` 默认 16，`batchStrategy` 默认 `sliding`（保持窗口满载；每张完成后启动下一张）。`wave` 先跑完一组再启动下一组。两者可在 `#album-panel` 和**设置 → 创建**中选择；窗口可选 4 / 8 / 16。
- **惰性 128 px 缩略图与分页网格。** 缩略图用 `createImageBitmap` 生成，最多三路并发，立即关闭并缓存于 RAM `Map`。相册网格每页 60 张，显示七种状态：`waiting | queued | drawing | done | skipped | stopped | error`。点按格子打开前/后查看器。
- **逐任务上传。** 调度器在每个任务的图之前才上传该图，而不是一次性上传整本相册，因此服务器不会同时持有数百个临时文件。
- **双层限速器。** `security.py` 限制上传每分钟 30 次、重型 GPU 路由每分钟 12 次。客户端把 `upload` 设为 ≥2400 ms、`heavy`（`/prompt`、VLM、ZIP）设为 ≥5600 ms，从其他设备打开时（`authState.local === false`）自动开启，回环关闭。`#set-batch-pace` 开关可强制开或关。
- **跳过此图（`#skip-run`）。** 一次点击取消该图的上传/VLM，或经 `POST /mobile/batch-control {action:"skip"}` 只中断它的 GPU 任务；格子变为 `skipped`，下一张开始。
- **全部停止（`#hard-stop`）。** 两秒内点两次会设置 `globalHardStop`，中止所有 `fetch`，冻结调度器，清空队列，中断 GPU，关闭 VLM 套接字（Ollama `keep_alive: 0`），并经 `POST /mobile/batch-control {action:"hard_stop"}` 清理临时文件。未完成的图片变为 `stopped`；已完成的保留。
- **按批 ZIP。** `POST /mobile/batch-album` 注册相册（有界注册表，30 分钟 TTL），`GET /mobile/batch-zip?album=<token>` 以 256 KB 分块流式输出 `.zip`，在 `finally` 中删除临时文件。20 个结果及以下仍在浏览器内打包。
- **安全与临时清理。** `/mobile/batch-zip` 是重型路由并接受 `?token=`，手机可通过 `<a href>` 直接下载。`prepared-*` 与 `mask-*` 每张后删除；`editor-*` 保留至整批结束，以便 `/mobile/vlm-review` 仍能读取原图。
- **审批门警告。** 超过五张且审批门开启的相册会提示切换到直接（`D`）或关闭逐张审批，以免批次卡住。

**技术审计与限制**

- ControlNet Canny 仍锁定（`controlnet_ready: false`）；相册路径使用与单张编辑相同的图。
- 相册把文件存入 IndexedDB；隐私模式或配额不足时会运行但刷新后无法恢复。
- `wave` 只在上一组完全结束后才启动新组。

---

## v1.0.5 — 2026-12-07

### English

**Opt-in Token Lock and Password Lock, parallel multi-password unlock, offline recovery, image-to-image focus, a hardware-aware installer and real benchmarks.**

- **Two opt-in locks, off by default.** Token Lock and Password Lock are independent and live in `data/auth-config.json`. With both off the editor opens directly and the header chip stays hidden; turn either on in **Settings → Data → Security**. Any enabled token or password opens the editor.
- **Password Lock.** Add any number of passwords of any length (1 character or more); each is stored only as a salted PBKDF2-SHA256 hash (200,000 iterations). Several passwords unlock in parallel, and the short session lives in `sessionStorage`, so a reload keeps it while closing the tab clears it. `LCIM_SESSION_TTL` tunes the lifetime.
- **Token Lock.** Turning it on first shows the token, its file, the protected routes and a copyable `#token=` link; turning it off passes through the security risk warning.
- **Offline recovery.** `Reset-Auth.bat` deletes `auth-config.json` in the runtime and source folders; the mtime check returns both locks to off immediately, with no ComfyUI restart. A recovery card lists token state and password names, never the passwords.
- **Compatibility fix.** `mobile_security_token_info` now returns 403 only for unauthenticated clients, so a user who enabled Password Lock first can still view and enable Token Lock afterwards.
- **Access token for remote access.** The guard (`security.py`) protects `/mobile/*` and the ComfyUI routes the editor uses (`/prompt`, `/history`, `/queue`, `/upload/*`, `/view`, `/interrupt`, `/ws`). Loopback is exempt by default (`LCIM_AUTH_ALLOW_LOCALHOST=0` to require it). The token comes from `LCIM_AUTH_TOKEN` or `data/auth-token.txt` and is printed once on startup. Remote clients use `Authorization: Bearer`, `X-LCIM-Token` or `?token=`, and the browser opens `.../mobile#token=<token>` once. Per-client rate limits (12/30/240 per minute), a 5-minute brute-force lock, `Origin`/`Host` checks, payload limits and `data/audit.log` are included.
- **Hardware-aware Windows installer.** `Setup-Echapic-Art.bat` runs `Install-Echapic-Art.ps1`, which detects GPU/VRAM/RAM and writes `editor-config.json`. If the runtime already has `data/auth-token.txt`, the installer reuses that token so the config matches the running server. Windows is the tested path; the macOS/Linux `launcher.py`/`install.sh` are syntax-checked only.
- **Image-to-Image is the core service.** README, the landing page, `PRODUCT.md`, `FEATURES.md` and the custom-node README now present local, private image-to-image editing (mask inpaint, outpainting, CIELAB colour match) as the main service. SAM 3.1, BiRefNet, Text-to-Image (`T`) and the VLM are supporting tools.
- **Measured benchmarks on RTX 3050 6 GB.** Image-to-image 512 px 78.5/112.2/150.9 s and 768 px 96.6/133.8/223.6 s (fast/balanced/max), mask inpaint 768 px 148.8 s, SAM 9.0 s, BiRefNet 4.6 s, with Before/After images. 1024 px max and the 8–12 GB / 16+ GB columns are marked as estimates.
- **ComfyUI compatibility check.** `test-comfy-compat.py` (26 pass / 1 warn / 0 fail) and `scripts/verify-workflow.ps1` confirm `QwenImageDiffsynthControlnet` is still `KNOWN_BROKEN` on ComfyUI 0.45.0.

**Technical audit and limits**

- ControlNet Canny stays locked (`controlnet_ready: false`); the app keeps the `VAEEncode` + low denoise + prompt fallback.
- No PuLID/InstantID for Qwen Image 2.1; identity stays prompt/reference based.
- The locks guard the HTTP API, not the tailnet; ComfyUI core still has no login and uncovered routes remain unauthenticated.
- CI workflow still skipped (the GitHub token lacks the `workflow` scope).

### Tiếng Việt

**Khóa Token và Khóa Password tuỳ chọn, mở khóa song song bằng nhiều password, khôi phục ngoại tuyến, trọng tâm image-to-image, bộ cài dò phần cứng và benchmark thực tế.**

- **Hai khóa tuỳ chọn, mặc định tắt.** Khóa Token và Khóa Password độc lập trong `data/auth-config.json`. Khi cả hai tắt, editor mở thẳng và chip header ẩn; bật một trong hai trong **Cài đặt → Dữ liệu → Bảo mật**. Trúng token hoặc password đang bật là vào.
- **Khóa Password.** Thêm bao nhiêu password cũng được, độ dài từ 1 ký tự; chỉ lưu hash PBKDF2-SHA256 + salt (200.000 vòng). Nhiều password mở khóa song song; phiên ngắn nằm trong `sessionStorage`, reload giữ còn đóng tab xóa. `LCIM_SESSION_TTL` chỉnh thời hạn.
- **Khóa Token.** Khi bật, hộp thoại hiện token, tệp lưu, route được bảo vệ và link `#token=`; khi tắt phải qua modal cảnh báo rủi ro.
- **Khôi phục ngoại tuyến.** `Reset-Auth.bat` xóa `auth-config.json` ở runtime và source; kiểm tra mtime đưa cả hai khóa về tắt ngay, không cần restart ComfyUI. Thẻ khôi phục liệt kê trạng thái token và tên password, không in password.
- **Sửa tương thích.** `mobile_security_token_info` chỉ trả 403 cho client chưa xác thực, nên người đã bật Khóa Password trước vẫn xem/bật được Khóa Token sau đó.
- **Token truy cập khi truy cập từ xa.** Lớp bảo vệ (`security.py`) che `/mobile/*` và các route ComfyUI mà editor dùng (`/prompt`, `/history`, `/queue`, `/upload/*`, `/view`, `/interrupt`, `/ws`). Loopback được miễn mặc định (`LCIM_AUTH_ALLOW_LOCALHOST=0` để bắt buộc). Token lấy từ `LCIM_AUTH_TOKEN` hoặc `data/auth-token.txt`, in một lần lúc khởi động. Client từ xa dùng `Authorization: Bearer`, `X-LCIM-Token` hoặc `?token=`; trình duyệt mở `.../mobile#token=<token>` một lần. Có rate-limit theo client (12/30/240 mỗi phút), khoá chống dò 5 phút, kiểm tra `Origin`/`Host`, giới hạn payload và `data/audit.log`.
- **Bộ cài Windows dò phần cứng.** `Setup-Echapic-Art.bat` chạy `Install-Echapic-Art.ps1`, dò GPU/VRAM/RAM và ghi `editor-config.json`. Nếu runtime đã có `data/auth-token.txt`, bộ cài tái sử dụng token đó để cấu hình khớp server đang chạy. Windows là đường đã kiểm chứng; `launcher.py`/`install.sh` cho macOS/Linux mới kiểm tra cú pháp.
- **Image-to-Image là dịch vụ cốt lõi.** README, trang giới thiệu, `PRODUCT.md`, `FEATURES.md` và README custom node nay đặt chỉnh sửa image-to-image cục bộ, riêng tư (mask inpaint, outpaint, khớp màu CIELAB) làm dịch vụ chính. SAM 3.1, BiRefNet, Tạo ảnh từ văn bản (`T`) và VLM là công cụ hỗ trợ.
- **Benchmark thực tế trên RTX 3050 6 GB.** Image-to-image 512 px 78,5/112,2/150,9 s và 768 px 96,6/133,8/223,6 s (fast/balanced/max), mask inpaint 768 px 148,8 s, SAM 9,0 s, BiRefNet 4,6 s, kèm ảnh Trước/Sau. 1024 px max và cột 8–12 GB / 16+ GB ghi rõ là ước tính.
- **Kiểm tra tương thích ComfyUI.** `test-comfy-compat.py` (26 pass / 1 warn / 0 fail) và `scripts/verify-workflow.ps1` xác nhận `QwenImageDiffsynthControlnet` vẫn `KNOWN_BROKEN` trên ComfyUI 0.45.0.

**Audit kỹ thuật và giới hạn**

- ControlNet Canny vẫn khóa (`controlnet_ready: false`); app giữ fallback `VAEEncode` + denoise thấp + prompt.
- Không có PuLID/InstantID cho Qwen Image 2.1; giữ chủ thể bằng prompt/ảnh tham chiếu.
- Khóa bảo vệ HTTP API, không bảo vệ tailnet; ComfyUI lõi vẫn không có đăng nhập và route ngoài phạm vi chưa xác thực.
- Vẫn bỏ qua CI (token GitHub thiếu scope `workflow`).

### 中文

**可选令牌锁与密码锁、多密码并行解锁、离线恢复、图像到图像重心、硬件感知安装器与实测基准。**

- **两个可选锁，默认关闭。** 令牌锁与密码锁相互独立，保存在 `data/auth-config.json`。两者关闭时编辑器直接打开且顶部芯片隐藏；在**设置 → 数据 → 安全**中开启任一锁。任一已启用的令牌或密码均可进入。
- **密码锁。** 可添加任意数量、任意长度（至少 1 字符）的密码，仅以加盐 PBKDF2-SHA256 哈希（200,000 次迭代）保存。多个密码并行解锁；短会话保存在 `sessionStorage`，刷新保留、关闭标签页清除。可用 `LCIM_SESSION_TTL` 调整时长。
- **令牌锁。** 开启时先显示令牌、保存文件、受保护路由与可复制的 `#token=` 链接；关闭时需通过安全风险警告。
- **离线恢复。** `Reset-Auth.bat` 删除运行时与源码中的 `auth-config.json`；mtime 检查让两个锁立即恢复关闭，无需重启 ComfyUI。恢复卡列出令牌状态与密码名称，从不打印密码。
- **兼容修复。** `mobile_security_token_info` 仅对未认证客户端返回 403，因此先开启密码锁的用户之后仍可查看并开启令牌锁。
- **远程访问令牌。** 防护（`security.py`）保护 `/mobile/*` 及编辑器使用的 ComfyUI 路由（`/prompt`、`/history`、`/queue`、`/upload/*`、`/view`、`/interrupt`、`/ws`）。回环默认免令牌（`LCIM_AUTH_ALLOW_LOCALHOST=0` 可强制）。令牌来自 `LCIM_AUTH_TOKEN` 或 `data/auth-token.txt`，启动时打印一次。远程客户端使用 `Authorization: Bearer`、`X-LCIM-Token` 或 `?token=`；浏览器打开一次 `.../mobile#token=<token>`。包含按客户端限流（12/30/240 每分钟）、5 分钟防爆破锁定、`Origin`/`Host` 校验、载荷限制与 `data/audit.log`。
- **硬件感知 Windows 安装器。** `Setup-Echapic-Art.bat` 运行 `Install-Echapic-Art.ps1`，检测 GPU/显存/内存并写入 `editor-config.json`。若运行时已有 `data/auth-token.txt`，安装器复用它使配置与服务器一致。Windows 为实测路径；macOS/Linux 的 `launcher.py`/`install.sh` 仅做语法检查。
- **图像到图像是核心服务。** README、落地页、`PRODUCT.md`、`FEATURES.md` 与自定义节点 README 现以本机私密图像到图像（遮罩重绘、扩图、CIELAB 配色）为主服务。SAM 3.1、BiRefNet、文字生成（`T`）与 VLM 为辅助工具。
- **RTX 3050 6 GB 实测基准。** 图像到图像 512 px 78.5/112.2/150.9 s、768 px 96.6/133.8/223.6 s（fast/balanced/max），遮罩局部重绘 768 px 148.8 s，SAM 9.0 s，BiRefNet 4.6 s，附前后对比图。1024 px max 与 8–12 GB / 16+ GB 列标注为估计值。
- **ComfyUI 兼容检查。** `test-comfy-compat.py`（26 pass / 1 warn / 0 fail）与 `scripts/verify-workflow.ps1` 确认 `QwenImageDiffsynthControlnet` 在 ComfyUI 0.45.0 仍为 `KNOWN_BROKEN`。

**技术审计与限制**

- ControlNet Canny 仍锁定（`controlnet_ready: false`）；应用保留 `VAEEncode` + 低 denoise + 提示词回退。
- Qwen Image 2.1 没有 PuLID/InstantID；用提示词/参考图保持一致性。
- 锁保护 HTTP API，不保护 tailnet；ComfyUI 核心仍没有登录，未覆盖路由仍未认证。
- 仍跳过 CI（GitHub token 缺少 `workflow` scope）。

---

## v1.0.3 — 2026-12-06

### English

**Real local tools, four editing modes, privacy and a safer remote story.**

- **SAM 3.1 tap-to-mask** — new `POST /mobile/sam-mask`; tap one point and receive a real segmentation mask. Verified on GPU in 3.6 s. Flood-fill remains the fallback when the model is missing.
- **BiRefNet background cutout** — new `POST /mobile/background-cutout`; local background removal in 3.0 s, then the background is painted as the editable mask.
- **Text-to-image** — `LcimEmptyQwenLatent` draws a first draft with the installed Qwen model (512 px in 69.7 s). It is now the **fourth editing mode** (`T`), not a separate button; after the draft the app switches to Manual.
- **Mask drafts in IndexedDB** — the painted region survives reload, a closed tab or a crash, keyed by tab + image fingerprint. Can be disabled and deleted.
- **VRAM handshake** — before a render the backend asks Ollama to release VRAM with `keep_alive: 0`; Settings → Data shows the current state.
- **Split Before/After** — a draggable line compares one region of the source and result.
- **Colour fidelity** — original pixels outside the mask + CIELAB Reinhard match on a/b + optional chroma/luminosity blend.
- **Prompt recipes** — high-scoring journal runs can be applied in one tap.
- **Privacy controls** — no prompt logging, delete uploaded inputs after a run, offline mode, network audit, purge all local history and temp data.
- **Hardware tiers** — VRAM is read from `/system_stats` and applied once; Auto/Manual in Settings.
- **Chinese UI** — `zh.js` with English fallback; new documentation order is English → Vietnamese → Chinese.
- **App background** — upload an image or GIF, then adjust opacity, blur, readability overlay, fit, X/Y offset, zoom/crop, position and scroll; reset keeps the file. Stored in IndexedDB, never uploaded.
- **Docs and app default to English** — the repo, PWA and new screenshots use English first.
- **Tailscale safety guide** — Serve only, never `tailscale funnel`, no port forwarding; keep device approval/ACLs on and run Remote-Access-Off.bat when done; ComfyUI has no login, so remote access is documented as an RCE risk.
- **Scripts** — `scripts/fetch-models.ps1`, `launcher.py`, `install.sh` (macOS/Linux helpers are written but not verified on those systems).

**Technical audit and limits**

- **ControlNet Canny is locked (`controlnet_ready: false`).** The 2.16 GB model is installed, but ComfyUI 0.45.0 fails inside `QwenImageDiffsynthControlnet`: `Wan21().process_in` uses 5D mean/std `[1,16,1,1,1]` on a 4D latent `[1,16,30,40]`, broadcasts to `[16,16,30,40]` and raises `RuntimeError: expanded size ... 1 vs 16`. The app falls back to `VAEEncode` + low denoise + prompt. Re-enable after an upstream fix.
- **PuLID / InstantID are not supported on Qwen Image 2.1.** No compatible nodes in ComfyUI 0.45.0; InstantID targets SDXL/InsightFace + `onnxruntime`; PhotoMaker needs a missing, incompatible model. Identity uses reference images, prompts and the identity lock.
- **CI workflow skipped:** the GitHub token has `repo`, `gist`, `read:org` but not `workflow`, so `.github/workflows/verify.yml` was not added.

### Tiếng Việt

**Công cụ cục bộ thật, bốn chế độ chỉnh sửa, quyền riêng tư và truy cập từ xa an toàn hơn.**

- **SAM 3.1 tap-to-mask** — route `POST /mobile/sam-mask`; chạm một điểm, nhận mask segmentation thật (3,6 s trên GPU). Flood-fill vẫn là fallback khi thiếu model.
- **BiRefNet tách nền** — `POST /mobile/background-cutout` (3,0 s); vùng nền được tô làm mask để thay thế.
- **Tạo ảnh từ văn bản** — `LcimEmptyQwenLatent` vẽ bản nháp bằng Qwen đã cài (512 px trong 69,7 s). Nay là **chế độ thứ 4** (`T`), không còn nút riêng; sau khi tạo, app chuyển sang Thủ công.
- **Nháp mask trong IndexedDB** — vùng tô sống qua reload/đóng tab/crash, theo tab + fingerprint ảnh; tắt và xóa được.
- **VRAM handshake** — trước khi vẽ, backend gọi Ollama `keep_alive: 0`; Cài đặt → Dữ liệu hiện trạng thái.
- **Chia đôi Trước/Sau** — thanh kéo so sánh một vùng.
- **Giữ màu gốc** — ghép pixel ngoài mask + CIELAB Reinhard kênh a/b + hòa trộn chroma/luminosity.
- **Kho công thức prompt** — áp dụng lượt chạy điểm cao trong nhật ký bằng một chạm.
- **Quyền riêng tư** — không ghi prompt, tự xóa ảnh đầu vào, chế độ ngoại tuyến, kiểm tra mạng, xóa toàn bộ lịch sử/dữ liệu tạm.
- **Phân tầng phần cứng** — đọc VRAM từ `/system_stats`, áp một lần; Auto/Manual trong Cài đặt.
- **Giao diện tiếng Trung** — `zh.js`, fallback tiếng Anh; thứ tự tài liệu mới: English → Tiếng Việt → 中文.
- **Hình nền ứng dụng** — tải ảnh/GIF, chỉnh độ mờ, làm mờ, lớp phủ, cách khớp, vị trí, cuộn; lưu IndexedDB, không upload.
- **Mặc định tiếng Anh** — repo, PWA và ảnh giao diện mới dùng tiếng Anh trước.
- **An toàn Tailscale** — chỉ dùng **Tailscale Serve**, không chạy `tailscale funnel`, không chia sẻ link hoặc tailnet cho thiết bị lạ; bật phê duyệt thiết bị/ACL; chạy `Remote-Access-Off.bat` khi xong. ComfyUI không có đăng nhập nên truy cập từ xa được ghi nhận là nguy cơ RCE.
- **Script** — `scripts/fetch-models.ps1`, `launcher.py`, `install.sh` (bản macOS/Linux đã viết nhưng chưa kiểm chứng).

**Audit kỹ thuật và giới hạn**

- **ControlNet Canny tạm khóa (`controlnet_ready: false`).** Model 2,16 GB đã có, nhưng ComfyUI 0.45.0 lỗi trong `QwenImageDiffsynthControlnet`: `Wan21().process_in` dùng mean/std 5D `[1,16,1,1,1]` cho latent 4D `[1,16,30,40]`, broadcast `[16,16,30,40]` → `RuntimeError: expanded size ... 1 vs 16`. App tự dùng `VAEEncode` + denoise thấp + prompt; bật lại sau khi upstream sửa.
- **PuLID / InstantID chưa hỗ trợ Qwen Image 2.1.** Không có node tương thích trong ComfyUI 0.45.0; InstantID gắn SDXL/InsightFace + `onnxruntime`; PhotoMaker thiếu model và không hợp kiến trúc. Giữ chủ thể bằng ảnh tham chiếu, prompt và khóa chủ thể.
- **Bỏ qua CI:** token GitHub có `repo`, `gist`, `read:org` nhưng không có `workflow`, nên không thêm `.github/workflows/verify.yml`.

### 中文

**真正的本地工具、四种编辑模式、隐私与更安全的远程访问。**

- **SAM 3.1 点选遮罩** — 新增 `POST /mobile/sam-mask`；点一下即可获得真实分割遮罩（GPU 3.6 秒）。缺少模型时回退到 flood-fill。
- **BiRefNet 抠图** — 新增 `POST /mobile/background-cutout`（3.0 秒），背景区域作为可编辑遮罩。
- **文字生成图片** — `LcimEmptyQwenLatent` 用已安装的 Qwen 生成初稿（512 px 69.7 秒），现为**第 4 种模式**（`T`），不再是单独按钮；生成后切到手动模式。
- **IndexedDB 遮罩草稿** — 按标签 + 图片指纹保存，刷新/关闭/崩溃后不丢失；可关闭和删除。
- **VRAM 握手** — 渲染前让 Ollama 以 `keep_alive: 0` 释放显存；设置 → 数据可见状态。
- **前后分割对比** — 拖动分隔线比较局部。
- **颜色保真** — 遮罩外原始像素 + CIELAB Reinhard a/b 匹配 + 可选色度/亮度混合。
- **提示词配方** — 一键应用日志中的高分运行。
- **隐私控制** — 不记录提示词、运行后删除上传输入、离线模式、网络审计、清除全部本地历史与临时数据。
- **硬件分层** — 从 `/system_stats` 读取显存并应用一次；设置中可自动/手动。
- **中文界面** — `zh.js`，缺失时回退英语；文档顺序改为 English → Tiếng Việt → 中文。
- **应用背景** — 上传图片/GIF，可调透明度、模糊、可读性遮罩、适配、位置、滚动；存入 IndexedDB，从不上传。
- **默认英语** — 仓库、PWA 与新的界面截图优先英语。
- **Tailscale 安全** — 只用 **Tailscale Serve**，不要运行 `tailscale funnel`，不要把链接或 tailnet 分享给不可信设备；保持设备审批/ACL 开启，完成后运行 `Remote-Access-Off.bat`。ComfyUI 没有登录，因此远程访问视为 RCE 风险。
- **脚本** — `scripts/fetch-models.ps1`、`launcher.py`、`install.sh`（macOS/Linux 辅助脚本已编写但未实测）。

**技术审计与限制**

- **ControlNet Canny 暂时锁定（`controlnet_ready: false`）。** 2.16 GB 模型已安装，但 ComfyUI 0.45.0 在 `QwenImageDiffsynthControlnet` 中报错：`Wan21().process_in` 用 5D mean/std `[1,16,1,1,1]` 处理 4D latent `[1,16,30,40]`，广播为 `[16,16,30,40]`，触发 `RuntimeError: expanded size ... 1 vs 16`。应用回退到 `VAEEncode` + 低 denoise + 提示词；上游修复后再开启。
- **PuLID / InstantID 不支持 Qwen Image 2.1。** ComfyUI 0.45.0 无兼容节点；InstantID 依赖 SDXL/InsightFace + `onnxruntime`；PhotoMaker 缺模型且架构不兼容。用参考图、提示词与主体锁定保持一致性。
- **跳过 CI：** GitHub token 只有 `repo`、`gist`、`read:org`，没有 `workflow`，因此未添加 `.github/workflows/verify.yml`。

---

## v1.0.2 — 2026-12-06

### English

- **Download all images (ZIP)** for two or more results, built offline in the browser.
- **Full-screen source preview** from a thumbnail.
- **Five-job queue limit** for separate edits; later jobs wait.
- **Single-scroll VLM reasoning** — the original request starts collapsed.
- **Language-correct review** and visible Shrink/Expand feedback.
- **Clear-paint icon** (trash + pencil) and a fifth public release of polish.

### Tiếng Việt

- **Tải tất cả ảnh (ZIP)** khi có từ hai kết quả, tạo offline trong trình duyệt.
- **Xem ảnh gốc toàn màn hình** từ ảnh thu nhỏ.
- **Giới hạn 5 job** cho Xử lý theo lượt; job sau chờ.
- **Suy luận VLM một vùng cuộn** — yêu cầu gốc thu gọn.
- **Đánh giá đúng ngôn ngữ** và phản hồi Co/Giãn rõ ràng.
- **Icon xóa nét tô** (thùng rác + bút) và nhiều chỉnh chu.

### 中文

- 两个以上结果时可**下载全部图片（ZIP）**，浏览器离线打包。
- 缩略图可**全屏查看原图**。
- 逐张处理**最多 5 个任务**排队。
- **单区域滚动的 VLM 推理**，原始请求默认折叠。
- **按界面语言评估**，收缩/扩张有可见反馈。
- **清除涂抹图标**（垃圾桶 + 铅笔）及细节打磨。

---

## v1.0.1 — 2026-12-06

### English

- Hand is the default tool; a quick Brush/Eraser/Hand row and Undo/Redo/Clear paint sit outside the Tools sheet, with Ctrl+Z / Ctrl+Y.
- Fixed Shrink/Expand with coverage percentage, toast and pulse.
- M/D/A badge replaces the old select.
- Privacy-first README, SECURITY, LICENSE, landing page, sitemap and robots.
- Runtime extraction fails fast with a clear message when the archive is missing.

### Tiếng Việt

- Bàn tay là mặc định; hàng Cọ/Tẩy/Bàn tay và Hoàn tác/Làm lại/Xóa nét tô nằm ngoài Tools, có Ctrl+Z / Ctrl+Y.
- Sửa Co/Giãn: hiện phần trăm, toast và pulse.
- Huy hiệu M/D/A thay select cũ.
- README privacy-first, SECURITY, LICENSE, landing page, sitemap, robots.
- `prepare-runtime.ps1` báo lỗi sớm khi thiếu gói runtime.

### 中文

- 默认抓手；画笔/橡皮/抓手与撤销/重做/清除涂抹在工具面板外，支持 Ctrl+Z / Ctrl+Y。
- 修复收缩/扩张，显示覆盖率、提示与脉冲。
- 用 M/D/A 徽标替代旧下拉框。
- 隐私优先 README、SECURITY、LICENSE、落地页、sitemap 与 robots。
- 缺少运行时压缩包时 `prepare-runtime.ps1` 立即给出清晰错误。

---

## v1.0.0 — 2026-12-05

### English

- First public release: ComfyUI + Qwen Image 2.1, mask inpainting, outpainting, VLM planner, approval gate, forecast, tabs, themes, tips and a phone-friendly PWA.

### Tiếng Việt

- Bản public đầu tiên: ComfyUI + Qwen Image 2.1, inpaint bằng mask, outpaint, VLM lập kế hoạch, cổng duyệt, dự đoán, tab, theme, tips và PWA cho điện thoại.

### 中文

- 首个公开版本：ComfyUI + Qwen Image 2.1、遮罩局部重绘、扩图、VLM 规划、审批门、预测、标签、主题、提示与手机 PWA。

---

Older development notes: [`docs/DEV-HISTORY.md`](docs/DEV-HISTORY.md).
