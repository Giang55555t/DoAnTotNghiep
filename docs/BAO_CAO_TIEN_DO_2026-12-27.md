# Báo cáo tiến độ đồ án tốt nghiệp

**Ngày báo cáo** 27/12/2026

**Đề tài** Hệ thống ghi nhận thao tác người dùng và tự động tạo mã kiểm thử Playwright để hỗ trợ tái hiện lỗi trên ứng dụng web

**Sinh viên** Đỗ Văn Tuyên · MSV 1771020734 · Lớp CNTT 17-08

**Giảng viên hướng dẫn** ThS. Nguyễn Trọng Anh

## 1. Tiến độ so với báo cáo ngày 22/12

Hệ thống đã chạy trọn quy trình từ ghi lỗi đến kiểm tra bản sửa, và đạt 15/17 yêu cầu trong BRD. Bản ngày 22/12 chỉ dùng cục bộ với Demo Shop. Bản hiện tại có đăng nhập, triển khai được bằng Docker và cho phép khai báo ứng dụng khác. Hai yêu cầu còn lại là số liệu KPI-04 (BR-17) và ảnh chụp, trace khi chạy lại (BR-12).

```flow
SDK | Ghi thao tác và lỗi, che dữ liệu
API | Che lần hai, lưu PostgreSQL hoặc tệp
Chuẩn hóa | Gộp sự kiện, chọn locator
Sinh mã | Tạo tệp .spec.ts có expect
Chạy lại | Đối chiếu trên bản lỗi và bản sửa
```

## 2. Nội dung mới

- **Mã sinh ra có kiểm chứng.** Tệp Playwright có `expect` cho lỗi gốc nên trượt khi lỗi còn và đạt khi lỗi đã hết. Kết quả nghiệp vụ mong đợi được đánh dấu `TODO` để kiểm thử viên bổ sung.
- **Kết luận chặt hơn.** Khi phiên có nhiều lỗi, người dùng chọn lỗi chính. Nếu chỉ gặp lại một phần lỗi hoặc có thao tác bị bỏ qua, hệ thống báo chưa đủ dữ kiện thay vì kết luận đã sửa.
- **Bảo vệ dữ liệu cá nhân.** Mọi ô gõ chữ được che mặc định ở cả trình duyệt và máy chủ, trừ ô được cho phép.
- **Ghi được nhiều thao tác hơn.** Bổ sung phím điều khiển, ô soạn thảo và Shadow DOM mở. Kéo thả, iframe và menu chuột phải được đánh dấu chưa hỗ trợ.
- **Quản lý và triển khai.** Ba vai trò người dùng, tìm kiếm phiên, lưu phiên bản mã đã sửa, tự xóa dữ liệu theo thời hạn, sao lưu và HTTPS.

## 3. Tình huống minh họa

Thêm sản phẩm giá 180.000 đồng, áp mã SALE10, chọn thanh toán khi nhận hàng rồi đặt hàng. Bản lỗi trả HTTP 500. Bản sửa tạo được đơn 177.000 đồng, gồm giá gốc trừ 18.000 đồng giảm giá và cộng 15.000 đồng phí giao hàng. Dashboard hiển thị bước gây lỗi, kết quả từng bước và giá trị dự kiến so với thực tế.

## 4. Kết quả kiểm thử và thực nghiệm

**Kiểm thử chức năng.** Cả 110 bài Vitest đều đạt, gồm tích hợp PostgreSQL 16, cùng ba luồng chạy bằng Chromium. Bộ kiểm thử và bản Docker cũng đạt trên GitHub Actions. Bốn tệp sinh ra từ bốn lỗi mẫu đều trượt trên bản lỗi và đạt trên bản sửa.

**Thực nghiệm ngày 27/12.** Đợt đo dùng cùng kịch bản, cách chấm và máy như ngày 22/12. Mỗi công cụ ghi ba lần cho mỗi lỗi trong bốn lỗi mẫu. Tổng cộng 24 tệp, mỗi tệp chạy trên cả bản lỗi và bản sửa, thành 48 lượt.

| Chỉ số | Bug Repro Recorder | Playwright Codegen |
| --- | ---: | ---: |
| KPI-01 · Bước khớp với kịch bản chuẩn | 63/63 | Không đo |
| KPI-02 · Tệp hợp lệ và chạy hết trên hai bản | 12/12 | 12/12 |
| KPI-03 · Lượt tái hiện đúng dấu hiệu lỗi | 12/12 | 12/12 |
| Lượt đạt kết quả mong đợi trên bản sửa | 12/12 | 12/12 |
| Trung vị thời gian thực thi tệp | 180 ms | 198 ms |

Hai công cụ phát lại thao tác ngang nhau trên bốn lỗi mẫu. Để so sánh công bằng, đợt đo không dùng phần `expect` tự sinh, nên chưa đánh giá khả năng tự phát hiện lỗi còn hay hết. Chênh lệch thời gian chưa đủ để kết luận công cụ nào nhanh hơn. KPI-05 không ghi nhận cảnh báo lộ dữ liệu trong 12 phiên, nhưng các kịch bản này không nhập mật khẩu hay số thẻ.

## 5. Giới hạn và kế hoạch tiếp theo

- **Giới hạn.** Số liệu đến từ bốn lỗi tự tạo trên một ứng dụng, chạy bằng Chromium. Chưa có số liệu KPI-04. Chưa đo ảnh hưởng của SDK đến tốc độ trang. Chưa hỗ trợ luồng qua nhiều tên miền.
- **Đánh giá điểm khác biệt.** Tạo các bản sửa chưa đúng rồi đo tỷ lệ phát hiện của mã sinh ra so với Codegen.
- **Mở rộng phạm vi.** Thử trên một ứng dụng mã nguồn mở và đo KPI-04 với người tham gia thật.

**Xin ý kiến giảng viên.** Kính đề nghị thầy góp ý về ngưỡng chấp nhận cho các KPI, cách tổ chức và số người tham gia đo KPI-04, và thực nghiệm với bản sửa chưa đúng có phù hợp để làm rõ đóng góp của đề tài hay không.

[Đối chiếu yêu cầu BRD](https://github.com/Giang55555t/DoAnTotNghiep/blob/feat/production/docs/DOI_CHIEU_BRD.md) · [Số liệu 48 lượt chạy](https://github.com/Giang55555t/DoAnTotNghiep/tree/feat/production/docs/experiments/2026-12-27T04-09-08-962Z) · [Mã nguồn](https://github.com/Giang55555t/DoAnTotNghiep/tree/feat/production)
