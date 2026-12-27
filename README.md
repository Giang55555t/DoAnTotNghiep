# Bug Repro Recorder

Ghi thao tác trên ứng dụng web, liên kết lỗi với từng bước, sinh mã Playwright TypeScript và chạy lại trên bản lỗi và bản đã sửa. Demo Shop đi kèm để chạy thử trên máy cá nhân. Để cài trên máy chủ, xem [Hướng dẫn triển khai](docs/TRIEN_KHAI.md).

## Khởi chạy

Cần Node.js 20 trở lên và npm. Từ thư mục gốc, lệnh sau cài các gói theo tệp khóa, cài Chromium, build và mở ba dịch vụ. Nếu kho phiên trống, Chromium tự ghi lỗi khuyến mãi rồi chạy lại trên cả hai phiên bản.

```sh
npm run setup
```

- [Dashboard](http://127.0.0.1:3100) hiển thị các bước, dấu hiệu lỗi, mã tải xuống và lịch sử chạy.
- [Demo Shop](http://127.0.0.1:3000/products) có nút **Bắt đầu ghi** và **Dừng và lưu**. Chọn **Xem phiên ghi** để mở kết quả.
- [API](http://127.0.0.1:4000/api/health) nhận phiên hoàn chỉnh tại `POST /api/sessions`.

Nếu cổng đã có chương trình khác dùng, đổi bằng biến `SHOP_PORT`, `WEB_PORT` hoặc `API_PORT`, ví dụ trong PowerShell: `$env:WEB_PORT='3101'; npm start`. Không nên đổi `SHOP_PORT` khi đã có phiên cũ, vì mỗi phiên gắn với địa chỉ cửa hàng lúc ghi. `npm start` không đọc tệp `.env`.

Sau lần đầu, dùng `npm start` để build và chạy dịch vụ hoặc `npm run demo` để tạo thêm phiên mẫu khi kho trống. Dừng bằng Ctrl+C.

## Kiểm thử tự động

`npm run verify` build một lần rồi chạy song song kiểm tra kiểu, Vitest và ba luồng Chromium trên cổng tạm: bộ ghi, bốn tình huống lỗi, đăng nhập và phân quyền. Bốn tệp Playwright sinh ra phải trượt trên bản lỗi và đạt trên bản sửa. Dữ liệu kiểm thử nằm trong thư mục tạm riêng. [GitHub Actions](.github/workflows/verify.yml) cấu hình PostgreSQL riêng cho kiểm thử khi push hoặc tạo pull request.

Trên Windows x64, `npm run verify:postgres` tự khởi động PostgreSQL 16 tạm trên loopback, chạy toàn bộ quy trình rồi dừng và dọn cụm dữ liệu thử. `npm run test:postgres` chỉ chạy các bài tích hợp cơ sở dữ liệu. Nếu đã đặt `API_TEST_DATABASE_URL`, hai lệnh dùng cơ sở dữ liệu thử được chỉ định. Chromium kiểm tra luồng giao diện với kho tệp tạm riêng.

## Khôi phục và chạy lại

- Demo Shop giữ phiên đã che thông tin nhạy cảm trong `sessionStorage` của thẻ. Tải lại trong cùng thẻ sẽ tiếp tục phiên. Nếu mất kết nối khi dừng, trang tự thử gửi lại khi có mạng. Sau khi lưu thành công, trang xóa bản tạm.
- Mọi ô gõ chữ đều được che, trừ ô có thuộc tính `data-repro-record`. Mỗi ô đã che là một tham số riêng.
- Phiên có nhiều lỗi cần chọn **Lỗi chính**. Khi chưa chọn, lượt chạy phải gặp lại tất cả lỗi mới được tính là tái hiện.
- Thao tác chưa hỗ trợ (kéo thả, iframe, menu chuột phải) được đánh dấu trong phiên và bị bỏ qua khi chạy. Lượt chạy như vậy không kết luận là đã sửa.
- Phiên có trường đã che sẽ hiện ô nhập dữ liệu thử trên Dashboard. Các ô được xóa khi bấm chạy. Giá trị thử chỉ dùng cho yêu cầu chạy đó.
- Mở chi tiết một lượt chạy mới trong **Lịch sử chạy** để tải kết quả JSON. Tệp chứa thời gian, trạng thái, loại thao tác, số thứ tự bước, loại lỗi, mã HTTP, thông báo lỗi đã rút gọn và đường dẫn của yêu cầu bị lỗi. Tệp không kèm giá trị thử đã nhập hay tham số URL.

- Bấm **Sửa mã** để chỉnh tệp Playwright và lưu thành phiên bản mới. Bản đã sửa chỉ để tải về, máy chủ không chạy nó.
- Mã xuất ra có `expect` cho lỗi gốc, nên sẽ trượt khi lỗi còn. Kết quả nghiệp vụ mong đợi được đánh dấu `TODO` để kiểm thử viên bổ sung.

## Kiểm tra nghiệp vụ và thực nghiệm

Chi tiết mỗi lần chạy hiển thị kết quả kiểm tra mã giảm giá, số đơn đã tạo và tổng tiền khi phát sinh giao dịch tương ứng. Runner đối chiếu dữ liệu trước và sau yêu cầu. Một phản hồi HTTP 200 có số tiền sai sẽ làm kiểm tra nghiệp vụ thất bại. Phiên thiếu dấu hiệu lỗi gốc vẫn có thể xem từng kiểm tra, nhưng kết luận tái hiện là chưa đủ dữ kiện.

`npm run experiment` chạy độc lập trên cổng tạm, ghi lại bốn tình huống bằng SDK và trình ghi của Playwright rồi chạy tệp sinh ra trên cả hai bản Demo Shop. Mặc định có ba vòng. Có thể chọn từ 1 đến 30 vòng bằng `npm run experiment -- 5`. Sau khi hoàn tất, mỗi đợt có thư mục riêng trong `docs/experiments` chứa raw.json, runs.csv và README.md. Lệnh trả mã lỗi khi không đạt tiêu chí. Chỉ sử dụng dữ liệu giả lập vì Playwright Codegen có thể ghi nguyên nội dung ô nhập.

[Báo cáo thực nghiệm ngày 27/12/2026](docs/experiments/2026-12-27T04-09-08-962Z/README.md) · [Đợt trước, ngày 22/12/2026](docs/experiments/2026-12-22T12-10-50-534Z/README.md)

## Cấu trúc và dữ liệu

- `packages/sdk` thu thập thao tác và lỗi. `packages/shared` kiểm tra dữ liệu, che thông tin nhạy cảm và đối chiếu lỗi.
- `packages/normalizer` chuyển phiên thành các bước có cấu trúc (IR). `packages/codegen` sinh tệp .spec.ts.
- `packages/runner` thực thi các bước IR bằng Playwright trong Demo Shop riêng. Dashboard không thực thi mã tải lên hay mã đã chỉnh sửa.
- `apps/demo-shop`, `apps/api` và `apps/web` là cửa hàng mẫu, API và dashboard React. Khi chạy chung, phiên lưu tại `.data/sessions`, lịch sử tại `.data/runs`. Đặt `API_DATA_DIR` để thay thư mục gốc hoặc `API_DATABASE_URL` để lưu phiên bằng PostgreSQL. Lịch sử vẫn lưu tệp. Xem [tài liệu API](apps/api/README.md).

## Giới hạn

Khi chạy cục bộ, hệ thống không yêu cầu đăng nhập và không tự xóa dữ liệu. Đặt `AUTH=on` cùng `INGEST_KEY`, `ADMIN_PASSWORD` để bật đăng nhập, `RETENTION_DAYS` để bật tự xóa. SDK ghi ô nhập khi phát sinh change và gửi phiên khi dừng. Đóng thẻ hoặc hết dung lượng lưu trữ có thể làm mất bản tạm. SDK cần bật recoveryKey để khôi phục ngoài Demo Shop. API giới hạn 2 MiB mỗi phiên. Runner chỉ chấp nhận Demo Shop hoặc môi trường khai báo trong `REPLAY_TARGETS`, tối đa 150 bước hợp lệ. Phiên thiếu tham số hoặc locator rõ ràng được đánh dấu cần xử lý. Mã xuất mô tả thao tác, còn việc đối chiếu dấu hiệu lỗi do runner thực hiện.

## Tài liệu

[Báo cáo tiến độ ngày 22/12/2026 (PDF)](docs/BAO_CAO_TIEN_DO_2026-12-22.pdf) · [Bản Markdown](docs/BAO_CAO_TIEN_DO_2026-12-22.md)

[Hướng dẫn triển khai](docs/TRIEN_KHAI.md) · [Đối chiếu BRD](docs/DOI_CHIEU_BRD.md) · [Quy trình đo KPI-04](docs/kpi04/README.md)

[Kế hoạch và kịch bản nghiệm thu](docs/KE_HOACH_TRIEN_KHAI.md) · [BRD](docs/BRD_He_thong_ghi_nhan_thao_tac_va_sinh_ma_kiem_thu.md) · [Thiết kế MVP](docs/DESIGN_SPEC_MVP.md)
