# ĐẶC TẢ THIẾT KẾ MVP (GIAI ĐOẠN 1)

**Dự án:** Hệ thống ghi nhận thao tác người dùng và tự động tạo mã kiểm thử Playwright hỗ trợ tái hiện lỗi trên ứng dụng web  
**Tài liệu gốc:** [BRD_He_thong_ghi_nhan_thao_tac_va_sinh_ma_kiem_thu.md](./BRD_He_thong_ghi_nhan_thao_tac_va_sinh_ma_kiem_thu.md)  
**Nguyên tắc:** Clean-room design (tự thiết kế mới toàn bộ cấu trúc dữ liệu, quy tắc và tên hàm). Ưu tiên đơn giản, đúng đắn, kiểm thử được.

---

## 1. Ghi chú rút ra từ tài liệu tham khảo

- **rrweb** (giấy phép: `[chưa xác minh]`)
  - *Đáng học:* Gắn mã định danh riêng cho nút DOM, tuần tự hóa kèm mốc thời gian, tách plugin bắt XHR/fetch.
  - *Hạn chế:* Ghi toàn bộ thay đổi DOM nên dữ liệu nặng; thiếu thao tác cấp cao và không sinh mã kiểm thử.
  - *Biên:* DOM đổi liên tục trước khi click, request lỗi không có thân phản hồi, mất sự kiện khi tải lại trang.
- **Playwright Codegen** (giấy phép: `[chưa xác minh]`)
  - *Đáng học:* Ưu tiên locator ngữ nghĩa dễ bảo trì thay vì CSS dài.
  - *Hạn chế:* Không hiểu ý định nghiệp vụ, thiếu assertion chuẩn, không liên kết lỗi runtime với phiên ghi.
  - *Biên:* Chuỗi thao tác thừa/lặp, locator không duy nhất trên giao diện động, người dùng thao tác nhanh hơn tốc độ render.
- **DeploySentinel Recorder** (giấy phép/bảo trì: `[chưa xác minh]`)
  - *Đáng học:* Thu thập nhiều ứng viên selector (`id`, `class`, `aria-label`, `alt`, `name`, `data-testid`) ngay lúc tương tác.
  - *Hạn chế:* Dạng tiện ích trình duyệt, thiếu backend quản lý phiên/lịch sử và không bắt lỗi JS/mạng.
  - *Biên:* Đổi kích thước cửa sổ và cuộn xen kẽ nhập liệu, trùng thuộc tính `name` giữa các form.
- **json-to-playwright** (giấy phép: `[chưa xác minh]`)
  - *Đáng học:* Tách riêng hàm biến đổi dữ liệu JSON thành mã để dễ kiểm thử đơn vị; tùy chọn chỉ xuất bước hành động.
  - *Hạn chế:* Chưa rõ quy tắc chọn locator, gộp nhập liệu và xử lý điều hướng `[chưa xác minh]`.
  - *Biên:* Thiếu trường bắt buộc, chuỗi chứa ký tự đặc biệt gây lỗi cú pháp.
- **recast** (giấy phép: `[chưa xác minh]`)
  - *Đáng học:* Kiến trúc 3 tầng (phân tích → IR JSON chuẩn hóa → sinh mã) và kiểm thử bằng golden file.
  - *Hạn chế:* Viết bằng Go, không có SDK ghi phiên từ trình duyệt, phụ thuộc định dạng đầu vào cố định.
  - *Biên:* Sai lệch schema giữa đầu vào và IR, đầu ra đổi định dạng khi thêm quy tắc mới.
- **QA Wolf (bản cũ)** (BSD-3-Clause)
  - *Đáng học:* Luồng ghi phiên → sinh test → cho phép người dùng chỉnh sửa → chạy lại.
  - *Hạn chế:* Nhắm tới Node 10/12 lỗi thời, chỉ tham khảo ý tưởng kiến trúc.
  - *Biên:* Mã chỉnh tay lệch khỏi phiên gốc, không tái lập được khi thiếu dữ liệu nền.

---

## 2. Đặc tả sự kiện

```ts
export type ActionType = 'click' | 'fill' | 'select' | 'check' | 'navigate';
export type ErrorKind = 'js_error' | 'unhandled_rejection' | 'network_error' | 'business_error';
export type LocatorStrategy = 'testid' | 'role' | 'label' | 'id' | 'css';

export interface LocatorCandidate {
  strategy: LocatorStrategy;
  value: string;
  roleName?: string;
  matchCount: number; // 0 = chưa đo/không khớp, 1 = duy nhất, >1 = mơ hồ
}

export interface RawActionEvent {
  eventId: string;
  sessionId: string;
  seq: number;
  ts: number; // epoch ms
  type: ActionType | 'unsupported';
  url: string;
  candidates: LocatorCandidate[];
  value?: string | boolean;
  isMasked?: boolean;
  paramKey?: string;
  note?: string;
}

export interface RawErrorEvent {
  errorId: string;
  sessionId: string;
  seq: number;
  ts: number;
  kind: ErrorKind;
  url: string;
  message: string;
  httpStatus?: number;
  httpMethod?: string;
  relatedEventId?: string;
}

export interface RecordedSession {
  sessionId: string;
  projectId: string;
  appVersion: string;
  startUrl: string;
  startedAt: number;
  endedAt?: number;
  viewport: { width: number; height: number };
  events: RawActionEvent[];
  errors: RawErrorEvent[];
}
```

### Ví dụ JSON (thêm giỏ → áp mã → thanh toán lỗi)

```json
{
  "sessionId": "s1",
  "projectId": "demo-shop",
  "appVersion": "1.0.0",
  "startUrl": "http://localhost:3000/products",
  "startedAt": 1765780000000,
  "viewport": { "width": 1280, "height": 720 },
  "events": [
    { "eventId": "e1", "sessionId": "s1", "seq": 1, "ts": 1765780001000, "type": "click", "url": "/products", "candidates": [{ "strategy": "testid", "value": "add-cart-p1", "matchCount": 1 }] },
    { "eventId": "e2", "sessionId": "s1", "seq": 2, "ts": 1765780002000, "type": "navigate", "url": "/cart", "candidates": [] },
    { "eventId": "e3", "sessionId": "s1", "seq": 3, "ts": 1765780003000, "type": "fill", "url": "/cart", "value": "SALE10", "candidates": [{ "strategy": "label", "value": "Mã giảm giá", "matchCount": 1 }] },
    { "eventId": "e4", "sessionId": "s1", "seq": 4, "ts": 1765780004000, "type": "fill", "url": "/checkout", "isMasked": true, "paramKey": "CARD_NUMBER", "candidates": [{ "strategy": "testid", "value": "card-input", "matchCount": 1 }] },
    { "eventId": "e5", "sessionId": "s1", "seq": 5, "ts": 1765780005000, "type": "click", "url": "/checkout", "candidates": [{ "strategy": "role", "value": "button", "roleName": "Thanh toán", "matchCount": 1 }] }
  ],
  "errors": [
    { "errorId": "err1", "sessionId": "s1", "seq": 6, "ts": 1765780005400, "kind": "network_error", "url": "/api/checkout", "httpMethod": "POST", "httpStatus": 500, "message": "HTTP 500", "relatedEventId": "e5" },
    { "errorId": "err2", "sessionId": "s1", "seq": 7, "ts": 1765780005450, "kind": "business_error", "url": "/checkout", "message": "Không thể xử lý đơn hàng", "relatedEventId": "e5" }
  ]
}
```

---

## 3. Biểu diễn trung gian (IR) sau chuẩn hóa

```ts
export type StepStatus = 'ready' | 'needs_input' | 'unsupported';

export interface SelectedLocator {
  strategy: LocatorStrategy;
  value: string;
  roleName?: string;
  confidence: number; // 0..1
  unique: boolean;
}

export interface IrStep {
  order: number;
  type: ActionType | 'unsupported';
  status: StepStatus;
  url: string;
  locator?: SelectedLocator;
  value?: string | boolean;
  paramKey?: string;
  sourceEventIds: string[];
  notes: string[];
}

export interface ErrorSignature {
  kind: ErrorKind;
  httpStatus?: number;
  httpMethod?: string;
  urlPattern: string;
  messagePattern: string;
  relatedStepOrder?: number;
}

export interface SessionIr {
  sessionId: string;
  appVersion: string;
  startUrl: string;
  requiredParams: string[];
  steps: IrStep[];
  errorSignatures: ErrorSignature[];
  warnings: string[];
}
```

---

## 4. Quy tắc chuẩn hóa

1. **Gộp nhập liệu liên tiếp:** Các sự kiện `fill` liền kề cùng định danh locator mạnh nhất, cùng URL và không xen `click`/`navigate` được gộp lại, giữ giá trị cuối cùng và gom `sourceEventIds`. Nếu `isMasked = true`, không giữ giá trị gốc mà chỉ giữ `paramKey`.
2. **Loại sự kiện trùng:** Bỏ ngay bản ghi trùng `eventId` (chống gửi lại từ SDK). Với hai sự kiện `click`/`check`/`select`/`navigate` giống hệt loại, đích, giá trị và cách nhau ≤ 100 ms, giữ bản đầu tiên.
3. **Sắp xếp thứ tự:** Sắp xếp sự kiện và lỗi tăng dần theo `(ts, seq, eventId/errorId)` để ổn định khi nhiều gói đến lệch giờ. Sau đó gắn mỗi lỗi chưa có `relatedEventId` vào thao tác gần nhất ngay trước đó trong ngưỡng 5000 ms (hoặc ghi cảnh báo nếu không có).
4. **Đánh dấu trạng thái:** Bước `unsupported` giữ nguyên trong IR với `status = 'unsupported'`. Bước có `isMasked = true`, thiếu giá trị hoặc locator không duy nhất mang `status = 'needs_input'`.

---

## 5. Quy tắc chọn locator

- **Thứ tự ưu tiên & điểm nền:** `testid` (1.0) → `role` + `roleName` (0.9) → `label` (0.8) → `id` ổn định không chứa chuỗi số/UUID ngẫu nhiên (0.65) → `css` (0.4).
- **Tính độ tin cậy:** `confidence = điểm_nền` khi `matchCount === 1`; nhân `0.5` khi `matchCount > 1`; nhân `0.3` khi `matchCount === 0` hoặc `id` bị nhận diện là động.
- **Chọn ứng viên:** Xét theo thứ tự ưu tiên, lấy ứng viên đầu tiên có `matchCount === 1`; nếu không có, lấy ứng viên có `confidence` cao nhất.
- **Khi không duy nhất:** Gán `unique = false`, chuyển bước sang `status = 'needs_input'`, thêm `notes` yêu cầu người dùng rà soát thay vì tự chèn `.nth()` âm thầm.

---

## 6. Bảng ánh xạ IR → lệnh Playwright

| IR `type` | Lệnh Playwright sinh ra | Ghi chú |
| --- | --- | --- |
| `navigate` | `await page.goto(<url>);` | Thoát chuỗi URL, kiểm tra allowlist |
| `click` | `await <loc>.click();` | Nếu `!unique`, thêm chú thích `TODO` |
| `fill` | `await <loc>.fill(<val>);` | Nếu `paramKey`, dùng biến môi trường |
| `select` | `await <loc>.selectOption(<val>);` | Thoát chuỗi giá trị |
| `check` | `await <loc>.setChecked(<bool>);` | `true`/`false` dạng literal |
| `unsupported` | `// TODO: bước chưa hỗ trợ (<note>)` | Không sinh lệnh đoán |

- **Ánh xạ `<loc>`:** `testid` → `page.getByTestId(...)`; `role` → `page.getByRole(..., { name: ... })`; `label` → `page.getByLabel(...)`; `id` → `page.locator('#...')` (thoát ký tự CSS đặc biệt); `css` → `page.locator(...)`.
- **Thoát ký tự:** Mọi chuỗi chèn vào mã đều đi qua bộ mã hóa JSON chuẩn để tránh vỡ dấu nháy, xuống dòng hoặc chèn mã tùy ý.
- **Tham số hóa dữ liệu nhạy cảm:** Không ghi giá trị gốc; xuất `const <paramKey> = process.env.<paramKey> ?? '';` và đánh dấu `TODO: cung cấp giá trị thử nghiệm`. Không tự sinh assertion nghiệp vụ hoàn chỉnh. Từ ngày 26/12/2026, mã xuất ra có `expect` xác nhận lỗi gốc không còn (lỗi trang và phản hồi HTTP), kèm `TODO` cho kết quả nghiệp vụ mong đợi.

---

## 7. Quy tắc che dữ liệu nhạy cảm (FR-02, BR-03, AC-03)

Áp dụng hai lớp: **phía trình duyệt (Recorder SDK)** trước khi rời tab, và **phía server (`packages/shared` / API)** làm lưới an toàn từ chối hoặc làm sạch lại nếu có trường rò rỉ.

1. **Nhận diện trường nhập nhạy cảm (bắt buộc che → `isMasked = true`, gán `paramKey`, xóa `value`):**
   - `input[type="password"]` → `PASSWORD`
   - `autocomplete` thuộc nhóm `cc-number`, `cc-csc`, `cc-exp`, `current-password`, `new-password`, `one-time-code` → `CARD_NUMBER`, `CARD_CVV`, `CARD_EXP`, `PASSWORD`, `OTP_CODE`
   - Thuộc tính `name`, `id`, `data-testid`, hoặc `label` khớp từ khóa (không phân biệt hoa thường): `password`, `passwd`, `pwd`, `mat_khau`, `token`, `secret`, `api_key`, `apikey`, `authorization`, `cookie`, `cvv`, `cvc`, `card`, `credit`, `so_the`, `otp`, `pin`.
   - Phần tử có thuộc tính đánh dấu riêng `data-repro-mask`.
2. **Che theo mẫu nội dung (dù không nằm trong field nhạy cảm):**
   - Chuỗi JWT (`eyJ...` 3 phần base64url).
   - Chuỗi `Bearer <token>`.
   - Chuỗi số 13–19 chữ số (cho phép khoảng trắng/`-`) vượt qua kiểm tra Luhn (số thẻ thanh toán).
   - Tham số URL query nhạy cảm (`token`, `access_token`, `id_token`, `code`, `api_key`, `password`, `sig`, `signature`) bị thay giá trị thành `[REDACTED]`.
   - Không bao giờ thu thập `document.cookie`, `Authorization`, `Cookie`, `Set-Cookie`, `X-CSRF-Token`, `X-API-Key`, hoặc thân request/response chứa trường nhạy cảm.

---

## 8. Quy tắc đối chiếu dấu hiệu lỗi (FR-08, BR-10, BR-11)

Phân loại kết quả chạy lại bám sát BR-10:

```ts
export type ReproductionStatus =
  | 'reproduced'       // Tái hiện lỗi: khớp ít nhất một dấu hiệu lỗi gốc
  | 'different_error'  // Lỗi thực thi khác: chạy lỗi/timeout nhưng không khớp dấu hiệu gốc
  | 'inconclusive';    // Không đủ điều kiện: thiếu param bắt buộc, URL ngoài allowlist, không có errorSignature hoặc chạy xong nhưng thiếu dữ liệu đối chiếu

export type RegressionStatus = 'fixed' | 'still_reproducing' | 'different_error' | 'inconclusive';
```

### Quy tắc so khớp từng `ErrorSignature` với lỗi quan sát được khi chạy lại
1. `network_error`: khớp `kind === 'network_error'`, cùng `httpStatus` (hoặc cùng nhóm `4xx`/`5xx` nếu cấu hình cho phép lỏng), `httpMethod` (nếu có) và `urlPattern` (so khớp pathname sau khi bỏ origin/query động và thay ID số/UUID thành `:id`).
2. `js_error` / `unhandled_rejection`: khớp `kind` và `messagePattern` đã chuẩn hóa (bỏ khoảng trắng thừa, địa chỉ dòng/cột, mã hex/UUID động) bằng so khớp chuỗi con không phân biệt hoa thường.
3. `business_error`: khớp `kind` và `messagePattern` (hoặc thông báo lỗi hiển thị trên trang ở bước cuối).

### Thứ tự quyết định cho `mode = 'reproduce'`
1. Nếu thiếu giá trị cho `requiredParams`, vi phạm allowlist, hoặc `errorSignatures` rỗng → `inconclusive`.
2. Nếu tồn tại lỗi quan sát khớp bất kỳ `ErrorSignature` gốc nào → `reproduced` (ưu tiên kiểm tra trước cả timeout ở bước sau).
3. Nếu quá trình thực thi gặp lỗi Playwright/timeout/locator không tìm thấy/lỗi khác không khớp chữ ký → `different_error`.
4. Nếu chạy hết các bước mà không phát sinh lỗi nào → `inconclusive` (ghi rõ `no_error_observed`; nếu chạy ở chế độ `regression` thì phân loại `fixed`).

---

## 9. Thiết kế cơ sở dữ liệu PostgreSQL (rút gọn)

```sql
CREATE TABLE projects (
  id              UUID PRIMARY KEY,
  slug            TEXT UNIQUE NOT NULL,
  name            TEXT NOT NULL,
  allowed_origins TEXT[] NOT NULL DEFAULT '{}',
  retention_days  INT NOT NULL DEFAULT 30,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id               TEXT PRIMARY KEY,
  project_id       UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  app_version      TEXT NOT NULL,
  start_url        TEXT NOT NULL,
  started_at       BIGINT NOT NULL,
  ended_at         BIGINT,
  viewport_width   INT NOT NULL,
  viewport_height  INT NOT NULL,
  expires_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE raw_events (
  event_id    TEXT NOT NULL,
  session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq         INT NOT NULL,
  ts          BIGINT NOT NULL,
  event_type  TEXT NOT NULL,
  url         TEXT NOT NULL,
  payload     JSONB NOT NULL, -- không bao giờ chứa dữ liệu nhạy cảm
  PRIMARY KEY (session_id, event_id)
);

CREATE TABLE error_events (
  error_id         TEXT NOT NULL,
  session_id       TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq              INT NOT NULL,
  ts               BIGINT NOT NULL,
  kind             TEXT NOT NULL,
  url              TEXT NOT NULL,
  http_method      TEXT,
  http_status      INT,
  message          TEXT NOT NULL,
  related_event_id TEXT,
  PRIMARY KEY (session_id, error_id)
);

CREATE TABLE generated_specs (
  id          UUID PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  version     INT NOT NULL,
  ir_json     JSONB NOT NULL,
  spec_code   TEXT NOT NULL,
  is_edited   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, version)
);

CREATE TABLE test_runs (
  id                   UUID PRIMARY KEY,
  session_id           TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  spec_id              UUID NOT NULL REFERENCES generated_specs(id) ON DELETE CASCADE,
  mode                 TEXT NOT NULL CHECK (mode IN ('reproduce', 'regression')),
  app_version          TEXT NOT NULL,
  target_url           TEXT NOT NULL,
  reproduction_status  TEXT NOT NULL,
  regression_status    TEXT,
  duration_ms          INT,
  matched_signature    JSONB,
  summary              TEXT,
  started_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at          TIMESTAMPTZ
);

CREATE TABLE run_steps (
  id           UUID PRIMARY KEY,
  run_id       UUID NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
  step_order   INT NOT NULL,
  status       TEXT NOT NULL,
  duration_ms  INT,
  error_text   TEXT
);
```

Ghi chú bảo mật: `PRIMARY KEY (session_id, event_id)` và `PRIMARY KEY (session_id, error_id)` bảo đảm idempotency bằng `INSERT ... ON CONFLICT DO NOTHING` khi SDK gửi lại gói sự kiện.

---

## 10. Danh sách 16 ca kiểm thử đơn vị cho `normalizer` / `codegen`

| # | Đầu vào | Kết quả mong đợi |
| --- | --- | --- |
| 1 | 2 sự kiện trùng `eventId` | Còn 1 sự kiện |
| 2 | 2 `click` cùng đích cách 50 ms | Gộp còn 1, giữ sự kiện đầu |
| 3 | 2 `click` cùng đích cách 300 ms | Giữ cả 2 (click đúp chủ đích) |
| 4 | 3 `fill` liên tiếp cùng ô (`a`, `ab`, `abc`) | 1 bước `fill` giá trị `abc`, đủ 3 `sourceEventIds` |
| 5 | 2 `fill` cùng ô nhưng xen `click` | Giữ 2 bước tách biệt |
| 6 | Sự kiện gửi đảo thứ tự `ts`, 2 bản trùng `ts` khác `seq` | Sắp xếp đúng theo `(ts, seq)` |
| 7 | `fill` ô `password` / thẻ tín dụng có cờ `isMasked` | Không chứa giá trị gốc, có `paramKey`, `status = 'needs_input'` |
| 8 | Đủ 5 ứng viên locator, đều `matchCount = 1` | Chọn `testid`, `confidence = 1.0` |
| 9 | `id` dạng `input-9f2a...` và `label` duy nhất | Chọn `label`, bỏ qua `id` động |
| 10 | Tất cả ứng viên có `matchCount = 2` | `unique = false`, `status = 'needs_input'`, có `TODO` |
| 11 | Không có ứng viên locator nào | `status = 'needs_input'`, sinh dòng `TODO` thay vì mã lỗi |
| 12 | `fill` chứa dấu `'`, `"`, `\`, xuống dòng | Mã sinh hợp lệ cú pháp TypeScript |
| 13 | Sự kiện `unsupported` (ví dụ kéo thả) | Giữ nguyên trong IR và xuất chú thích `TODO` |
| 14 | Lỗi `network_error` (HTTP 500) không có `relatedEventId` cách `click` 400 ms | Gắn `errorSignatures` liên kết đúng thao tác `click` |
| 15 | `select` và `check` (`false`) | Sinh đúng `selectOption(...)` và `setChecked(false)` |
| 16 | Phiên rỗng (0 sự kiện) hoặc thiếu `startUrl` | Trả lỗi kiểm tra hợp lệ, không sinh tệp hỏng |

---

## 11. Cấu trúc thư mục và thứ tự cài đặt

```text
bug-repro-recorder/
├── docs/           # BRD và đặc tả thiết kế
├── apps/
│   ├── api/        # Node.js API + PostgreSQL
│   ├── web/        # React dashboard
│   └── demo-shop/  # Website mẫu có lỗi chủ đích
└── packages/
    ├── shared/     # Kiểu dữ liệu, schema kiểm tra, quy tắc che dữ liệu, chuẩn hóa chữ ký lỗi
    ├── sdk/        # Recorder SDK trình duyệt
    ├── normalizer/ # Chuẩn hóa sự kiện → IR, chọn locator
    ├── codegen/    # IR → tệp Playwright .spec.ts
    └── runner/     # Chạy lại + đối chiếu dấu hiệu lỗi
```

| Bước | Nội dung | Tiêu chí hoàn thành (Có/Không) |
| --- | --- | --- |
| 1 | `packages/shared` (kiểu, validation & quy tắc che dữ liệu) | Chạy pass unit test từ chối dữ liệu thiếu trường và che mật khẩu/token/số thẻ? |
| 2 | `apps/demo-shop` (luồng giỏ hàng/mã giảm giá/thanh toán lỗi) | Tái tạo thủ công được tối thiểu 3 lỗi chủ đích? |
| 3 | `packages/sdk` (bắt 5 sự kiện, 4 loại lỗi, batch + retry) | Ghi đủ sự kiện luồng mẫu và không gửi mật khẩu/token/số thẻ? |
| 4 | `apps/api` + PostgreSQL (nhận, chống trùng, tra cứu phiên) | Gửi lặp cùng `eventId` chỉ lưu 1 bản ghi trong DB? |
| 5 | `packages/normalizer` (chuẩn hóa, IR, chọn locator) | Đạt toàn bộ 16 ca kiểm thử mục 10? |
| 6 | `packages/codegen` (sinh `.spec.ts`, thoát ký tự, tham số hóa) | Mọi tệp sinh vượt qua kiểm tra cú pháp TypeScript và golden file? |
| 7 | `packages/runner` (allowlist, timeout, đối chiếu dấu hiệu lỗi) | Chạy được trên URL cho phép và phân loại đúng 3 trạng thái lỗi? |
| 8 | `apps/web` (danh sách phiên, timeline, xem/tải mã, lịch sử chạy) | Thao tác trọn luồng từ ghi phiên đến xem kết quả chạy lại trên UI? |

---

## Giả định
1. Website mẫu do người thực hiện xây dựng, cho phép gắn SDK và cung cấp các thuộc tính ngữ nghĩa (`data-testid`, `label`, `role`).
2. Các lỗi thử nghiệm có thể tái lập khi khôi phục dữ liệu nền và chạy với tài khoản/dữ liệu thử.
3. Môi trường thực thi MVP chỉ dùng Chromium ở local/staging với danh sách URL cho phép.

## Rủi ro thiết kế lớn nhất và giảm thiểu
1. **Che dữ liệu làm mất lỗi phụ thuộc đầu vào:** Thay giá trị nhạy cảm bằng `paramKey`, yêu cầu cung cấp dữ liệu thử khi chạy lại và ghi nhận là giới hạn.
2. **Locator không ổn định / không duy nhất:** Chấm điểm theo thứ tự ưu tiên, hạ `confidence` và gắn `needs_input` để người dùng xác nhận thay vì tự chọn bừa.
3. **Thực thi mã chỉnh sửa gây rủi ro an toàn:** Chạy trong môi trường cô lập, áp dụng timeout, chỉ cho phép URL trong allowlist và không chạm dữ liệu sản xuất.

## Thay đổi so với đặc tả ban đầu (26/12/2026)

- **Sự kiện:** thêm loại `press` cho phím điều khiển và phím tắt, ánh xạ sang `press(...)`. Ô `contenteditable` được ghi như `fill`.
- **Che dữ liệu:** mọi ô gõ chữ được che, trừ ô được cho phép bằng `isMasked: false`. Các ô khác nhau dùng tham số khác nhau, ví dụ `PASSWORD` và `PASSWORD_2`.
- **Đối chiếu lỗi:** thay cho quy tắc "khớp bất kỳ dấu hiệu nào" ở mục 8, lượt chạy phải khớp lỗi chính do người dùng chọn. Nếu chưa chọn thì phải khớp tất cả, khớp một phần cho kết quả `inconclusive`.
- **IR:** có thêm `viewport` để chạy lại đúng kích thước màn hình.
- **Lưu trữ:** thay cho 7 bảng ở mục 9, mỗi phiên là một hàng JSONB bất biến. Tài khoản, lịch sử chạy, lỗi chính và bản mã đã sửa nằm trong tệp.
