export type ShopMode = 'buggy' | 'fixed';

export interface Product {
  id: string;
  name: string;
  category: 'ao' | 'quan' | 'phu-kien';
  price: number;
  description: string;
}

export interface CartItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderRecord {
  orderId: string;
  total: number;
  discount: number;
  couponCode: string | null;
  paymentMethod: string;
  expressShipping: boolean;
  createdAt: string;
}

export interface CartSummary {
  items: CartItem[];
  subtotal: number;
  couponCode: string | null;
  discount: number;
  shippingFee: number;
  total: number;
}

export const DEMO_APP_VERSION = '1.0.0-demo';

export const PRODUCTS: ReadonlyArray<Product> = [
  {
    id: 'p1',
    name: 'Áo thun basic trắng',
    category: 'ao',
    price: 180000,
    description: 'Cotton 100%, form rộng.'
  },
  {
    id: 'p2',
    name: 'Áo hoodie xám',
    category: 'ao',
    price: 350000,
    description: 'Nỉ bông ấm, túi trước.'
  },
  {
    id: 'p3',
    name: 'Quần jeans xanh',
    category: 'quan',
    price: 420000,
    description: 'Dáng đứng dễ phối.'
  },
  {
    id: 'p4',
    name: 'Mũ lưỡi trai đen',
    category: 'phu-kien',
    price: 120000,
    description: 'Vải kaki thoáng khí.'
  }
];

export class DemoShopStore {
  private mode: ShopMode;
  private loggedInUser: string | null = null;
  private cart = new Map<string, number>();
  private couponCode: string | null = null;
  private expressShipping = false;
  private orders: OrderRecord[] = [];
  private orderSeq = 1;

  constructor(initialMode: ShopMode = 'buggy') {
    this.mode = initialMode;
  }

  getMode(): ShopMode {
    return this.mode;
  }

  setMode(nextMode: ShopMode): void {
    this.mode = nextMode;
  }

  getUser(): string | null {
    return this.loggedInUser;
  }

  reset(nextMode?: ShopMode): void {
    this.loggedInUser = null;
    this.cart.clear();
    this.couponCode = null;
    this.expressShipping = false;
    this.orders = [];
    this.orderSeq = 1;
    if (nextMode !== undefined) {
      this.mode = nextMode;
    }
  }

  login(username: string): { user: string } {
    this.loggedInUser = username.trim();
    return { user: this.loggedInUser };
  }

  logout(): void {
    this.loggedInUser = null;
  }

  listProducts(query = '', category = 'all'): Product[] {
    const q = query.trim().toLowerCase();
    return PRODUCTS.filter((product) => {
      if (category !== 'all' && category.length > 0 && product.category !== category) {
        return false;
      }
      if (q.length > 0 && !product.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }

  addToCart(productId: string, quantity = 1): CartSummary | null {
    const product = PRODUCTS.find((p) => p.id === productId);
    if (!product || !Number.isInteger(quantity) || quantity <= 0) {
      return null;
    }
    const current = this.cart.get(productId) ?? 0;
    this.cart.set(productId, current + quantity);
    return this.getCartSummary();
  }

  setCartQuantity(productId: string, quantity: number): CartSummary | null {
    const product = PRODUCTS.find((p) => p.id === productId);
    if (!product || !Number.isInteger(quantity) || quantity < 0) {
      return null;
    }
    if (quantity === 0) {
      this.cart.delete(productId);
    } else {
      this.cart.set(productId, quantity);
    }
    return this.getCartSummary();
  }

  setExpressShipping(express: boolean): CartSummary {
    this.expressShipping = express;
    return this.getCartSummary();
  }

  private calculateDiscount(subtotal: number, code: string | null): number {
    if (code === 'SALE10') {
      return Math.round(subtotal * 0.1);
    }
    if (code === 'SAVE20') {
      return Math.round(subtotal * 0.2);
    }
    return 0;
  }

  applyCoupon(rawCode: string): {
    ok: boolean;
    status: number;
    error?: string;
    cart: CartSummary;
  } {
    const code = rawCode.trim().toUpperCase();
    const summary = this.getCartSummary();

    if (code.length === 0) {
      return { ok: false, status: 400, error: 'Vui lòng nhập mã giảm giá.', cart: summary };
    }

    if (code === 'SALE10') {
      if (summary.items.length === 0) {
        return {
          ok: false,
          status: 400,
          error: 'Giỏ hàng trống, không thể áp mã giảm giá.',
          cart: summary
        };
      }
      this.couponCode = code;
      return { ok: true, status: 200, cart: this.getCartSummary() };
    }

    if (code === 'SAVE20') {
      // BUG-04 (business_error / HTTP 400): ở chế độ buggy từ chối sai dù đơn >= 300.000₫
      if (this.mode === 'buggy' || summary.subtotal < 300000) {
        return {
          ok: false,
          status: 400,
          error: 'Đơn hàng chưa đủ điều kiện áp mã SAVE20 (tối thiểu 300.000₫).',
          cart: summary
        };
      }
      this.couponCode = code;
      return { ok: true, status: 200, cart: this.getCartSummary() };
    }

    return {
      ok: false,
      status: 400,
      error: 'Mã giảm giá không hợp lệ hoặc đã hết hạn.',
      cart: summary
    };
  }

  getCartSummary(): CartSummary {
    const items: CartItem[] = [];
    let subtotal = 0;

    for (const [productId, quantity] of this.cart.entries()) {
      const product = PRODUCTS.find((p) => p.id === productId);
      if (!product) {
        continue;
      }
      items.push({
        productId: product.id,
        name: product.name,
        unitPrice: product.price,
        quantity
      });
      subtotal += product.price * quantity;
    }

    const discount = this.calculateDiscount(subtotal, this.couponCode);
    const shippingFee = items.length === 0 ? 0 : this.expressShipping ? 35000 : 15000;
    const total = Math.max(0, subtotal - discount + shippingFee);

    return {
      items,
      subtotal,
      couponCode: this.couponCode,
      discount,
      shippingFee,
      total
    };
  }

  checkout(input: {
    paymentMethod: string;
    cardNumber?: string;
    agreedTerms: boolean;
    expressShipping?: boolean;
  }): { ok: boolean; status: number; error?: string; order?: OrderRecord } {
    if (input.expressShipping !== undefined) {
      this.expressShipping = input.expressShipping;
    }
    const summary = this.getCartSummary();

    if (summary.items.length === 0) {
      return { ok: false, status: 400, error: 'Giỏ hàng đang trống.' };
    }
    if (!input.agreedTerms) {
      return { ok: false, status: 400, error: 'Bạn cần đồng ý điều khoản trước khi thanh toán.' };
    }
    if (input.paymentMethod === 'card') {
      const digits = (input.cardNumber ?? '').replace(/[\s-]/g, '');
      if (!/^\d{13,19}$/.test(digits)) {
        return { ok: false, status: 400, error: 'Số thẻ mô phỏng không hợp lệ (13-19 chữ số).' };
      }
    }

    // BUG-01 (network_error HTTP 500 + business_error): thanh toán với mã SALE10 bị lỗi ở chế độ buggy
    if (this.mode === 'buggy' && summary.couponCode === 'SALE10') {
      return {
        ok: false,
        status: 500,
        error: 'Không thể xử lý đơn hàng khi áp mã giảm giá SALE10'
      };
    }

    const order: OrderRecord = {
      orderId: `ORD-${String(this.orderSeq).padStart(4, '0')}`,
      total: summary.total,
      discount: summary.discount,
      couponCode: summary.couponCode,
      paymentMethod: input.paymentMethod,
      expressShipping: this.expressShipping,
      createdAt: new Date().toISOString()
    };
    this.orderSeq += 1;
    this.orders.push(order);
    this.cart.clear();
    this.couponCode = null;
    this.expressShipping = false;

    return { ok: true, status: 200, order };
  }

  getStateSummary(): {
    mode: ShopMode;
    appVersion: string;
    user: string | null;
    cartCount: number;
    couponCode: string | null;
    orderCount: number;
  } {
    let cartCount = 0;
    for (const qty of this.cart.values()) {
      cartCount += qty;
    }
    return {
      mode: this.mode,
      appVersion: DEMO_APP_VERSION,
      user: this.loggedInUser,
      cartCount,
      couponCode: this.couponCode,
      orderCount: this.orders.length
    };
  }
}
