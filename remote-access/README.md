# Yuuri-EDA · Tailscale Serve

[Tiếng Việt](#tiếng-việt) · [English](#english)

## Tiếng Việt

1. Cài [Tailscale](https://tailscale.com/download) trên PC Windows và điện thoại. Đăng nhập cùng tài khoản, kết nối cả hai vào cùng tailnet và giới hạn quyền truy cập cho thiết bị tin cậy.
2. Tại thư mục gốc, chạy `Start-Yuuri-EDA.bat`. Mở [studio trên PC](http://127.0.0.1:8188/mobile) và bật khóa trong **Cài đặt → Dữ liệu → Bảo mật**. Đọc [chính sách bảo mật](../SECURITY.md) trước khi tiếp tục.
3. Chạy `Remote-Access-On.bat`. Xem địa chỉ HTTPS bằng `tailscale serve status`. Trên điện thoại, mở địa chỉ đó kèm `/mobile`, ví dụ `https://<máy>.<tailnet>.ts.net/mobile`. Giữ PC hoạt động và kết nối Tailscale trong khi sử dụng.
4. Khi xong, chạy `Remote-Access-Off.bat` trên PC để tắt chia sẻ. Studio cục bộ vẫn hoạt động.

Serve chuyển tiếp cả máy chủ ComfyUI. Không dùng Funnel hay mở cổng router. Nếu script báo cổng 443 đang được dùng hoặc có thiết bị thuộc tài khoản khác, xem lại cấu hình Serve và quyền truy cập tailnet. Giữ địa chỉ riêng tư. Nếu trang không tải, kiểm tra studio trên PC trước rồi kiểm tra trạng thái **Connected** ở cả hai thiết bị.

## English

1. Install [Tailscale](https://tailscale.com/download) on the Windows PC and phone. Sign in with the same account, connect both to the same tailnet and restrict access to trusted devices.
2. Run `Start-Yuuri-EDA.bat` in the project root. Open [the studio on the PC](http://127.0.0.1:8188/mobile) and enable a lock under **Settings → Data → Security**. Read the [security policy](../SECURITY.md#english) first.
3. Run `Remote-Access-On.bat`. Find the HTTPS address with `tailscale serve status`. On the phone, append `/mobile` to that address, for example `https://<machine>.<tailnet>.ts.net/mobile`. Keep the PC awake and Tailscale connected while editing.
4. Run `Remote-Access-Off.bat` on the PC when finished. The local studio remains available.

Serve forwards the whole ComfyUI server. Avoid Funnel and router port forwarding. If the script reports another service on port 443 or devices owned by another account, review Serve and tailnet access rules. Keep the address private. If the page fails to load, check the studio on the PC first, then check that both devices show **Connected**.
