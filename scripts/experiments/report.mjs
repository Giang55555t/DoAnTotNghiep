import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {evaluate,summarize} from './metrics.mjs';

const ratio = (a,b) => b ? a+'/'+b+' ('+Number((100*a/b).toFixed(1))+'%)' : '—';

export async function report(output) {
  const {env,rows} = JSON.parse(await readFile(join(output,'raw.json'),'utf8'));
  const recorder = rows.filter(r=>r.method==='recorder');
  const a = summarize(recorder);
  const b = summarize(rows.filter(r=>r.method==='codegen'));
  const csv = ['round,case,method,mode,compiles,completed,expected_result,ms,locator_timeout,signals'];
  for (const r of rows) {
    for (const mode of ['buggy','fixed']) {
      const x = r[mode];
      csv.push([r.round,r.id,r.method,mode,r.compiles,x.completed,evaluate(r.id,mode,x),
        x.durationMs,x.locatorTimeout,x.events.join('|')].join(','));
    }
  }
  await writeFile(join(output,'runs.csv'),csv.join('\n')+'\n');
  const lines = [
    '# Thực nghiệm ghi và chạy lại trên Demo Shop',
    '',
    'Bắt đầu lúc '+env.startedAt+' (UTC). Mỗi công cụ ghi '+env.repeats+' lượt độc lập cho từng tình huống. Mỗi tệp chạy trên cả hai phiên bản. Tổng cộng '+(rows.length*2)+' lượt chạy.',
    '',
    '[Dữ liệu gốc](raw.json) · [Bảng từng lượt](runs.csv) · [Mã kịch bản](../../../scripts/experiments/scenarios.mjs) · [Quy tắc đánh giá](../../../scripts/experiments/metrics.mjs)',
    '',
    '## Kết quả',
    '',
    '| Chỉ số | Bug Repro Recorder | Playwright Codegen |',
    '| --- | ---: | ---: |',
    '| KPI-01 · Bước khớp kịch bản | '+ratio(a.matched,a.denominator)+' | Không đo |',
    '| KPI-02 · Tệp qua kiểm tra kiểu và chạy hết ở hai phiên bản | '+ratio(a.valid,a.files)+' | '+ratio(b.valid,b.files)+' |',
    '| KPI-03 · Tái hiện đúng dấu hiệu trên bản lỗi | '+ratio(a.reproduced,a.files)+' | '+ratio(b.reproduced,b.files)+' |',
    '| Đạt kết quả mong đợi trên bản sửa | '+ratio(a.fixed,a.files)+' | '+ratio(b.fixed,b.files)+' |',
    '| Tệp gặp lỗi chờ locator | '+ratio(a.locatorTimeouts,a.files)+' | '+ratio(b.locatorTimeouts,b.files)+' |',
    '| Trung vị thời gian chạy tệp trên hai phiên bản | '+a.medianMs+' ms | '+b.medianMs+' ms |',
    '',
    'Recorder có '+a.ambiguous+'/'+a.actions+' thao tác cần kiểm tra lại vì thiếu locator duy nhất. Tính riêng các thao tác có phần tử đích, bỏ qua điều hướng. Không sửa locator sau khi ghi.',
    '',
    '| Tình huống | Công cụ | Tái hiện | Bản sửa đạt | Trung vị (ms) |',
    '| --- | --- | ---: | ---: | ---: |'
  ];
  for (const id of [...new Set(rows.map(r=>r.id))].sort()) {
    for (const method of ['recorder','codegen']) {
      const r = summarize(rows.filter(x=>x.id===id && x.method===method));
      lines.push('| '+[id,method,ratio(r.reproduced,r.files),ratio(r.fixed,r.files),r.medianMs].join(' | ')+' |');
    }
  }
  lines.push('',
    '## Tiêu chí chấm',
    '',
    '- BUG-01 dùng một sản phẩm p1 giá 180.000 đồng. SALE10 giảm 18.000 đồng. Bản lỗi trả HTTP 500 khi thanh toán. Bản sửa phải trả đơn có mã, tổng 177.000 đồng gồm phí giao 15.000 đồng và hiển thị xác nhận.',
    '- BUG-02 phát sinh TypeError liên quan đến discountLabel. Bản sửa phải hiển thị thông tin SALE10.',
    '- BUG-03 phát sinh Promise bị từ chối với thông báo đồng bộ tồn kho. Bản sửa phải hiển thị thông báo còn hàng.',
    '- BUG-04 dùng p2 giá 350.000 đồng. Bản lỗi phải vừa trả HTTP 400 vừa báo sai điều kiện SAVE20. Bản sửa phải giảm 70.000 đồng và có tổng 295.000 đồng.',
    '',
    'Các tệp phải chạy hết. Bản sửa cần có tín hiệu thành công và không có lỗi được bộ quan sát nhận diện. Bộ quan sát dùng chung cho cả hai công cụ. Kết quả đo khả năng phát lại thao tác, không thể hiện khả năng tự kết luận lỗi của Codegen.',
    '',
    '## Cách đo và giới hạn',
    '',
    '- Môi trường '+[env.platform,env.release,env.arch,'Node '+env.node,'TypeScript '+env.typescript,'Playwright '+env.playwright,'Chromium '+env.chromium,'Demo Shop '+env.shop].join(', ')+'. Chạy headless, '+env.viewport+', một worker, dữ liệu giả lập cục bộ. Đặt lại cửa hàng trước mỗi lần ghi và chạy.',
    '- Đối chiếu thứ tự, loại, đích và giá trị bước sau chuẩn hóa bằng dãy con chung dài nhất. Mẫu số cộng độ dài lớn hơn giữa chuỗi chuẩn và chuỗi ghi của từng phiên. Tính cả điều hướng ban đầu và thay đổi URL trong trang. Codegen không có cùng biểu diễn trung gian nên không chấm KPI-01.',
    '- Mỗi công cụ dùng cùng hàm thao tác. Playwright ghi bằng API nội bộ _startRecording và _stopRecording. Tệp được kiểm tra kiểu trước khi gắn bộ quan sát chung. Bộ quan sát không sửa thao tác sinh ra.',
    '- Đo từ cuối bước chuẩn bị đến đầu bước thu kết quả, không tính khởi động trình duyệt, đặt lại dữ liệu hay 300 ms chờ tín hiệu sau thao tác cuối. Trung vị chỉ dùng lượt hoàn thành. Thứ tự thực thi tệp do Playwright sắp xếp. Bốn lỗi trên một cửa hàng chưa đủ để kết luận công cụ nào nhanh hơn.',
    '- KPI-04 chưa đo vì chưa có thời gian người viết kịch bản thủ công. Thời gian chạy tệp và thời gian sinh mã không thay thế chỉ số này.',
    '- KPI-05 ghi nhận '+recorder.reduce((n,r)=>n+r.leaks,0)+' cảnh báo qua bộ lọc dữ liệu của Recorder trong '+a.files+' phiên. Các kịch bản này không chứa mật khẩu hay số thẻ. Kiểm thử che mật khẩu riêng nằm trong scripts/e2e.mjs. Không suy rộng kết quả sang mọi dữ liệu nhạy cảm.',
    '',
    'Chạy lại từ thư mục dự án bằng `npm run experiment -- '+env.repeats+'`. Mỗi đợt tạo một thư mục mới trong docs/experiments.',
    '');
  await writeFile(join(output,'README.md'),lines.join('\n'));
}
