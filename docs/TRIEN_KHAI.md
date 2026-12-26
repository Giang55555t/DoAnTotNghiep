# Hướng dẫn triển khai

Dành cho người vận hành hệ thống trên một máy chủ Docker. Để chạy thử trên máy cá nhân, dùng `npm run setup` trong [README](../README.md).

## Khởi động

1. Chép `.env.example` thành `.env`, rồi điền `POSTGRES_PASSWORD`, `INGEST_KEY` và `ADMIN_PASSWORD`. Tệp mẫu có sẵn lệnh tạo chuỗi ngẫu nhiên.
2. Chạy `docker compose up -d --build --wait`.
3. Mở <http://127.0.0.1:3100>, đăng nhập bằng tài khoản quản trị rồi tạo tài khoản cho từng người.
4. Xóa `ADMIN_PASSWORD` khỏi `.env`. Giá trị này chỉ dùng khi chưa có tài khoản nào.

Mặc định các cổng chỉ mở trên `127.0.0.1`. Nếu máy đã dùng cổng 3000, 3100 hoặc 4000, đổi `SHOP_PORT`, `WEB_PORT`, `API_PORT` trong `.env`. Để phục vụ máy khác, trỏ ba tên miền về máy chủ, điền `WEB_DOMAIN`, `API_DOMAIN`, `SHOP_DOMAIN` rồi chạy:

```sh
docker compose -f compose.yml -f compose.tls.yml up -d --build --wait
```

Caddy tự xin chứng chỉ HTTPS. Hệ thống từ chối khởi động nếu mở ra ngoài mà thiếu khóa, thiếu địa chỉ công khai hoặc dùng HTTP thường.

## Vai trò

| Quyền | Lập trình viên | Kiểm thử viên | Quản trị viên |
| --- | :---: | :---: | :---: |
| Xem phiên, tải và lưu bản mã đã sửa | Có | Có | Có |
| Chạy tái hiện lỗi | Có | Có | Có |
| Chạy kiểm tra bản sửa | | Có | Có |
| Xóa phiên, quản lý tài khoản | | | Có |

Mọi tài khoản đều xem được mọi phiên. Chưa có phân quyền theo từng dự án.

## Tích hợp ứng dụng

Nạp `packages/sdk/dist/browser.js` vào ứng dụng rồi gọi:

```js
const options = {
  projectId: 'my-shop',
  appVersion: '2.4.0',
  endpoint: 'https://repro-api.example.com/api/sessions',
  ingestKey: '<INGEST_KEY>',
  recoveryKey: 'bug-repro:my-shop'
};

// Chạy mỗi khi tải trang: tiếp tục phiên đang ghi dở trong thẻ này, nếu có.
let recording = BugRecorder.resumeRecording(options);
// Phiên đã dừng nhưng chưa gửi được thì gửi lại.
if (recording?.stopped) finish().catch(console.error);

// Gọi khi người dùng đồng ý ghi.
function begin() {
  recording ??= BugRecorder.startRecording(options);
}

// Gọi khi người dùng dừng. Nếu gửi thất bại, có thể gọi lại.
async function finish() {
  await recording.stop();
  recording = undefined;
}

// Báo lỗi nghiệp vụ: recording?.reportBusinessError('Mã giảm giá bị từ chối');
```

Trang `apps/demo-shop/public/record.js` là ví dụ đầy đủ có nút bấm và thông báo trạng thái.

Cần thông báo và xin đồng ý của người dùng trước khi ghi. Người truy cập trang web nhìn thấy `INGEST_KEY`, nên khóa này chỉ cho phép gửi phiên và có giới hạn 600 yêu cầu mỗi phút cho từng địa chỉ IP.

### Dữ liệu cá nhân

SDK che nội dung của **mọi ô gõ chữ**, và API áp dụng lại quy tắc này khi nhận phiên. Khi chạy lại, người dùng nhập dữ liệu giả cho từng ô.

- Thêm `data-repro-record` vào ô không chứa dữ liệu cá nhân mà cần giữ giá trị, ví dụ mã giảm giá. Nếu không sửa được HTML, dùng tùy chọn `recordValues` với một CSS selector. Mật khẩu, thẻ, OTP và token vẫn luôn được che.
- Thêm `data-repro-mask` vào ô chọn hoặc hộp kiểm mà lựa chọn là thông tin nhạy cảm. Mặc định, giá trị của các phần tử này được ghi.
- Email và số di động Việt Nam cũng bị che trong thông báo lỗi và tham số URL. Tên người trong nhãn nút, đường dẫn URL hoặc thông báo lỗi **không** được nhận diện, nên cần rà soát trước khi ghi người dùng thật.
- Quy tắc mới chỉ áp dụng cho phiên gửi sau khi nâng cấp. Phiên cũ có thể còn dữ liệu cá nhân, hãy xóa trên Dashboard nếu cần.

Khai báo môi trường chạy lại trong `REPLAY_TARGETS`, theo `projectId`:

| Trường | Ý nghĩa |
| --- | --- |
| `recordedOrigin` | Nguồn của trang được ghi. API cũng cho phép nguồn này gửi phiên |
| `reproduce`, `regression` | Môi trường thử nghiệm còn lỗi và đã sửa |
| `extraOrigins` | Các nguồn khác được phép gọi khi chạy, ví dụ API riêng |
| `businessErrorEvent` | Tên sự kiện `window` báo lỗi nghiệp vụ, thông báo nằm trong `detail`. Mặc định `bug-repro:business-error` |
| `storageState` | Tệp trạng thái đăng nhập cho `reproduce` và `regression`, dùng khi phiên bắt đầu lúc đã đăng nhập |
| `timeoutMs` | Giới hạn mỗi lượt, từ 1.000 đến 120.000. Mặc định 60.000 |

**Chỉ khai báo môi trường thử nghiệm.** Lượt chạy thực hiện lại mọi thao tác, kể cả đặt hàng. Hệ thống không tự khôi phục dữ liệu của ứng dụng bên ngoài, nên cần đặt lại dữ liệu trước mỗi lượt. Kiểm tra giảm giá và tổng tiền chỉ áp dụng cho Demo Shop.

Tệp `.spec.ts` tải về cũng mở môi trường `reproduce`, không mở trang đã ghi. Đặt biến `BASE_URL` để chạy cùng tệp trên bản đã sửa.

### Ứng dụng cần đăng nhập sẵn

Tạo tệp trạng thái bằng **tài khoản thử nghiệm**, trên máy có Playwright:

```sh
npx playwright codegen --save-storage=state.json https://staging.example.com
```

Đăng nhập trong cửa sổ vừa mở rồi đóng lại. Chép tệp vào volume của ứng dụng:

```sh
docker compose exec -T app sh -c 'umask 077; mkdir -p /data/login; cat > /data/login/staging.json' < state.json
```

Sau đó khai báo `"storageState":{"regression":"/data/login/staging.json"}`. Tệp được đọc lại ở mỗi lượt chạy, nên khi phiên đăng nhập hết hạn chỉ cần chép tệp mới. Tệp này có giá trị như mật khẩu và nằm trong bản sao lưu của `app-data`. Với mã tải về, đặt biến `STORAGE_STATE` trỏ đến tệp trên máy của bạn.

## Vận hành

- **Trạng thái.** `GET /api/ready` ở cổng 4000 kiểm tra cả kho phiên. `GET /healthz` ở cổng 3100 kiểm tra Dashboard. Nhật ký là JSON từng dòng, không chứa nội dung ô nhập hay tham số URL.
- **Xóa dữ liệu.** Phiên bị xóa sau `RETENTION_DAYS` ngày kể từ lúc nhận, cùng lịch sử chạy và bản mã đã lưu. Hệ thống quét khi khởi động và mỗi giờ.
- **Reverse proxy riêng.** Nếu không dùng `compose.tls.yml`, đặt `TRUST_PROXY=on` và cấu hình proxy gửi `X-Forwarded-For`. Nếu thiếu, mọi người dùng bị tính chung một địa chỉ khi giới hạn gửi phiên và đăng nhập. Không bật khi ứng dụng nhận kết nối trực tiếp, vì địa chỉ có thể bị giả mạo.
- **Dung lượng.** Khi các phiên đạt `MAX_STORAGE_MB` (mặc định 5.120), API trả HTTP 507 cho phiên mới. SDK giữ phiên trong thẻ để gửi lại. Khóa gửi nằm công khai, nên giới hạn này ngăn đầy ổ đĩa nhưng không ngăn được người cố ý gửi rác.
- **Sao lưu.** Cần cả hai nơi: PostgreSQL giữ phiên, volume `app-data` giữ tài khoản, lịch sử chạy và bản mã. Bản sao lưu không tự xóa theo `RETENTION_DAYS`. Thư mục `app-data-backup` phải chưa tồn tại trước khi chép.

```sh
docker compose exec -T db pg_dump -U recorder -Fc -f /tmp/recorder.dump recorder
docker compose cp db:/tmp/recorder.dump ./recorder.dump
docker compose cp app:/data ./app-data-backup
```

- **Khôi phục.** Dùng được cả trên máy mới, với cùng `.env`. Dữ liệu hiện có trong cơ sở dữ liệu sẽ bị thay thế:

```sh
docker compose stop app
docker compose up -d --wait db
docker compose cp ./recorder.dump db:/tmp/recorder.dump
docker compose exec -T db pg_restore -U recorder -d recorder --clean --if-exists /tmp/recorder.dump
docker compose run --rm --no-deps -T --user root --cap-add CHOWN --cap-add DAC_OVERRIDE -v ./app-data-backup:/backup:ro app sh -c "cp -r /backup/. /data/ && chown -R pwuser:pwuser /data"
docker compose up -d --wait
```

- **Nâng cấp.** Sao lưu, lấy mã mới rồi chạy lại lệnh `up`. Khi đổi phiên bản `@playwright/test`, đổi cả thẻ image trong `Dockerfile`.

## Giới hạn

- Chỉ chạy **một** bản ứng dụng. Phiên đăng nhập và phần dữ liệu gửi dở nằm trong bộ nhớ, còn tài khoản và lịch sử nằm trong tệp. Khởi động lại sẽ yêu cầu đăng nhập lại.
- Mỗi lúc chỉ có một lượt chạy lại.
- SDK không ghi thao tác di chuột và không nhận biết được Shadow DOM đóng. Hai trường hợp này không có cảnh báo.
- Chạy lại dùng đúng kích thước màn hình đã ghi, nhưng không giả lập cảm ứng hay loại trình duyệt của điện thoại.
- Bản mã đã sửa không được chạy trên máy chủ, theo yêu cầu BR-15. Người dùng tải về và chạy trên máy của mình.
- Nếu máy chủ thử nghiệm chuyển hướng ra ngoài danh sách cho phép, lượt chạy bị dừng ngay, nhưng yêu cầu đầu tiên tới địa chỉ đó có thể đã được gửi. Nên chặn thêm ở tường lửa nếu mạng nội bộ có dịch vụ nhạy cảm.
- Đặt `DEMO_SHOP=off` khi không cần trình diễn. Demo Shop có lỗi cài sẵn và ai mở được trang cũng đổi được dữ liệu mẫu.
