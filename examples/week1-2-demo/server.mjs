import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

// Máy chủ HTTP tĩnh tối thiểu phục vụ trang mẫu và SDK đã biên dịch
createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/recorder-sdk.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    res.end(readFileSync(new URL('./dist/recorder-sdk.js', import.meta.url)));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(readFileSync(new URL('./index.html', import.meta.url)));
}).listen(3000, '127.0.0.1', () => {
  console.log('Mo trinh duyet tai http://127.0.0.1:3000');
});
