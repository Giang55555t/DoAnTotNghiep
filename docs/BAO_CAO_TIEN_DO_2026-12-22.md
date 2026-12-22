# Báo cáo tiến độ đồ án tốt nghiệp

**Ngày báo cáo** 22/12/2026

**Đề tài** Hệ thống ghi nhận thao tác người dùng và tự động tạo mã kiểm thử Playwright để hỗ trợ tái hiện lỗi trên ứng dụng web

**Sinh viên** Đỗ Văn Tuyên · MSV 1771020734 · Lớp CNTT 17-08

**Giảng viên hướng dẫn** ThS. Nguyễn Trọng Anh

## 1. Tiến độ so với lần báo cáo trước

Ở mốc tuần 1–2, bản thử nghiệm ghi thao tác trên một trang và in dữ liệu JSON ra console. Đến ngày 22/12, hệ thống đã lưu được phiên, liên kết thao tác với lỗi, sinh tệp kiểm thử Playwright và chạy lại trên hai phiên bản của Demo Shop. Người dùng có thể xem kết quả từng bước và tải bằng chứng từ giao diện quản lý.

## 2. Các chức năng đã hoàn thành

- **Ghi phiên.** SDK ghi thao tác nhấn, nhập liệu, chọn giá trị, đánh dấu và điều hướng. SDK thu thập lỗi JavaScript, Promise bị từ chối, lỗi mạng và lỗi nghiệp vụ do ứng dụng báo.
- **Bảo vệ dữ liệu.** SDK che trường nhạy cảm trước khi gửi, khôi phục phiên khi tải lại cùng thẻ và thử gửi lại khi có mạng. API xử lý yêu cầu trùng và hỗ trợ lưu tệp hoặc PostgreSQL.
- **Sinh mã.** Hệ thống sắp xếp và gộp sự kiện, chọn cách định vị phần tử, đánh dấu bước thiếu dữ liệu rồi xuất tệp TypeScript. Người dùng có thể nhập dữ liệu thử cho từng lần chạy.
- **Chạy lại.** Dashboard dùng Playwright thực thi các bước đã chuẩn hóa trên cửa hàng riêng. Lịch sử hiển thị thời gian, dấu hiệu lỗi và kết quả kiểm tra giảm giá, tạo đơn, tổng tiền. Có thể tải kết quả dạng JSON.

## 3. Tình huống minh họa khi báo cáo

Thêm sản phẩm giá 180.000 đồng, áp mã SALE10, chọn thanh toán khi nhận hàng và xác nhận đặt hàng. Bản có lỗi trả HTTP 500 tại bước thanh toán. Bản sửa tạo được đơn với tổng tiền 177.000 đồng, bằng giá gốc trừ 18.000 đồng giảm giá và cộng 15.000 đồng phí giao hàng.

Trên Dashboard, mở lịch sử hai lần chạy để đối chiếu bước gây lỗi, trạng thái tạo đơn và giá trị dự kiến với giá trị thực tế. Nếu máy chủ trả HTTP 200 nhưng tính sai tiền, kiểm tra nghiệp vụ vẫn báo không đạt.

## 4. Kết quả kiểm thử và thực nghiệm

**Kiểm thử chức năng.** Cả 69 bài Vitest đều đạt, gồm kiểm thử tích hợp PostgreSQL 16. Kiểm thử trình duyệt đã xác nhận việc che mật khẩu, khôi phục sau mất mạng, gửi lại không trùng phiên và chạy tệp Playwright do hệ thống sinh ra.

**Thiết kế thực nghiệm.** Mỗi công cụ ghi ba lần cho từng tình huống trong bốn lỗi mẫu gồm thanh toán với SALE10, xem khuyến mãi, kiểm tra tồn kho và từ chối sai mã SAVE20. Tổng cộng 24 tệp được chạy trên cả bản lỗi và bản sửa, tương ứng 48 lượt. Dữ liệu cửa hàng được đặt lại trước mỗi lượt.

| Chỉ số | Bug Repro Recorder | Playwright Codegen |
| --- | ---: | ---: |
| Bước khớp với kịch bản chuẩn | 63/63 | Không đo |
| Tệp qua kiểm tra kiểu và chạy hết trên hai bản | 12/12 | 12/12 |
| Lượt tái hiện đúng dấu hiệu lỗi | 12/12 | 12/12 |
| Lượt đạt kết quả mong đợi trên bản sửa | 12/12 | 12/12 |
| Trung vị thời gian thực thi tệp | 179 ms | 193,5 ms |

Cả hai công cụ tái hiện được bốn lỗi mẫu theo cùng bộ tiêu chí quan sát. Đóng góp của đồ án là liên kết lỗi với thao tác, quản lý phiên và lưu kết quả đối chiếu. Mẫu hiện chỉ gồm một ứng dụng trên Chromium, chưa đủ để kết luận công cụ nào nhanh hơn. Thời gian chạy tệp không phản ánh thời gian lập trình viên viết kiểm thử.

## 5. Giới hạn và kế hoạch tiếp theo

- **Mở rộng đánh giá.** Bổ sung tình huống thay đổi giao diện, phần tử khó định vị và dữ liệu nhạy cảm giả lập. Đo thời gian viết kiểm thử thủ công trên cùng bộ tình huống để đánh giá KPI-04.
- **Hoàn thiện tài liệu.** Đối chiếu yêu cầu nghiệp vụ với từng bài kiểm thử, cập nhật sơ đồ kiến trúc và chuẩn bị kịch bản bảo vệ. Bản hiện tại phục vụ thử nghiệm cục bộ, chưa có xác thực người dùng.

**Xin ý kiến giảng viên.** Kính đề nghị thầy góp ý về phạm vi tình huống cần bổ sung và cách tổ chức phép đo thời gian viết kiểm thử thủ công để bảo đảm so sánh công bằng.

[Tài liệu thực nghiệm](experiments/2026-12-22T12-10-50-534Z/README.md) · [Bảng 48 lượt chạy](experiments/2026-12-22T12-10-50-534Z/runs.csv) · [Mã nguồn trên GitHub](https://github.com/Giang55555t/DoAnTotNghiep)
