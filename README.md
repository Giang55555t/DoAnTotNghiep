# Bug Repro Recorder

Ứng dụng cục bộ ghi thao tác trên Demo Shop, liên kết lỗi với từng bước, sinh mã Playwright TypeScript và chạy lại trên hai phiên bản của cửa hàng.

## Khởi chạy

Cần Node.js 20 trở lên và npm. Từ thư mục gốc, lệnh sau cài các gói theo tệp khóa, cài Chromium, build và mở ba dịch vụ. Nếu kho phiên trống, Chromium tự ghi lỗi khuyến mãi rồi chạy lại trên cả hai phiên bản.

```sh
npm run setup
```

- [Dashboard](http://127.0.0.1:3100) hiển thị các bước, dấu hiệu lỗi, mã tải xuống và lịch sử chạy.
- [Demo Shop](http://127.0.0.1:3000/products) có nút **Bắt đầu ghi** và **Dừng và lưu**. Chọn **Xem phiên ghi** để mở kết quả.
- [API](http://127.0.0.1:4000/api/health) nhận phiên hoàn chỉnh tại `POST /api/sessions`.

Sau lần đầu, dùng `npm start` để build và chạy dịch vụ hoặc `npm run demo` để tạo thêm phiên mẫu khi kho trống. Dừng bằng Ctrl+C.

## Kiểm thử tự động

`npm run verify` build, kiểm tra kiểu TypeScript, chạy Vitest, mở các dịch vụ trên cổng tạm và dùng Chromium kiểm tra bốn tình huống lỗi, che mật khẩu và chạy tệp Playwright sinh từ BUG-02. Dữ liệu kiểm thử nằm trong thư mục tạm riêng. [GitHub Actions](.github/workflows/verify.yml) cấu hình PostgreSQL riêng cho kiểm thử khi push hoặc tạo pull request.

Trên Windows x64, `npm run verify:postgres` tự khởi động PostgreSQL 16 tạm trên loopback, chạy toàn bộ quy trình rồi dừng và dọn cụm dữ liệu thử. `npm run test:postgres` chỉ chạy hai bài tích hợp cơ sở dữ liệu. Nếu đã đặt `API_TEST_DATABASE_URL`, hai lệnh dùng cơ sở dữ liệu thử được chỉ định. Chromium kiểm tra luồng giao diện với kho tệp tạm riêng.

## Khôi phục và chạy lại

- Demo Shop giữ phiên đã che thông tin nhạy cảm trong `sessionStorage` của thẻ. Tải lại trong cùng thẻ sẽ tiếp tục phiên. Nếu mất kết nối khi dừng, trang tự thử gửi lại khi có mạng. Sau khi lưu thành công, trang xóa bản tạm.
- Phiên có trường đã che sẽ hiện ô nhập dữ liệu thử trên Dashboard. Các ô được xóa khi bấm chạy. Giá trị thử chỉ dùng cho yêu cầu chạy đó.
- Mở chi tiết một lượt chạy mới trong **Lịch sử chạy** để tải kết quả JSON. Tệp chứa thời gian, trạng thái, loại thao tác, số thứ tự bước, loại lỗi và mã HTTP. Tệp không kèm nội dung ô nhập, URL hay thông báo lỗi thô.

## Kiểm tra nghiệp vụ và thực nghiệm

Chi tiết mỗi lần chạy hiển thị kết quả kiểm tra mã giảm giá, số đơn đã tạo và tổng tiền khi phát sinh giao dịch tương ứng. Runner đối chiếu dữ liệu trước và sau yêu cầu. Một phản hồi HTTP 200 có số tiền sai sẽ làm kiểm tra nghiệp vụ thất bại. Phiên thiếu dấu hiệu lỗi gốc vẫn có thể xem từng kiểm tra, nhưng kết luận tái hiện là chưa đủ dữ kiện.

`npm run experiment` chạy độc lập trên cổng tạm, ghi lại bốn tình huống bằng SDK và trình ghi của Playwright rồi chạy tệp sinh ra trên cả hai bản Demo Shop. Mặc định có ba vòng. Có thể chọn từ 1 đến 30 vòng bằng `npm run experiment -- 5`. Sau khi hoàn tất, mỗi đợt có thư mục riêng trong `docs/experiments` chứa raw.json, runs.csv và README.md. Lệnh trả mã lỗi khi không đạt tiêu chí. Chỉ sử dụng dữ liệu giả lập vì Playwright Codegen có thể ghi nguyên nội dung ô nhập.

[Báo cáo thực nghiệm ngày 22/12/2026](docs/experiments/2026-12-22T12-10-50-534Z/README.md)

## Cấu trúc và dữ liệu

- `packages/sdk` thu thập thao tác và lỗi. `packages/shared` kiểm tra dữ liệu, che thông tin nhạy cảm và đối chiếu lỗi.
- `packages/normalizer` chuyển phiên thành các bước có cấu trúc (IR). `packages/codegen` sinh tệp .spec.ts.
- `packages/runner` thực thi các bước IR bằng Playwright trong Demo Shop riêng. Dashboard không thực thi mã tải lên hay mã đã chỉnh sửa.
- `apps/demo-shop`, `apps/api` và `apps/web` là cửa hàng mẫu, API và dashboard React. Khi chạy chung, phiên lưu tại `.data/sessions`, lịch sử tại `.data/runs`. Đặt `API_DATA_DIR` để thay thư mục gốc hoặc `API_DATABASE_URL` để lưu phiên bằng PostgreSQL. Lịch sử vẫn lưu tệp. Xem [tài liệu API](apps/api/README.md).

## Giới hạn

Chỉ dùng dữ liệu giả lập trên máy cục bộ. Chưa có xác thực. SDK ghi ô nhập khi phát sinh change và gửi phiên khi dừng. Đóng thẻ hoặc hết dung lượng lưu trữ có thể làm mất bản tạm. SDK cần bật recoveryKey để khôi phục ngoài Demo Shop. API giới hạn 2 MiB mỗi phiên. Runner chỉ chấp nhận các trang Demo Shop và tối đa 150 bước hợp lệ. Phiên thiếu tham số hoặc locator rõ ràng được đánh dấu cần xử lý. Mã xuất mô tả thao tác, còn việc đối chiếu dấu hiệu lỗi do runner thực hiện.

## Tài liệu

[Báo cáo tiến độ ngày 22/12/2026 (PDF)](docs/BAO_CAO_TIEN_DO_2026-12-22.pdf) · [Bản Markdown](docs/BAO_CAO_TIEN_DO_2026-12-22.md)

[Kế hoạch và kịch bản nghiệm thu](docs/KE_HOACH_TRIEN_KHAI.md) · [BRD](docs/BRD_He_thong_ghi_nhan_thao_tac_va_sinh_ma_kiem_thu.md) · [Thiết kế MVP](docs/DESIGN_SPEC_MVP.md)
