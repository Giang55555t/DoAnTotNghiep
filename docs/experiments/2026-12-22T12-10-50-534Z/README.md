# Thực nghiệm ghi và chạy lại trên Demo Shop

Bắt đầu lúc 2026-12-22T12:10:50.534Z (UTC). Mỗi công cụ ghi 3 lượt độc lập cho từng tình huống. Mỗi tệp chạy trên cả hai phiên bản. Tổng cộng 48 lượt chạy.

[Dữ liệu gốc](raw.json) · [Bảng từng lượt](runs.csv) · [Mã kịch bản](../../../scripts/experiments/scenarios.mjs) · [Quy tắc đánh giá](../../../scripts/experiments/metrics.mjs)

## Kết quả

| Chỉ số | Bug Repro Recorder | Playwright Codegen |
| --- | ---: | ---: |
| KPI-01 · Bước khớp kịch bản | 63/63 (100%) | Không đo |
| KPI-02 · Tệp qua kiểm tra kiểu và chạy hết ở hai phiên bản | 12/12 (100%) | 12/12 (100%) |
| KPI-03 · Tái hiện đúng dấu hiệu trên bản lỗi | 12/12 (100%) | 12/12 (100%) |
| Đạt kết quả mong đợi trên bản sửa | 12/12 (100%) | 12/12 (100%) |
| Tệp gặp lỗi chờ locator | 0/12 (0%) | 0/12 (0%) |
| Trung vị thời gian chạy tệp trên hai phiên bản | 179 ms | 193.5 ms |

Recorder có 0/42 thao tác cần kiểm tra lại vì thiếu locator duy nhất. Tính riêng các thao tác có phần tử đích, bỏ qua điều hướng. Không sửa locator sau khi ghi.

| Tình huống | Công cụ | Tái hiện | Bản sửa đạt | Trung vị (ms) |
| --- | --- | ---: | ---: | ---: |
| BUG-01 | recorder | 3/3 (100%) | 3/3 (100%) | 438.5 |
| BUG-01 | codegen | 3/3 (100%) | 3/3 (100%) | 496.5 |
| BUG-02 | recorder | 3/3 (100%) | 3/3 (100%) | 110 |
| BUG-02 | codegen | 3/3 (100%) | 3/3 (100%) | 113.5 |
| BUG-03 | recorder | 3/3 (100%) | 3/3 (100%) | 109.5 |
| BUG-03 | codegen | 3/3 (100%) | 3/3 (100%) | 109 |
| BUG-04 | recorder | 3/3 (100%) | 3/3 (100%) | 227.5 |
| BUG-04 | codegen | 3/3 (100%) | 3/3 (100%) | 265 |

## Tiêu chí chấm

- BUG-01 dùng một sản phẩm p1 giá 180.000 đồng. SALE10 giảm 18.000 đồng. Bản lỗi trả HTTP 500 khi thanh toán. Bản sửa phải trả đơn có mã, tổng 177.000 đồng gồm phí giao 15.000 đồng và hiển thị xác nhận.
- BUG-02 phát sinh TypeError liên quan đến discountLabel. Bản sửa phải hiển thị thông tin SALE10.
- BUG-03 phát sinh Promise bị từ chối với thông báo đồng bộ tồn kho. Bản sửa phải hiển thị thông báo còn hàng.
- BUG-04 dùng p2 giá 350.000 đồng. Bản lỗi phải vừa trả HTTP 400 vừa báo sai điều kiện SAVE20. Bản sửa phải giảm 70.000 đồng và có tổng 295.000 đồng.

Các tệp phải chạy hết. Bản sửa cần có tín hiệu thành công và không có lỗi được bộ quan sát nhận diện. Bộ quan sát dùng chung cho cả hai công cụ. Kết quả đo khả năng phát lại thao tác, không thể hiện khả năng tự kết luận lỗi của Codegen.

## Cách đo và giới hạn

- Môi trường win32, 10.0.26300, x64, Node v24.19.0, TypeScript 5.9.3, Playwright 1.64.1, Chromium 156.0.8078.4, Demo Shop 1.0.0-demo. Chạy headless, 1280x720, một worker, dữ liệu giả lập cục bộ. Đặt lại cửa hàng trước mỗi lần ghi và chạy.
- Đối chiếu thứ tự, loại, đích và giá trị bước sau chuẩn hóa bằng dãy con chung dài nhất. Mẫu số cộng độ dài lớn hơn giữa chuỗi chuẩn và chuỗi ghi của từng phiên. Tính cả điều hướng ban đầu và thay đổi URL trong trang. Codegen không có cùng biểu diễn trung gian nên không chấm KPI-01.
- Mỗi công cụ dùng cùng hàm thao tác. Playwright ghi bằng API nội bộ _startRecording và _stopRecording. Tệp được kiểm tra kiểu trước khi gắn bộ quan sát chung. Bộ quan sát không sửa thao tác sinh ra.
- Đo từ cuối bước chuẩn bị đến đầu bước thu kết quả, không tính khởi động trình duyệt, đặt lại dữ liệu hay 300 ms chờ tín hiệu sau thao tác cuối. Trung vị chỉ dùng lượt hoàn thành. Thứ tự thực thi tệp do Playwright sắp xếp. Bốn lỗi trên một cửa hàng chưa đủ để kết luận công cụ nào nhanh hơn.
- KPI-04 chưa đo vì chưa có thời gian người viết kịch bản thủ công. Thời gian chạy tệp và thời gian sinh mã không thay thế chỉ số này.
- KPI-05 ghi nhận 0 cảnh báo qua bộ lọc dữ liệu của Recorder trong 12 phiên. Các kịch bản này không chứa mật khẩu hay số thẻ. Kiểm thử che mật khẩu riêng nằm trong scripts/e2e.mjs. Không suy rộng kết quả sang mọi dữ liệu nhạy cảm.

Chạy lại từ thư mục dự án bằng `npm run experiment -- 3`. Mỗi đợt tạo một thư mục mới trong docs/experiments.
