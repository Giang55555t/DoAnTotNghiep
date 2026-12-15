# Bug Repro Recorder

Hệ thống ghi nhận thao tác người dùng và tự động sinh mã kiểm thử Playwright (TypeScript) hỗ trợ tái hiện lỗi trên ứng dụng web.

## Tài liệu
- [BRD](docs/BRD_He_thong_ghi_nhan_thao_tac_va_sinh_ma_kiem_thu.md)
- [Đặc tả thiết kế MVP](docs/DESIGN_SPEC_MVP.md)

## Cấu trúc monorepo
- `packages/shared`: Kiểu dữ liệu, kiểm tra hợp lệ, che dữ liệu nhạy cảm, chuẩn hóa & đối chiếu dấu hiệu lỗi (zero runtime dependencies).
- `packages/sdk`, `packages/normalizer`, `packages/codegen`, `packages/runner`: Sẽ triển khai theo thứ tự trong đặc tả thiết kế.
- `apps/demo-shop`, `apps/api`, `apps/web`: Sẽ triển khai theo thứ tự trong đặc tả thiết kế.

## Lệnh cơ bản
```bash
npm install
npm run typecheck
npm test
npm run build
```
