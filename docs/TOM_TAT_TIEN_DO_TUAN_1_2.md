# Tóm tắt tiến độ đồ án (Mốc Tuần 1–2 / ~15%)

- **Tên đề tài:** Hệ thống ghi nhận thao tác người dùng và tự động tạo mã kiểm thử Playwright để hỗ trợ tái hiện lỗi trên ứng dụng web.
- **Người thực hiện:** Đỗ Văn Tuyên (MSV 1771020734, lớp CNTT 17-08) — **Giảng viên hướng dẫn:** Ths. Nguyễn Trọng Anh.
- **Thời gian thực hiện:** 12 tuần (1 sinh viên) — **Công nghệ:** TypeScript, Node.js, React, PostgreSQL, Playwright Test.

## 1. Bài toán và ví dụ lỗi
- Báo cáo lỗi từ người dùng thường chỉ có ảnh chụp màn hình hoặc mô tả ngắn, thiếu trình tự thao tác, dữ liệu đầu vào và bối cảnh lỗi.
- Lập trình viên mất nhiều thời gian suy đoán để tái hiện lỗi và viết lại kịch bản kiểm thử hồi quy.
- **Ví dụ minh họa:** Người dùng thêm sản phẩm vào giỏ hàng → nhập mã giảm giá → đi tới thanh toán → nhấn nút thanh toán và phát sinh lỗi, nhưng không rõ thao tác và dữ liệu trước đó.
- **Giới hạn trách nhiệm hệ thống:** Chỉ **hỗ trợ tái hiện lỗi** và lưu bằng chứng chạy lại; **không** tự xác định nguyên nhân gốc và **không** tự suy luận đầy đủ kết quả mong đợi (assertion).

## 2. Điểm khác biệt so với công cụ có sẵn
- Gắn lỗi runtime quan sát được (lỗi JavaScript, Promise bị từ chối, lỗi mạng/HTTP) vào đúng phiên và bước thao tác liên quan.
- Chuẩn hóa sự kiện và đánh dấu rõ bước thiếu dữ liệu hoặc locator chưa duy nhất thay vì tự đoán âm thầm.
- Che dữ liệu nhạy cảm (mật khẩu, token, số thẻ) ngay tại trình duyệt và thay bằng biến tham số khi sinh mã ở giai đoạn sau.
- Quản lý phiên, mã kiểm thử sinh ra, lịch sử chạy và đối chiếu dấu hiệu lỗi trên một nền tảng thống nhất.

## 3. Phạm vi MVP
- **Luồng chính:** Ghi nhận phiên → chuẩn hóa sự kiện → sinh mã Playwright (`.spec.ts`) → chạy lại → đối chiếu dấu hiệu lỗi → che dữ liệu nhạy cảm.
- **Sự kiện hỗ trợ:** `click`, `fill`, `select`, `check`, điều hướng (`navigate`).
- **Thứ tự ưu tiên locator:** `data-testid` → `role` → `label` → `id` → CSS selector.
- **Ngoài phạm vi MVP:** Kéo thả, CAPTCHA, iframe khác nguồn, canvas, tải tệp, đa trình duyệt, tích hợp CI/CD, AI sinh mã hoặc tự sửa mã nguồn.

## 4. Đã hoàn thành (Tuần 1–2)
- Hoàn thiện đề cương và bản nháp tài liệu yêu cầu nghiệp vụ ([BRD](file:./BRD_He_thong_ghi_nhan_thao_tac_va_sinh_ma_kiem_thu.md)).
- Khảo sát sơ bộ 6 công cụ liên quan ([KHAO_SAT_6_CONG_CU.md](./KHAO_SAT_6_CONG_CU.md)).
- Đặc tả cấu trúc dữ liệu sự kiện, phiên, bản ghi lỗi, biểu diễn trung gian (IR) và vẽ sơ đồ kiến trúc ([KIEN_TRUC_VA_DAC_TA_DU_LIEU.md](./KIEN_TRUC_VA_DAC_TA_DU_LIEU.md)).
- Tạo mã khung demo tối thiểu (website mẫu 1 trang có lỗi JavaScript cố ý + Recorder SDK tối thiểu ghi `click`, `fill`, điều hướng, lỗi JS, che mật khẩu và in JSON ra console).

## 5. Kế hoạch các tuần tiếp theo (chưa hoàn thành ở mốc báo cáo này)
- **Tuần 3–4:** Hoàn thiện Recorder SDK (`select`, `check`, lỗi Promise/mạng, batch và retry khi mất kết nối tạm thời).
- **Tuần 5–6:** Xây dựng Backend API (Node.js), PostgreSQL (chống ghi trùng theo mã sự kiện) và giao diện quản lý (React).
- **Tuần 7–8:** Xây dựng bộ chuẩn hóa sự kiện → IR, bộ sinh mã Playwright `.spec.ts` và chuẩn bị khung đo đánh giá.
- **Tuần 9–10:** Xây dựng bộ thực thi Playwright trong môi trường cô lập và bộ đối chiếu dấu hiệu lỗi.
- **Tuần 11–12:** Thực nghiệm tập tình huống lỗi, đo các chỉ số hiệu quả (**tất cả số liệu đo sẽ thực hiện và ghi nhận ở Tuần 11–12**), hoàn thiện báo cáo và bảo vệ.

## 6. Rủi ro chính và biện pháp
- **Phạm vi quá rộng so với 12 tuần:** Khóa chặt phạm vi MVP, chuyển dashboard nâng cao và trace sang phần mở rộng nếu còn thời gian.
- **Locator biến động khi giao diện đổi:** Ưu tiên locator ngữ nghĩa và đánh dấu bước không duy nhất để người dùng xác nhận.
- **Che dữ liệu làm mất lỗi phụ thuộc đầu vào:** Thay bằng biến tham số thử nghiệm khi sinh mã và ghi nhận rõ giới hạn trong báo cáo.
- **Nhầm lẫn trùng với Playwright Codegen:** Dùng Codegen làm mốc so sánh (baseline) và nhấn mạnh phần gắn lỗi, chuẩn hóa, che dữ liệu và đối chiếu dấu hiệu lỗi.
