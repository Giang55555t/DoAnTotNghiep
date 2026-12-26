// Exercise the deployed configuration: sign-in, roles, ingest key, edited specs and deletion.
import { chromium, expect } from '@playwright/test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { start } from './start.mjs';

const dir = await mkdtemp(join(process.cwd(), 'repro-test-'));
const admin = {username:'admin', password:'Admin-Test-Pass-1'};
const developer = {username:'dev.one', password:'Developer-Pass-1'};
let app, browser;
try {
  app = await start({temporary:true, dataDir:dir, databaseUrl:null, admin,
    ingestKey:'public-ingest-key-1', apiToken:'server-only-token'});
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);

  // Two different errors, so that the main one has to be chosen.
  await page.goto(app.shop + '/products');
  await page.locator('#record').click();
  await page.getByTestId('promo-preview-btn').click();
  await page.evaluate(() => fetch('/api/missing-advert'));
  await page.locator('#record').click();
  await expect(page.locator('#record-status')).toContainText('Đã lưu phiên');
  const id = await page.locator('#sessions').evaluate(a => a.hash.slice(1));
  console.log('OK: recorder uploads with the ingest key');

  const api = app.api + '/api/sessions';
  const status = async (url, options) => (await fetch(url, options)).status;
  expect(await status(api)).toBe(401);
  expect(await status(api, {headers:{'X-Ingest-Key':'public-ingest-key-1'}})).toBe(401);
  expect(await status(api, {headers:{Authorization:'Bearer public-ingest-key-1'}})).toBe(401);
  expect(await status(api, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'})).toBe(401);
  expect(await status(api + '/batches', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'})).toBe(401);
  expect(await status(api + '/' + id, {method:'DELETE'})).toBe(401);
  expect(await status(api, {headers:{Authorization:'Bearer server-only-token'}})).toBe(200);
  for (const path of ['/sessions', '/sessions/' + id, '/users']) expect(await status(app.web + path)).toBe(401);
  console.log('OK: anonymous access and ingest-key reads are refused');

  async function signIn(target, {username, password}) {
    await target.getByLabel('Tên đăng nhập').fill(username);
    await target.getByLabel('Mật khẩu').fill(password);
    await target.getByRole('button', {name:'Đăng nhập'}).click();
  }
  await page.locator('#sessions').click();
  await signIn(page, {...admin, password:'wrong-password-1'});
  await expect(page.getByRole('alert')).toContainText('không đúng');
  await signIn(page, admin);
  await expect(page.locator('.issue').first()).toContainText('js_error');
  await expect(page.locator('.issue')).toHaveCount(2);
  await page.getByRole('button', {name:'Tài khoản'}).click();
  const form = page.locator('form').last();
  await form.getByLabel('Tên đăng nhập').fill(developer.username);
  await form.getByLabel('Mật khẩu').fill(developer.password);
  await form.getByRole('button').click();
  await expect(page.getByRole('status')).toContainText('Đã lưu tài khoản');

  const other = await (await browser.newContext()).newPage();
  other.setDefaultTimeout(7000);
  await other.goto(app.web + '/#' + id);
  await signIn(other, developer);
  await expect(other.getByRole('button', {name:'Tái hiện lỗi'})).toBeVisible();
  for (const name of ['Kiểm tra bản sửa', 'Xóa phiên']) await expect(other.getByRole('button', {name})).toHaveCount(0);
  // Hidden buttons are not access control. Call the endpoints directly as well.
  const refused = await other.evaluate(async id => {
    const send = async (path, method, headers = {}) => (await fetch(path, {method, headers})).status;
    return [await send('/sessions/' + id + '/regression', 'POST', {'X-Replay':'1'}),
      await send('/sessions/' + id, 'DELETE'), await send('/users', 'GET'), await send('/users/admin', 'DELETE')];
  }, id);
  expect(refused).toEqual([403, 403, 403, 403]);
  const cookies = await other.context().cookies();
  expect(cookies).toHaveLength(1);
  expect(cookies[0]).toMatchObject({httpOnly:true, sameSite:'Lax'});
  const foreign = await fetch(app.web + '/auth/logout', {method:'POST',
    headers:{Origin:'https://evil.example', Cookie:cookies[0].name + '=' + cookies[0].value}});
  expect(foreign.status).toBe(403);
  console.log('OK: roles are enforced by the server');

  await other.getByRole('button', {name:'Sửa mã'}).click();
  const editor = other.getByLabel('Mã Playwright');
  await editor.fill(await editor.inputValue() + '// đã rà soát\n');
  await other.getByRole('button', {name:'Lưu bản mới'}).click();
  await expect(other.locator('pre')).toContainText('// đã rà soát');
  await other.reload();
  await expect(other.locator('pre')).not.toContainText('// đã rà soát');
  await other.getByLabel('Phiên bản').selectOption('1');
  await expect(other.locator('pre')).toContainText('// đã rà soát');
  const conflict = await other.evaluate(async id => (await fetch('/sessions/' + id + '/specs', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({code:'x', base:0})
  })).status, id);
  expect(conflict).toBe(409);
  console.log('OK: edited specs are versioned');

  // The advert request came from the test itself, so a replay repeats only the page error.
  const outcome = other.locator('.item strong').first();
  await other.getByRole('button', {name:'Tái hiện lỗi'}).click();
  await expect(outcome).toHaveText('inconclusive', {timeout:50000});
  await other.getByLabel('Lỗi chính').first().click();
  await expect(other.getByRole('button', {name:'Bỏ chọn lỗi chính'})).toBeVisible();
  await other.getByRole('button', {name:'Tái hiện lỗi'}).click();
  await expect(outcome).toHaveText('reproduced', {timeout:50000});
  await other.getByLabel('Phiên bản').selectOption('0');
  await expect(other.locator('pre')).not.toContainText('missing-advert');
  console.log('OK: the main error decides the result');

  await page.getByRole('button', {name:'Phiên ghi'}).click();
  await page.getByLabel('Tìm phiên').fill('no-such-session');
  await page.getByLabel('Tìm phiên').press('Enter');
  await expect(page.getByText('Không có phiên phù hợp.')).toBeVisible();
  await page.getByLabel('Tìm phiên').fill('/products');
  await page.getByLabel('Tìm phiên').press('Enter');
  await expect(page.locator('.session')).toHaveCount(1);
  page.on('dialog', dialog => dialog.accept());
  await page.getByRole('button', {name:'Xóa phiên'}).click();
  await expect(page.locator('.session')).toHaveCount(0);
  for (const name of ['sessions', 'runs', 'specs', 'choices']) expect(await readdir(join(dir, name))).toEqual([]);
  console.log('OK: deletion removes the session, runs and edited specs');

  await page.getByRole('button', {name:'Tài khoản'}).click();
  await page.locator('.item', {hasText:developer.username}).getByRole('button').click();
  await expect(page.getByRole('status')).toContainText('Đã xóa tài khoản');
  await other.reload();
  await expect(other.getByRole('heading', {name:'Đăng nhập'})).toBeVisible();
  const stored = await readFile(join(dir, 'users.json'), 'utf8');
  expect(stored).not.toContain(admin.password);
  console.log('OK: removing an account ends its session');
} finally {
  await browser?.close();
  app?.close();
  await rm(dir, {recursive:true, force:true, maxRetries:3});
}
