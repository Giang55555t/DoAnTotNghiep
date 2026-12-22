// Expected prices are computed from item quantities before submitting the form.
// Only whitelisted labels and monetary values leave the replay process.
function amount(value) {
  return Number.isSafeInteger(value) && value >= 0 && value < 1_000_000_000 ? value : null;
}

export function checkTransaction({path, code, step, cart, orderCount}, status, body, currentCount) {
  const subtotal = cart.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const shipping = cart.shippingFee;
  const coupon = path === '/api/coupon' ? code : cart.couponCode;
  const discount = Math.round(subtotal * (coupon === 'SALE10' ? 0.1 : coupon === 'SAVE20' ? 0.2 : 0));
  const eligible = subtotal > 0 && (coupon !== 'SAVE20' || subtotal >= 300000);
  const total = subtotal - discount + shipping;
  if (path === '/api/coupon') {
    if (coupon !== 'SALE10' && coupon !== 'SAVE20') return [];
    const updated = body?.cart;
    if (!eligible) {
      return [{name:coupon, step, passed:status === 400 && updated?.couponCode === cart.couponCode &&
        updated.discount === cart.discount, expected:amount(cart.discount), actual:amount(updated?.discount)}];
    }
    const passed = status === 200 && updated?.couponCode === coupon && updated.subtotal === subtotal &&
      updated.discount === discount && updated.shippingFee === shipping && updated.total === total;
    return [{name:coupon, step, passed, expected:amount(discount), actual:amount(updated?.discount)}];
  }
  const order = body?.order;
  const created = status === 200 && typeof order?.orderId === 'string' && order.orderId.trim().length > 0 &&
    currentCount === orderCount + 1;
  return [
    {name:'order_created', step, passed:created},
    {name:'order_total', step, passed:status === 200 && eligible && order?.total === total &&
      order.discount === discount && order.couponCode === coupon, expected:amount(total), actual:amount(order?.total)}
  ];
}

export function verifyChecks(input, checks) {
  // A silent no-op on the original failing endpoint is not evidence of a fix.
  for (const signature of input.signatures) {
    const endpoint = signature.urlPattern;
    if (endpoint !== '/api/coupon' && endpoint !== '/api/checkout') continue;
    const relevant = endpoint === '/api/checkout' ? ['order_created'] : ['SALE10','SAVE20'];
    if (!checks.some(check => relevant.includes(check.name))) {
      checks.push({name:endpoint === '/api/checkout' ? 'order_created' : 'coupon_verified',
        step:signature.relatedStepOrder, passed:false});
    }
  }
  if (checks.some(check => !check.passed)) {
    input.executionError ??= 'Kết quả giỏ hàng hoặc đơn hàng không đạt yêu cầu.';
  }
}
