# Khảo sát các công cụ và dự án tham khảo

**Nguyên tắc Clean-Room:** Chỉ khảo sát để học ý tưởng thiết kế, ưu/nhược điểm và trường hợp biên cần xử lý. Toàn bộ cấu trúc dữ liệu, quy tắc xử lý và mã nguồn của đồ án đều tự thiết kế và viết mới bằng TypeScript.

## 1. Bảng so sánh 6 công cụ tham khảo

| Công cụ | Ghi / sinh mã gì | Có ghi lỗi không | Có đối chiếu khi chạy lại không | Hạn chế so với đề tài | Giấy phép |
| --- | --- | --- | --- | --- | --- |
| **rrweb** | Ghi thay đổi DOM tuần tự hóa kèm mốc thời gian để phát lại; không sinh mã kiểm thử | Có cơ chế plugin, có plugin XHR/fetch (hữu ích ghi lỗi mạng) | Không | Lưu toàn bộ DOM nên dữ liệu nặng; không tập trung thao tác cấp cao (`click`, `fill`, `select`); không sinh mã Playwright | `[chưa xác minh]` |
| **Playwright Codegen** | Ghi thao tác trình duyệt và sinh mã Playwright Test dùng bộ chọn locator của Playwright | Không | Không | Không hiểu ý định nghiệp vụ; không gắn lỗi runtime với phiên; người dùng phải tự bỏ bước thừa và thêm assertion | `[chưa xác minh]` |
| **DeploySentinel Recorder** | Ghi `click`, nhập phím, cuộn, đổi kích thước cửa sổ; sinh script Cypress, Playwright, Puppeteer | Không | Không | Chạy dạng tiện ích trình duyệt; không có nền tảng quản lý phiên/lịch sử; không ghi lỗi JS/mạng | `[chưa xác minh]` |
| **json-to-playwright** | Nhận bản ghi JSON (tiêu đề và danh sách bước) để sinh script Playwright | Không | Không | Không tự ghi trên trình duyệt; chưa rõ cách xử lý locator, gộp nhập liệu và điều hướng `[chưa xác minh]` | `[chưa xác minh]` |
| **recast** | Biên dịch bản ghi JSON qua biểu diễn trung gian (IR) sang Playwright TypeScript hoặc Python | Không | Không | Viết bằng Go; không có SDK ghi phiên từ trình duyệt; đầu vào phụ thuộc định dạng cố định | `[chưa xác minh]` |
| **QA Wolf (bản cũ)** | Ghi thao tác bằng `rrweb` để sinh test Playwright + Jest | `[chưa xác minh]` | Không | Hướng tới Node 10/12 đã cũ; không có cơ chế đối chiếu dấu hiệu lỗi khi chạy lại | `BSD-3-Clause` |

## 2. Ghi chú rút ra cho thiết kế hệ thống

- **rrweb:**
  - *Đáng học:* Cơ chế gắn định danh nút DOM, tuần tự hóa kèm mốc thời gian và tách plugin ghi XHR/fetch.
  - *Trường hợp biên cần xử lý:* DOM thay đổi liên tục trước khi click, request lỗi không có thân phản hồi, mất sự kiện khi chuyển hoặc tải lại trang.
- **Playwright Codegen:**
  - *Đáng học:* Ưu tiên locator ngữ nghĩa dễ bảo trì thay vì CSS selector dài.
  - *Trường hợp biên cần xử lý:* Chuỗi thao tác thừa/lặp, locator không duy nhất trên danh sách động, người dùng thao tác nhanh hơn tốc độ render.
- **DeploySentinel Recorder:**
  - *Đáng học:* Thu thập nhiều ứng viên selector (`id`, `class`, `aria-label`, `alt`, `name`, `data-testid`) ngay tại thời điểm tương tác.
  - *Trường hợp biên cần xử lý:* Cuộn hoặc đổi kích thước cửa sổ xen kẽ nhập liệu, trùng thuộc tính `name` giữa nhiều form.
- **json-to-playwright:**
  - *Đáng học:* Tách riêng hàm biến đổi JSON thành mã kiểm thử để dễ viết unit test; tách tùy chọn chỉ sinh phần hành động.
  - *Trường hợp biên cần xử lý:* Thiếu trường bắt buộc trong JSON đầu vào, chuỗi nhập liệu chứa ký tự đặc biệt gây lỗi cú pháp.
- **recast:**
  - *Đáng học:* Kiến trúc 3 tầng (phân tích → IR JSON chuẩn hóa → sinh mã) và kiểm thử bộ sinh mã bằng golden file.
  - *Trường hợp biên cần xử lý:* Sai lệch schema giữa dữ liệu thô và IR, thay đổi định dạng đầu ra khi thêm quy tắc mới.
- **QA Wolf (bản cũ):**
  - *Đáng học:* Luồng ghi nhận phiên → sinh mã kiểm thử → cho phép chỉnh sửa thủ công → chạy lại.
  - *Trường hợp biên cần xử lý:* Mã sau khi chỉnh tay bị lệch khỏi phiên gốc, không tái lập được nếu thiếu dữ liệu nền.
