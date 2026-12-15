# Sơ đồ kiến trúc và Đặc tả dữ liệu (Mốc Tuần 1–2)

> Đặc tả chi tiết đầy đủ cho các giai đoạn triển khai tiếp theo (bao gồm quy tắc che dữ liệu, chuẩn hóa chữ ký lỗi, schema PostgreSQL và 16 ca kiểm thử đơn vị) xem tại [DESIGN_SPEC_MVP.md](./DESIGN_SPEC_MVP.md).

## 1. Sơ đồ kiến trúc tổng thể

```mermaid
flowchart LR
  Web["Website mẫu"] -->|"Thao tác & lỗi trình duyệt"| SDK["Recorder SDK (che dữ liệu nhạy cảm)"]
  SDK -->|"Kế hoạch: gửi lô JSON qua HTTP"| API["Backend API (Node.js)"]
  API -->|"Lưu phiên, sự kiện, lỗi"| DB[("PostgreSQL")]
  DB -->|"Đọc dữ liệu phiên"| Norm["Bộ chuẩn hóa & chọn Locator (IR)"]
  Norm -->|"IR đã gán trạng thái bước"| Gen["Bộ sinh mã Playwright (.spec.ts)"]
  Gen -->|"Kịch bản kiểm thử"| Run["Bộ thực thi Playwright (Chromium)"]
  Run -->|"Kết quả & lỗi quan sát được"| Match["Bộ đối chiếu dấu hiệu lỗi"]
  Match -->|"Lưu lịch sử & phân loại"| DB
  DB -->|"Hiển thị timeline, mã, kết quả"| UI["Giao diện quản lý (React)"]
```

## 2. Đặc tả dữ liệu bằng TypeScript

```ts
export type ActionType = 'click' | 'fill' | 'select' | 'check' | 'navigate';
export type LocatorStrategy = 'testid' | 'role' | 'label' | 'id' | 'css';
export type ErrorKind = 'js_error' | 'unhandled_rejection' | 'network_error' | 'business_error';
export type StepStatus = 'ready' | 'needs_input' | 'unsupported';

export interface LocatorCandidate {
  strategy: LocatorStrategy;
  value: string;
  roleName?: string;
  matchCount: number; // 1 = duy nhất, >1 = trùng nhiều phần tử
}

export interface ActionEvent {
  eventId: string;
  sessionId: string;
  seq: number;
  ts: number;
  type: ActionType | 'unsupported';
  url: string;
  candidates: LocatorCandidate[];
  value?: string | boolean;
  isMasked?: boolean;
  paramKey?: string;
}

export interface ErrorRecord {
  errorId: string;
  sessionId: string;
  seq: number;
  ts: number;
  kind: ErrorKind;
  url: string;
  message: string;
  httpStatus?: number;
  relatedEventId?: string;
}

export interface RecordedSession {
  sessionId: string;
  startUrl: string;
  startedAt: number;
  events: ActionEvent[];
  errors: ErrorRecord[];
}

export interface IrStep {
  order: number;
  type: ActionType | 'unsupported';
  status: StepStatus; // ready = đủ dữ liệu, needs_input = cần bổ sung, unsupported = không hỗ trợ
  url: string;
  locator?: {
    strategy: LocatorStrategy;
    value: string;
    roleName?: string;
    unique: boolean;
  };
  value?: string | boolean;
  paramKey?: string;
  sourceEventIds: string[];
  notes: string[];
}

export interface ErrorSignature {
  kind: ErrorKind;
  httpStatus?: number;
  urlPattern: string;
  messagePattern: string;
}

export interface NormalizedSessionIr {
  sessionId: string;
  startUrl: string;
  requiredParams: string[];
  steps: IrStep[];
  errorSignatures: ErrorSignature[];
}
```

## 3. Ví dụ JSON cho luồng giỏ hàng

```json
{
  "sessionId": "sess-demo-01",
  "startUrl": "http://localhost:3000/cart",
  "startedAt": 1765780000000,
  "events": [
    {
      "eventId": "ev-1",
      "sessionId": "sess-demo-01",
      "seq": 1,
      "ts": 1765780001000,
      "type": "click",
      "url": "/cart",
      "candidates": [{ "strategy": "testid", "value": "add-to-cart-btn", "matchCount": 1 }]
    },
    {
      "eventId": "ev-2",
      "sessionId": "sess-demo-01",
      "seq": 2,
      "ts": 1765780002000,
      "type": "fill",
      "url": "/cart",
      "value": "SALE10",
      "candidates": [{ "strategy": "label", "value": "Mã giảm giá", "matchCount": 1 }]
    },
    {
      "eventId": "ev-3",
      "sessionId": "sess-demo-01",
      "seq": 3,
      "ts": 1765780003000,
      "type": "fill",
      "url": "/checkout",
      "isMasked": true,
      "paramKey": "PASSWORD",
      "candidates": [{ "strategy": "id", "value": "password-input", "matchCount": 1 }]
    },
    {
      "eventId": "ev-4",
      "sessionId": "sess-demo-01",
      "seq": 4,
      "ts": 1765780004000,
      "type": "click",
      "url": "/checkout",
      "candidates": [{ "strategy": "testid", "value": "checkout-btn", "matchCount": 1 }]
    }
  ],
  "errors": [
    {
      "errorId": "err-1",
      "sessionId": "sess-demo-01",
      "seq": 5,
      "ts": 1765780004100,
      "kind": "js_error",
      "url": "/checkout",
      "message": "Cannot read properties of undefined (reading 'total')",
      "relatedEventId": "ev-4"
    }
  ]
}
```
