# Kịch bản báo cáo tiến độ (7 phút) và Hướng dẫn chạy Demo tối thiểu

## 1. Hướng dẫn chạy mã khung Demo tối thiểu

Các tệp demo tối thiểu đã được tạo sẵn trong thư mục `examples/week1-2-demo/`:
- `examples/week1-2-demo/index.html` — Website mẫu 1 trang (thêm giỏ hàng, mã giảm giá, ô mật khẩu, nút chuyển bước thanh toán và nút thanh toán có lỗi JavaScript cố ý).
- `examples/week1-2-demo/recorder-sdk.ts` (đã biên dịch sang `dist/recorder-sdk.js`) — Recorder SDK tối thiểu ghi `click`, `fill`, `navigate` và `js_error`, che ô mật khẩu thành `"isMasked": true, "paramKey": "PASSWORD"`, xuất JSON ra DevTools Console.
- `examples/week1-2-demo/server.mjs` — Máy chủ HTTP tĩnh tối thiểu trên cổng `3000`.

### Lệnh biên dịch và khởi chạy

```bash
# Biên dịch lại SDK nếu chỉnh sửa TypeScript
npx tsc -p examples/week1-2-demo/tsconfig.json

# Khởi động máy chủ demo
node examples/week1-2-demo/server.mjs
```

### Trình tự thao tác khi demo
1. Mở trình duyệt tại `http://127.0.0.1:3000` và mở DevTools Console (`F12`).
2. Nhấn **Thêm vào giỏ** → quan sát console ghi nhận sự kiện `click` kèm danh sách ứng viên locator.
3. Nhập `SALE10` vào ô **Mã giảm giá** và bấm ra ngoài → quan sát sự kiện `fill` với `value: "SALE10"`.
4. Nhập mật khẩu bất kỳ vào ô **Mật khẩu xác nhận** và bấm ra ngoài → quan sát sự kiện `fill` có `"isMasked": true, "paramKey": "PASSWORD"` và không chứa giá trị gốc.
5. Nhấn **Chuyển bước thanh toán** → quan sát sự kiện `navigate` ghi nhận đường dẫn `/checkout`.
6. Nhấn **Thanh toán** → lỗi JS cố ý phát sinh, console ghi nhận bản ghi `js_error` có `relatedEventId` gắn với bước click cuối cùng.

---

## 2. Kịch bản nói báo cáo với Giảng viên hướng dẫn (7 phút)

*(Giả định thời lượng báo cáo: 7 phút; không dùng slide).*

- **0:00 – 1:15 | Mở đầu & bài toán** *(Mở [TOM_TAT_TIEN_DO_TUAN_1_2.md](./TOM_TAT_TIEN_DO_TUAN_1_2.md))*:
  - Trình bày mục tiêu đề tài và ví dụ thực tế: người dùng thêm sản phẩm vào giỏ hàng → áp mã giảm giá → nhấn thanh toán phát sinh lỗi, nhưng báo cáo chỉ có ảnh chụp màn hình.
  - Nhấn mạnh phạm vi trách nhiệm: hệ thống **chỉ hỗ trợ tái hiện lỗi**, không tự tìm nguyên nhân gốc và không tự suy luận đầy đủ assertion nghiệp vụ.
- **1:15 – 2:30 | Khảo sát 6 công cụ & điểm khác biệt** *(Mở [KHAO_SAT_6_CONG_CU.md](./KHAO_SAT_6_CONG_CU.md))*:
  - Điểm nhanh hạn chế của các công cụ hiện có (`rrweb` ghi DOM nặng và không sinh test; `Playwright Codegen` không gắn lỗi và không che dữ liệu nhạy cảm; `DeploySentinel`, `json-to-playwright`, `recast`, `QA Wolf` bản cũ thiếu nền tảng quản lý hoặc đối chiếu lỗi).
  - Nêu 4 điểm bổ sung của đồ án: gắn lỗi runtime vào phiên, chuẩn hóa qua IR và đánh dấu bước thiếu dữ liệu/locator, che dữ liệu nhạy cảm ngay từ trình duyệt, đối chiếu dấu hiệu lỗi khi chạy lại.
- **2:30 – 4:00 | Sơ đồ kiến trúc & đặc tả dữ liệu** *(Mở [KIEN_TRUC_VA_DAC_TA_DU_LIEU.md](./KIEN_TRUC_VA_DAC_TA_DU_LIEU.md))*:
  - Giải thích luồng từ Website mẫu → Recorder SDK → Backend API/PostgreSQL → Chuẩn hóa (IR) → Sinh mã Playwright → Thực thi & Đối chiếu dấu hiệu lỗi.
  - Chỉ rõ cấu trúc `ActionEvent`, `ErrorRecord`, `RecordedSession` và 3 trạng thái của `IrStep` (`ready`, `needs_input`, `unsupported`).
- **4:00 – 6:00 | Demo trực tiếp mã khung tối thiểu** *(Mở trình duyệt `http://127.0.0.1:3000` và DevTools Console)*:
  - Thực hiện 5 thao tác: Thêm vào giỏ → nhập mã giảm giá → nhập mật khẩu → Chuyển bước thanh toán → Thanh toán (lỗi JS).
  - Chỉ vào JSON trong console để chứng minh: SDK tự viết mới bằng TypeScript ghi đủ chuỗi sự kiện, che trường mật khẩu và gắn đúng `js_error` vào `relatedEventId`.
  - Nêu trung thực: đây mới là mã khung tối thiểu Tuần 1–2; các phần gửi API, lưu PostgreSQL, sinh `.spec.ts` và chạy lại Playwright là kế hoạch các tuần tiếp theo.
- **6:00 – 7:00 | Kế hoạch tiếp theo & xin ý kiến** *(Quay lại cuối [TOM_TAT_TIEN_DO_TUAN_1_2.md](./TOM_TAT_TIEN_DO_TUAN_1_2.md))*:
  - Tóm tắt lộ trình Tuần 3–12 và nhấn mạnh các chỉ số đánh giá sẽ đo thực nghiệm ở Tuần 11–12.
  - Xin ý kiến giảng viên về phạm vi MVP và tiêu chí đánh giá.

---

## 3. Năm câu hỏi giảng viên có thể hỏi & gợi ý trả lời

1. **Hệ thống của em khác gì `Playwright Codegen`?**
   - `Playwright Codegen` chỉ ghi thao tác của lập trình viên để sinh mã test tĩnh, không gắn lỗi phát sinh từ phiên người dùng và không đối chiếu dấu hiệu lỗi khi chạy lại. Đề tài của em gắn lỗi JS/mạng vào đúng phiên thao tác, che dữ liệu nhạy cảm ngay tại trình duyệt, chuẩn hóa sang IR để đánh dấu bước thiếu dữ liệu/locator, và chạy lại để phân loại kết quả tái hiện lỗi.
2. **Phần nào là do em tự xây dựng, phần nào chỉ tham khảo?**
   - Em chỉ tham khảo ý tưởng kiến trúc (tách tầng IR từ `recast`, ưu tiên locator ngữ nghĩa từ `Playwright Codegen`, ý tưởng gắn ghi lỗi mạng từ plugin của `rrweb`). Toàn bộ cấu trúc dữ liệu, Recorder SDK, bộ chuẩn hóa, bộ sinh mã, backend và website mẫu đều do em tự thiết kế và viết mới bằng TypeScript.
3. **Làm sao bảo vệ dữ liệu nhạy cảm khi ghi thao tác người dùng?**
   - SDK kiểm tra thuộc tính và loại trường nhập (`type="password"`, `autocomplete`, từ khóa tên/nhãn trường nhạy cảm) ngay trên trình duyệt để không đọc và không lưu giá trị gốc, chỉ gắn cờ `isMasked: true` và `paramKey`. Ở bước sinh mã, giá trị bị che được thay bằng biến tham số thử nghiệm, đồng thời API phía server kiểm tra lại trước khi lưu vào PostgreSQL.
4. **Tại sao không tự sinh assertion đầy đủ và tìm nguyên nhân gốc (root cause) của lỗi?**
   - Chuỗi thao tác và log trình duyệt không đủ ngữ cảnh nghiệp vụ để suy ra mọi điều kiện đúng của ứng dụng, còn lỗi backend nằm ngoài tầm quan sát trực tiếp của trình duyệt. Để tránh suy luận sai lệch, hệ thống chỉ hỗ trợ tái hiện lỗi và đối chiếu dấu hiệu lỗi quan sát được.
5. **Làm sao bảo đảm kịp tiến độ 12 tuần và đo hiệu quả ở cuối kỳ bằng cách nào?**
   - Em khóa chặt phạm vi MVP (5 sự kiện cơ bản, chạy Chromium cục bộ), loại trừ kéo thả, CAPTCHA, iframe khác nguồn. Ở Tuần 11–12, em sẽ dùng tập tình huống lỗi cố ý trên website mẫu để đo tỷ lệ ghi nhận đúng, tỷ lệ mã hợp lệ, tỷ lệ tái hiện đúng dấu hiệu lỗi và thời gian thực hiện so với cách thủ công (tất cả số liệu sẽ đo ở Tuần 11–12).

---

## 4. Giả định và 3 việc kiểm tra trước giờ báo cáo

### Giả định đã dùng
1. Buổi báo cáo kéo dài khoảng 7 phút với giảng viên hướng dẫn.
2. Máy trình bày đã cài sẵn Node.js và `typescript` (trong `node_modules` của dự án).
3. Ở mốc 15% (Tuần 1–2), demo tối thiểu chạy cục bộ và in JSON ra console, chưa kết nối PostgreSQL hay chạy Playwright tự động.

### 3 việc tự kiểm tra trước giờ báo cáo
1. Chạy `npx tsc -p examples/week1-2-demo/tsconfig.json` và `node examples/week1-2-demo/server.mjs`, mở `http://127.0.0.1:3000` kiểm tra DevTools Console hiện đủ JSON sự kiện, trường mật khẩu bị che và `js_error`.
2. Mở sẵn 4 file tài liệu trong `docs/` theo đúng thứ tự trình bày trong kịch bản.
3. Đọc nhẩm và bấm giờ thử toàn bộ phần nói + demo để khớp thời lượng thực tế.
