// Record real input in Chromium, replay it and compare what the page received both times.
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { RecordedSession, SessionIr } from '@bug-repro/shared';
import { normalizeSession } from '../../normalizer/src/index.js';
import { generateSpec } from '../../codegen/src/index.js';
// @ts-expect-error The runner is plain JavaScript.
import { remoteTarget, replay } from '../../runner/index.mjs';

const html = `<!doctype html><meta charset="utf-8">
<label>Họ tên <input id="fullname"></label><label>Email <input id="email" type="email"></label>
<label>Mật khẩu cũ <input id="oldpw" type="password"></label><label>Mật khẩu mới <input id="newpw" type="password"></label>
<label>Mã giảm giá <input id="coupon" data-repro-record></label>
<label>Ghi chú <input id="note" class="open"></label>
<input id="search" aria-label="Tìm" data-repro-record>
<form id="form"><input id="city" aria-label="Thành phố" data-repro-record><button>Gửi</button></form>
<textarea id="chat" aria-label="Trò chuyện" data-repro-record></textarea>
<div id="editor" contenteditable="true" aria-label="Soạn thảo" data-repro-record><p>cũ</p></div>
<div id="host"></div><label><input id="private" type="checkbox" data-repro-mask> Bệnh án</label>
<div id="dialog" role="dialog" style="padding:20px"><div id="secret" contenteditable="true"><p>-</p></div></div>
<button id="slow">Chậm</button><button id="slowxhr">Chậm XHR</button><button id="cancel">Hủy</button>
<iframe id="frame" srcdoc="<button>Trong khung</button>"></iframe><p id="plain">Văn bản</p>
<script>
const log = text => fetch('/log', {method: 'POST', body: text});
log('width ' + innerWidth);
host.attachShadow({mode: 'open'}).innerHTML =
  '<button>Một</button><button>Hai</button><input aria-label="Trong bóng" data-repro-record>';
for (const button of host.shadowRoot.querySelectorAll('button')) button.onclick = () => log('shadow ' + button.textContent);
host.shadowRoot.querySelector('input').onchange = event => log('shadow input ' + event.target.value);
search.onkeydown = event => { if (event.key === 'Enter') log('search ' + search.value); };
form.onsubmit = event => { event.preventDefault(); log('submit ' + city.value); };
chat.onkeydown = event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); log('chat ' + chat.value); chat.value = ''; } };
slow.onclick = () => fetch('/slow', {signal: AbortSignal.timeout(100)}).catch(() => {});
slowxhr.onclick = () => { const xhr = new XMLHttpRequest(); xhr.open('GET', '/slow-xhr'); xhr.timeout = 100; xhr.send(); };
cancel.onclick = () => {
  const stop = new AbortController(), xhr = new XMLHttpRequest();
  fetch('/slow-cancelled', {signal: stop.signal}).catch(() => {});
  xhr.open('GET', '/slow-cancelled'); xhr.send();
  setTimeout(() => { stop.abort(); xhr.abort(); }, 50);
};
editor.onblur = () => log('editor ' + editor.innerText.trim());
addEventListener('keydown', event => {
  if (event.key === 'Escape') log('escape');
  if (event.ctrlKey && event.key === 'k') { event.preventDefault(); log('shortcut'); }
});
</script><script src="/sdk.js"></script>`;

let site: Server;
let browser: Browser;
let origin: string;
let log: string[] = [];

beforeAll(async () => {
  const sdk = await readFile(new URL('../dist/browser.js', import.meta.url));
  site = createServer(async (req, res) => {
    if (req.url === '/sdk.js') return res.end(sdk);
    // Never answered, so only the page can end these requests.
    if (req.url?.startsWith('/slow')) return;
    if (req.url === '/log') {
      let body = '';
      for await (const chunk of req.setEncoding('utf8')) body += chunk;
      log.push(body);
      return res.end();
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(html);
  });
  site.listen(0, '127.0.0.1');
  await once(site, 'listening');
  const address = site.address();
  if (!address || typeof address === 'string') throw new Error('Missing test port');
  origin = 'http://127.0.0.1:' + address.port;
  browser = await chromium.launch();
}, 30000);

afterAll(async () => {
  await browser?.close();
  site?.close();
  site?.closeAllConnections();
});

async function record(act: (page: Page) => Promise<unknown>, options: Record<string, unknown> = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  try {
    log = [];
    await page.goto(origin);
    await page.evaluate(options => {
      const global = window as unknown as { BugRecorder: typeof import('../src/index.js'); recorder: unknown };
      global.recorder = global.BugRecorder.startRecording(options);
    }, options);
    await act(page);
    await page.waitForTimeout(150);
    const session: RecordedSession = await page.evaluate(() =>
      (window as unknown as { recorder: { stop(): Promise<RecordedSession> } }).recorder.stop());
    return { session, ir: normalizeSession(session), received: log };
  } finally {
    await page.close();
  }
}

async function replayed(ir: SessionIr, params = {}) {
  log = [];
  const target = remoteTarget({ recordedOrigin: origin, reproduce: origin, regression: origin });
  const result = await replay(ir, 'reproduce', target, params);
  return { result, received: log };
}

it('masks typed text by default and gives every field its own parameter', async () => {
  const typed = { '#fullname': 'Nguyen Van Test', '#email': 'someone@example.com', '#oldpw': 'old-one', '#newpw': 'new-one', '#note': 'riêng tư' };
  const act = async (page: Page) => {
    for (const [selector, value] of Object.entries(typed)) await page.fill(selector, value);
    await page.fill('#coupon', 'SALE10');
    await page.check('#private');
  };
  const { session, ir } = await record(act);
  const stored = JSON.stringify(session);
  for (const value of Object.values(typed)) expect(stored).not.toContain(value);
  expect(ir.requiredParams).toEqual(['FULL_NAME', 'EMAIL', 'PASSWORD', 'PASSWORD_2', 'INPUT']);
  expect(ir.steps.find(step => step.locator?.value === 'Mã giảm giá')?.value).toBe('SALE10');
  expect(ir.steps.at(-1)).toMatchObject({ type: 'unsupported', notes: ['Lựa chọn đã được che'] });
  expect(generateSpec(ir)).toContain('process.env.PASSWORD_2');
  // The option allows a field, but never a password.
  const open = await record(act, { recordValues: '.open, #oldpw' });
  expect(JSON.stringify(open.session)).toContain('riêng tư');
  expect(JSON.stringify(open.session)).not.toContain('old-one');
}, 30000);

it('replays keyboard, editor and shadow DOM input with the same effect', async () => {
  const { ir, received } = await record(async page => {
    await page.click('#search');
    await page.keyboard.type('áo thun');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.click('#city');
    await page.keyboard.type('Huế');
    await page.keyboard.press('Enter');
    await page.click('#chat');
    await page.keyboard.type('một');
    await page.keyboard.press('Enter');
    await page.keyboard.type('hai');
    await page.keyboard.press('Enter');
    await page.click('#editor');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('mới');
    await page.getByRole('button', { name: 'Một' }).click();
    await page.getByRole('button', { name: 'Hai' }).click();
    await page.getByLabel('Trong bóng').fill('x1');
    await page.keyboard.press('Control+k');
  });
  // The last field keeps focus until recording stops, so the page itself never sees its change event.
  const expected = ['width 390', 'search áo thun', 'escape', 'submit Huế', 'chat một', 'chat hai', 'editor mới',
    'shadow Một', 'shadow Hai', 'shortcut'].sort();
  expect([...received].sort()).toEqual(expected);
  expect(ir.steps.at(-1)).toMatchObject({ type: 'press', value: 'ControlOrMeta+k' });
  expect(ir.steps.some(step => step.value === 'x1')).toBe(true);
  expect(ir.steps.filter(step => step.status !== 'ready')).toEqual([]);
  const again = await replayed(ir);
  expect(again.result.evidence.steps.every((step: { completed: boolean }) => step.completed)).toBe(true);
  expect([...again.received].sort()).toEqual(expected);
}, 40000);

it('reports actions it cannot replay without storing what was typed', async () => {
  const { session, ir } = await record(async page => {
    await page.click('#plain');
    await page.keyboard.type('secretword');
    await page.click('#plain', { button: 'right' });
    await page.frameLocator('#frame').getByRole('button').click();
  });
  expect(ir.steps.filter(step => step.type === 'unsupported').flatMap(step => step.notes))
    .toEqual(['Phím ký tự ngoài ô nhập', 'Menu chuột phải', 'Thao tác trong iframe']);
  expect(session.events.some(event => event.type === 'press')).toBe(false);
  const clean = { ...ir, steps: ir.steps.map(step => step.type === 'click' ? { ...step, status: 'ready' as const, locator: {
    strategy: 'id' as const, value: 'plain', confidence: 1, unique: true } } : step) };
  clean.errorSignatures = [{ kind: 'js_error', urlPattern: '/', messagePattern: 'gone' }];
  const target = remoteTarget({ recordedOrigin: origin, reproduce: origin, regression: origin });
  const result = await replay(clean, 'regression', target);
  // Nothing failed, but skipped actions mean the scenario was not repeated in full.
  expect(result.regressionStatus).toBe('inconclusive');
  expect(result.summary).toContain('3 thao tác');
}, 40000);

it('does not leak editor text through locators or input method keys', async () => {
  const { session } = await record(async page => {
    await page.click('#secret');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Tran Thi Bi Mat');
    await page.click('#plain');
    await page.getByText('Tran Thi Bi Mat').click();
    await page.click('#dialog', { position: { x: 4, y: 4 } });
    // Vietnamese input methods send these while a word is being composed.
    await page.evaluate(() => {
      const field = document.querySelector<HTMLInputElement>('#city')!;
      field.focus();
      for (const init of [{ key: 'Process' }, { key: 'Dead' }, { key: 'Unidentified' }, { key: 'Backspace' }, { key: 'Enter', isComposing: true },
        { key: '@', ctrlKey: true, altKey: true }]) {
        field.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, composed: true }));
      }
    });
  });
  expect(session.events.filter(event => event.type === 'fill')).toMatchObject([{ isMasked: true }]);
  expect(JSON.stringify(session)).not.toContain('Bi Mat');
  expect(session.events.filter(event => event.type === 'press')).toEqual([]);
}, 30000);

it('treats timeouts as errors and deliberate cancellation as normal, when recording and replaying', async () => {
  const click = async (page: Page, id: string) => {
    await page.click(id);
    await page.waitForTimeout(250);
  };
  const cancelled = await record(page => click(page, '#cancel'));
  expect(cancelled.session.errors).toEqual([]);
  expect((await replayed(cancelled.ir)).result.evidence.errors).toEqual([]);
  for (const id of ['#slow', '#slowxhr']) {
    const { session, ir } = await record(page => click(page, id));
    expect(session.errors).toMatchObject([{ kind: 'network_error', message: 'Network error' }]);
    expect((await replayed(ir)).result.reproductionStatus).toBe('reproduced');
  }
}, 60000);
