# Quy trình đo KPI-04

KPI-04 so sánh thời gian từ lúc nhận thông tin lỗi đến khi có kịch bản Playwright chạy được, giữa cách viết thủ công và cách dùng hệ thống. **Chưa có số liệu.** Tệp [timings.csv](timings.csv) chỉ có dòng tiêu đề và chỉ được điền từ lần đo với người tham gia thật.

## Thiết kế

- Mời ít nhất bốn người biết Playwright cơ bản và không tham gia xây dựng hệ thống. Ghi lại kinh nghiệm của từng người để nêu trong báo cáo.
- Dùng bốn tình huống BUG-01 đến BUG-04. Mỗi người làm mỗi tình huống **một lần**, vì làm lại sẽ đo trí nhớ thay vì phương pháp.
- Nhóm 1 làm thủ công BUG-01, BUG-04 và dùng hệ thống cho BUG-02, BUG-03. Nhóm 2 làm ngược lại. Trong mỗi nhóm, một nửa bắt đầu bằng cách thủ công.
- Trước khi đo, mỗi người có 10 phút làm quen với cả hai cách trên một tình huống khác.

| | Thủ công (`manual`) | Có hỗ trợ (`assisted`) |
| --- | --- | --- |
| Thông tin ban đầu | Mô tả lỗi ngắn và ảnh chụp màn hình | Cùng mô tả và ảnh, thêm phiên ghi trên Dashboard |
| Công cụ | Trình soạn thảo, tài liệu Playwright, DevTools | Như bên trái, thêm mã do hệ thống sinh |

## Cách bấm giờ

1. Đặt lại Demo Shop về bản lỗi trước mỗi lượt.
2. Bắt đầu khi người tham gia mở mô tả lỗi.
3. Dừng khi cùng một tệp **trượt ở `expect` trên bản lỗi** và **đạt trên bản sửa**. Người đo tự chạy tệp để xác nhận.
4. Giới hạn 30 phút. Quá giờ thì ghi `completed` là `no` và `seconds` là 1800.

Thời gian người dùng tạo phiên ghi không nằm trong phép đo này. Báo cáo cần nêu rõ điều đó.

## Ghi và tính kết quả

Mỗi lượt là một dòng: `participant,scenario,method,seconds,completed`. Dùng mã như `P1`, không ghi tên thật. `method` nhận `manual` hoặc `assisted`, `completed` nhận `yes` hoặc `no`.

```sh
npm run kpi04
```

Lệnh trả về số lượt, số lượt hoàn thành và trung vị thời gian theo từng cách, từng tình huống. Trung vị chỉ tính lượt hoàn thành, nên luôn báo kèm số lượt không hoàn thành. Nếu tỷ lệ hoàn thành của hai cách khác nhau nhiều, không nên chỉ kết luận bằng phần trăm giảm thời gian.

Với mẫu nhỏ, kết quả chỉ mô tả nhóm tham gia và bốn lỗi mẫu trên một ứng dụng.
