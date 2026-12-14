# Yuuri-EDA · `local_mobile_editor` · v2.0.0-beta

## Tiếng Việt

Node phục vụ studio tại `/mobile` và `/editor`. `app.js` quản lý tab, ảnh, mask và đồ thị Qwen. `develop.js` xử lý **Chỉnh ảnh** trong trình duyệt. `__init__.py` đăng ký các node và đường dẫn máy chủ. `security.py` quản lý khóa truy cập. Xem [đồng bộ node](../README.md), [giao diện](../../docs/UI.md) và [bảo mật](../../SECURITY.md).

Chạy các lệnh dưới từ thư mục gốc. Cần Node.js 22+, Edge, Python có Playwright và studio đã đồng bộ trên cổng 8188. `test-gpu-mask.cjs` dùng GPU thật. Chỉ chạy hai bộ kiểm thử cũ `test-ui.cjs` và `test-editor.cjs` trong môi trường riêng vì chúng thay đổi cấu hình khóa. Giữ `data/` và `test-output/` ở máy cục bộ.

## English

This node serves the studio at `/mobile` and `/editor`. `app.js` handles tabs, images, masks and the Qwen graph. `develop.js` handles **Adjust photo** in the browser. `__init__.py` registers server routes and nodes. `security.py` manages access locks. See [node sync](../README.md#english), [studio tour](../../docs/UI.md#english) and [security](../../SECURITY.md#english).

Run the checks below from the project root with Node.js 22+, Edge, Python with Playwright and a synced studio on port 8188. The separate `test-gpu-mask.cjs` uses a real GPU. Run legacy `test-ui.cjs` and `test-editor.cjs` only in isolation as they modify lock settings. Keep `data/` and `test-output/` local.

```powershell
node --check custom_nodes/local_mobile_editor/app.js
node --check custom_nodes/local_mobile_editor/develop.js
node custom_nodes/local_mobile_editor/test-develop.cjs
python custom_nodes/local_mobile_editor/test-studio.py
.\ComfyUI_windows_portable\python_embeded\python.exe -B custom_nodes/local_mobile_editor/test-vlm-backend.py
```

## 中文

本节点提供 `/mobile` 和 `/editor` 界面。更新源码后请同步节点并重启 ComfyUI。请勿把本地数据或测试结果提交到 Git。[历史版节点指南](https://github.com/nguyenminhhieu19nht/Yuuri-EDA/blob/v1.0.7/custom_nodes/local_mobile_editor/README.md#中文)
