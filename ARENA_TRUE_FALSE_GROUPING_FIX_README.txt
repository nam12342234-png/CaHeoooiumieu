SỬA LỖI NHÓM CÂU ĐÚNG / SAI – COUPLE STUDY HUB

NGUYÊN NHÂN
File random 100 câu cũ được rút ngẫu nhiên từ 295 dòng thô trước khi ghép nhóm. Trong dữ liệu gốc, a/b/c/d của một câu Đúng/Sai nằm ở 4 dòng riêng. Rút từng dòng riêng khiến nhiều nhóm chỉ còn 1–3 ý; Arena không thể tự tạo lại các ý đã bị bỏ khỏi file.

BẢN SỬA
- Gộp nhận định a/b/c/d theo phần dẫn chung kể cả khi các dòng không đứng cạnh nhau.
- Khôi phục nhóm từ dữ liệu Firestore đời trước nếu mỗi dòng đã được chuẩn hóa thành một câu Đúng/Sai một ý và vẫn còn nguyên câu văn gốc.
- Không đưa nhóm cũ bị thiếu ý vào trận như thể đó là câu đủ 4 ý.
- Khi nhập file cũ thiếu ý, hiển thị thông báo hướng dẫn thay vì nhập âm thầm.
- Đổi cache Service Worker sang v10.

QUAN TRỌNG – CÁCH DÙNG
1. Ghi đè js/arena.js và sw.js bằng bản Patch (hoặc triển khai toàn bộ bản Full).
2. Trong Đấu trường, xóa bộ đề “random 100 câu” cũ đang bị thiếu nhận định.
3. Nhập file Tin12_Random_100_cau_DungSai_du_4_y.json đi kèm.
4. Tạo một trận mới. Các phòng đang chạy dở có thể tiếp tục dùng dữ liệu cũ, vì vậy nên tạo phòng mới sau cập nhật.

FILE RANDOM MỚI
100 mục được chọn sau khi ghép nhóm từ ngân hàng 295 dòng. Trong file có 9 câu Đúng/Sai, mỗi câu đủ a, b, c, d; các câu ABCD còn lại cũng được giữ nguyên.
