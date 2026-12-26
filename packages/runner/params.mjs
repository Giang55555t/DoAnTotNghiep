export class InvalidParams extends Error {}

// The returned values are for this run only. Never merge them back into the IR.
export function resolveParams(ir, params) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new InvalidParams();
  const required = new Set(ir.requiredParams);
  const values = new Map();
  for (const [key, value] of Object.entries(params)) {
    if (!required.has(key) || typeof value !== 'string' || value.length > 4096) throw new InvalidParams();
    if (value.length > 0) values.set(key, value);
  }
  const missingParams = [...required].filter(key => !values.has(key));
  const runnable = ir.steps.every(step => {
    // Unsupported steps are skipped and limit what the run may conclude.
    if (step.type === 'unsupported') return true;
    if (!step.paramKey) return step.status === 'ready';
    return step.status === 'needs_input' && step.locator?.unique === true &&
      ['fill', 'select'].includes(step.type) && values.has(step.paramKey);
  });
  return {values, missingParams, runnable};
}
