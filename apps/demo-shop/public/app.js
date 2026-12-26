const appRoot = document.getElementById('app');
const modeBadge = document.getElementById('mode-badge');
const cartCountEl = document.getElementById('cart-count');
const globalNotice = document.getElementById('global-notice');

const state = {
  mode: 'buggy',
  user: null,
  products: [],
  cart: {
    items: [],
    subtotal: 0,
    couponCode: null,
    discount: 0,
    shippingFee: 0,
    total: 0
  },
  searchQuery: '',
  category: 'all',
  paymentMethod: 'card',
  agreedTerms: false,
  lastError: null,
  lastOrder: null,
  promoInfo: null
};

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatVnd(amount) {
  return `${Number(amount).toLocaleString('vi-VN')}₫`;
}

function showNotice(message) {
  if (!globalNotice) return;
  if (!message) {
    globalNotice.hidden = true;
    globalNotice.textContent = '';
    globalNotice.className = '';
    return;
  }
  globalNotice.hidden = false;
  globalNotice.className = 'success-banner';
  globalNotice.textContent = message;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function syncState() {
  const [summaryRes, cartRes] = await Promise.all([
    apiJson('/api/state'),
    apiJson('/api/cart')
  ]);
  if (summaryRes.ok) {
    state.mode = summaryRes.data.mode;
    state.user = summaryRes.data.user;
  }
  if (cartRes.ok) {
    state.cart = cartRes.data;
  }
  updateHeader();
}

async function loadProducts() {
  const params = new URLSearchParams();
  if (state.searchQuery) params.set('q', state.searchQuery);
  if (state.category && state.category !== 'all') params.set('category', state.category);
  const res = await apiJson(`/api/products?${params.toString()}`);
  if (res.ok) {
    state.products = res.data.products || [];
  }
}

function updateHeader() {
  if (modeBadge) {
    modeBadge.textContent = state.mode === 'fixed' ? 'Chế độ: fixed' : 'Chế độ: buggy';
    modeBadge.className = state.mode === 'fixed' ? 'badge fixed' : 'badge';
  }
  if (cartCountEl) {
    const count = state.cart.items.reduce((sum, item) => sum + item.quantity, 0);
    cartCountEl.textContent = String(count);
  }
  const currentPath = window.location.pathname === '/' ? '/products' : window.location.pathname;
  document.querySelectorAll('.nav a[data-nav="true"]').forEach((link) => {
    const href = link.getAttribute('href');
    link.classList.toggle('active', href === currentPath);
  });
}

function navigateTo(path) {
  state.lastError = null;
  state.promoInfo = null;
  window.history.pushState({}, '', path);
  renderCurrentRoute();
}

function renderProductsPage() {
  const cards = state.products
    .map(
      (p) => `
      <article class="card" data-testid="product-card-${escapeHtml(p.id)}">
        <h3>${escapeHtml(p.name)}</h3>
        <p>${escapeHtml(p.description)}</p>
        <p><strong>${formatVnd(p.price)}</strong></p>
        <button type="button" data-testid="add-cart-${escapeHtml(p.id)}" data-add-id="${escapeHtml(p.id)}">
          Thêm vào giỏ
        </button>
      </article>
    `
    )
    .join('');

  return `
    <section>
      <h1>Danh sách sản phẩm</h1>
      <div class="card toolbar">
        <div class="field">
          <label for="search-input">Tìm sản phẩm</label>
          <input
            id="search-input"
            data-testid="search-input"
            type="search"
            data-repro-record
            placeholder="Nhập tên sản phẩm..."
            value="${escapeHtml(state.searchQuery)}"
          />
        </div>
        <div class="field">
          <label for="category-select">Danh mục</label>
          <select id="category-select" data-testid="category-select">
            <option value="all" ${state.category === 'all' ? 'selected' : ''}>Tất cả</option>
            <option value="ao" ${state.category === 'ao' ? 'selected' : ''}>Áo</option>
            <option value="quan" ${state.category === 'quan' ? 'selected' : ''}>Quần</option>
            <option value="phu-kien" ${state.category === 'phu-kien' ? 'selected' : ''}>Phụ kiện</option>
          </select>
        </div>
        <button type="button" class="secondary" data-testid="promo-preview-btn" id="promo-preview-btn">
          Xem ưu đãi nhanh
        </button>
      </div>
      ${state.promoInfo ? `<div class="success-banner" data-testid="promo-info">${escapeHtml(state.promoInfo)}</div>` : ''}
      <div class="grid">${cards || '<p>Không tìm thấy sản phẩm phù hợp.</p>'}</div>
    </section>
  `;
}

function renderCartPage() {
  const rows = state.cart.items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.name)}</td>
        <td>${formatVnd(item.unitPrice)}</td>
        <td>${item.quantity}</td>
        <td>${formatVnd(item.unitPrice * item.quantity)}</td>
      </tr>
    `
    )
    .join('');

  const isExpress = state.cart.shippingFee > 15000;

  return `
    <section>
      <h1>Giỏ hàng</h1>
      <div class="card">
        ${
          state.cart.items.length === 0
            ? '<p data-testid="empty-cart">Giỏ hàng đang trống.</p>'
            : `
          <table>
            <thead>
              <tr><th>Sản phẩm</th><th>Đơn giá</th><th>SL</th><th>Thành tiền</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <p>Tạm tính: <strong data-testid="cart-subtotal">${formatVnd(state.cart.subtotal)}</strong></p>
          <p>Giảm giá (${escapeHtml(state.cart.couponCode || 'Không')}): <strong data-testid="cart-discount">${formatVnd(state.cart.discount)}</strong></p>
          <p>Phí giao hàng: <strong>${formatVnd(state.cart.shippingFee)}</strong></p>
          <p>Tổng cộng: <strong data-testid="cart-total">${formatVnd(state.cart.total)}</strong></p>
        `
        }

        <div class="checkbox-row">
          <input
            id="express-shipping"
            data-testid="express-shipping-checkbox"
            type="checkbox"
            ${isExpress ? 'checked' : ''}
          />
          <label for="express-shipping">Giao hàng nhanh (+20.000₫)</label>
        </div>

        <form id="coupon-form" class="toolbar">
          <div class="field">
            <label for="coupon-input">Mã giảm giá</label>
            <input
              id="coupon-input"
              name="coupon"
              data-repro-record
              type="text"
              placeholder="Ví dụ: SALE10 hoặc SAVE20"
              value="${escapeHtml(state.cart.couponCode || '')}"
            />
          </div>
          <button type="submit">Áp dụng mã</button>
          <button type="button" class="secondary" data-testid="go-checkout-btn" id="go-checkout-btn">
            Đi tới thanh toán
          </button>
        </form>

        ${state.lastError ? `<div class="error-banner" role="alert" data-testid="cart-error">${escapeHtml(state.lastError)}</div>` : ''}
      </div>
    </section>
  `;
}

function renderCheckoutPage() {
  return `
    <section>
      <h1>Thanh toán mô phỏng</h1>
      <div class="card">
        <p>Tổng cần thanh toán: <strong data-testid="checkout-total">${formatVnd(state.cart.total)}</strong></p>
        <button type="button" class="secondary" data-testid="check-stock-btn" id="check-stock-btn">
          Kiểm tra tồn kho
        </button>

        <form id="checkout-form">
          <div class="field">
            <label for="payment-method-select">Phương thức thanh toán</label>
            <select id="payment-method-select" data-testid="payment-method-select">
              <option value="card" ${state.paymentMethod === 'card' ? 'selected' : ''}>Thẻ thanh toán mô phỏng</option>
              <option value="cod" ${state.paymentMethod === 'cod' ? 'selected' : ''}>Thanh toán khi nhận hàng</option>
            </select>
          </div>

          ${
            state.paymentMethod === 'card'
              ? `
          <div class="field">
            <label for="card-input">Số thẻ thanh toán</label>
            <input
              id="card-input"
              data-testid="card-input"
              type="text"
              autocomplete="cc-number"
              placeholder="4111 1111 1111 1111"
            />
          </div>
          <div class="field">
            <label for="card-cvv">Mã CVV</label>
            <input
              id="card-cvv"
              name="cvv"
              type="password"
              autocomplete="cc-csc"
              placeholder="123"
            />
          </div>
          `
              : ''
          }

          <div class="field">
            <label for="shipping-note">Ghi chú giao hàng</label>
            <input id="shipping-note" type="text" placeholder="Ví dụ: Giao giờ hành chính" />
          </div>

          <div class="checkbox-row">
            <input
              id="agree-terms"
              data-testid="agree-terms-checkbox"
              type="checkbox"
              ${state.agreedTerms ? 'checked' : ''}
            />
            <label for="agree-terms">Tôi đồng ý với điều khoản đặt hàng mô phỏng</label>
          </div>

          <button type="submit">Thanh toán</button>
        </form>

        ${state.lastError ? `<div class="error-banner" role="alert" data-testid="checkout-error">${escapeHtml(state.lastError)}</div>` : ''}
        ${
          state.lastOrder
            ? `<div class="success-banner" data-testid="order-success">Đặt hàng thành công: ${escapeHtml(state.lastOrder.orderId)} (${formatVnd(state.lastOrder.total)})</div>`
            : ''
        }
      </div>
    </section>
  `;
}

function renderLoginPage() {
  return `
    <section>
      <h1>Đăng nhập tài khoản thử nghiệm</h1>
      <div class="card">
        ${
          state.user
            ? `<p data-testid="logged-user">Đang đăng nhập: <strong>${escapeHtml(state.user)}</strong></p>
               <button type="button" class="secondary" id="logout-btn">Đăng xuất</button>`
            : `
          <form id="login-form">
            <div class="field">
              <label for="login-username">Tên đăng nhập</label>
              <input id="login-username" name="username" type="text" placeholder="tester" />
            </div>
            <div class="field">
              <label for="login-password">Mật khẩu</label>
              <input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="••••••" />
            </div>
            <button type="submit">Đăng nhập</button>
          </form>
        `
        }
        ${state.lastError ? `<div class="error-banner" role="alert" data-testid="login-error">${escapeHtml(state.lastError)}</div>` : ''}
      </div>
    </section>
  `;
}

function renderFooterControls() {
  return `
    <div class="demo-controls">
      <span>Phiên bản: 1.0.0-demo | Tài khoản: ${escapeHtml(state.user || 'Khách')}</span>
      <div>
        <button type="button" class="secondary" id="toggle-mode-btn" data-testid="toggle-mode-btn">
          Đổi sang ${state.mode === 'buggy' ? 'fixed' : 'buggy'}
        </button>
        <button type="button" class="secondary" id="reset-demo-btn" data-testid="reset-demo-btn">
          Đặt lại dữ liệu
        </button>
      </div>
    </div>
  `;
}

function bindRouteHandlers(route) {
  document.getElementById('toggle-mode-btn')?.addEventListener('click', async () => {
    const nextMode = state.mode === 'buggy' ? 'fixed' : 'buggy';
    await apiJson('/api/mode', { method: 'POST', body: JSON.stringify({ mode: nextMode }) });
    await syncState();
    showNotice(`Đã chuyển chế độ sang ${nextMode}.`);
    renderCurrentRoute();
  });

  document.getElementById('reset-demo-btn')?.addEventListener('click', async () => {
    await apiJson('/api/reset', { method: 'POST', body: JSON.stringify({}) });
    state.lastError = null;
    state.lastOrder = null;
    state.promoInfo = null;
    state.agreedTerms = false;
    await syncState();
    showNotice('Đã đặt lại dữ liệu mẫu.');
    renderCurrentRoute();
  });

  if (route === '/products' || route === '/') {
    const searchInput = document.getElementById('search-input');
    const categorySelect = document.getElementById('category-select');

    searchInput?.addEventListener('change', async (e) => {
      state.searchQuery = e.target.value;
      await loadProducts();
      renderCurrentRoute();
    });

    categorySelect?.addEventListener('change', async (e) => {
      state.category = e.target.value;
      await loadProducts();
      renderCurrentRoute();
    });

    document.querySelectorAll('[data-add-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const productId = btn.getAttribute('data-add-id');
        const res = await apiJson('/api/cart/items', {
          method: 'POST',
          body: JSON.stringify({ productId, quantity: 1 })
        });
        if (res.ok) {
          state.cart = res.data;
          updateHeader();
          showNotice('Đã thêm sản phẩm vào giỏ hàng.');
        }
      });
    });

    document.getElementById('promo-preview-btn')?.addEventListener('click', () => {
      // BUG-02 (js_error): đọc thuộc tính trên undefined khi ở chế độ buggy
      if (state.mode === 'buggy') {
        const brokenPromo = undefined;
        // Cố ý gây TypeError chưa bắt để kiểm tra SDK bắt lỗi JS
        state.promoInfo = brokenPromo.discountLabel;
        return;
      }
      state.promoInfo = 'Mã SALE10 giảm 10%; SAVE20 giảm 20% cho đơn từ 300.000₫.';
      renderCurrentRoute();
    });
  }

  if (route === '/cart') {
    document.getElementById('express-shipping')?.addEventListener('change', async (e) => {
      const res = await apiJson('/api/cart/shipping', {
        method: 'POST',
        body: JSON.stringify({ expressShipping: Boolean(e.target.checked) })
      });
      if (res.ok) {
        state.cart = res.data;
        renderCurrentRoute();
      }
    });

    document.getElementById('go-checkout-btn')?.addEventListener('click', () => {
      navigateTo('/checkout');
    });

    document.getElementById('coupon-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      state.lastError = null;
      const input = document.getElementById('coupon-input');
      const code = input ? input.value : '';
      const res = await apiJson('/api/coupon', {
        method: 'POST',
        body: JSON.stringify({ code })
      });
      if (!res.ok) {
        state.lastError = res.data.error || 'Không áp dụng được mã giảm giá.';
        if (code.trim().toUpperCase() === 'SAVE20' && state.cart.subtotal >= 300000 && res.status === 400) {
          window.dispatchEvent(new CustomEvent('demo-business-error', {detail: state.lastError}));
        }
      } else {
        state.cart = res.data.cart;
        showNotice('Đã áp dụng mã giảm giá.');
      }
      renderCurrentRoute();
    });
  }

  if (route === '/checkout') {
    document.getElementById('payment-method-select')?.addEventListener('change', (e) => {
      state.paymentMethod = e.target.value;
      renderCurrentRoute();
    });

    document.getElementById('agree-terms')?.addEventListener('change', (e) => {
      state.agreedTerms = Boolean(e.target.checked);
    });

    document.getElementById('check-stock-btn')?.addEventListener('click', () => {
      // BUG-03 (unhandled_rejection): Promise bị từ chối không có .catch() ở chế độ buggy
      const checkStock = async () => {
        if (state.mode === 'buggy') {
          throw new Error('Không đồng bộ được tồn kho kho hàng');
        }
        showNotice('Tất cả sản phẩm trong giỏ đều còn hàng.');
      };
      void checkStock();
    });

    document.getElementById('checkout-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      state.lastError = null;
      state.lastOrder = null;
      const cardInput = document.getElementById('card-input');
      const agreed = document.getElementById('agree-terms');
      state.agreedTerms = Boolean(agreed && agreed.checked);

      const res = await apiJson('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({
          paymentMethod: state.paymentMethod,
          cardNumber: cardInput ? cardInput.value : undefined,
          agreedTerms: state.agreedTerms
        })
      });

      if (!res.ok) {
        state.lastError = res.data.error || 'Thanh toán thất bại.';
      } else {
        state.lastOrder = res.data.order;
        await syncState();
      }
      renderCurrentRoute();
    });
  }

  if (route === '/login') {
    document.getElementById('logout-btn')?.addEventListener('click', async () => {
      await apiJson('/api/logout', { method: 'POST', body: '{}' });
      await syncState();
      renderCurrentRoute();
    });

    document.getElementById('login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      state.lastError = null;
      const usernameEl = document.getElementById('login-username');
      const passwordEl = document.getElementById('login-password');
      const res = await apiJson('/api/login', {
        method: 'POST',
        body: JSON.stringify({
          username: usernameEl ? usernameEl.value : '',
          password: passwordEl ? passwordEl.value : ''
        })
      });
      if (!res.ok) {
        state.lastError = res.data.error || 'Đăng nhập thất bại.';
        renderCurrentRoute();
        return;
      }
      await syncState();
      showNotice(`Xin chào ${state.user}!`);
      navigateTo('/products');
    });
  }
}

async function renderCurrentRoute() {
  if (!appRoot) return;
  const route = window.location.pathname === '/' ? '/products' : window.location.pathname;
  updateHeader();

  if (route === '/products') {
    await loadProducts();
    appRoot.innerHTML = renderProductsPage() + renderFooterControls();
  } else if (route === '/cart') {
    appRoot.innerHTML = renderCartPage() + renderFooterControls();
  } else if (route === '/checkout') {
    appRoot.innerHTML = renderCheckoutPage() + renderFooterControls();
  } else if (route === '/login') {
    appRoot.innerHTML = renderLoginPage() + renderFooterControls();
  } else {
    appRoot.innerHTML = '<div class="card"><p>Không tìm thấy trang.</p></div>' + renderFooterControls();
  }

  bindRouteHandlers(route);
}

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('a[data-nav="true"]') : null;
  if (!target) return;
  const href = target.getAttribute('href');
  if (!href) return;
  event.preventDefault();
  showNotice('');
  navigateTo(href);
});

window.addEventListener('popstate', () => {
  renderCurrentRoute();
});

async function bootstrap() {
  await syncState();
  await renderCurrentRoute();
}

void bootstrap();
