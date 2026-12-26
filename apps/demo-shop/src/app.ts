import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { DEMO_APP_VERSION, DemoShopStore, type ShopMode } from './store.js';

const STATIC_FILES = new Map<string, { url: URL; contentType: string }>([
  ['/assets/sdk.js', { url: new URL('../../../packages/sdk/dist/browser.js', import.meta.url), contentType: 'text/javascript; charset=utf-8' }],
  ['/assets/record.js', { url: new URL('../public/record.js', import.meta.url), contentType: 'text/javascript; charset=utf-8' }],
  ['/assets/styles.css', { url: new URL('../public/styles.css', import.meta.url), contentType: 'text/css; charset=utf-8' }],
  ['/assets/app.js', { url: new URL('../public/app.js', import.meta.url), contentType: 'application/javascript; charset=utf-8' }]
]);

const PAGE_ROUTES = new Set(['/', '/login', '/products', '/cart', '/checkout']);

const HTML_PAGE = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Demo Shop — Ứng dụng mẫu tái hiện lỗi</title>
  <link rel="stylesheet" href="/assets/styles.css" />
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <a href="/products" data-nav="true" data-testid="nav-brand">Demo Shop</a>
      <span class="badge" id="mode-badge" data-testid="mode-badge">...</span>
    </div>
    <nav class="nav" aria-label="Điều hướng chính">
      <a href="/products" data-nav="true" data-testid="nav-products">Sản phẩm</a>
      <a href="/cart" data-nav="true" data-testid="nav-cart">Giỏ hàng (<span id="cart-count">0</span>)</a>
      <a href="/checkout" data-nav="true" data-testid="nav-checkout">Thanh toán</a>
      <a href="/login" data-nav="true" data-testid="nav-login">Đăng nhập</a>
    </nav>
  </header>

  <!-- recorder -->
  <main class="container">
    <p class="disclaimer">
      Website mẫu mô phỏng phục vụ đồ án (dữ liệu giả lập, không thực hiện thanh toán thật).
    </p>
    <div id="global-notice" role="status" aria-live="polite" hidden></div>
    <div id="app"></div>
  </main>

  <script type="module" src="/assets/app.js"></script>
</body>
</html>
`;

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  let totalSize = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalSize += buf.length;
    if (totalSize > 64 * 1024) {
      return null;
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function parseMode(value: unknown): ShopMode | undefined {
  if (value === 'buggy' || value === 'fixed') {
    return value;
  }
  return undefined;
}

export function createDemoShopServer(initialMode: ShopMode = 'buggy'): {
  server: Server;
  store: DemoShopStore;
  setRecorderEndpoints: (endpoints: {api: string; web: string; ingestKey?: string}) => void;
} {
  let controls = '';
  function setRecorderEndpoints({api, web, ingestKey = ''}: {api: string; web: string; ingestKey?: string}) {
    const escape = (text: string) => text.replace(/[&"<>]/g, ch => `&#${ch.charCodeAt(0)};`);
    controls = `<aside data-recorder-ignore class="record-bar">
      <button id="record" data-endpoint="${escape(api)}/api/sessions" data-key="${escape(ingestKey)}" data-version="${DEMO_APP_VERSION}">Bắt đầu ghi</button>
      <span id="record-status" role="status"></span>
      <a id="sessions" href="${escape(web)}/">Xem phiên ghi</a>
    </aside><script src="/assets/sdk.js"></script><script src="/assets/record.js"></script>`;
  }
  const store = new DemoShopStore(initialMode);

  const server = createServer(async (req, res) => {
    const method = req.method ?? 'GET';

    try {
      const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pathname = parsedUrl.pathname;
      if (method === 'GET' && pathname === '/health') {
        sendJson(res, 200, { ok: true, mode: store.getMode(), version: DEMO_APP_VERSION });
        return;
      }

      if (method === 'GET' && pathname === '/api/state') {
        sendJson(res, 200, store.getStateSummary());
        return;
      }

      if (method === 'POST' && pathname === '/api/reset') {
        const body = await readJsonBody(req);
        if (body === null) {
          sendJson(res, 400, { error: 'Dữ liệu JSON không hợp lệ.' });
          return;
        }
        const nextMode = parseMode(body['mode']);
        store.reset(nextMode);
        sendJson(res, 200, store.getStateSummary());
        return;
      }

      if (method === 'POST' && pathname === '/api/mode') {
        const body = await readJsonBody(req);
        const nextMode = body ? parseMode(body['mode']) : undefined;
        if (!nextMode) {
          sendJson(res, 400, { error: 'mode phải là buggy hoặc fixed.' });
          return;
        }
        store.setMode(nextMode);
        sendJson(res, 200, store.getStateSummary());
        return;
      }

      if (method === 'POST' && pathname === '/api/login') {
        const body = await readJsonBody(req);
        const username = typeof body?.['username'] === 'string' ? body['username'].trim() : '';
        const password = typeof body?.['password'] === 'string' ? body['password'] : '';
        if (username.length === 0 || password.length === 0) {
          sendJson(res, 400, { error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu thử nghiệm.' });
          return;
        }
        if (password.length < 4) {
          sendJson(res, 401, { error: 'Thông tin đăng nhập thử nghiệm không hợp lệ.' });
          return;
        }
        const session = store.login(username);
        // Set non-sensitive inert cookie to let SDK tests verify auth cookies are never collected
        sendJson(
          res,
          200,
          { user: session.user },
          { 'Set-Cookie': 'demo_session=inert-demo-value; HttpOnly; SameSite=Lax; Path=/' }
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/logout') {
        store.logout();
        sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': 'demo_session=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/' }
        );
        return;
      }

      if (method === 'GET' && pathname === '/api/products') {
        const q = parsedUrl.searchParams.get('q') ?? '';
        const category = parsedUrl.searchParams.get('category') ?? 'all';
        sendJson(res, 200, { products: store.listProducts(q, category) });
        return;
      }

      if (method === 'GET' && pathname === '/api/cart') {
        sendJson(res, 200, store.getCartSummary());
        return;
      }

      if (method === 'POST' && pathname === '/api/cart/items') {
        const body = await readJsonBody(req);
        const productId = typeof body?.['productId'] === 'string' ? body['productId'] : '';
        const quantity = typeof body?.['quantity'] === 'number' ? body['quantity'] : 1;
        const cart = store.addToCart(productId, quantity);
        if (!cart) {
          sendJson(res, 400, { error: 'Sản phẩm hoặc số lượng không hợp lệ.' });
          return;
        }
        sendJson(res, 200, cart);
        return;
      }

      if (method === 'PATCH' && pathname.startsWith('/api/cart/items/')) {
        const productId = decodeURIComponent(pathname.slice('/api/cart/items/'.length));
        const body = await readJsonBody(req);
        const quantity = typeof body?.['quantity'] === 'number' ? body['quantity'] : -1;
        const cart = store.setCartQuantity(productId, quantity);
        if (!cart) {
          sendJson(res, 400, { error: 'Số lượng không hợp lệ.' });
          return;
        }
        sendJson(res, 200, cart);
        return;
      }

      if (method === 'POST' && pathname === '/api/cart/shipping') {
        const body = await readJsonBody(req);
        const express = Boolean(body?.['expressShipping']);
        sendJson(res, 200, store.setExpressShipping(express));
        return;
      }

      if (method === 'POST' && pathname === '/api/coupon') {
        const body = await readJsonBody(req);
        const code = typeof body?.['code'] === 'string' ? body['code'] : '';
        const result = store.applyCoupon(code);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error, cart: result.cart });
          return;
        }
        sendJson(res, 200, { cart: result.cart });
        return;
      }

      if (method === 'POST' && pathname === '/api/checkout') {
        const body = await readJsonBody(req);
        const paymentMethod =
          typeof body?.['paymentMethod'] === 'string' ? body['paymentMethod'] : 'cod';
        const cardNumber = typeof body?.['cardNumber'] === 'string' ? body['cardNumber'] : undefined;
        const agreedTerms = Boolean(body?.['agreedTerms']);
        const expressShipping =
          typeof body?.['expressShipping'] === 'boolean' ? body['expressShipping'] : undefined;

        const checkoutInput: {
          paymentMethod: string;
          cardNumber?: string;
          agreedTerms: boolean;
          expressShipping?: boolean;
        } = { paymentMethod, agreedTerms };
        if (cardNumber !== undefined) {
          checkoutInput.cardNumber = cardNumber;
        }
        if (expressShipping !== undefined) {
          checkoutInput.expressShipping = expressShipping;
        }

        const result = store.checkout(checkoutInput);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, { order: result.order });
        return;
      }

      if (method === 'GET') {
        const asset = STATIC_FILES.get(pathname);
        if (asset) {
          const content = await readFile(asset.url);
          res.writeHead(200, { 'Content-Type': asset.contentType, 'Cache-Control': 'no-store' });
          res.end(content);
          return;
        }

        if (PAGE_ROUTES.has(pathname)) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(HTML_PAGE.replace('<!-- recorder -->', () => controls));
          return;
        }
      }

      sendJson(res, 404, { error: 'Không tìm thấy tài nguyên.' });
    } catch {
      sendJson(res, 500, { error: 'Lỗi máy chủ nội bộ.' });
    }
  });

  return { server, store, setRecorderEndpoints };
}
