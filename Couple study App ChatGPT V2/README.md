# Couple Study Hub — Anime Pastel Edition

Bản giao diện được làm lại từ bộ mã gốc bạn cung cấp. Các module chức năng và cấu hình Firebase hiện tại được giữ lại; thay đổi chính tập trung vào HTML/CSS và cách hiển thị hình minh họa.

## Cấu trúc

- `index.html` — giao diện chính, màn hình khóa, hồ sơ, tâm trạng và bố cục dashboard.
- `js/` — các module Firebase, chat, kho mini-game, đấu trường, thời khóa biểu và không gian học tập cá nhân.
- `assets/` — 5 hình minh họa đã chuyển sang WebP để giảm dung lượng tải.
- `manifest.json` — cấu hình PWA.

## Triển khai lên Vercel

1. Giải nén ZIP này.
2. Đưa **toàn bộ nội dung bên trong ZIP** vào thư mục gốc của repository GitHub đang nối với Vercel (không chỉ đưa riêng `index.html`).
3. Giữ nguyên cấu trúc `js/` và `assets/`.
4. Commit và push lên GitHub; Vercel sẽ tự tạo deployment mới nếu repository đã bật tự động triển khai.
5. Mở URL Vercel, tải lại cứng trang bằng `Ctrl + F5` để tránh dùng cache giao diện cũ.

## Ghi chú

- Không thay `projectId`, Firebase config hoặc Firestore rules hiện tại.
- Chức năng đồng bộ realtime cần Internet và quyền Firestore hợp lệ trong Firebase project của bạn.
- Không xóa thư mục `assets/`: banner, hình mèo/cá mập và tranh cúp của giao diện nằm trong đó.
