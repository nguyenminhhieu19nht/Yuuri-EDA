# Yuuri-EDA · v2.0.0-beta · Bảo mật / Security

[Tiếng Việt](#tiếng-việt) · [English](#english) · [中文](#中文)

## Tiếng Việt

### Báo cáo riêng

Dùng [GitHub Security](https://github.com/nguyenminhhieu19nht/Yuuri-EDA/security) → **Report a vulnerability** nếu có. Nếu thiếu nút này, chỉ mở issue để xin kênh liên hệ riêng. Trong báo cáo riêng, nêu phiên bản hoặc commit, thành phần, hành vi mong đợi, hiện tượng và ảnh hưởng. Dùng dữ liệu mẫu. Loại bỏ ảnh cá nhân, prompt, thông tin tài khoản, token, nhật ký đầy đủ và địa chỉ tailnet. Báo lỗi của thư viện phụ thuộc cho dự án tương ứng.

### Trước khi dùng điện thoại

- Giữ ComfyUI ở `127.0.0.1:8188`. [Tailscale Serve](remote-access/README.md) chia sẻ cả máy chủ. Khóa của studio chỉ bảo vệ một phần các đường dẫn ComfyUI. Giới hạn quyền trong tailnet cho thiết bị và người dùng tin cậy. Tránh mở cổng router, proxy công khai và Funnel.
- Vào **Cài đặt → Dữ liệu → Bảo mật** trên PC. Hai khóa mặc định tắt. Bật khóa token hoặc đặt mật khẩu riêng đủ mạnh. Nếu bật cả hai, chỉ cần một trong hai để mở. Theo mặc định, truy cập trực tiếp trên máy chủ được miễn khóa.
- Token không xuất hiện trong nhật ký khởi động. Xem trong **Bảo mật** trên PC hoặc tệp `ComfyUI_windows_portable/ComfyUI/custom_nodes/local_mobile_editor/data/auth-token.txt` nếu dùng token tạo tự động. `LCIM_AUTH_TOKEN` có thể thay thế giá trị trong tệp. Giữ riêng `editor-config.json`, thư mục `data/` và các bản sao lưu.
- Nếu mất quyền truy cập, tắt Serve bằng `Remote-Access-Off.bat` trước. `Reset-Auth.bat` xóa cấu hình khóa và mật khẩu đã lưu, đưa cả hai khóa về trạng thái tắt. Thao tác này không thay token. Thiết lập lại bảo mật trước khi kết nối từ xa.

### Dữ liệu ảnh

Ảnh và prompt có thể xuất hiện trong tệp đầu vào, kết quả, nhật ký và dữ liệu trình duyệt. Điểm cuối VLM nhận nội dung khi dùng tính năng phân tích. Giữ Ollama trên PC để xử lý cục bộ. Tìm tài liệu tham khảo trên web là tùy chọn, mặc định tắt và có thể gửi truy vấn ra ngoài. Sao lưu trước khi dùng chức năng xóa vĩnh viễn.

## English

### Report privately

Use [GitHub Security](https://github.com/nguyenminhhieu19nht/Yuuri-EDA/security) → **Report a vulnerability** if available. Otherwise, open an issue asking only for a private contact channel. Privately include the version or commit, component, expected and observed behaviour, and impact. Use sample data. Omit personal images, prompts, account details, tokens, full logs and tailnet addresses. Report upstream issues directly to the dependency maintainer.

### Before using a phone

- Keep ComfyUI on `127.0.0.1:8188`. [Tailscale Serve](remote-access/README.md#english) shares the entire server. Studio locks cover only some ComfyUI routes. Restrict tailnet access to trusted devices and people. Avoid router port forwarding, public proxies and Funnel.
- Open **Settings → Data → Security** on the PC. Both locks default to off. Enable the token lock or create a strong, unique password. If both are enabled, either can unlock the studio. Direct access on the host is exempt by default.
- Startup logs omit the token. Use **Security** on the PC or, for generated tokens, `ComfyUI_windows_portable/ComfyUI/custom_nodes/local_mobile_editor/data/auth-token.txt`. `LCIM_AUTH_TOKEN` can override the file. Keep `editor-config.json`, `data/` and backups private.
- If locked out, turn off Serve with `Remote-Access-Off.bat` first. `Reset-Auth.bat` removes the lock configuration and saved passwords, turning both locks off. It leaves the token unchanged. Configure security again before reconnecting remotely.

### Photo data

Images and prompts may appear in inputs, outputs, logs and browser storage. Analysis sends content to the configured VLM endpoint. Keep Ollama on the PC for local processing. Optional web reference search defaults to off and can send queries externally. Back up your work before permanent cleanup.

## 中文

请通过 [GitHub Security](https://github.com/nguyenminhhieu19nht/Yuuri-EDA/security) 私下报告安全问题。请勿公开照片、日志、令牌或设备地址。仅向受信任的设备开放 Tailscale Serve。请先在电脑的设置中启用访问锁。启动日志不会显示令牌，请查看本机安全设置或本地 `data/auth-token.txt` 文件。
