# Đối chiếu yêu cầu BRD

Cập nhật ngày 26/12/2026, theo mã nguồn trên nhánh `feat/production`. Báo cáo ngày 22/12 giữ nguyên để phản ánh mốc trước đó.

| Mã | Mức | Trạng thái | Bằng chứng |
| --- | :---: | --- | --- |
| BR-01, BR-02 | M | Đạt | `packages/sdk/tests`, `scripts/e2e.mjs` |
| BR-03 | M | Đạt | `packages/shared/tests/masking.test.ts`, phần "masked before upload" trong E2E |
| BR-04 | M | Đạt | `apps/api/tests`, gồm PostgreSQL 16 |
| BR-05 | M | Đạt | `packages/normalizer/tests` |
| BR-06 | M | Đạt | `packages/codegen/tests`. E2E chạy bốn tệp sinh ra |
| BR-07 | M | Đạt | Mã có `expect` cho lỗi gốc và `TODO` cho phần không suy ra được |
| BR-08 | S | Đạt | Dashboard sửa, lưu tối đa 50 phiên bản và tải về |
| BR-09 | M | Đạt | Demo Shop hoặc môi trường trong `REPLAY_TARGETS` |
| BR-10, BR-11 | M, S | Đạt | `packages/shared/tests/error-signature.test.ts`, E2E trên hai bản |
| BR-12 | C | **Chưa làm** | Trace có thể chứa mật khẩu thử, nên chưa lưu |
| BR-13 | S | Đạt | Tìm kiếm, phân trang, chi tiết và lịch sử |
| BR-14 | S | Đạt | Ba vai trò, máy chủ kiểm tra quyền. Chưa phân quyền theo dự án |
| BR-15 | M | Đạt | Danh sách địa chỉ, giới hạn thời gian, không chạy mã đã sửa |
| BR-16 | S | Đạt | `RETENTION_DAYS`. Mặc định tắt khi chạy cục bộ, 30 ngày khi dùng Docker |
| BR-17 | M | **Một phần** | Đã đo KPI-01, 02, 03, 05. [KPI-04](kpi04/README.md) có quy trình và công cụ, chưa có số liệu |

## Yêu cầu phi chức năng

| Mã | Trạng thái | Ghi chú |
| --- | --- | --- |
| NFR-01 | Đạt | Bản triển khai bắt buộc HTTPS khi mở ra ngoài |
| NFR-02 | **Một phần** | Che mặc định mọi ô gõ chữ. Chưa có hộp thoại xin đồng ý, chưa đối chiếu văn bản pháp luật |
| NFR-03 | **Chưa đo** | SDK chỉ gửi khi dừng. Chưa đo ảnh hưởng đến tốc độ trang |
| NFR-04 | Đạt | Gửi lại, khôi phục sau khi tải lại trang, không ghi trùng |
| NFR-05 | **Một phần** | Bước chưa hỗ trợ được đánh dấu. Di chuột và Shadow DOM đóng không được phát hiện |
| NFR-06 | Đạt | Danh sách địa chỉ, giới hạn thời gian. Người vận hành phải khai báo đúng môi trường thử |
| NFR-07 | **Một phần** | Lưu phiên bản ứng dụng và kích thước màn hình. Chưa lưu loại trình duyệt |
| NFR-08 đến NFR-10 | Đạt | Kiểm thử tự động, tách gói, tài liệu |

## Kiểm tra mã sinh ra

Bốn tệp `.spec.ts` từ BUG-01 đến BUG-04 được chạy trên cả hai bản cửa hàng. Mỗi tệp phải trượt ở `expect` trên bản lỗi và đạt trên bản sửa. Trượt vì hết giờ hay thiếu phần tử không được tính.

`expect` chỉ xác nhận lỗi gốc không còn. Kết quả nghiệp vụ mong đợi vẫn do kiểm thử viên bổ sung tại dòng `TODO`, đúng với giả định trong BRD.

Thực nghiệm so sánh với Playwright Codegen dùng mã **không có** `expect`, để giữ cùng điều kiện với đợt đo ngày 22/12.

## Còn lại trước khi nghiệm thu

1. Chạy lại đợt thực nghiệm chính thức, vì bộ ghi và cách kết luận đã thay đổi sau ngày 22/12.
2. Đo KPI-04 với người tham gia thật.
3. Thống nhất các ngưỡng KPI với giảng viên hướng dẫn. BRD đang ghi là đề xuất.
4. Đánh giá thêm trên ứng dụng khác. Số liệu hiện có đến từ bốn lỗi tạo sẵn trên một ứng dụng.
5. Đối chiếu quy định bảo vệ dữ liệu cá nhân hiện hành (NFR-02) trước khi ghi phiên của người dùng thật.
