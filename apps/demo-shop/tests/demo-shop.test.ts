import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDemoShopServer } from '../src/app.js';

let baseUrl = '';
let closeServer: () => Promise<void>;

async function requestJson(path: string, init?: RequestInit): Promise<{
  status: number;
  headers: Headers;
  body: Record<string, unknown>;
}> {
  const res = await fetch(`${baseUrl}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init
  });
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status, headers: res.headers, body };
}

beforeAll(async () => {
  const { server } = createDemoShopServer('buggy');
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
  closeServer = () =>
    new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
});

afterAll(async () => {
  await closeServer();
});

beforeEach(async () => {
  await requestJson('/api/reset', {
    method: 'POST',
    body: JSON.stringify({ mode: 'buggy' })
  });
});

describe('apps/demo-shop', () => {
  it('serves HTML shell and static assets', async () => {
    const htmlRes = await fetch(`${baseUrl}/products`);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get('content-type')).toContain('text/html');
    const html = await htmlRes.text();
    expect(html).toContain('Demo Shop');

    const cssRes = await fetch(`${baseUrl}/assets/styles.css`);
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers.get('content-type')).toContain('text/css');

    const jsRes = await fetch(`${baseUrl}/assets/app.js`);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get('content-type')).toContain('application/javascript');
  });

  it('filters products by search query and category', async () => {
    const res = await requestJson('/api/products?q=hoodie&category=ao');
    expect(res.status).toBe(200);
    const products = res.body['products'] as Array<{ id: string; name: string }>;
    expect(products).toHaveLength(1);
    expect(products[0]?.id).toBe('p2');
  });

  it('reproduces BUG-01 (checkout HTTP 500 with SALE10) in buggy mode and succeeds in fixed mode', async () => {
    await requestJson('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ productId: 'p1', quantity: 1 })
    });
    const couponRes = await requestJson('/api/coupon', {
      method: 'POST',
      body: JSON.stringify({ code: 'SALE10' })
    });
    expect(couponRes.status).toBe(200);

    const failCheckout = await requestJson('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({
        paymentMethod: 'card',
        cardNumber: '4111 1111 1111 1111',
        agreedTerms: true
      })
    });
    expect(failCheckout.status).toBe(500);
    expect(failCheckout.body['error']).toBe(
      'Không thể xử lý đơn hàng khi áp mã giảm giá SALE10'
    );

    await requestJson('/api/mode', {
      method: 'POST',
      body: JSON.stringify({ mode: 'fixed' })
    });

    const okCheckout = await requestJson('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({
        paymentMethod: 'card',
        cardNumber: '4111 1111 1111 1111',
        agreedTerms: true
      })
    });
    expect(okCheckout.status).toBe(200);
    const order = okCheckout.body['order'] as { orderId: string; couponCode: string };
    expect(order.orderId).toBe('ORD-0001');
    expect(order.couponCode).toBe('SALE10');
  });

  it('reproduces BUG-04 (SAVE20 rejected on >= 300k order) in buggy mode and applies discount in fixed mode', async () => {
    await requestJson('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ productId: 'p2', quantity: 1 }) // 350.000₫
    });

    const buggyCoupon = await requestJson('/api/coupon', {
      method: 'POST',
      body: JSON.stringify({ code: 'SAVE20' })
    });
    expect(buggyCoupon.status).toBe(400);

    await requestJson('/api/mode', {
      method: 'POST',
      body: JSON.stringify({ mode: 'fixed' })
    });

    const fixedCoupon = await requestJson('/api/coupon', {
      method: 'POST',
      body: JSON.stringify({ code: 'SAVE20' })
    });
    expect(fixedCoupon.status).toBe(200);
    const cart = fixedCoupon.body['cart'] as { discount: number; couponCode: string };
    expect(cart.couponCode).toBe('SAVE20');
    expect(cart.discount).toBe(70000);
  });

  it('validates login credentials and resets state cleanly', async () => {
    const badLogin = await requestJson('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'tester', password: '12' })
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await requestJson('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'tester', password: 'secret' })
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.headers.get('set-cookie')).toContain('HttpOnly');

    await requestJson('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ productId: 'p1', quantity: 2 })
    });

    const resetRes = await requestJson('/api/reset', {
      method: 'POST',
      body: JSON.stringify({})
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body['user']).toBeNull();
    expect(resetRes.body['cartCount']).toBe(0);
  });
});
