# Kế hoạch triển khai và nghiệm thu

Mục tiêu của bản demo là ghi lại một lỗi từ trình duyệt, xuất mã TypeScript và đối chiếu kết quả giữa hai phiên bản Demo Shop. Bản tóm tắt tuần 1–2 giữ nguyên để phản ánh mốc báo cáo ban đầu.

## Phân công và kết quả

| Nhóm | Phạm vi | Cách kiểm chứng |
| --- | --- | --- |
| Agent SDK | Bộ ghi trên trình duyệt, locator, che dữ liệu, gửi lại khi mạng gián đoạn | Vitest và kiểm tra nội dung POST bằng Chromium |
| Agent API | Nhận phiên, chống trùng, lưu tệp hoặc PostgreSQL | Kiểm thử HTTP, khởi động lại, gửi đồng thời, kiểm thử PostgreSQL tùy môi trường |
| Agent chuẩn hóa và sinh mã | Gộp sự kiện, chọn locator, liên kết lỗi, sinh Playwright | So sánh tệp mẫu, kiểm tra cú pháp và chạy tệp sinh từ BUG-02 |
| Điều phối | Tích hợp Demo Shop, dashboard React, runner, lịch sử, tự động hóa | Chạy hai chế độ cho bốn kịch bản và kiểm tra lịch sử sau khi tải lại |

Các thành phần dùng chung kiểu RecordedSession và SessionIr trong packages/shared. Mỗi thay đổi giao tiếp giữa các gói cần được kiểm tra bằng npm run verify.

## Kịch bản tự động

| Mã | Các bước chính | Bản có lỗi | Bản sửa |
| --- | --- | --- | --- |
| BUG-01 | Thêm p1, áp SALE10, chọn COD, đồng ý điều khoản, thanh toán | HTTP 500 | Không gặp lại lỗi |
| BUG-02 | Xem khuyến mãi | TypeError | Không gặp lại lỗi |
| BUG-03 | Kiểm tra tồn kho | Promise bị từ chối | Không gặp lại lỗi |
| BUG-04 | Thêm p2 giá 350.000 đồng và áp SAVE20 | HTTP 400 và thông báo sai điều kiện | Không gặp lại lỗi |

Mỗi lần chạy lại tạo cửa hàng và trình duyệt riêng. Trạng thái fixed chỉ cho biết không quan sát thấy lỗi trong lần chạy đó. Đánh giá nghiệp vụ đầy đủ cần thêm điều kiện kiểm tra kết quả mong đợi. Với nhiều dấu hiệu cùng một phiên, bộ phân loại hiện chấp nhận một dấu hiệu khớp.

## Kết quả đợt tích hợp ngày 21/12/2026

- PostgreSQL 16 tạm trên Windows đã qua kiểm thử JSONB, che mật khẩu, chống ghi trùng đồng thời và từ chối phiên xung đột.
- Chromium đã kiểm tra tải lại khi đang ghi, dừng lúc ngoại tuyến, tự gửi sau kết nối lại và xóa bản lưu tạm. Phiên dài được chia khi dừng. Nếu mất phản hồi sau khi API đã ghi, gửi lại vẫn chỉ có một phiên.
- Dashboard nhận tham số thử một lần. Kịch bản đăng nhập tái hiện HTTP 401 với mật khẩu giả lập thay thế. Lịch sử có thời gian và trạng thái từng bước, hỗ trợ xuất JSON.
- Luồng kiểm thử dùng `npm run verify:postgres`. Cửa hàng mẫu vẫn dùng kho tệp mặc định để giữ các phiên cũ. Các số đo trong một lượt kiểm tra chức năng chưa phải kết quả thực nghiệm của đồ án.

## Kết quả ngày 22/12/2026

- Runner kiểm tra giảm giá, ghi nhận đơn và tổng tiền. Kịch bản SALE10 có tổng tiền 177.000 đồng sau phí giao hàng. SAVE20 giảm 70.000 đồng cho giỏ 350.000 đồng.
- Đợt đo ba vòng trên bốn mã lỗi tạo 12 tệp cho mỗi công cụ. Recorder và Playwright Codegen cùng tái hiện 12/12 lượt và đạt 12/12 lượt trên bản sửa. Recorder khớp 63/63 bước chuẩn, gồm các bước điều hướng.
- [Báo cáo](experiments/2026-12-22T12-10-50-534Z/README.md) kèm [dữ liệu gốc](experiments/2026-12-22T12-10-50-534Z/raw.json) và [CSV](experiments/2026-12-22T12-10-50-534Z/runs.csv). Mẫu hiện chỉ gồm bốn lỗi tạo sẵn trên một ứng dụng, chạy bằng Chromium.

## Kết quả ngày 26/12/2026

- Bổ sung `expect` trong mã sinh ra, môi trường chạy lại cấu hình được, đăng nhập theo ba vai trò, thời hạn lưu dữ liệu, sửa mã có phiên bản và gói Docker. Chi tiết trong [bảng đối chiếu BRD](DOI_CHIEU_BRD.md).
- KPI-04 có [quy trình và công cụ đo](kpi04/README.md), chưa có số liệu.

## Kết quả ngày 27/12/2026

- Chạy lại thực nghiệm ba vòng trên mã nguồn `571f916`, cùng kịch bản, cách chấm và môi trường với ngày 22/12. Recorder và Playwright Codegen cùng tái hiện 12/12 lượt và đạt 12/12 lượt trên bản sửa. Recorder khớp 63/63 bước chuẩn.
- Trung vị thời gian chạy tệp là 180 ms với Recorder và 198 ms với Codegen. Đợt trước là 179 ms và 193,5 ms. Mẫu này chưa đủ để kết luận công cụ nào nhanh hơn.
- Đợt đo cho thấy các thay đổi của bộ ghi không làm giảm kết quả trên bốn lỗi mẫu. Đợt đo không đánh giá `expect` tự sinh, lỗi chính, che dữ liệu hay các loại thao tác mới. Những phần đó chỉ có kiểm thử tự động.
- [Báo cáo](experiments/2026-12-27T04-09-08-962Z/README.md) kèm [dữ liệu gốc](experiments/2026-12-27T04-09-08-962Z/raw.json) và [CSV](experiments/2026-12-27T04-09-08-962Z/runs.csv).

## Các mốc tiếp theo

1. Đối chiếu từng yêu cầu BRD với mã nguồn và kết quả kiểm thử, cập nhật sơ đồ kiến trúc, kịch bản bảo vệ và phần giới hạn.
2. Đo KPI-04 với người viết kịch bản thủ công trên cùng bài toán. Chưa có số liệu về thời gian lao động của người dùng.
3. Mở rộng dữ liệu đánh giá sang giao diện thay đổi locator và nhiều tình huống nhập dữ liệu nhạy cảm giả lập.
