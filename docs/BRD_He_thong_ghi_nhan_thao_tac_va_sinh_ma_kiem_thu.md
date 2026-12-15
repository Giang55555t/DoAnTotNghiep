# TÀI LIỆU YÊU CẦU NGHIỆP VỤ (BRD)

**Dự án:** Hệ thống ghi nhận thao tác người dùng và tự động tạo mã kiểm thử để hỗ trợ tái hiện lỗi trên ứng dụng web

---

## 1. Thông tin tài liệu

| Mục | Nội dung |
| --- | --- |
| Tên dự án | Hệ thống ghi nhận thao tác và sinh mã kiểm thử Playwright hỗ trợ tái hiện lỗi |
| Loại dự án | Đồ án tốt nghiệp ngành Công nghệ thông tin |
| Đơn vị | Khoa Công nghệ thông tin, Trường Đại học Đại Nam |
| Chủ dự án / Người thực hiện | Đỗ Văn Tuyên (MSV 1771020734, lớp CNTT 17-08) |
| Giảng viên hướng dẫn | Ths. Nguyễn Trọng Anh |
| Phiên bản tài liệu | 0.1 (bản nháp) |
| Trạng thái | Chờ giảng viên hướng dẫn xem xét |
| Thời gian thực hiện dự kiến | 12 tuần |

### Lịch sử chỉnh sửa

| Phiên bản | Ngày | Người sửa | Nội dung |
| --- | --- | --- | --- |
| 0.1 | ..../..../2026 | Đỗ Văn Tuyên | Khởi tạo tài liệu từ đề cương đồ án |

---

## 2. Tóm tắt điều hành

Khi vận hành ứng dụng web, nhiều lỗi chỉ xuất hiện sau một chuỗi thao tác cụ thể, với dữ liệu và trạng thái nhất định. Báo cáo lỗi từ người dùng thường chỉ gồm ảnh chụp màn hình hoặc mô tả ngắn, khiến lập trình viên mất nhiều thời gian suy đoán trình tự thao tác, dữ liệu đầu vào và điều kiện phát sinh lỗi.

Dự án đề xuất một hệ thống gồm bộ ghi nhận (Recorder SDK) tích hợp vào website, nền tảng quản lý phiên thao tác, bộ sinh mã kiểm thử Playwright (TypeScript) và bộ thực thi trong môi trường thử nghiệm. Hệ thống **hỗ trợ** tái hiện lỗi và cung cấp bằng chứng, không thay thế Playwright và không tự xác định nguyên nhân gốc của lỗi.

---

## 3. Bối cảnh và vấn đề nghiệp vụ

### 3.1. Bối cảnh

- Kiểm thử phần mềm giữ vai trò quan trọng trong phát hiện lỗi và bảo đảm chức năng đúng yêu cầu.
- Các công cụ như Playwright đã hỗ trợ thực thi kịch bản trên trình duyệt, nhưng việc viết kịch bản ứng với một lỗi đã xảy ra vẫn cần thông tin về hành vi thực tế của người dùng.

### 3.2. Vấn đề hiện tại (As-Is)

| Mã | Vấn đề | Hệ quả |
| --- | --- | --- |
| P1 | Báo cáo lỗi thiếu trình tự thao tác, dữ liệu đầu vào, trạng thái môi trường | Lập trình viên phải tự suy đoán |
| P2 | Chuyển báo cáo lỗi thành kịch bản kiểm thử làm thủ công | Tốn thời gian, dễ sai lệch |
| P3 | Lỗi không xuất hiện ở mọi lần thực hiện | Khó khẳng định lỗi đã tái hiện đúng |
| P4 | Sau khi sửa lỗi, thiếu kịch bản để kiểm thử hồi quy | Lỗi có thể quay lại mà không phát hiện |

### 3.3. Ví dụ minh họa

Người dùng thêm sản phẩm vào giỏ hàng, áp dụng mã giảm giá rồi thanh toán nhưng nhận thông báo lỗi. Nhà phát triển chỉ nhận được ảnh chụp màn hình và phải tự xác định sản phẩm nào, mã giảm giá nào, thứ tự thao tác ra sao.

### 3.4. Quy trình mong muốn (To-Be)

1. Website tích hợp Recorder SDK, ghi nhận phiên thao tác và thông tin lỗi (đã che dữ liệu nhạy cảm).
2. Phiên được gửi về hệ thống và lưu trữ có cấu trúc.
3. Lập trình viên / kiểm thử viên xem timeline phiên và chi tiết lỗi.
4. Hệ thống sinh mã kiểm thử Playwright TypeScript, đánh dấu các bước thiếu dữ liệu hoặc cần xác nhận.
5. Người dùng chỉnh sửa mã nếu cần, rồi chạy trong môi trường thử nghiệm.
6. Hệ thống đối chiếu dấu hiệu lỗi gốc với kết quả chạy lại và lưu bằng chứng.
7. Sau khi sửa lỗi, kiểm thử viên xác nhận kết quả mong đợi và chạy lại như kiểm thử hồi quy.

---

## 4. Mục tiêu kinh doanh và tiêu chí thành công

### 4.1. Mục tiêu tổng quát

Xây dựng hệ thống hỗ trợ kiểm thử tự động ứng dụng web dựa trên dữ liệu thao tác đã ghi nhận, giúp giảm công việc chuyển đổi báo cáo lỗi thành kịch bản kiểm thử và nâng cao khả năng tái hiện lỗi trong môi trường có kiểm soát.

### 4.2. Mục tiêu cụ thể

| Mã | Mục tiêu |
| --- | --- |
| BO-01 | Ghi nhận đầy đủ và đúng thứ tự các thao tác trong phạm vi hỗ trợ cùng các lỗi liên quan |
| BO-02 | Tự động sinh mã Playwright hợp lệ từ dữ liệu phiên |
| BO-03 | Thực thi lại kịch bản và đối chiếu được dấu hiệu lỗi |
| BO-04 | Quản lý phiên, lỗi, kịch bản và lịch sử chạy trên một nền tảng |
| BO-05 | Bảo vệ dữ liệu nhạy cảm trong toàn bộ quy trình |
| BO-06 | Đánh giá được hiệu quả so với cách làm thủ công, nêu rõ điều kiện và giới hạn |

### 4.3. Chỉ số thành công (KPI)

Các ngưỡng mục tiêu dưới đây là **đề xuất ban đầu**, cần thống nhất với giảng viên hướng dẫn. Kết quả thực tế chỉ được ghi nhận sau khi đo.

| Mã | Chỉ số | Cách đo | Ngưỡng đề xuất |
| --- | --- | --- | --- |
| KPI-01 | Tỷ lệ thao tác ghi nhận đúng | Đối chiếu với kịch bản thao tác đã biết | ≥ 90% |
| KPI-02 | Tỷ lệ mã sinh ra hợp lệ (biên dịch và chạy được) | Số tệp hợp lệ / tổng số tệp sinh | ≥ 85% |
| KPI-03 | Tỷ lệ tái hiện đúng dấu hiệu lỗi | Số lần khớp dấu hiệu lỗi / số lần chạy đủ điều kiện | ≥ 70% |
| KPI-04 | Thời gian từ thông tin lỗi đến kịch bản chạy được | So sánh thủ công và có hỗ trợ trên cùng tập tình huống | Giảm so với thủ công |
| KPI-05 | Không lộ dữ liệu nhạy cảm | Kiểm tra dữ liệu đã lưu | 0 trường hợp |

> **Định nghĩa "tái hiện đúng dấu hiệu lỗi":** lần chạy lại tạo ra cùng loại lỗi với bản ghi gốc, xét theo thông báo lỗi, mã phản hồi HTTP hoặc ngoại lệ JavaScript đã được xác định cho từng tình huống. Cần chốt tiêu chí cụ thể cho mỗi tình huống trước khi đo.

---

## 5. Các bên liên quan

| Bên liên quan | Vai trò | Mối quan tâm chính |
| --- | --- | --- |
| Người dùng website mẫu | Tạo ra phiên thao tác | Dữ liệu cá nhân không bị thu thập trái phép |
| Lập trình viên | Xem lỗi, tải mã, tái hiện lỗi | Có đủ thông tin để khoanh vùng nguyên nhân |
| Kiểm thử viên | Xác nhận kết quả mong đợi, chạy hồi quy | Mã sinh ra chỉnh sửa được, kết quả rõ ràng |
| Quản trị viên | Quản lý tài khoản, dự án, cấu hình | Phân quyền, giới hạn môi trường chạy |
| Giảng viên hướng dẫn | Định hướng, nghiệm thu | Tính khả thi, tính khoa học, đạo đức dữ liệu |
| Hội đồng bảo vệ | Đánh giá | Đóng góp, điểm khác biệt so với giải pháp hiện có |

---

## 6. Phạm vi dự án

### 6.1. Trong phạm vi

| Nhóm | Nội dung |
| --- | --- |
| Môi trường ghi nhận | Website cho phép tích hợp Recorder SDK; ưu tiên website mẫu với đăng nhập, tìm kiếm sản phẩm, giỏ hàng, mã giảm giá, thanh toán mô phỏng |
| Loại sự kiện | click, fill, select, check, điều hướng trang trên phần tử HTML thông dụng |
| Thông tin định vị | data-testid, role, label, id, CSS selector; đánh dấu khi không xác định được phần tử duy nhất |
| Thông tin lỗi | Lỗi JavaScript, Promise bị từ chối chưa xử lý, yêu cầu mạng thất bại hoặc phản hồi HTTP lỗi trong phạm vi quan sát được, thông báo lỗi nghiệp vụ của website mẫu |
| Sinh mã | Ánh xạ theo quy tắc sang Playwright Test (TypeScript): thiết lập, điều hướng, thao tác, kiểm chứng khi có dữ liệu phù hợp |
| Thực thi | Chromium ở local hoặc staging, dùng tài khoản và dữ liệu thử nghiệm |
| Nền tảng quản lý | React (giao diện), Node.js (API), PostgreSQL (lưu trữ) |
| Đánh giá | Tập tình huống lỗi có chủ đích trên website mẫu, so sánh với cách thủ công |

### 6.2. Ngoài phạm vi

- Ghi nhận trên mọi website bên ngoài hoặc khi chưa được phép.
- Kéo thả, CAPTCHA, iframe khác nguồn, canvas, tải tệp (chưa phải trọng tâm).
- Tự suy luận đầy đủ yêu cầu nghiệp vụ hoặc kết quả mong đợi từ một phiên lỗi.
- Tự động xác định nguyên nhân gốc, đặc biệt phía máy chủ, chỉ từ dữ liệu trình duyệt.
- Xây dựng trình duyệt hoặc công cụ kiểm thử thay thế Playwright.
- Mô hình AI sinh mã hoặc tự động sửa mã nguồn ứng dụng.
- Chạy lại thanh toán thật hoặc thao tác làm thay đổi dữ liệu sản xuất.
- Kiểm thử đa trình duyệt, tích hợp CI/CD (định hướng phát triển sau).

### 6.3. Ưu tiên phạm vi (đề xuất MVP)

| Mức | Nội dung |
| --- | --- |
| **Phải có (MVP)** | Recorder SDK, lưu phiên, chuẩn hóa sự kiện, sinh mã Playwright, chạy lại, đối chiếu dấu hiệu lỗi, che dữ liệu nhạy cảm |
| **Nên có** | Dashboard React xem timeline và lịch sử chạy, tải/sửa mã, phân quyền cơ bản |
| **Có thể có** | Trace và ảnh chụp màn hình, báo cáo tổng hợp, nhiều vai trò chi tiết |

---

## 7. Yêu cầu nghiệp vụ

Mức ưu tiên theo MoSCoW: **M** (Must), **S** (Should), **C** (Could).

| Mã | Yêu cầu nghiệp vụ | Ưu tiên | Liên kết mục tiêu |
| --- | --- | --- | --- |
| BR-01 | Hệ thống phải ghi nhận chuỗi thao tác của người dùng trên website được tích hợp, kèm thời điểm và thứ tự | M | BO-01 |
| BR-02 | Hệ thống phải ghi nhận lỗi liên quan và gắn với đúng phiên, thời điểm | M | BO-01 |
| BR-03 | Hệ thống phải che hoặc loại bỏ dữ liệu nhạy cảm trước khi gửi và không lưu mật khẩu, token, cookie xác thực, số thẻ | M | BO-05 |
| BR-04 | Hệ thống phải lưu phiên, sự kiện, lỗi theo cấu trúc, tra cứu được | M | BO-04 |
| BR-05 | Hệ thống phải chuẩn hóa sự kiện (gộp nhập liệu liên tiếp, loại trùng, sắp xếp thứ tự) | M | BO-02 |
| BR-06 | Hệ thống phải sinh tệp kiểm thử Playwright TypeScript từ phiên đã chuẩn hóa | M | BO-02 |
| BR-07 | Mã sinh ra phải đánh dấu rõ bước cần bổ sung dữ liệu, locator hoặc assertion | M | BO-02 |
| BR-08 | Người dùng phải xem, tải xuống và chỉnh sửa được mã sinh ra | S | BO-02 |
| BR-09 | Hệ thống phải chạy kịch bản trong môi trường thử nghiệm được cấu hình và lưu kết quả từng bước, thời gian, thông báo lỗi | M | BO-03 |
| BR-10 | Hệ thống phải đối chiếu dấu hiệu lỗi gốc với lần chạy lại và phân loại kết quả: tái hiện lỗi, lỗi thực thi khác, không đủ điều kiện | M | BO-03 |
| BR-11 | Hệ thống phải hỗ trợ chạy lại sau khi lỗi được sửa để kiểm thử hồi quy | S | BO-03 |
| BR-12 | Hệ thống nên lưu ảnh chụp và trace khi phù hợp | C | BO-03 |
| BR-13 | Giao diện quản lý cho phép tra cứu phiên, xem timeline, chi tiết lỗi, kịch bản, lịch sử chạy | S | BO-04 |
| BR-14 | Hệ thống phải phân quyền theo vai trò (lập trình viên, kiểm thử viên, quản trị viên) | S | BO-04, BO-05 |
| BR-15 | Hệ thống chỉ chạy trên danh sách địa chỉ website được phép, có giới hạn thời gian; không thực thi tùy ý mã chỉnh sửa trên máy chủ ngoài cơ chế kiểm soát | M | BO-05 |
| BR-16 | Dữ liệu phiên phải có giới hạn thời gian lưu trữ | S | BO-05 |
| BR-17 | Hệ thống phải hỗ trợ đo các chỉ số đánh giá (tỷ lệ ghi nhận, sinh mã, tái hiện, thời gian) | M | BO-06 |

---

## 8. Yêu cầu chức năng ở mức cao

| Mã | Phân hệ | Chức năng chính | Truy vết BR |
| --- | --- | --- | --- |
| FR-01 | Recorder SDK | Khởi tạo mã phiên; lắng nghe click, fill, select, check, điều hướng; thu thập lỗi JS, Promise, lỗi mạng; gửi theo lô và gửi lại khi lỗi | BR-01, BR-02 |
| FR-02 | Recorder SDK | Che dữ liệu nhạy cảm tại phía trình duyệt; cấu hình phạm vi thu thập | BR-03 |
| FR-03 | Backend API | Tiếp nhận, xác thực, lưu sự kiện; chống ghi trùng bằng mã sự kiện | BR-04 |
| FR-04 | Xử lý dữ liệu | Chuẩn hóa, gộp, loại trùng, sắp xếp; chọn locator theo thứ tự ưu tiên | BR-05 |
| FR-05 | Bộ sinh mã | Ánh xạ thao tác sang lệnh Playwright; thoát ký tự an toàn; tham số hóa dữ liệu thử; kiểm tra cú pháp | BR-06, BR-07 |
| FR-06 | Dashboard | Danh sách phiên, timeline, chi tiết lỗi, xem/tải/sửa mã | BR-08, BR-13 |
| FR-07 | Bộ thực thi | Chạy kịch bản, lưu trạng thái từng bước, ảnh chụp/trace | BR-09, BR-12 |
| FR-08 | Đối chiếu | So khớp dấu hiệu lỗi gốc với lần chạy; phân loại kết quả | BR-10, BR-11 |
| FR-09 | Quản trị | Tài khoản, dự án, vai trò, danh sách website được phép, giới hạn thời gian lưu và thực thi | BR-14, BR-15, BR-16 |
| FR-10 | Đánh giá | Xuất số liệu đo từ lần chạy | BR-17 |

---

## 9. Yêu cầu phi chức năng

| Mã | Nhóm | Yêu cầu |
| --- | --- | --- |
| NFR-01 | Bảo mật | Không lưu mật khẩu, token, cookie xác thực, số thẻ; truyền dữ liệu qua kênh bảo vệ |
| NFR-02 | Quyền riêng tư | Chỉ thu thập khi website cho phép; nên có thông báo/đồng ý của người dùng cuối; tuân thủ quy định bảo vệ dữ liệu cá nhân hiện hành của Việt Nam (cần đối chiếu văn bản hiện hành khi viết báo cáo) |
| NFR-03 | Hiệu năng | SDK ảnh hưởng tối thiểu đến trải nghiệm website; gửi dữ liệu bất đồng bộ, theo lô |
| NFR-04 | Độ tin cậy | Không mất sự kiện khi mạng gián đoạn ngắn; xử lý gửi lại, không ghi trùng |
| NFR-05 | Tính đúng đắn | Mã sinh ra biên dịch được; bước chưa hỗ trợ được báo rõ, không sinh mã sai âm thầm |
| NFR-06 | An toàn thực thi | Chạy trong môi trường cô lập, có timeout, giới hạn địa chỉ đích, không chạm dữ liệu sản xuất |
| NFR-07 | Khả năng tái lập | Ghi rõ phiên bản ứng dụng, cấu hình trình duyệt, dữ liệu thử để lần chạy lặp lại được |
| NFR-08 | Khả năng bảo trì | Mã nguồn quản lý phiên bản, có kiểm thử đơn vị cho chuẩn hóa, locator, sinh mã, che dữ liệu |
| NFR-09 | Khả năng mở rộng | Kiến trúc cho phép bổ sung loại sự kiện và trình duyệt trong tương lai |
| NFR-10 | Tài liệu | Có tài liệu API, hướng dẫn cài đặt và sử dụng |

---

## 10. Giả định, ràng buộc và phụ thuộc

### 10.1. Giả định

- Website mẫu do người thực hiện xây dựng và được phép tích hợp SDK.
- Tình huống lỗi được tạo có chủ đích, có dấu hiệu lỗi đã biết để đối chiếu.
- Nếu không có dữ liệu dự án thực tế, dùng dữ liệu mô phỏng và ghi rõ giả định.
- Kết quả mong đợi sau khi sửa lỗi do kiểm thử viên xác nhận.

### 10.2. Ràng buộc

- Thời gian: 12 tuần, một sinh viên thực hiện.
- Công nghệ: TypeScript, React, Node.js, PostgreSQL, Playwright.
- Thực thi ưu tiên Chromium, local hoặc staging.
- Kết quả đánh giá chỉ có giá trị trong điều kiện và số mẫu đã nêu.

### 10.3. Phụ thuộc

- Tài liệu và phiên bản ổn định của Playwright và các thư viện liên quan.
- Môi trường máy phát triển và máy chạy thử.
- Góp ý và nghiệm thu từ giảng viên hướng dẫn.

---

## 11. Rủi ro và biện pháp giảm thiểu

| Mã | Rủi ro | Mức độ | Biện pháp |
| --- | --- | --- | --- |
| R-01 | Phạm vi quá rộng so với 12 tuần | Cao | Chốt MVP (mục 6.3); đưa dashboard nâng cao và trace vào mức "nếu còn thời gian" |
| R-02 | Locator không ổn định khi giao diện thay đổi | Trung bình | Ưu tiên data-testid/role/label; đánh dấu trường hợp không chắc chắn |
| R-03 | Lỗi phụ thuộc trạng thái backend hoặc dữ liệu | Cao | Bộ dữ liệu có thể khôi phục; ghi rõ điều kiện tiên quyết cho từng tình huống |
| R-04 | Dữ liệu bị che làm mất lỗi phụ thuộc giá trị đầu vào | Trung bình | Thay bằng tham số thử nghiệm; ghi nhận là giới hạn |
| R-05 | Lỗi do thời gian hoặc race condition khó tái hiện | Trung bình | Chạy nhiều lần; thống kê riêng lần không đủ điều kiện |
| R-06 | Thực thi mã chỉnh sửa gây rủi ro an toàn | Cao | Cô lập, timeout, danh sách địa chỉ được phép |
| R-07 | Thu thập dữ liệu cá nhân ngoài ý muốn | Cao | Che từ phía trình duyệt, giới hạn thu thập, thời hạn lưu trữ |
| R-08 | Thiên lệch khi so sánh với cách thủ công (cùng người xây dựng và đo) | Trung bình | Nêu rõ giới hạn; cân nhắc nhờ thêm người làm thử |
| R-09 | Dồn việc vào cuối kỳ (kiểm thử, đo, viết báo cáo, slide) | Cao | Dựng khung đo và tập tình huống sớm (tuần 7–8); chừa thời gian đệm |
| R-10 | Bị đánh giá là trùng với Playwright Codegen hoặc công cụ session replay | Trung bình | Nêu rõ điểm khác biệt: liên kết lỗi quan sát được với phiên, đánh dấu bước thiếu dữ liệu, đối chiếu dấu hiệu lỗi khi chạy lại; dùng Codegen làm baseline |

---

## 12. Tiêu chí nghiệm thu

| Mã | Tiêu chí | Liên kết |
| --- | --- | --- |
| AC-01 | Trình diễn được luồng: ghi nhận phiên → xem timeline → sinh mã → chạy lại → đối chiếu lỗi → kiểm thử lại sau khi sửa | BR-01 đến BR-11 |
| AC-02 | Kịch bản trọng tâm chạy được: thêm sản phẩm vào giỏ, áp mã giảm giá, lỗi ở thanh toán mô phỏng | BR-01, BR-06, BR-10 |
| AC-03 | Kiểm tra dữ liệu lưu trữ không chứa mật khẩu, token, cookie xác thực, số thẻ | BR-03 |
| AC-04 | Bước chưa hỗ trợ hoặc thiếu dữ liệu được đánh dấu rõ trong mã sinh ra | BR-07 |
| AC-05 | Có bảng kết quả đo cho các KPI, kèm số mẫu, cấu hình, phiên bản ứng dụng, số lần chạy | BR-17 |
| AC-06 | Cài đặt lại được hệ thống theo hướng dẫn | NFR-10 |
| AC-07 | Báo cáo nêu rõ giới hạn của giải pháp, không khẳng định xác định nguyên nhân gốc | Mục 6.2 |

---

## 13. Kế hoạch tổng quan và sản phẩm bàn giao

### 13.1. Mốc thời gian

| Tuần | Giai đoạn | Sản phẩm chính |
| --- | --- | --- |
| 1–2 | Khảo sát và xác định yêu cầu | Đề cương, danh sách yêu cầu, tập tình huống lỗi, tiêu chí đánh giá |
| 3–4 | Thiết kế và xây dựng SDK | Bộ sơ đồ, cơ sở dữ liệu, SDK thử nghiệm, cơ chế che dữ liệu |
| 5–6 | API, lưu trữ, giao diện phiên | API Node.js, PostgreSQL, giao diện React quản lý phiên |
| 7–8 | Bộ sinh mã | Bộ sinh mã Playwright, tệp .spec.ts, kiểm thử cú pháp và ánh xạ |
| 9–10 | Thực thi và đối chiếu | Luồng hoàn chỉnh ghi nhận → sinh mã → chạy lại; bằng chứng thực thi |
| 11–12 | Kiểm thử, đánh giá, hoàn thiện | Kết quả đo, báo cáo, hướng dẫn, slide bảo vệ |

> **Khuyến nghị điều chỉnh:** dựng khung đo và tập tình huống đánh giá từ tuần 7–8 để tuần 11–12 chủ yếu dành cho chạy đo, phân tích và hoàn thiện báo cáo.

### 13.2. Sản phẩm bàn giao

- Mã nguồn Recorder SDK, backend Node.js, giao diện React, bộ xử lý và sinh mã, bộ thực thi Playwright.
- Cơ sở dữ liệu PostgreSQL và dữ liệu thử nghiệm.
- Website mẫu có các tình huống lỗi.
- Các kịch bản kiểm thử TypeScript.
- Tài liệu API, hướng dẫn cài đặt và sử dụng.
- Báo cáo đồ án, báo cáo kết quả đo và slide bảo vệ.

---

## 14. Ma trận truy vết (rút gọn)

| Mục tiêu | Yêu cầu nghiệp vụ | Yêu cầu chức năng | Tiêu chí nghiệm thu |
| --- | --- | --- | --- |
| BO-01 | BR-01, BR-02 | FR-01 | AC-01, AC-02 |
| BO-02 | BR-05 đến BR-08 | FR-04, FR-05, FR-06 | AC-01, AC-04 |
| BO-03 | BR-09 đến BR-12 | FR-07, FR-08 | AC-01, AC-02 |
| BO-04 | BR-04, BR-13, BR-14 | FR-03, FR-06, FR-09 | AC-01 |
| BO-05 | BR-03, BR-14 đến BR-16 | FR-02, FR-09 | AC-03 |
| BO-06 | BR-17 | FR-10 | AC-05, AC-07 |

---

## 15. Thuật ngữ

| Thuật ngữ | Giải thích |
| --- | --- |
| Recorder SDK | Thư viện TypeScript tích hợp vào website để ghi nhận thao tác và lỗi |
| Phiên thao tác (session) | Chuỗi sự kiện của một lần sử dụng website, gắn mã phiên |
| Locator | Cách xác định phần tử giao diện trong Playwright (test id, role, label, CSS...) |
| Assertion | Câu lệnh kiểm chứng kết quả mong đợi trong kịch bản kiểm thử |
| Tái hiện lỗi | Chạy lại kịch bản và quan sát lại dấu hiệu lỗi đã ghi nhận |
| Kiểm thử hồi quy | Chạy lại kiểm thử sau khi sửa để bảo đảm lỗi đã được khắc phục và không phát sinh lỗi mới |
| E2E (End-to-End) | Kiểm thử đầu cuối, mô phỏng luồng sử dụng từ giao diện |
| MVP | Phiên bản tối thiểu có thể vận hành và trình diễn |
| MoSCoW | Phương pháp xếp ưu tiên: Must, Should, Could, Won't |

---

## 16. Phê duyệt

| Vai trò | Họ tên | Ký tên | Ngày |
| --- | --- | --- | --- |
| Giảng viên hướng dẫn | Ths. Nguyễn Trọng Anh | | |
| Sinh viên thực hiện | Đỗ Văn Tuyên | | |
