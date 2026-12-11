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
- Đấu trường học tập 2 người hoặc solo, tạo/chọn bộ đề, thi nhanh, streak và ghép cặp.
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

When changing the static app files in a future release, update `CACHE_NAME` in `sw.js` (for example, `couple-study-hub-static-v3`) so devices install the new cache version.

## Feature Upgrade — Arena, Chat, Tasks & PWA

- **Arena solo:** mỗi bộ đề có thêm nút `Chơi solo`; hỗ trợ thi nhanh, streak và ghép cặp. Chế độ solo chạy cục bộ trên thiết bị, không tạo phòng Firestore và không ảnh hưởng điểm trận đấu 2 người.
- **Messenger-style chat:** bong bóng tin nhắn trái/phải theo người gửi, avatar/tên, thời gian, gửi ảnh/tệp, nhập nhiều dòng (Enter để gửi, Shift+Enter xuống dòng) và giữ vị trí đọc khi tải tin cũ. Tổng dung lượng tệp đính kèm trong một tin nhắn được giới hạn 500 KB để tránh vượt giới hạn Firestore.
- **Mini-game:** đổi tên và danh mục từ nút bút chì; tên dài tự xuống dòng đầy đủ trên màn hình nhỏ.
- **Giao nhiệm vụ game:** trong hộp thoại giao bài cho người còn lại hoặc hộp thoại thêm bài tập cá nhân, chọn loại `Nhiệm vụ mini-game`, chọn trò chơi và lưu/gửi. Bài được lưu trong collection `assignments` cùng `gameId` và `gameTitle`; dữ liệu bài tập cũ vẫn hiển thị như trước.
- **Đổi tên hồ sơ:** nút bút chì cạnh từng tên lưu tên mới vào tài liệu profile Firestore và đồng bộ sang thiết bị còn lại.
- **Quick Search:** tìm cả bài tập, lịch học, nhật ký câu sai, sơ đồ tư duy, mô hình 3D, tin nhắn và mini-game; không phân biệt dấu tiếng Việt. Chọn kết quả để chuyển tới đúng khu vực và đánh dấu mục cần tìm.
- **Cài ứng dụng:** manifest có icon Android/desktop và Apple Touch Icon; nút `Cài app` gọi hộp thoại cài đặt của trình duyệt khi có hỗ trợ hoặc hướng dẫn thêm vào màn hình chính.
- **Thông báo:** khi được cấp quyền, app dùng Service Worker để hiện thông báo cho tin nhắn, bài tập, mini-game và tín hiệu nhắc học khi trang/PWA còn hoạt động nền. Service Worker đã có bộ xử lý sự kiện Web Push, nhưng để gửi thông báo khi ứng dụng đã đóng hoàn toàn vẫn cần thiết lập nhà cung cấp push, VAPID và máy chủ/Cloud Functions gửi thông báo.

### Quyền và điều kiện trình duyệt

- PWA và Service Worker cần HTTPS (localhost được chấp nhận khi phát triển). Cài trên từng thiết bị riêng; thông báo cũng cần được cấp quyền riêng trên từng thiết bị.
- Trên iPhone/iPad, dùng Safari để thêm ứng dụng vào Màn hình chính; khả năng thông báo web phụ thuộc phiên bản iOS/iPadOS và việc chạy ứng dụng đã cài.
- Giao diện tĩnh được cache để tải lại nhanh hơn; các module Firebase và thư viện CDN vẫn phụ thuộc mạng ở lần tải/khởi chạy, vì vậy đây chưa phải chế độ ngoại tuyến hoàn chỉnh.
- Các kiểm tra đã chạy trong bản này: cú pháp toàn bộ JavaScript module, cú pháp Service Worker, parse JSON manifest và kiểm tra mọi đường dẫn tài nguyên được precache. Chưa thể xác nhận push khi app đóng hoặc kiểm thử đồng bộ Firestore trên hai thiết bị thật nếu chưa cấu hình dịch vụ push và môi trường Firebase đang triển khai.

## Mobile hotfix — Chat composer & isolated Arena screen

- **Chat screen:** the bottom app dock is hidden while chatting; a back-to-home control is shown in the conversation header. The message feed scrolls independently, while the composer remains in the visible bottom area. The layout uses the visual viewport height so the composer can move above the on-screen keyboard where the browser reports keyboard-resized viewport dimensions.
- **Arena screen:** the Arena now renders into a dedicated `#arena-screen-root`. The mobile Arena route mounts directly into this screen and CSS hides any sibling/shared-dashboard content. Realtime profile/message updates no longer replace the active Arena screen with the shared dashboard.
- **PWA cache:** the Service Worker cache name is bumped to `v3-mobile-chat-arena-fix` so devices can replace the previously cached JavaScript/HTML with this hotfix.
- **Verification in this hotfix:** JavaScript module and inline-module syntax checks, CSS parsing, duplicate static ID scan, and browser layout tests at 320, 360, 390 and 430 CSS-pixel widths. The chat composer stayed within the viewport, the message feed remained independently scrollable, and chat/mini-game siblings were hidden on the Arena route. A simulated reduced visual viewport also kept the composer visible. Live Firestore behavior still needs a real deployment/device check.
