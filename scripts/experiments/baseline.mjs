// Same headless recorder used by Playwright's browser_start_recording tool.
// The recorder hooks are private to Playwright. Fail explicitly on incompatible upgrades.
export async function recordBaseline(browser, url, act) {
  const target = new URL(url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) ||
      !['http:', 'https:'].includes(target.protocol) || target.username || target.password) {
    throw new Error('Codegen experiments require a local Demo Shop URL');
  }
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    if (typeof context._startRecording !== 'function' || typeof context._stopRecording !== 'function') {
      throw new Error('This Playwright build does not provide the programmatic recorder');
    }
    context.setDefaultTimeout(10000);
    await context.route('**/*', route => new URL(route.request().url()).origin === target.origin
      ? route.continue() : route.abort('blockedbyclient'));

    // Codegen revises the last action as input changes or navigation signals arrive.
    const actions = [];
    await context._startRecording({ language: 'playwright-test' }, {
      actionAdded(_page, _action, code) { actions.push(code); },
      actionUpdated(_page, _action, code) { actions[Math.max(0, actions.length - 1)] = code; },
      signalAdded(_page, _signal, code) {
        if (code && actions.length) actions[actions.length - 1] = code;
      }
    });
    const page = await context.newPage();
    await page.goto(target.href);
    await act(page);
    await context._stopRecording();

    const lines = actions.filter(code => code.trim());
    if (lines.length < 2) throw new Error('Playwright Codegen did not capture the demo interaction');
    return [
      "import { test, expect } from '@playwright/test';",
      '',
      "test('Playwright Codegen baseline', async ({ page }) => {",
      ...lines,
      '});',
      ''
    ].join('\n');
  } finally {
    await context.close();
  }
}
