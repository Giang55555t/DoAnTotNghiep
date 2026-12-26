import { chromium, expect } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { start } from './start.mjs';
import { verifyExported } from './exported.mjs';

// Without an argument both parts run. verify.mjs runs them as separate processes.
const part = process.argv[2];
if (part && !['recorder', 'bugs'].includes(part)) throw Error('Use recorder or bugs');
const dir = await mkdtemp(join(process.cwd(), 'repro-test-'));
let app, browser;
try {
  app = await start({temporary:true, dataDir:dir, databaseUrl:null});
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  const record = page.locator('#record');
  async function save() {
    const saved = page.waitForResponse(r => r.request().method() === 'POST' && r.url() === app.api+'/api/sessions');
    await record.click();
    const response = await saved;
    if (!response.ok()) throw Error(await response.text());
    await expect(page.locator('#record-status')).toContainText('Đã lưu phiên');
    return response.request().postDataJSON().sessionId;
  }
  const checkpoint = () => page.evaluate(() => sessionStorage.getItem('bug-repro:demo-shop:v1'));
  if (part !== 'bugs') {
    await page.goto(app.shop+'/login');
    await record.click();
    const secret = 'Fake-Pass-8765';
    await page.locator('#login-password').fill(secret);
    const posted = page.waitForRequest(r => r.method()==='POST' && r.url().startsWith(app.api));
    const masked = await save();
    expect((await posted).postData()).not.toContain(secret);
    const sanitized = await (await fetch(app.api+'/api/sessions/'+masked)).json();
    expect(sanitized.events.some(e => e.isMasked && !e.value)).toBe(true);
    console.log('OK: masked before upload');
    // Recovery across reload, offline stop and automatic reconnect.
    await page.reload();
    await record.click();
    await page.locator('#login-password').fill(secret);
    await page.locator('#login-password').blur();
    const before = await checkpoint();
    expect(before).not.toContain(secret);
    const original = JSON.parse(before);
    expect(original.events.filter(e => e.isMasked)).toHaveLength(1);
    await page.reload();
    await expect(record).toHaveText('Dừng và lưu');
    expect(JSON.parse(await checkpoint()).sessionId).toBe(original.sessionId);
    await page.context().setOffline(true);
    await record.click();
    await expect(record).toHaveText('Thử lưu lại');
    const frozen = JSON.parse(await checkpoint());
    await page.context().setOffline(false);
    await expect(page.locator('#record-status')).toContainText('Đã lưu phiên');
    expect(await checkpoint()).toBeNull();
    const recovered = await (await fetch(app.api+'/api/sessions/'+original.sessionId)).json();
    expect(recovered).toEqual(frozen);
    expect(recovered.events.filter(e => e.isMasked)).toHaveLength(1);
    console.log('OK: reload and offline recovery');

    // Supply a different short test password to reproduce a 401.
    await page.goto(app.shop+'/login');
    await record.click();
    await page.locator('#login-username').fill('demo');
    await page.locator('#login-password').fill('!Z@');
    await page.locator('#login-form button').click();
    await expect(page.getByTestId('login-error')).toBeVisible();
    const loginId = await save();
    await page.locator('#sessions').click();
    const password = page.locator('input[name="PASSWORD"]');
    await page.locator('input[name="LOGIN_NAME"]').fill('replay-user');
    await password.fill('$Q!');
    await page.getByRole('button',{name:'Tái hiện lỗi'}).click();
    await expect(page.locator('.item strong').first()).toHaveText('reproduced',{timeout:50000});
    await expect(password).toHaveValue('');
    const detail = await (await fetch(app.web+'/sessions/'+loginId)).text();
    const {runs:[loginRun]} = JSON.parse(detail);
    expect(loginRun.durationMs).toBeGreaterThan(0);
    expect(loginRun.evidence.errors).toContainEqual({kind:'network_error',httpStatus:401,message:'POST /api/login'});
    expect(loginRun.evidence.steps.every(step => step.completed)).toBe(true);
    await page.locator('summary').click();
    const exported = await page.getByText('Tải kết quả JSON').getAttribute('href');
    expect(JSON.parse(decodeURIComponent(exported.split(',')[1])).evidence).toEqual(loginRun.evidence);
    expect(detail).not.toContain('$Q!');
    expect(detail).not.toContain('!Z@');
    expect(detail).not.toContain('replay-user');
    console.log('OK: masked parameter replay');

    // Drop the final acknowledgement after the API has committed the session.
    // Retrying the transfer must preserve the original session and event IDs.
    await page.goto(app.shop+'/cart');
    const batches = app.api+'/api/sessions/batches';
    let dropped = false;
    await page.route(batches, async route => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      const {index,total} = req.postDataJSON();
      if (!dropped && index === total - 1) {
        const committed = await route.fetch();
        if (committed.status() === 201) {
          dropped = true;
          return route.abort('failed');
        }
        return route.fulfill({response:committed});
      }
      return route.continue();
    });
    const longNote = 'Kiểm thử 🛒 '.repeat(6500);
    await record.click();
    await page.locator('#coupon-input').fill(longNote);
    await record.click();
    await expect(page.locator('#record-status')).toContainText('Đã lưu phiên',{timeout:15000});
    expect(dropped).toBe(true);
    const largeId = await page.locator('#sessions').evaluate(a => a.hash.slice(1));
    const all = await (await fetch(app.api+'/api/sessions')).json();
    const matching = all.filter(s => s.sessionId === largeId);
    expect(matching).toHaveLength(1);
    expect(matching[0].events.filter(e => e.value === longNote)).toHaveLength(1);
    expect(await checkpoint()).toBeNull();
    console.log('OK: multi-part upload and lost final acknowledgement');
  }
  if (part !== 'recorder') {
    await page.goto(app.shop+'/products');
    await record.click();
    await page.getByTestId('promo-preview-btn').click();
    const id = await save();
    await page.locator('#sessions').click();
    await expect(page).toHaveURL(app.web+'/#'+id);
    await expect(page.locator('.issue')).toContainText('js_error');
    const source = await page.locator('pre').textContent();
    const specs = [source];
    expect(source).toContain('promo-preview-btn');
    expect(source).not.toContain('Dừng và lưu');
    for (const [button, outcome] of [['Tái hiện lỗi','reproduced'],['Kiểm tra bản sửa','fixed']]) {
      await page.getByRole('button',{name:button}).click();
      await expect(page.locator('strong').first()).toHaveText(outcome,{timeout:50000});
      console.log('OK: BUG-02', outcome);
    }
    await page.reload();
    await expect(page.locator('strong')).toHaveCount(2);
    async function verifyIssue(kind) {
      const key = await save();
      const session = await (await fetch(app.api+'/api/sessions/'+key)).json();
      expect(session.errors.map(e => e.kind)).toContain(kind);
      for (const mode of ['reproduce','regression']) {
        const response = await fetch(app.web+'/sessions/'+key+'/'+mode, {
          method:'POST', headers:{'X-Replay':'1', Origin:app.web}
        });
        const run = await response.json();
        if (kind === 'network_error' || kind === 'business_error') {
          const fixed = mode === 'regression';
          const checks = run.evidence.checks;
          if (kind === 'network_error') {
            expect(checks.map(c => [c.name,c.passed])).toEqual([
              ['SALE10',true],['order_created',fixed],['order_total',fixed]
            ]);
            if (fixed) expect(checks[2].actual).toBe(177000);
          } else {
            expect(checks).toHaveLength(1);
            expect(checks[0]).toMatchObject({name:'SAVE20',passed:fixed,expected:70000});
            if (fixed) expect(checks[0].actual).toBe(70000);
          }
        }
        console.log(kind, mode, run.summary);
        expect(run.regressionStatus || run.reproductionStatus).toBe(mode === 'reproduce' ? 'reproduced' : 'fixed');
      }
      specs.push((await (await fetch(app.web+'/sessions/'+key)).json()).code);
      return session;
    }
    await page.goto(app.shop+'/checkout');
    await record.click();
    await page.getByTestId('check-stock-btn').click();
    await verifyIssue('unhandled_rejection');
    await page.goto(app.shop+'/products');
    await record.click();
    await page.getByTestId('add-cart-p1').click();
    await expect(page.locator('#cart-count')).toHaveText('1');
    await page.getByTestId('nav-cart').click();
    await page.locator('#coupon-input').fill('SALE10');
    await page.getByRole('button',{name:'Áp dụng mã'}).click();
    await expect(page.locator('#global-notice')).toContainText('Đã áp dụng');
    await page.getByTestId('go-checkout-btn').click();
    await page.getByTestId('payment-method-select').selectOption('cod');
    await page.getByTestId('agree-terms-checkbox').check();
    await page.locator('#checkout-form button').click();
    await expect(page.getByTestId('checkout-error')).toContainText('SALE10');
    const checkout = await verifyIssue('network_error');
    expect(checkout.errors.some(e => e.httpStatus === 500)).toBe(true);
    expect(new Set(checkout.events.map(e => e.type))).toEqual(new Set(['navigate','click','fill','select','check']));
    await page.request.post(app.shop+'/api/reset',{data:{mode:'buggy'}});
    await page.goto(app.shop+'/products');
    await record.click();
    await page.getByTestId('add-cart-p2').click();
    await expect(page.locator('#cart-count')).toHaveText('1');
    await page.getByTestId('nav-cart').click();
    await page.locator('#coupon-input').fill('SAVE20');
    await page.getByRole('button',{name:'Áp dụng mã'}).click();
    await expect(page.getByTestId('cart-error')).toContainText('SAVE20');
    await verifyIssue('business_error');
    // Exported tests must fail while the bug exists and pass once it is fixed.
    expect(specs).toHaveLength(4);
    await verifyExported(dir, app.shop, specs);
    console.log('OK: 4 exported specs fail on the buggy shop and pass on the fixed shop');
  }
} finally {
  await browser?.close();
  app?.close();
  await rm(dir,{recursive:true,force:true});
}
