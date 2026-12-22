import { chromium } from '@playwright/test';

export async function sample({api, shop, web}) {
  const existing = await fetch(api+'/api/sessions');
  if (!existing.ok) throw Error('Session API unavailable');
  if ((await existing.json()).length) return;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(shop+'/products');
    await page.locator('#record').click();
    await page.getByTestId('promo-preview-btn').click();
    await page.locator('#record').click();
    await page.waitForFunction(() => document.querySelector('#sessions').hash.length > 1);
    const hash = await page.locator('#sessions').evaluate(a => a.hash);
    await page.goto(web+'/'+hash);
    for (const name of ['Tái hiện lỗi','Kiểm tra bản sửa']) {
      const done = page.waitForResponse(r => r.request().method() === 'POST', {timeout:60000});
      await page.getByRole('button',{name}).click();
      const response = await done;
      if (!response.ok()) throw Error('Sample replay failed');
      const run = await response.json();
      console.log(name, run.regressionStatus || run.reproductionStatus);
    }
  } finally { await browser.close(); }
}
