COUPLE STUDY HUB — ARENA QUESTION TYPES + FULLSCREEN UPGRADE

BẢN NÂNG CẤP
- Nhận dạng câu hỏi trắc nghiệm nhiều lựa chọn (ABCD).
- Nhận dạng câu Đúng/Sai theo nhóm: hiển thị toàn bộ nhận định a/b/c/d trong cùng một câu; người chơi chọn Đúng hoặc Sai cho từng nhận định rồi nộp một lần.
- Tự nhóm định dạng cũ gồm nhiều dòng riêng có cùng phần dẫn và nhãn (a), (b), (c), (d) thành một câu Đúng/Sai nhóm khi các dòng nằm liền nhau.
- Nhận dạng câu trả lời ngắn và chấp nhận nhiều đáp án tương đương.
- Giữ dữ liệu term/meaning để chế độ Ghép cặp cũ tiếp tục hoạt động.
- Thêm thanh điều khiển toàn màn hình trong phòng đấu: Toàn màn hình, Thu nhỏ và Thoát.
- Nếu trình duyệt không hỗ trợ Fullscreen API (một số trình duyệt iOS/nhúng), Arena dùng chế độ toàn màn hình tương thích trong trang. Phím Esc cũng thu nhỏ chế độ dự phòng.
- Tăng phiên bản Service Worker cache lên v9 để thiết bị nhận arena.js/index.html mới.

ĐỊNH DẠNG JSON ĐƯỢC HỖ TRỢ

1) Trắc nghiệm ABCD:
{
  "id": 1,
  "question": "Câu hỏi?",
  "options": ["A", "B", "C", "D"],
  "answerIndex": 0,
  "explanation": "Giải thích đáp án."
}

2) Một câu Đúng/Sai có nhiều nhận định:
{
  "id": 2,
  "type": "true_false",
  "question": "Đánh giá các nhận định sau:",
  "statements": [
    {"label": "a", "text": "Nhận định a", "answer": true},
    {"label": "b", "text": "Nhận định b", "answer": false},
    {"label": "c", "text": "Nhận định c", "answer": true},
    {"label": "d", "text": "Nhận định d", "answer": false}
  ],
  "explanation": "Giải thích chung."
}

Các giá trị đáp án Đúng/Sai có thể dùng true/false, 1/0, hoặc chuỗi Đúng/Sai, Đ/S, true/false.
Có thể đặt mảng đáp án trong trường answers, correctAnswers, expectedAnswers hoặc answer.

3) Trả lời ngắn:
{
  "id": 3,
  "type": "short_answer",
  "question": "HTML viết tắt của cụm từ nào?",
  "acceptedAnswers": ["Hyper Text Markup Language", "Hypertext Markup Language"],
  "explanation": "HTML là Hyper Text Markup Language."
}

Đáp án ngắn được so sánh không phân biệt chữ hoa/chữ thường, dấu tiếng Việt, dấu câu thông dụng và khoảng trắng thừa. Nên cung cấp các biến thể đáp án hợp lệ trong acceptedAnswers.

TƯƠNG THÍCH
- Phòng đang hoạt động theo định dạng cũ (questionFormatVersion 1) vẫn giữ cách đánh chỉ số cũ để không lệch dữ liệu trận đang diễn ra.
- Phòng tạo mới dùng questionFormatVersion 2 và nhận diện cả ba dạng câu hỏi.
- Dữ liệu cặp ghép term/meaning cũ được giữ nguyên thứ tự ở cấp câu hỏi để không làm sai pairIndices đã lưu.
- Giới hạn nhập bộ đề 200 mục sau khi nhóm các nhận định Đúng/Sai vẫn được giữ nguyên.

CÁCH CẬP NHẬT
1. Sao lưu dự án hiện tại.
2. Giải nén bản Full và thay toàn bộ mã nguồn; hoặc giải nén Patch vào đúng thư mục dự án để ghi đè 3 file: js/arena.js, index.html, sw.js.
3. Triển khai lại lên hosting HTTPS.
4. Đóng rồi mở lại PWA/trình duyệt. Nếu vẫn thấy code cũ, xóa cache trang hoặc gỡ lối tắt PWA cũ rồi thêm lại.

KIỂM TRA ĐÃ THỰC HIỆN
- Node.js syntax check cho toàn bộ module JS và Service Worker.
- Kiểm tra bộ câu Tin học 12 (295 dòng): 191 câu ABCD + 104 nhận định Đúng/Sai được gộp thành 26 câu nhóm, mỗi câu có 4 nhận định; tổng 217 mục thi đấu sau nhóm.
- Kiểm tra giữ lại 295 cặp term/meaning, trong đó 104 cặp được lưu dưới các câu Đúng/Sai nhóm.
- Kiểm tra câu trả lời ngắn có nhiều đáp án, câu Đúng/Sai nhóm, câu Đúng/Sai nhị phân và tính điểm một lần cho cả nhóm.
- Kiểm tra parser HTML và tính toàn vẹn ZIP.

GIỚI HẠN KIỂM THỬ
Chưa chạy thử trực tiếp trên Firebase production bằng hai tài khoản/thiết bị thật. Hành vi Fullscreen API native và giao diện trên thiết bị thực tế cần xác nhận sau khi triển khai; chế độ CSS fallback được bổ sung cho các trình duyệt không hỗ trợ API.
