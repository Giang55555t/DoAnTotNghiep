// This module is loaded by Playwright Test. Hooks observe the generated steps
// without adding clicks, locators, waits between actions or assertions to them.
import { writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { test } from '@playwright/test';

export function observe(shop) {
  let started, events, pending;
  test.beforeEach(async ({page, request}, info) => {
    const mode = info.project.name;
    const reset = await request.post(shop+'/api/reset', {data:{mode}});
    if ((await reset.json()).mode !== mode) throw Error('Failed to reset experiment');
    events = [];
    pending = [];
    await page.exposeFunction('recordSignal', code => events.push(code));
    await page.addInitScript(() => {
      window.addEventListener('error', e => window.recordSignal(
        e.message.includes('discountLabel') && e.message.includes('TypeError') ? 'promo-type-error' : 'other-js'));
      window.addEventListener('unhandledrejection', e => window.recordSignal(
        e.reason?.message === 'Không đồng bộ được tồn kho kho hàng' ? 'stock-rejected' : 'other-rejection'));
      window.addEventListener('demo-business-error', e => window.recordSignal(
        e.detail.includes('SAVE20') ? 'invalid-save20' : 'other-business'));
    });
    page.on('response', r => {
      const path = new URL(r.url()).pathname;
      if (r.status() >= 400) {
        if (r.request().method() === 'POST' && path === '/api/checkout' && r.status() === 500) events.push('checkout-500');
        else if (r.request().method() === 'POST' && path === '/api/coupon' && r.status() === 400) events.push('coupon-400');
        else events.push('other-http');
      }
      if (r.ok() && ['/api/coupon','/api/checkout'].includes(path)) {
        pending.push(r.json().then(body => {
          if (body.cart?.couponCode === 'SALE10' && body.cart.discount === 18000) events.push('sale10-ok');
          if (body.cart?.couponCode === 'SAVE20' && body.cart.discount === 70000 && body.cart.total === 295000) events.push('save20-ok');
          if (body.order?.total === 177000 && body.order.couponCode === 'SALE10' && body.order.orderId) events.push('order-ok');
        }).catch(() => events.push('unreadable-response')));
      }
    });
    started = performance.now();
  });

  test.afterEach(async ({page}, info) => {
    const durationMs = Math.round(performance.now()-started);
    await page.waitForTimeout(300);
    await Promise.all(pending);
    const flags = await page.evaluate(() => ({
      promo: !!document.querySelector('[data-testid="promo-info"]')?.textContent.includes('SALE10'),
      stock: !!document.querySelector('#global-notice')?.textContent.includes('đều còn hàng'),
      order: !!document.querySelector('[data-testid="order-success"]')
    }));
    const key = basename(info.file, '.spec.ts');
    await writeFile(key+'-'+info.project.name+'.json', JSON.stringify({
      durationMs, events, flags, completed:info.status === 'passed',
      locatorTimeout: info.errors.some(e => /locator\.|waiting for (getBy|locator)/.test(e.message ?? ''))
    }));
  });
}
