# Couple Study Hub — Anime Pastel Edition

Bản giao diện mới được làm theo phong cách anime pastel tím/lavender dựa trên ảnh tham khảo. Toàn bộ cấu trúc chức năng hiện có được giữ nguyên; thay đổi chính nằm ở lớp CSS và bố cục responsive.

## Cấu trúc

- `index.html` — giao diện và điểm khởi chạy ứng dụng.
- `manifest.json` — cấu hình PWA.
- `js/store.js` — Firebase, dữ liệu và đồng bộ realtime.
- `js/personal.js` — góc học tập riêng của từng người.
- `js/shared.js` — chat chung, gửi file, mini-game và công cụ nhanh.
- `js/arena.js` — đấu trường học tập hai người.
- `js/timegrid.js` — thời khóa biểu cá nhân.

## Chạy thử

Ứng dụng dùng ES Modules và Firebase nên cần chạy qua một máy chủ web (không mở trực tiếp `file://`). Có thể dùng VS Code Live Server hoặc chạy:

```bash
python -m http.server 8080
```

Sau đó mở `http://localhost:8080`.

## Đưa lên hosting

Tải toàn bộ nội dung thư mục này lên cùng một thư mục trên hosting hỗ trợ HTTPS (ví dụ Firebase Hosting hoặc GitHub Pages). Giữ nguyên cấu trúc `js/` vì các module được import theo đường dẫn này.

## Những tính năng được giữ lại

- Chọn hồ sơ và khóa riêng từng người, đổi mật khẩu và khôi phục.
- Đổi avatar riêng cho CaHeoo và Tiểu•๑miêu❥.
- Ghi chú tâm trạng của từng người, hiển thị đồng bộ.
- Gửi tín hiệu nhắc học, bật thông báo trình duyệt.
- Góc chung: chat realtime, gửi ảnh/tệp, giao bài tập, mini-game.
- Đấu trường học tập 2 người, tạo/chọn bộ đề, thi nhanh và ghép cặp.
- Góc cá nhân: thời khóa biểu, lịch học, bài tập/file, nhật ký câu sai, sơ đồ tư duy, mô hình 3D.

## Lưu ý

Dữ liệu realtime tiếp tục dùng Firebase project đã cấu hình trong `js/store.js`. Quyền truy cập Firestore và cấu hình bảo mật của Firebase vẫn do chủ project quản lý; bản giao diện không tự thay đổi Firestore Security Rules.

## Performance Upgrade — Balanced

- Firestore uses persistent IndexedDB cache when the browser supports it; unsupported/private browsing environments fall back to memory cache.
- `sw.js` caches the app shell and local assets, refreshes navigations from the network, and serves the cached app shell when offline.
- Images in dynamically rendered content use native lazy loading.
- The 3D model viewer is loaded only when a page containing a `<model-viewer>` is opened.
- Reduced-motion preferences are respected, and mobile glass blur effects are reduced to lower rendering cost.

**Note:** Run the site over HTTPS (or `localhost`) to enable the service worker. The first visit needs an internet connection to download the app shell and Firebase modules. Firestore realtime updates still require a connection; cached documents may be available offline, but offline writes and cross-device sync should be checked on the actual deployment/browser before relying on them.

When changing the static app files in a future release, update `CACHE_NAME` in `sw.js` (for example, `couple-study-hub-static-v2`) so devices install the new cache version.
