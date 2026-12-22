export function evaluate(id, mode, observation) {
  if (!observation?.completed) return false;
  const {events,flags} = observation;
  const has = name => events.includes(name);
  if (mode === 'buggy') {
    switch (id) {
      case 'BUG-01': return has('sale10-ok') && has('checkout-500');
      case 'BUG-02': return has('promo-type-error');
      case 'BUG-03': return has('stock-rejected');
      case 'BUG-04': return has('coupon-400') && has('invalid-save20');
    }
  }
  if (mode !== 'fixed' || events.some(code => !code.endsWith('-ok'))) return false;
  switch (id) {
    case 'BUG-01': return has('sale10-ok') && has('order-ok') && flags?.order === true;
    case 'BUG-02': return flags?.promo === true;
    case 'BUG-03': return flags?.stock === true;
    case 'BUG-04': return has('save20-ok');
    default: return false;
  }
}

// Longest common subsequence preserves action order. Extra and missing
// actions both count against the score, including a repeated click.
export function compareSteps(expected, ir) {
  const actual = ir.steps.map(s => ({
    type:s.type,
    target:s.type === 'navigate' ? new URL(s.url,ir.startUrl).pathname :
      s.locator?.strategy === 'role' ? s.locator.roleName : s.locator?.value,
    value:s.value
  }));
  const counts = Array(actual.length+1).fill(0);
  for (const x of expected) {
    let previous = 0;
    actual.forEach((y,i) => {
      const old = counts[i+1];
      counts[i+1] = x.type === y.type && x.target === y.target && x.value === y.value
        ? previous+1 : Math.max(counts[i], old);
      previous = old;
    });
  }
  const actions = ir.steps.filter(s => s.type !== 'navigate');
  return {matched:counts.at(-1), expected:expected.length, recorded:actual.length,
    denominator:Math.max(expected.length,actual.length), actions:actions.length,
    ambiguous:actions.filter(s => !s.locator?.unique).length};
}

export function summarize(rows) {
  const total = name => rows.reduce((n,r) => n+(r.steps?.[name] ?? 0),0);
  const times = rows.flatMap(r => [r.buggy,r.fixed]).filter(r => r?.completed).map(r => r.durationMs).sort((a,b) => a-b);
  const middle = Math.floor(times.length/2);
  return {
    files:rows.length,
    valid:rows.filter(r=>r.compiles && r.buggy?.completed && r.fixed?.completed).length,
    reproduced:rows.filter(r=>evaluate(r.id,'buggy',r.buggy)).length,
    fixed:rows.filter(r=>evaluate(r.id,'fixed',r.fixed)).length,
    locatorTimeouts:rows.filter(r=>r.buggy?.locatorTimeout || r.fixed?.locatorTimeout).length,
    times:times.length, medianMs:times.length ? (times[middle]+times[times.length-1-middle])/2 : null,
    matched:total('matched'), denominator:total('denominator'), actions:total('actions'), ambiguous:total('ambiguous')
  };
}
