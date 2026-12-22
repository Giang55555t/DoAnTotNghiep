import { expect } from '@playwright/test';

async function applyCoupon(page, product, code) {
  await page.getByTestId('add-cart-' + product).click();
  await expect(page.locator('#cart-count')).toHaveText('1');
  await page.getByTestId('nav-cart').click();
  const input = page.getByLabel('Mã giảm giá', { exact: true });
  await input.click();
  await expect(input).toBeFocused();
  await input.pressSequentially(code);
  await expect(input).toHaveValue(code);
  await page.getByRole('button', { name: 'Áp dụng mã', exact: true }).click();
}

// Wait for the actual runtime error before closing either recorder.
async function triggerError(page, testId, message) {
  await Promise.all([
    page.waitForEvent('pageerror', error => error.message.includes(message)),
    page.getByTestId(testId).click()
  ]);
}

// Independent reference steps, including initial navigation and SPA transitions.
export const scenarios = [
  {
    id: 'BUG-01',
    path: '/products',
    kind: 'network_error',
    status: 500,
    async act(page) {
      await applyCoupon(page, 'p1', 'SALE10');
      await expect(page.locator('#global-notice')).toContainText('Đã áp dụng');
      await page.getByTestId('go-checkout-btn').click();
      await page.getByTestId('payment-method-select').selectOption('cod');
      await expect(page.getByTestId('card-input')).toHaveCount(0);
      const consent = page.getByTestId('agree-terms-checkbox');
      await consent.click();
      await expect(consent).toBeChecked();
      await page.getByRole('button', { name: 'Thanh toán', exact: true }).click();
      await expect(page.getByTestId('checkout-error')).toContainText('SALE10');
    },
    expected: [
      { type: 'navigate', target: '/products' },
      { type: 'click', target: 'add-cart-p1' },
      { type: 'click', target: 'nav-cart' },
      { type: 'navigate', target: '/cart' },
      { type: 'fill', target: 'Mã giảm giá', value: 'SALE10' },
      { type: 'click', target: 'Áp dụng mã' },
      { type: 'click', target: 'go-checkout-btn' },
      { type: 'navigate', target: '/checkout' },
      { type: 'select', target: 'payment-method-select', value: 'cod' },
      { type: 'check', target: 'agree-terms-checkbox', value: true },
      { type: 'click', target: 'Thanh toán' }
    ]
  },
  {
    id: 'BUG-02',
    path: '/products',
    kind: 'js_error',
    async act(page) {
      await triggerError(page, 'promo-preview-btn', 'discountLabel');
    },
    expected: [
      { type: 'navigate', target: '/products' },
      { type: 'click', target: 'promo-preview-btn' }
    ]
  },
  {
    id: 'BUG-03',
    path: '/checkout',
    kind: 'unhandled_rejection',
    async act(page) {
      await triggerError(page, 'check-stock-btn', 'Không đồng bộ được tồn kho');
    },
    expected: [
      { type: 'navigate', target: '/checkout' },
      { type: 'click', target: 'check-stock-btn' }
    ]
  },
  {
    id: 'BUG-04',
    path: '/products',
    kind: 'business_error',
    status: 400,
    async act(page) {
      await applyCoupon(page, 'p2', 'SAVE20');
      await expect(page.getByTestId('cart-error')).toContainText('SAVE20');
    },
    expected: [
      { type: 'navigate', target: '/products' },
      { type: 'click', target: 'add-cart-p2' },
      { type: 'click', target: 'nav-cart' },
      { type: 'navigate', target: '/cart' },
      { type: 'fill', target: 'Mã giảm giá', value: 'SAVE20' },
      { type: 'click', target: 'Áp dụng mã' }
    ]
  }
];
