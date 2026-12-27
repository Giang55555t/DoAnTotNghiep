# Kịch bản báo cáo ngày 27/12/2026

Dành cho người trình bày. Thời lượng khoảng 7 phút, không dùng slide, mở sẵn [báo cáo PDF](BAO_CAO_TIEN_DO_2026-12-27.pdf). Kịch bản cũ cho tuần 1–2 nằm ở [KICH_BAN_BAO_CAO_GVHD.md](KICH_BAN_BAO_CAO_GVHD.md).

## Chuẩn bị trước 15 phút

1. Mở PowerShell tại thư mục dự án và chạy:

   ```powershell
   $env:DATA_DIR='.data\demo'; npm start
   ```

   Đợi hiện ba dòng Demo Shop, Dashboard và API. **Giữ cửa sổ này mở** suốt buổi báo cáo. Thư mục `.data\demo` có sẵn hai phiên mẫu, tách khỏi các phiên cũ.
2. Mở hai thẻ trình duyệt, gõ đúng `127.0.0.1`, **không gõ `localhost`** vì có thể mở nhầm dự án khác trên máy:
   - Demo Shop: `http://127.0.0.1:3000/products`
   - Dashboard: `http://127.0.0.1:3100`
3. **Chuyển bàn phím sang tiếng Anh** (tắt UniKey) để gõ `SALE10` và mật khẩu không bị biến đổi.
4. Ở Demo Shop, cuộn xuống cuối trang và bấm **Đặt lại dữ liệu**. Nhãn cạnh chữ Demo Shop phải là **Chế độ: buggy** và giỏ hàng là **0**. Nếu nhãn là `fixed`, bấm **Đổi sang buggy**.
5. Làm thử toàn bộ phần demo một lần, rồi đặt lại dữ liệu như bước 4.

## Trình bày

### 0:00 – 1:00 · Bài toán

> Khi người dùng gặp lỗi trên web, lập trình viên thường chỉ nhận được ảnh chụp màn hình nên khó làm lại đúng các bước. Hệ thống của em ghi lại thao tác, gắn lỗi với đúng bước gây ra, sinh mã kiểm thử Playwright, rồi chạy lại để kiểm tra lỗi còn hay đã được sửa.

### 1:00 – 1:45 · Thay đổi từ lần trước

Mở trang 1 của PDF, chỉ vào sơ đồ năm bước.

> So với ngày 22/12, mã sinh ra đã có phần kiểm chứng, dữ liệu cá nhân được che mặc định, và hệ thống có đăng nhập, phân quyền cùng gói triển khai Docker. Hiện đạt 15 trên 17 yêu cầu BRD.

### 1:45 – 5:00 · Demo lỗi thanh toán

| Bấm gì | Màn hình hiện gì | Nói gì |
| --- | --- | --- |
| **Bắt đầu ghi** | "Đang ghi thao tác trong thẻ này" | SDK bắt đầu ghi trong trình duyệt |
| **Thêm vào giỏ** ở Áo thun basic trắng, rồi **Giỏ hàng** | Giỏ hàng có 1 sản phẩm | |
| Nhập `SALE10`, bấm **Áp dụng mã** | "Đã áp dụng mã giảm giá" | Giảm 18.000 đồng |
| **Đi tới thanh toán**, chọn **Thanh toán khi nhận hàng**, đánh dấu đồng ý. **Để trống ghi chú** | Tổng 177.000 đồng | |
| **Thanh toán** | "Không thể xử lý đơn hàng khi áp mã giảm giá SALE10" | Đây là lỗi người dùng gặp |
| **Dừng và lưu**, rồi **Xem phiên ghi** | Dashboard, 11 thao tác, `network_error 500 POST /api/checkout · Bước 11` | Lỗi được gắn với đúng bước 11 |
| **Tái hiện lỗi** | `reproduced`. Mở chi tiết thấy "Không đạt · Tạo đơn hàng" | Chromium vừa tự làm lại 11 bước và gặp lại đúng lỗi |
| **Kiểm tra bản sửa** | `fixed`. Mở chi tiết thấy 3/3 kiểm tra đạt, 177.000 đồng | Cùng các bước đó trên bản đã sửa, đơn tạo được và đúng tiền |
| Cuộn xuống phần **Playwright** | Dòng `expect(...).toBeLessThan(400)` | Mã này tải về chạy được, trượt khi lỗi còn, đạt khi đã sửa |

Ý nghĩa các trạng thái nếu được hỏi:

- `reproduced`: đã gặp lại đúng lỗi gốc.
- `fixed`: lỗi gốc không còn khi chạy đủ các bước.
- `different_error`: có lỗi, nhưng là lỗi khác.
- `inconclusive`: chưa đủ dữ kiện để kết luận.

### 5:00 – 5:30 · Che dữ liệu

Trong danh sách bên trái, mở phiên mẫu có **5 sự kiện · 0 lỗi**.

> Phiên này có nhập tên đăng nhập và mật khẩu. Hệ thống chỉ lưu tên tham số LOGIN_NAME và PASSWORD, không lưu nội dung đã gõ. Khi chạy lại, kiểm thử viên nhập dữ liệu giả.

### 5:30 – 6:20 · Kết quả

Mở bảng ở trang 2 của PDF.

> Hệ thống tái hiện đúng 12 trên 12 lượt, ngang với Playwright Codegen. Em chưa kết luận nhanh hơn hay tốt hơn, vì mẫu mới có bốn lỗi tự tạo trên một ứng dụng.

### 6:20 – 7:00 · Kế hoạch và xin ý kiến

> Tiếp theo em sẽ thử với các bản sửa chưa đúng để đo điểm khác biệt, thử trên một ứng dụng mã nguồn mở và đo KPI-04 với người thật. Em xin thầy góp ý về ngưỡng KPI và cách tổ chức phép đo.

## Khi có sự cố

| Sự cố | Cách xử lý |
| --- | --- |
| Ghi hỏng hoặc bấm nhầm | Mở Dashboard, chọn phiên mẫu **11 sự kiện · 1 lỗi**. Phiên này có sẵn kết quả của cả hai lượt chạy |
| Hiện ô "Dữ liệu thử cho lần chạy này" | Bạn đã gõ vào một ô bị che, ví dụ ghi chú. Nhập một giá trị giả rồi chạy, hoặc dùng phiên mẫu |
| Ra `inconclusive` | Đã có thao tác thừa khi ghi, ví dụ chuột phải. Dùng phiên mẫu |
| Báo `Port already in use: 3100` | Chạy lại với `$env:WEB_PORT='3101'` và mở Dashboard ở cổng 3101. Không đổi cổng 3000 vì phiên mẫu gắn với địa chỉ này |
| Không chạy được gì | Mở video `.data\du-phong\demo-du-phong.webm` bằng Chrome hoặc Edge |

## Câu hỏi có thể gặp

1. **Khác gì Playwright Codegen?** Codegen dành cho lập trình viên tự ghi kịch bản trên máy mình. Hệ thống này ghi phiên có lỗi ngay trong ứng dụng, gắn lỗi với bước, che dữ liệu, sinh `expect` cho lỗi gốc và đối chiếu giữa hai phiên bản. Riêng khả năng phát lại thao tác, thực nghiệm cho thấy hai bên ngang nhau.
2. **Dùng được cho web khác không?** Được nếu chủ website chèn SDK và khai báo môi trường thử. Không ghi được web của bên thứ ba. Đến nay mới thử trên Demo Shop và các trang kiểm thử nhỏ.
3. **Vì sao vẫn còn `TODO` trong mã?** Phiên ghi chỉ cho biết điều gì đã sai, không cho biết kết quả nghiệp vụ nào là đúng. Hệ thống tự kiểm tra lỗi gốc, còn kết quả mong đợi do kiểm thử viên bổ sung.
4. **`fixed` có chắc là đã sửa không?** Chưa hẳn. Nó nghĩa là lỗi gốc không xuất hiện lại khi chạy đủ các bước. Với Demo Shop, hệ thống còn kiểm tra tiền và đơn hàng. Ứng dụng khác cần thêm `expect` nghiệp vụ.
5. **Vì sao chưa có KPI-04?** Chỉ số này cần người thật viết kiểm thử thủ công để so thời gian. Quy trình và công cụ đo đã có, chưa có người tham gia.
6. **Dữ liệu cá nhân còn lộ ở đâu không?** Tên người nằm trong đường dẫn, nhãn nút hoặc thông báo lỗi chưa được nhận diện. Cần xin đồng ý và rà soát trước khi ghi người dùng thật.
7. **Phần nào em tự làm, có dùng AI không?** Trả lời đúng thực tế. Gợi ý: *"Em có dùng công cụ AI hỗ trợ viết mã, kiểm thử và tài liệu. Phần em trực tiếp thực hiện là … "*, rồi điền phần của mình và giải thích một đoạn mã cụ thể. Nên xem trước cách chọn locator ở `packages/normalizer/src/index.ts`, cách che dữ liệu ở `packages/shared/src/masking.ts` và cách kết luận ở `packages/shared/src/error-signature.ts`.
