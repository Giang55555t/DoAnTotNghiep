# API phiên ghi nhận

Từ thư mục gốc, chạy `npm run build` rồi `npm start -w @bug-repro/api` để chỉ mở API. Tiến trình lắng nghe trên `127.0.0.1`, cổng mặc định `4000` có thể đổi bằng `API_PORT`.

| Phương thức | Đường dẫn | Kết quả |
| --- | --- | --- |
| GET | `/api/health` | Kiểm tra tiến trình HTTP |
| POST | `/api/sessions` | Nhận một `RecordedSession` hoàn chỉnh dạng JSON, tối đa 2 MiB |
| POST | `/api/sessions/batches` | Gửi từng phần của một phiên lớn, HTTP 202 khi đang chờ phần kế tiếp |
| GET | `/api/sessions` | Mảng các phiên đã lưu, mới nhất trước |
| GET | `/api/sessions/:id` | Một phiên hoặc HTTP 404 |

Phiên có mã từ 1 đến 128 ký tự chữ và số ASCII, gạch dưới, gạch ngang và dấu chấm, ký tự đầu không được là dấu chấm. API kiểm tra cấu trúc, che dữ liệu theo quy tắc của `@bug-repro/shared` và gộp bản ghi giống nhau theo `eventId`, `errorId`. Lần đầu lưu trả HTTP 201, gửi lại cùng nội dung trả HTTP 200. Cùng mã nhưng khác nội dung trả HTTP 409. SDK cần hoàn tất phiên trước khi gửi.

## Gửi phiên lớn

Với endpoint kết thúc bằng `/api/sessions`, SDK chia chuỗi JSON dài hơn 65.536 đơn vị UTF-16 thành các phần theo thứ tự. Mỗi POST đến `/api/sessions/batches` gồm `uploadId` (UUID), `index` (từ 0), `total` và `chunk`. API giữ tối đa 8 lượt gửi dở trong bộ nhớ, mỗi lượt tối đa 64 phần và 2 MiB UTF-8 sau khi ghép. Dữ liệu dở hết hạn sau 60 giây không hoạt động.

Phần trùng khớp được chấp nhận, phần xung đột trả 409. Khi bộ đệm mất hoặc hết hạn, HTTP 410 khiến SDK thử gửi từ đầu một lần. Chỉ sau khi nhận đủ các phần, API mới kiểm tra, che dữ liệu và lưu nguyên phiên bằng cùng quy tắc chống trùng của POST thông thường.

## Lưu trữ

- Mặc định mỗi phiên là một tệp JSON trong `apps/api/.data/`. Đổi thư mục bằng `API_DATA_DIR`. Hệ thống tệp cần hỗ trợ liên kết cứng để các lượt gửi đồng thời không ghi đè nhau.
- Khi có `API_DATABASE_URL`, API dùng PostgreSQL và tự tạo bảng `recorder_sessions` trong lần truy cập dữ liệu đầu tiên. Mỗi hàng chứa một phiên JSONB bất biến với khóa chính `session_id`. Thiết kế này đơn giản hơn mô hình tách bảng sự kiện của đặc tả MVP và chỉ ghi vào cơ sở dữ liệu khi đã nhận đủ phiên. Khi PostgreSQL gặp lỗi, API trả HTTP 500.
- Dùng `API_TEST_DATABASE_URL` trỏ đến cơ sở dữ liệu kiểm thử riêng để bật bài kiểm thử PostgreSQL khi chạy `npm test`. Bài kiểm thử tự xóa hàng do nó tạo và giữ lại bảng.

API dành cho môi trường demo cục bộ, chưa có xác thực, phân trang hay tự xóa dữ liệu hết hạn. CORS mặc định cho phép HTTP từ `localhost` và `127.0.0.1` ở hai cổng 3000, 3100. Chỉ dùng dữ liệu giả lập.
