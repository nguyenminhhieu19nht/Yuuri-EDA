# Yuuri-EDA · Lịch sử phát triển đến v1.0.2

> Ghi chép từ các phiên phát triển v1. Các số liệu và hướng dẫn bên dưới chỉ áp dụng cho phiên bản cũ. Xem [tài liệu v2](PRODUCT.md) và [hướng dẫn cài đặt](SETUP.md).
>
> Historical v1 notes only. For current instructions, see the [v2 guide](PRODUCT.md#english) and [setup](SETUP.md#english).

---

## 0.1. Thay đổi lớn trong phiên này (đọc trước khi sửa)

1. **Intent-driven tools:** mục `Vùng chỉnh sửa` không còn bày Cọ/Tẩy/Chạm vùng/Hoàn tác/Xóa mask thành hàng dài. Bốn nút gọn mở bốn bottom sheet:
   - **Công cụ:** Cọ, Tẩy, Chạm vùng, Bàn tay, Hoàn tác, Xóa mask, cỡ cọ, bù con trỏ, bảo vệ vùng tô.
   - **Mức độ:** denoise + ô nhập số, các mức nhanh 35/55/75/100%, Khóa cấu trúc, Giữ chủ thể, Để VLM chọn mức.
   - **Khung hình:** bật/tắt outpaint + tỷ lệ mới.
   - **Nền:** bật/tắt tách nền + prompt bối cảnh mới.
2. **Nhập số song song với kéo:** mọi slider chính đều có ô `input[type=number]`: cỡ cọ, bù con trỏ, denoise, độ phân giải, chất lượng JPG/WebP, cỡ cọ mặc định, độ nhạy chạm, denoise mặc định. Không còn cảnh “chỉ kéo được”.
3. **Zoom/pan mask:** chụm hai ngón hoặc `+ / −`, công cụ **Bàn tay** để kéo, `⤢` để reset, nhấn đúp khi ở Bàn tay cũng reset. Toạ độ vẽ được map lại đúng theo `getBoundingClientRect()` nên nét vẽ vẫn khớp khi ảnh đang scale.
4. **Nút `i` + modal giải thích:** mỗi tính năng có nút tròn nhỏ; mở modal **giữa màn hình**, backdrop mờ, nội dung cuộn được, **X ở góc trên bên trái**, bấm khoảng trống ngoài khung để đóng. Nội dung gồm: làm gì, khi nào dùng, cách dùng, nên/không nên, ví dụ prompt, lưu ý.
5. **Hướng dẫn sử dụng trong Settings:** tab `Hướng dẫn` liệt kê đủ 19 tính năng theo nhóm, có ô tìm kiếm; bấm thẻ mở cùng modal `i`.
6. **Kho tips + tips bar:** dải mỏng cuối màn hình tự đổi mỗi **30 giây**, có `↻` đổi ngay, `×` ẩn, mở **Kho tips** để đọc toàn bộ 25 tips; bật/tắt trong Settings → Chung.
7. **Theme library:** 28 bảng màu phổ biến, **mỗi theme có bản sáng và bản tối**, tìm kiếm, chấm màu, dấu ✓; công tắc Sáng/Tối đổi phiên bản. Có **nhập JSON theme** từ GitHub/app khác, **sao chép theme hiện tại**, link tới kho theme. Không tự gọi mạng.
8. **Preflight forecast:** thẻ `Dự đoán kết quả` ngay trên khung prompt. VLM nhẹ đọc ảnh + prompt + các thiết lập đang bật (mask, denoise, khóa, outpaint, nền, tốc độ, độ phân giải) rồi viết dự đoán, thay đổi dự kiến, rủi ro, độ tin cậy. Tự chạy lại sau **1,6 giây** ngừng thay đổi; có trạng thái `idle / loading / done / stale / error / running`, đồng hồ đếm và nút `↻`.
9. **Tốc độ vẽ 3 mức:** `fast` = turbo 8 bước, `balanced` = turbo 12 bước (**mặc định**), `max` = base 25 bước (rất chậm, chỉ khi chọn rõ). Sửa lỗi mặc định cũ: mỗi lần “Chất lượng cao” đẩy sang base 25 bước và mất **15 phút** một ảnh trên 6 GB.
10. **Denoise / VLM strength / prompt:** khi bật `Để VLM chọn mức độ`, mức VLM đề xuất được **áp dụng cả khi không bật Approval**; prompt cuối luôn có câu yêu cầu thay đổi phải nhìn thấy, không được trả lại ảnh gốc y nguyên. Thêm cảnh báo khi không có mask mà denoise < 50%.
11. **Server:** chip trạng thái online/offline + VRAM trên header, poll 30 giây; nút **Dừng** gửi `/interrupt` khi đang chạy.
12. **Kiểm thử:** mock `/mobile/vlm-forecast` trong 2 test CDP; `test-editor` assert thẻ dự đoán chuyển `done` và có nội dung. Endpoint thật đã được gọi với ảnh fixture.

---

## 0.2. Tiếp quản — kiểm chứng và việc cần làm tiếp

- Đã sửa thẻ dự đoán: hủy request sẽ xóa trạng thái `loading` để có thể phân tích lại cùng đầu vào; khi thiết lập đổi, nội dung cũ ẩn ngay. Dùng URL nguồn ổn định để phân biệt ảnh trùng tên, và phiên bản mask để tô/tẩy/hoàn tác trên mask hiện có vẫn kích hoạt dự đoán. VLM hiện chỉ nhận trạng thái có mask, chưa nhìn lớp phủ mask; abort phía trình duyệt không bảo đảm Ollama dừng ngay.
- Test lại: `test-ui.cjs` PASS; `test-editor.cjs` PASS 1280/393/320, thêm ca hủy → bật lại cùng đầu vào và không hiện dự đoán cũ. CDP dùng focus emulation vì Edge headless có thể báo `document.hidden` khi đổi viewport; test đợi tài liệu mới sau điều hướng và tắt extension. Đã đồng bộ runtime và khởi động lại một server tại `127.0.0.1:8188`; `/mobile/vlm-forecast` thật PASS với fixture đổi màu hình vuông (2,3 s, `qwen2.5vl:3b`). GPU smoke trong bảng là bằng chứng phiên trước, không chạy lại trong lượt tiếp quản.
- Chẩn đoán ảnh: `/history` của server hiện tại trả `{}`. PNG mobile mới nhất còn trên đĩa có graph base 25 bước, `cfg=1`, `denoise=1.0`, không có node mask; do đó **không thể quy ảnh gần y nguyên cho denoise thấp** ở lượt này. Sai khác tuyệt đối RGB trung bình khoảng 6/255 khi resize ảnh nguồn theo đầu ra (chỉ đo tương đồng pixel, không chứng minh thay đổi đúng ý). PNG lưu prompt đầu vào của node VLM, không chứng minh prompt nào được dùng ở lần encode sau phân tích. Log riêng có một lượt 25 bước mất 15:01, chưa ghép được chắc chắn với PNG mới nhất. Mặc định Turbo 12 bước đã có trong bản nâng cấp; chưa xác nhận khả năng sửa đúng ý bằng một lượt render mới.
- Tiếp theo khi cần tái kiểm chứng: chạy một chỉnh sửa trung tính dễ quan sát trên ảnh fixture (đổi màu hình vuông), lưu `prompt_id`, `/history/{id}`, `/mobile/vlm-trace?prompt_id=…` và đối chiếu ảnh trước/sau. Tránh tải model mới hoặc bật retry nhiều lượt mặc định trên máy 6 GB. Các mục tùy chọn vẫn ở §6.2.

---

## 0.3. Phiên 2026-12-04 — hoàn thiện chế độ, kiểm định và báo cáo

### Đã làm xong

1. **3 chế độ chỉnh sửa** (`#edit-mode`):
   - `manual` (mặc định): giữ toàn bộ UI hiện có, forecast bật, mask/outpaint/nhóm ảnh hiện đủ.
   - `direct`: chạy tối giản, bỏ VLM analyze/approval, forecast tắt; ẩn mục Vùng chỉnh sửa, Tùy chọn nâng cao và nhóm ảnh phụ.
   - `auto`: gọi `POST /mobile/vlm-autotune` trước khi chạy; VLM chọn `denoise`, `resolution`, `speed`, khóa cấu trúc, giữ chủ thể, preset và prompt nền; kết quả hiện ở `#auto-note`. Sau đó vẫn chạy analyze/approval nếu người dùng bật.
   - Chế độ và các lựa chọn lặp lại được nhớ khi bật `settings.learn` (3 lần gần nhất), áp dụng cho tab mới.
2. **Đánh giá ảnh sau khi vẽ** (`POST /mobile/vlm-review`):
   - So ảnh gốc với ảnh kết quả bằng 3 vai `anatomy`, `fidelity`, `artifact`; trả `verdict`, `score`, `findings`, `issues`, `summary`, `confidence`.
   - Nút **Đánh giá ảnh** trong khu kết quả; kết quả lưu vào `tab.result.review`, có `details` cho từng vai.
   - Tự đánh giá sau khi xong là **tùy chọn, mặc định TẮT** (`settings.autoReview`) để không chiếm GPU 6 GB ngay sau mỗi lượt.
3. **Báo cáo lỗi + taxonomy** (`POST /mobile/report`, `GET /mobile/reports`, `POST /mobile/reports/{id}/status`, `GET /mobile/reports/summary`):
   - 15 mã lỗi cố định (cơ thể/quần áo, yêu cầu/bối cảnh, artifact, `other`); nhóm viết tay bắt buộc có ghi chú.
   - Nút **⚑** mở dialog; lưu `prompt_id`, tab, prompt, source/result, điểm review, settings.
   - Trạng thái `reported → triaged → applied/rejected`; summary chỉ **gợi ý cho người duyệt**, không tự huấn luyện hay tự chỉnh model.
4. **Nhật ký chạy cục bộ** (`records.py` + hooks queue):
   - `data/run-journal.jsonl` và `data/reports.jsonl` (bounded, ghi atomic, có header + số bản ghi bị bỏ).
   - Hook `queue.put/get/task_done`, `wipe_queue`, `delete_queue_item`, `send_sync` ghi `queued`, `execution_start`, `executing`, `execution_cached`, `completed/error/cancelled`, `results`, `final_prompt`, `duration_ms`, `review`.
   - Route `GET /mobile/journal`, `GET /mobile/journal/entry/{id}`, `POST /mobile/journal/append` (feedback/report_link).
   - Không ghi từng bước `progress` để tránh ghi lại toàn bộ JSONL mỗi bước; tiến độ vẫn lấy từ `/queue` + WebSocket.
5. **Thu gọn UI**:
   - `#tools-toggle` thu gọn/mở mục Vùng chỉnh sửa; `#progress-toggle` ẩn/hiện dải tiến độ.
   - Lựa chọn thu gọn được nhớ theo tab khi bật `settings.learn`.
6. **So sánh trước/sau** dùng nút **Trước/Sau**; bỏ long-press và `#hold-hint` (đã xóa code pointer giữ ảnh).
7. **Chuẩn bị ảnh**:
   - Khi cần latent (mask/outpaint hoặc `denoise < 100`), ảnh chuẩn bị được xuất **PNG** thay vì JPEG; mask chỉ upload khi thật sự có mask.
   - Mask được **blur 3 px** ở viền để giảm đường ghép cứng.
   - Danh sách ảnh theo lượt cũng đi qua `prepareImage()` với id riêng, nên denoise/mask/độ phân giải áp dụng đúng cho từng ảnh.
8. **Sửa lỗi trong lúc hoàn thiện**:
   - `submit()` dùng biến `direct` trước khi khai báo (TDZ) → đã khai báo sớm.
   - `reviewResult()` render nhầm tab đang chọn thay vì tab vừa đánh giá → chỉ render khi tab đó đang mở.
   - `reports/summary` đọc `limit` cho ghi chú thay vì `notes` → đã đổi key.
   - Thêm `user_prompt` vào `extra_data.lcim` để journal lưu đúng yêu cầu người dùng, không chỉ prompt đã ghép.

### Kiểm chứng trong phiên

```text
PASS ui test { output: ...\logs\ui-test-320.png }
PASS 1280px
PASS 393px
PASS 320px
PASS editor test
PASS masked GPU smoke test in 65s { filename: 'smoke-mask_00003_.png', width: 256, height: 256 }
PASS POST /mobile/vlm-autotune (18.6s, model qwen2.5vl:3b, denoise 0.6, speed fast)
PASS POST /mobile/vlm-review (27.0s, 3 roles, verdict warn, score 67)
PASS POST /mobile/report + GET /mobile/reports + status + summary
PASS POST /mobile/journal/append + GET /mobile/journal + entry theo prompt_id
```

- Journal ghi đúng một lượt GPU: `queued → execution_start → executing… → completed`, `duration_ms 64016`, `results` trỏ `smoke-mask_00003_.png`, `review` gắn sau đó với `vlm_review_finish`.
- Report test tạo 1 bản ghi, đổi trạng thái `triaged`, summary đếm đúng `hands_broken=1`, `artifact_seams=1`.
- Dữ liệu test nằm trong runtime `custom_nodes/local_mobile_editor/data/` (đã `.gitignore`), không vào repo.

### Quyết định giữ nguyên

- Không thêm model nặng (SAM/ControlNet/rembg/face-lock) khi chưa được duyệt.
- Review và report **không tự sửa prompt/model**; chỉ gợi ý cho người dùng.
- `autoReview` mặc định tắt; người dùng bật trong Settings → VLM.
- Ảnh gốc/kết quả trong report chỉ lưu **tham chiếu file cục bộ**, không upload ra ngoài.

---

## 0.4. Phiên 2026-12-04 (tiếp) — sửa 6 lỗi/tính năng mới

### 0.4.1. Yêu cầu của người dùng

1. "Sửa một chút" kèm 2 ảnh chụp 12:10:50/12:11:00 (không mở được file ảnh trong phiên này) — được hiểu là khu tiến độ/nút Dừng và khoảng trống dưới kết quả.
2. Ẩn tiến độ thì ẩn **cả** dòng "Đang xử lý" và nút **Dừng**; tăng **gấp ba** khoảng trống dư dưới cùng sau mục Kết quả.
3. Ở mục **Thủ công**, thêm công tắc bật/tắt **cả 3 vai VLM**; khi tắt, Qwen chỉ nhận prompt và các yêu cầu khác từ người dùng, **nhưng vẫn giữ VLM dự đoán** (forecast).
4. "Xem suy luận" của VLM phải hiện **suốt lượt chạy**, không chỉ hiện lúc đầu rồi tắt thành "đang xem suy luận".
5. Thêm ảnh gốc thì vùng chỉnh sửa trắng trơn, ảnh bị thu nhỏ vô lý (ảnh chụp 12:21:15) — sửa.
6. Hỗ trợ/fix việc tô có thể tràn ra ngoài hoặc lọt trong vật thể/quần áo/bối cảnh/khung hình; VLM/AI phải thực sự hiểu người dùng muốn tô/vẽ/che gì.

### 0.4.2. Đã sửa trong code (repo, chưa commit)

**`app.js`**

- **Mask layout:** viết lại `layoutMaskCanvas()`: đo chiều rộng theo `#mask-viewport` → `#mask-stage` → `#mask-section`; nếu vẫn dưới 32 px thì **không** vẽ (trước đây `Math.max(1, clientWidth)` làm ảnh co còn ~1 px). Kích thước cuối tối thiểu 24 px, cache theo `data-fit`, không gán lại `image.onload` (tránh mất handler). Thêm `ResizeObserver` trên `#mask-stage`/`#mask-viewport` + `scheduleMaskLayout()` để tự căn lại khi mở section, đổi tab, xoay máy.
- **Ẩn tiến độ:** `renderStatus()` khi `tab.progressHidden` ẩn `#progress-details`, ẩn `#stop-run`, và nhãn nút chạy trở về "Chạy chỉnh sửa" (không còn "Đang xử lý n/n"). Nút "Hiện tiến độ" vẫn hiện để mở lại.
- **VLM 3 vai tách khỏi dự đoán:** thêm `settings.vlmRoles` (mặc định bật) và `tab.vlmRoles`; helper `vlmRolesOn(tab) = settings.vlm && tab.vlmRoles !== false`. `forecastEnabled()` **không còn** phụ thuộc `settings.vlm`, chỉ cần `settings.forecast` + server cho phép. `applyPreferences()` chỉ hủy forecast khi tắt forecast. `estimateCredits/Seconds`, `vlmExpected`, nhánh analyze/approval, `vlmState`/`vlmStateLabel` ("3 vai đang tắt") đều theo helper. Khi tắt vai, `buildExtra()` gửi `lcim_skip_vlm: true` để server **không** chạy analyst/planner/critic và Qwen nhận đúng prompt đã ghép từ yêu cầu người dùng.
- **Suy luận VLM suốt lượt:**
  - Sửa lỗi gốc: `analyzeForApproval()` trả `analysis_id` (snake_case) nhưng `buildExtra()` đọc `analysis.analysisId` → `lcim_trace_source` bị `undefined`, server không copy trace sang `prompt_id`. Nay gán `data.analysisId = data.analysis_id || analysisId`.
  - Seed `vlmCache[prompt_id]` từ `analysis.trace` ngay sau khi gửi graph (cả combine và sequence) và mang `trace` qua `pendingApproval` cho luồng duyệt.
  - Khi bắt đầu tranh luận, tạo target tạm bằng `analysisId`, poll `/mobile/vlm-trace` trong lúc chờ; nhờ vậy thấy vai chạy dần thay vì trống.
  - `watchTraces()` poll suốt lúc `tab.busy` (kể cả khi trace đã `done`, để nhận `final_prompt`); `fetchTrace()` không ghi đè danh sách vai đã có bằng mảng rỗng; `renderVlmContent()` chỉ coi là "có nội dung" khi có ít nhất một vai và giữ trace dự phòng khi job mới chưa có trace.
- **Tô bám biên & hiểu vùng tô:**
  - `settings.maskSnap` (mặc định bật): `maskEdgeMap()` tính Sobel trên ảnh gốc (cache theo URL); `snapMaskPoint()` hút nét cọ về biên mạnh gần nhất trong bán kính ~0,6 lần cỡ cọ (tối đa 16 px mask).
  - `adjustMaskedRegion(±1)`: co/giãn mask 2 px hiển thị bằng phép giao/hợp 8 hướng, có hoàn tác; nút "− Co vùng tô" / "+ Giãn vùng tô" trong sheet Công cụ.
  - `updateMaskWarning()`: cảnh báo khi mask chạm mép ảnh, >60% ảnh, hoặc <0,4% ảnh (gợi ý co/giãn/chạm vùng).
  - `maskOverlay(tab)`: ghép ảnh gốc + lớp tô đỏ/cam mờ 50% (tối đa 1024 px), upload và dùng **làm ảnh gửi VLM** cho `vlm-analyze`, `vlm-forecast`, `vlm-autotune`. Cache theo `maskRevision`, tự vô hiệu khi tô/xóa/hoàn tác/đổi ảnh.
- Dọn `overlay`, `edgeMap`, `traceFallback` khỏi `sessionStorage` (tránh phình dữ liệu); reset overlay/edge map khi thêm ảnh mới.

**`index.html`**

- Thêm công tắc `#vlm-roles` ("3 vai VLM") ngay hàng ghi chú VLM ở mục Thủ công.
- Sheet Công cụ: thêm công tắc `#mask-snap`, hai nút `#mask-shrink`/`#mask-grow` và mô tả.
- Sau gợi ý outpaint: thêm `#mask-warning`.
- Settings → VLM: thêm `#set-vlm-roles` (mặc định cho tab mới); Settings → Vùng chọn: thêm `#set-mask-snap`.

**`style.css`**

- `body.has-result .layout` 150 → **450 px**; mobile 300 → **900 px**, tips+result 420 → **1260 px** (đúng yêu cầu gấp ba). Các mốc không có kết quả giữ nguyên.
- Style `.vlm-roles-switch`, `.mask-refine`, `#mask-warning`, trạng thái `vlm-status[data-state="off"]`.

**`__init__.py`**

- `_clean_options()` giữ cờ `painted`.
- `_context_hint()` khi `painted`: nói rõ ảnh gửi VLM có vùng đỏ/cam; nét tô chỉ là xấp xỉ, phải tìm đúng vật thể/quần áo/nền dưới lớp màu, cắt phần lem và lấp phần thiếu tới biên thật.
- `_compose_prompt()` khi `painted`: thêm câu ràng buộc "snap to natural object boundary, trim spill, fill missed edges, no hard brush seam" (riêng `protect` thì giữ vùng tô nguyên vẹn và sửa quanh nó).

**`test-ui.cjs`**

- Mock thêm `window.__traceOff` để giả lập server chưa copy trace.
- Assert mới: `#mask-zoom` không bị co (<80×60 px); ẩn tiến độ thì `#stop-run` + `#progress-details` ẩn và nhãn chạy không còn "Đang xử lý"; khi `__traceOff = true` vẫn giữ đủ 3 thẻ vai (test đúng lỗi suy luận biến mất); tắt `#vlm-roles` thì trạng thái `off` và forecast vẫn hiện; padding đáy `.layout` ≥ 900 px.

### 0.4.3. Kiểm tra tĩnh đã chạy

```text
node --check app.js            OK
node --check test-ui.cjs       OK
node --check test-editor.cjs   OK
python -m py_compile __init__.py  OK
robocopy repo → runtime        OK (exit 3, có file copy)
```

### 0.4.4. Kiểm chứng lại (đã xong sau khi server lên)

- **Server:** PID cũ 16832 đã dừng; khởi động lại bằng `python_embeded\python.exe -s ComfyUI\main.py --windows-standalone-build --listen 127.0.0.1 --port 8188 --offline --fast-disk --cache-none --preview-method none --disable-auto-launch` ở chế độ foreground (shell nền). Cổng 8188 do **một** process python (PID 9344) giữ; `GET /mobile/config` trả 200.
- **`test-ui.cjs` PASS** (ảnh `logs/ui-test-320.png`), gồm các assert mới: mask không co, ẩn tiến độ ẩn cả Dừng + "Đang xử lý", suy luận còn đủ 3 vai khi server chưa có trace, tắt 3 vai vẫn giữ forecast, padding đáy ≥ 900 px.
- **`test-editor.cjs` PASS 1280/393/320 px**, ảnh `logs/editor-*.png` đã cập nhật.
- **Ảnh kiểm tra mask 393 px:** `logs/ui-mask-393.png` — ảnh gốc hiển thị đúng trong khung, nét tô xanh nhìn thấy, nút zoom đè lên ảnh như cũ (không còn trắng/tí xíu).
- Lỗi phát sinh khi chạy test lần đầu: `finishPointer` đọc biến `tab` ngoài scope → `ReferenceError: tab is not defined`; đã đổi sang `updateMaskWarning(selected())` và sync lại runtime. Chạy lại PASS.

### 0.4.5. Còn lại (không chặn)

- **Chưa xác nhận bằng ảnh chụp** các trạng thái 393/320 px: nút co/giãn trong sheet Công cụ, cảnh báo mask, và khoảng trống 900/1260 px có gây cảm giác trống quá không. Nếu 1260 px quá lớn, giữ 900 px (mốc không tips) — hiện đang đúng "×3" của từng mốc.
- **Chưa kiểm chứng chất lượng tô thật:** edge-snap là Sobel heuristic, chưa phải SAM; cần thử trên ảnh người/manga thật (theo memory "Image edit acceptance tests need human subjects"), so sánh ảnh trước/sau và lớp overlay VLM nhận được.
- **Chưa commit.** Các thay đổi vẫn nằm trong working tree cùng phần việc 2026-12-04 chưa commit trước đó.
- **Screenshot người dùng** (`Screenshot_20261204_121050/121100/122115_Chrome.jpg`) không có trên đĩa/không đọc được trong phiên này; nếu 2 ảnh đầu còn ý khác ngoài tiến độ + khoảng trống, cần người dùng mô tả thêm.

---

## 0.5. Phiên 2026-12-06 — v1.0.1 (công cụ mask, phát hành, quyền riêng tư)

### 0.5.1. Yêu cầu người dùng

1. Trong Tools, **Bàn tay** thành công cụ mặc định thay vì Cọ.
2. **Co vùng tô** và **+ Giãn vùng tô** không bấm/không hoạt động → kiểm tra và sửa.
3. Thêm nút **Làm lại** (Ctrl+Y); đưa **Hoàn tác / Làm lại / Xóa mask** ra ngoài Tools, nằm phía trên bên phải khung "Thêm ảnh gốc để bắt đầu tô".
4. Trước khi chọn Cọ, công cụ nằm yên trong Tools. Chỉ sau khi chọn **Cọ** mới hiện hàng **Cọ / Tẩy / Bàn tay** ở phía trên bên trái khung ảnh để đổi nhanh; thông số chi tiết vẫn vào Tools.
5. Select 3 chế độ chỉnh sửa thô → gom thành một biểu tượng **M / D / A**; bấm mới mở mô tả từng chế độ.
6. Cập nhật repo và phát hành các thay đổi thành **v1.0.1**.
7. Cập nhật mô tả repo, nhấn mạnh **quyền riêng tư**: xử lý trên PC, ngoại tuyến, điện thoại chỉ gửi yêu cầu đến PC.
8. Giúp repo dễ được tìm thấy hơn trên Google/AI (không thể bảo đảm index ngay).
9. Làm các giấy tờ/chứng từ khả thi (license, security policy, HTTPS, minh bạch).

### 0.5.2. Đã thay đổi trong code

**`index.html`**

- Thêm `.mask-toolbar` ngay trên khung ảnh: bên trái `#mask-quick-tools` (Cọ / Tẩy / Bàn tay, SVG, 44 px), bên phải `#mask-undo`, `#mask-redo`, `#mask-clear`.
- Bỏ Hoàn tác / Xóa mask khỏi sheet Công cụ; tool mặc định trong sheet là **Bàn tay**.
- Thêm dialog `#edit-mode-dialog` với 3 lựa chọn `[data-edit-choice]`; thay `<select id="edit-mode">` bằng badge `M/D/A`.
- `#mask-clear` dùng icon thùng rác; aria-label có phím tắt.

**`app.js`**

- `tab.maskTool` mặc định `"move"`, `tab.maskQuickTools` (hàng nhanh chỉ hiện sau khi chọn Cọ/Tẩy).
- `MASK_TOOL_LABELS`, `applyMaskToolUI()`, `selectMaskTool(tool, {reveal, hint})`; mọi nút `[data-mask-tool]` (sheet + hàng nhanh) dùng chung; chọn Cọ/Tẩy trong sheet tự đóng sheet.
- Lịch sử mask đổi sang snapshot `{image, count}`:
  - `pushMaskHistory()` xóa redo; `undoMask()` lưu trạng thái hiện tại vào `maskRedo`; `redoMask()` ngược lại.
  - `clearMask()` có `save()`; redo được reset khi tạo mask/khôi phục tab.
- `adjustMaskedRegion()` viết lại:
  - Guard khi chưa có mask → toast thay vì im lặng.
  - Bán kính theo tỉ lệ ảnh hiển thị (fallback theo chiều rộng mask nếu stage ẩn).
  - Đếm lại pixel sau co/giãn để `maskDirty`, undo/redo và credit đúng.
- Phím tắt toàn cục `Ctrl+Z`, `Ctrl+Y`, `Ctrl+Shift+Z` khi mục Vùng chỉnh sửa đang hiện và không gõ trong input.
- `EDIT_MODE_INFO`, `renderEditMode()` cập nhật chữ M/D/A, `aria-label`, trạng thái `aria-pressed`; `bindSheet("#edit-mode-dialog", "#edit-mode")` và chọn chế độ qua nút.
- `applyPreferences()` dịch thêm `data-label-en` cho aria-label/title của nút icon.
- `save()` bỏ `maskRedo` khỏi sessionStorage; `restore()` reset `maskRedo`.

**`style.css`**

- Badge `.mode-badge` 38×38, `.mode-row`, panel `.edit-mode-options` (M/D/A + mô tả).
- `.mask-toolbar`, `.mask-buttons` (44 px, icon SVG, trạng thái pressed/disabled), icon cluster đổi theo `#tools-open[data-tool]`.

**Test**

- `test-ui.cjs`: thêm assert mặc định Bàn tay + hàng nhanh ẩn; chọn Cọ trong sheet → sheet đóng, hàng nhanh hiện; co làm giảm pixel mask, giãn tăng lại; undo/redo trả đúng; badge M/D đổi và ẩn/hiện mask + forecast; chụp `test-output/tools-393.png`.
- `test-editor.cjs`: chọn Cọ trước khi tô vì mặc định là Bàn tay; vẫn PASS 1280/393/320.

### 0.5.3. Kiểm chứng

```text
node --check app.js / test-ui.cjs / test-editor.cjs   OK
python -m py_compile __init__.py                      OK
PASS ui test { output: ...\test-output\ui-test-320.png }
PASS 1280px
PASS 393px
PASS 320px
PASS editor test
```

- Runtime đã `robocopy`; server 8188 vẫn là một process Python, không cần restart vì chỉ đổi file tĩnh.
- Ảnh kiểm tra mới: `custom_nodes/local_mobile_editor/test-output/{ui-mask-393,tools-393,mode-badge,main-393,main-1280}.png`; đã cập nhật `docs/screenshots/{main-mobile,main-desktop,mask-tools,mask-paint}.png`.

### 0.5.4. Phát hành & GitHub

- Commit `3ea626b` — v1.0.1, thanh công cụ mask, làm lại và nhãn chế độ nhỏ gọn.
- Commit `f391c53` — link trang giới thiệu + `og:image`.
- Tag + release **v1.0.1** (release latest), ghi chú song ngữ trong `CHANGELOG.md`.
- Repo description mới nhấn mạnh quyền riêng tư; thêm topics `offline`, `self-hosted`, `local-ai`, `privacy-first`, `qwen-image`, `photo-editor`.
- Bật **GitHub Pages** từ `/docs` với HTTPS. [Trang giới thiệu hiện tại](https://nguyenminhhieu19nht.github.io/Yuuri-EDA/).
- Bật **private vulnerability reporting**; thêm `SECURITY.md` (báo lỗi riêng, giữ ComfyUI ở localhost, Tailscale Serve thay Funnel).
- Thêm `LICENSE` MIT; `docs/robots.txt`, `docs/sitemap.xml`, `docs/.nojekyll`; landing page có `SoftwareApplication` + `FAQPage` JSON-LD, canonical, Open Graph/Twitter; README có badge license/privacy và liên kết trang.
- **Không thêm workflow CI:** token `gh` hiện thiếu scope `workflow`, push bị từ chối. Nếu muốn `.github/workflows/verify.yml`, chạy `gh auth refresh -s workflow` (hoặc dùng token có scope) rồi push lại.
- **Google:** đã thêm mô tả/topics/sitemap/JSON-LD nhưng không thể bảo đảm thứ hạng. Chủ repo cần xác minh Google Search Console / Bing Webmaster Tools và submit `sitemap.xml`; index thường mất vài ngày đến vài tuần.

### 0.5.5. Còn lại / lưu ý

- Chưa kiểm chứng chất lượng tô trên ảnh người/manga thật (theo memory dự án); test hiện dùng fixture hình khối.
- Chưa thử Android thật (Cốc Cốc/Chrome, xoay màn hình, clipboard).
- File `UPGRADE-PLAN.md` có thể bị khóa bởi ứng dụng đang mở (ONLYOFFICE/chat); nếu cập nhật thất bại, đóng ứng dụng đang giữ file rồi ghi lại.
- Không thêm tuyên bố "không giới hạn nội dung"; chỉ nên nói "không gửi ảnh lên cloud" và vẫn giữ giới hạn an toàn/luật địa phương.

---

## 0.6. Phiên 2026-12-06 — v1.0.2 (10 yêu cầu)

### 0.6.1. Yêu cầu người dùng

1. Tab chạy từ 2 lượt ảnh trở lên: sau khi xong, thêm **Tải tất cả ảnh về** dưới **Tải ảnh về**.
2. Danh sách ảnh gốc: chạm ảnh thu nhỏ để phóng to; chạm ra ngoài để đóng.
3. Tăng xếp hàng cùng lúc từ 3 lên 5 lượt mỗi tab; quá 5 thì chờ/từ chối.
4. **Xem suy luận**: **Yêu cầu gốc** mặc định ẩn, và nằm chung trang cuộn với suy luận VLM (không còn 2 trang trồng nhau).
5. Đánh giá ảnh phải theo ngôn ngữ cài đặt (Việt → Việt, Anh → Anh).
6. Icon **Xóa mask** đổi thành **thùng rác + cây bút** để không hiểu nhầm là xóa ảnh.
7. **Co vùng tô / Giãn vùng tô** phải cho biết đang hoạt động (nút sáng, thông số, thông báo).
8. Cập nhật repo, nâng lên **v1.0.2**, ghi chú dùng agent/AI hỗ trợ setup.
9. Cập nhật ảnh giao diện trên repo, chụp bằng theme **Material Dark**.
10. Cập nhật lại file này.

### 0.6.2. Thay đổi code

**`app.js`**
- `MAX_SEQUENCE_JOBS = 5`; `scheduleSequence` giữ tối đa 5 job đang chờ/xử lý, job 6+ chờ slot.
- `renderResult()` bật/tắt `#download-all` khi có ≥2 kết quả; `downloadAllResults()` tải từng ảnh rồi gói ZIP store-only (CRC32, không cần thư viện) và kích hoạt tải một lần.
- `openImageViewer()` / `closeImageViewer()`; ảnh thu nhỏ trong `renderImageRows` mở hộp xem toàn màn hình (bàn phím Enter/Space).
- `renderVlmContent()` ghi **Yêu cầu gốc** vào `#vlm-request` (details) nằm trong `#vlm-body`, mặc định thu gọn.
- `maskCoverage()` / `maskCoverageLabel()`; `adjustMaskedRegion` dùng bán kính 3 px hiển thị, toast + pulse; `renderMaskSummary` cập nhật `#mask-refine-state`.
- `reviewResult()` gửi `lang: language` cùng request.

**`index.html`**
- Nút `#download-all` dưới `.export-row`; dialog `#image-viewer`; `#mask-refine-state`.
- `#mask-clear` đổi icon thùng rác + bút, nhãn “Xóa nét tô (giữ ảnh)”.
- `#vlm-request` chuyển vào `#vlm-body` dưới dạng `<details>`.
- Footer Settings hiển thị v1.0.2.

**`style.css`**
- `.download-all`, `.image-viewer`, `.mask-refine-state`, hiệu ứng `.pulse`, style `.vlm-request` dạng details trong vùng cuộn.

**`__init__.py`**
- `_review_vlm(..., lang)`: chọn tiếng Việt/Anh theo `lang` do client gửi, dùng system prompt Việt `VLM_POSTFLIGHT_SYSTEM_VI`, tiêu đề vai `VLM_REVIEW_ROLES_VI`; nếu model 3B vẫn trả tiếng Anh, gọi thêm một lượt dịch JSON (`VLM_TRANSLATE_REVIEW_SYSTEM`) rồi ghép lại. Route `/mobile/vlm-review` đọc `lang`.

**Test**
- `test-ui.cjs`: assert viewer ảnh gốc, `#mask-refine-state`, toast “Đã co vùng tô”, `#vlm-request` nằm trong `#vlm-body` và đóng sẵn.
- `test-editor.cjs`: chuyển ca sequence sang 6 ảnh → 5 job gửi trước, 1 job sau reload; assert 6 kết quả và `#download-all` hiện đúng.

### 0.6.3. Kiểm chứng

```text
node --check app.js / test-ui.cjs / test-editor.cjs   OK
python -m py_compile __init__.py                      OK
PASS ui test { output: ...\test-output\ui-test-320.png }
PASS 1280px / 393px / 320px
PASS editor test
```

- `robocopy` repo → runtime; server 8188 vẫn một process; ảnh giao diện mới chụp bằng **Material Dark** và cập nhật `docs/screenshots/*`.
- `POST /mobile/vlm-review` thật với prompt tiếng Anh + `lang: "vi"` trả tiêu đề vai, summary và explanation bằng tiếng Việt (23,1 s, `qwen2.5vl:3b`), nhờ lượt dịch hậu kiểm.

### 0.6.4. Tài liệu & phát hành

- README (Việt + Anh) nâng v1.0.2, thêm mô tả ZIP/viewer/5 job/một trang suy luận/ngôn ngữ review/icon/feedback; thêm mẹo dùng AI agent cho phần cài đặt.
- `CHANGELOG.md` thêm mục v1.0.2 song ngữ; module README, `docs/FEATURES.md`, `docs/SETUP.md`, `docs/UI.md` cập nhật phiên bản.
- Tag + release **v1.0.2**, cập nhật mô tả repo; giữ GitHub Pages từ `/docs`.

### 0.6.5. Còn lại

- Commit hash v1.0.2: `7175ace` (đã điền vào bảng TL;DR).
- Chưa kiểm chứng chất lượng tô trên ảnh người/manga thật và Android thật (giữ nguyên từ 0.5.5).
- Giới hạn 6+ job là chờ slot (không từ chối cứng) để không chặn batch dài; nếu cần từ chối hẳn, thêm hộp xác nhận trước khi chạy.

---


---

## 5. Những việc đã hoàn thành

### 5.1 Phiên 2026-12-03

1. **Thiết kế lại mục Vùng chỉnh sửa theo progressive disclosure:** 4 nút cluster, 4 bottom sheet, giữ nguyên ID cũ để test/flow không gãy.
2. **Thêm zoom/pan mask:** pinch, +/−, Bàn tay, reset, double-tap; map toạ độ đúng; ẩn cursor sau khi nhấc tay.
3. **Thêm ô nhập số cho mọi slider:** mask size, offset, denoise, resolution, settings; đồng bộ hai chiều, không reset ô đang focus.
4. **Thêm 19 mục giải thích + modal giữa màn hình:** X trái, scroll, backdrop blur, click ngoài đóng, mở Hướng dẫn đầy đủ.
5. **Thêm tab Hướng dẫn trong Settings:** 19 thẻ, search, mở cùng modal.
6. **Thêm 25 tips + tips bar 30 giây + Kho tips + toggle.**
7. **Thêm theme engine 28 bảng màu sáng/tối:** search, chấm màu, ✓, JSON import/export, link GitHub, token derivation; dark theme dùng primary sáng + contrast tính theo luminance.
8. **Thêm preflight forecast:** backend `/mobile/vlm-forecast`, system prompt, parse JSON, technical settings, language hint, keep-alive 30 s; client cache/debounce/abort/clock/card states; toggle settings.
9. **Thêm 3 mức tốc độ:** fast/balanced/max; mặc định balanced 12 bước; sửa lỗi 15 phút do base 25.
10. **Sửa luồng VLM denoise:** áp dụng `analysis.denoise` khi `vlmStrength` bật, kể cả không Approval; `runTab(tab, analysis)` dùng `lcim_prompt` + skip VLM.
11. **Siết prompt chống “y nguyên”:** thêm câu cuối bắt buộc thay đổi nhìn thấy; VLM system/review nói rõ; cảnh báo denoise thấp không mask.
12. **Thêm chip server + VRAM + nút Dừng:** `/system_stats` 30 s, `/interrupt`.
13. **Cập nhật test:** mock forecast, assert forecast card; chạy lại test-ui/test-editor; chạy forecast endpoint thật.
14. **Cập nhật tài liệu:** plan này + README module/root (mục mới).
15. **Chụp lại giao diện:** main/tools/strength/info/settings/guide/theme/tips/dark/forecast 393; desktop 1280.

### 5.2 Phiên 2026-12-04

1. **Hoàn thiện 3 chế độ chỉnh sửa** Thủ công / Trực tiếp / Tự động; ẩn/hiện UI theo chế độ; lưu lựa chọn khi bật `learn`.
2. **Thêm VLM autotune** (`/mobile/vlm-autotune`) và áp dụng denoise/resolution/speed/khóa/preset/prompt nền; ghi chú lý do trong `#auto-note`.
3. **Thêm đánh giá ảnh sau khi vẽ** (`/mobile/vlm-review`, 3 vai, verdict/score/findings); `autoReview` mặc định tắt.
4. **Thêm báo cáo lỗi + taxonomy 15 mục** và trạng thái duyệt; summary chỉ gợi ý cho người.
5. **Thêm nhật ký chạy bounded** (`records.py`) + hook queue + route journal; gắn review vào entry.
6. **Thu gọn công cụ và dải tiến độ**; nhớ trạng thái thu gọn.
7. **Chuẩn bị ảnh PNG + mask feather 3 px**; chỉ upload mask khi có; ảnh theo lượt cũng qua `prepareImage`.
8. **Bỏ long-press**, dùng nút Trước/Sau; cập nhật test và tài liệu.
9. **Sửa lỗi TDZ `direct`, render review sai tab, key `notes` của summary**; thêm `user_prompt` vào journal.
10. **Chạy lại toàn bộ test**: UI PASS, editor PASS 1280/393/320, GPU 65 s, autotune/review/report/journal thật PASS.
11. **Đồng bộ runtime + khởi động lại đúng một server** 8188; huấn luyện/không thêm model nặng.

---


---

## Phụ lục A. Prompt bàn giao cũ (mục 10, dán nguyên khối)

> Bạn đang tiếp quản dự án **Qwen Image 2.1 Editor** tại `C:\Users\doget\Documents\ChatGPT\ComfyUI` (Windows, branch `main`). Đọc `UPGRADE-PLAN.md` ở root, sau đó đọc `custom_nodes/local_mobile_editor/{__init__.py,tools.py,records.py,index.html,app.js,zh.js,style.css,sw.js,test-ui.cjs,test-editor.cjs,test-gpu-mask.cjs,workflow.json}`. Đây là PWA duy nhất chạy ở `/mobile` (và `/editor`), dùng chung cho web và app Android qua Tailscale; không có code Kotlin riêng.
>
> Trạng thái: code/UI/test của phiên 2026-12-04 đã xong. `test-ui.cjs` PASS (có assert đánh giá ảnh, báo cáo, chế độ direct/manual), `test-editor.cjs` PASS 1280/393/320 px, `test-gpu-mask.cjs` PASS trên RTX 3050 6 GB (256×256, ~65 s, `smoke-mask_00003_.png`), `POST /mobile/vlm-autotune` PASS thật (18.6 s), `POST /mobile/vlm-review` PASS thật (27.0 s, 3 vai), report + journal routes PASS. Server đang chạy ở `http://127.0.0.1:8188` với đúng một process Python. Repo nguồn ở `custom_nodes/local_mobile_editor/`; runtime thật ở `ComfyUI_windows_portable/ComfyUI/` bị `.gitignore` và phải đồng bộ bằng `robocopy`.
>
> Điểm mới cần giữ: tool cluster + bottom sheet, zoom/pan mask, ô nhập số song song slider, modal `i` + Hướng dẫn, tips bar 30 s + Kho tips, 28 theme sáng/tối + nhập JSON, preflight forecast (`/mobile/vlm-forecast`, debounce 1,6 s, cache theo tab), 3 mức tốc độ fast/balanced/max (mặc định balanced 12 bước), VLM denoise áp dụng khi `vlmStrength`, prompt chống “trả lại ảnh gốc”, chip server/VRAM + nút Dừng. Phiên này thêm: 3 chế độ Thủ công/Trực tiếp/Tự động + `/mobile/vlm-autotune`; đánh giá ảnh `/mobile/vlm-review` (3 vai, mặc định không tự chạy); báo cáo lỗi 15 mục + `/mobile/reports*`; nhật ký chạy `records.py` + `/mobile/journal*`; thu gọn công cụ/tiến độ; ảnh chuẩn bị PNG + mask blur 3 px; so sánh bằng nút Trước/Sau (đã bỏ long-press).
>
> v1.0.3 (phiên 2026-12-06, xem 0.7 + 0.8): đã có SAM tap-to-mask (`/mobile/sam-mask`, 3,6 s thật), tách nền BiRefNet (`/mobile/background-cutout`, 3,0 s thật), Text-to-Image 512 (`LcimEmptyQwenLatent`, 69,7 s thật), mask IndexedDB, privacy/purge, recipes, hardware tier, tiếng Trung. ControlNet Canny **chưa dùng được** do lỗi core ComfyUI 0.45.0 (`Wan21` 5D vs latent 4D); server trả `tools.controlnet_ready: false` và client tự quay về khoá cấu trúc bằng VAEEncode + prompt. Chưa commit/tag v1.0.3.
> Việc cần làm: (1) kiểm tra `git status` và commit theo mục 6.1 (file mới `tools.py`, `zh.js`), rồi tag/release v1.0.3; (2) chỉ làm tính năng tùy chọn ở mục 6.2 khi người dùng duyệt (face-lock, human-in-the-loop từng vai, push server, kiểm thử thiết bị thật, theme auto-download); (3) giữ quyết định: không sửa core ComfyUI, không cài thêm model nặng khi chưa hỏi, không thêm Playwright, không cache private images, mask được lưu nháp IndexedDB (không còn “mất khi reload”), theme không tự gọi mạng, review/report không tự sửa prompt hay huấn luyện.
>
> Trước khi test: `robocopy "custom_nodes\local_mobile_editor" "ComfyUI_windows_portable\ComfyUI\custom_nodes\local_mobile_editor" /E /XD __pycache__`, kiểm tra chỉ một process giữ cổng 8188, rồi chạy test bằng `C:\Users\doget\.lmstudio\.internal\utils\node.exe`. Không dùng `node` trên PATH. Nếu sửa `app.js`, nhớ bug `prepared?.prepared ? 0 : tab.resolution`, `prepared.hasMask` cho node 20, scope selector `#vlm-roles .vlm-role`, forecast key dùng URL nguồn + phiên bản mask (không dùng `uploaded`), cancel forecast khi submit/switch tab, và khai báo `direct`/`auto` trước khi dùng trong `submit()`.

---


---

## 11. Lịch sử thay đổi

- **2026-12-06 — phiên v1.0.3 (xem 0.7 + 0.8):**
  - Tải + xác nhận BiRefNet (rembg), SAM 3.1, ControlNet Canny DiffSynth; `/object_info` thấy đủ model.
  - Phân loại 15 hạng mục: 14 làm được, PuLID/InstantID bị chặn kỹ thuật.
  - Code v1.0.3: SAM tap-to-mask, BiRefNet cutout, Text-to-Image bằng `LcimEmptyQwenLatent`, mask IndexedDB, privacy/purge, recipes, hardware tier, tiếng Trung.
  - GPU thật PASS: `/mobile/sam-mask` 3,6 s, `/mobile/background-cutout` 3,0 s, Text-to-Image 512 69,7 s.
  - ControlNet Canny lỗi core ComfyUI 0.45.0 (`Wan21` 5D broadcast); khoá bằng `controlnet_ready=false`, quay lại khoá cấu trúc bằng VAEEncode + prompt.
  - `test-ui.cjs` + `test-editor.cjs` PASS lại sau sync/restart; chưa commit/tag v1.0.3.
- **2026-12-06 — phiên v1.0.2 (xem 0.6):**
  - Tải tất cả ảnh kết quả thành ZIP; xem ảnh gốc phóng to toàn màn hình.
  - Xếp hàng 3→5 job mỗi tab; ảnh sau chờ slot.
  - Yêu cầu gốc thu gọn, cùng vùng cuộn với suy luận VLM.
  - Đánh giá ảnh theo ngôn ngữ cài đặt (kèm lượt dịch hậu kiểm); icon Xóa nét tô thùng rác + bút.
  - Co/Giãn vùng tô có phần trăm, nút sáng, toast và pulse.
  - README/CHANGELOG/docs v1.0.2, ảnh giao diện Material Dark, release/tag `v1.0.2` (commit `7175ace`).
  - `test-ui.cjs` và `test-editor.cjs` PASS lại; review thật `lang=vi` trả tiếng Việt.
- **2026-12-06 — phiên v1.0.1 (xem 0.5):**
  - Bàn tay mặc định; hàng Cọ/Tẩy/Bàn tay nổi trên khung ảnh sau khi chọn Cọ; Hoàn tác/Làm lại/Xóa mask ra ngoài Tools + Ctrl+Z/Ctrl+Y.
  - Sửa Co/Giãn vùng tô (guard, bán kính theo tỉ lệ hiển thị, đếm lại pixel, undo được).
  - Badge chế độ M/D/A mở panel mô tả; thêm `maskRedo`.
  - Phát hành v1.0.1; GitHub Pages từ `/docs`, mô tả/topics privacy-first, LICENSE MIT, SECURITY.md, sitemap/robots/JSON-LD.
  - Test-ui/test-editor PASS lại; ảnh `test-output/*` cập nhật.
- **2026-12-04 — phiên sửa UI/VLM lần 2 (xem 0.4):**
  - Sửa vùng mask trắng/tí xíu: `layoutMaskCanvas` dùng fallback chiều rộng + ResizeObserver + cache kích thước.
  - Ẩn tiến độ giờ ẩn cả "Đang xử lý" và nút Dừng; nút Hiện tiến độ vẫn còn.
  - Khoảng trống sau Kết quả ×3 (450 desktop; 900/1260 mobile).
  - Công tắc VLM 3 vai ở mục Thủ công; forecast tách khỏi công tắc, vẫn chạy khi tắt vai; server skip VLM qua `lcim_skip_vlm`.
  - Sửa `analysis_id`/`analysisId` khiến trace không được copy; seed cache, poll suốt lượt, giữ nội dung khi job mới chưa có trace.
  - Thêm cọ bám biên (Sobel), co/giãn mask, cảnh báo mask, và gửi overlay đỏ cho VLM analyze/forecast/autotune + hint/prompt ràng buộc biên vật thể.
  - Đã `--check`/`py_compile`, sync runtime, khởi động lại một server 8188; `test-ui.cjs` PASS và `test-editor.cjs` PASS 1280/393/320 (xem 0.4.4).
- **2026-12-04 — phiên chế độ + kiểm định + báo cáo:**
  - 3 chế độ Thủ công / Trực tiếp / Tự động + `/mobile/vlm-autotune`; nhớ lựa chọn.
  - `/mobile/vlm-review` 3 vai + nút Đánh giá ảnh; `autoReview` mặc định tắt.
  - Báo cáo lỗi 15 mục + trạng thái + summary gợi ý; không tự huấn luyện.
  - `records.py` + journal hooks + route journal/report; dữ liệu cục bộ bounded.
  - Thu gọn công cụ/tiến độ; ảnh chuẩn bị PNG + mask feather; bỏ long-press.
  - Sửa TDZ `direct`, render review sai tab, key `notes`.
  - Test UI/editor/GPU PASS; autotune/review/report/journal thật PASS; cập nhật tài liệu.
- **2026-12-03 — phiên UI/UX + forecast:**
  - Tool cluster + 4 bottom sheet; bỏ toolbar mask dài.
  - Zoom/pan mask + numeric pairs.
  - Info modal 19 mục + Hướng dẫn + 25 tips/tips bar.
  - 28 theme sáng/tối + import/export JSON + GitHub links.
  - Preflight forecast: backend route + client card + tests.
  - 3 mức tốc độ; sửa 15 phút do base 25; VLM denoise áp dụng không cần Approval; prompt chống “y nguyên”; cảnh báo denoise thấp.
  - Server chip/VRAM + Stop.
  - Chụp lại `logs/new-*`; test UI/editor PASS; forecast endpoint thật PASS.
- **2026-12-03 — phiên hoàn thiện trước:**
  - Chạy và sửa `test-ui.cjs` (mask pointer, mock final prompt, selector dialog).
  - Viết lại `test-editor.cjs` bằng CDP; thêm `test-gpu-mask.cjs`.
  - Sửa bug `buildGraph` resolution 0 gây nguy cơ OOM.
  - Sửa UI ảnh mask rỗng + dịch alt/hint.
  - Cập nhật README root/module; chụp lại 1280/393/320 dark.
  - Smoke test GPU thật PASS; runtime đã sync.
- **Trước đó:** dựng editor đa tab, VLM 3 vai, reasoning view, quality profile, PWA manifest, background sync.

---

> Các mục 0.7–0.8 (v1.0.3), 1–4, 6–9 và 12 được giữ trong `UPGRADE-PLAN.md`.
