import { randomBytes } from 'node:crypto';
import { parseTargets } from '../packages/runner/targets.mjs';

const loopback = host => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host);

/**
 * Read deployment settings. Local loopback use needs none. Anything reachable from
 * other machines must have credentials and explicit public addresses.
 */
export function loadConfig(env = process.env) {
  const problems = [];
  const text = name => env[name]?.trim() || undefined;
  const flag = (name, fallback = false) => {
    const value = text(name)?.toLowerCase();
    if (value === undefined) return fallback;
    if (!['on', 'off'].includes(value)) problems.push(name + ' must be on or off');
    return value === 'on';
  };
  const integer = (name, min, max, fallback) => {
    const value = text(name);
    if (value === undefined) return fallback;
    if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) problems.push(`${name} must be ${min}-${max}`);
    return Number(value);
  };
  const host = text('HOST') ?? '127.0.0.1';
  const production = env.NODE_ENV === 'production' || !loopback(host);
  const authenticated = production || flag('AUTH');
  const demo = flag('DEMO_SHOP', true);
  const insecure = flag('ALLOW_INSECURE_HTTP');

  const address = (name, required) => {
    const value = text(name);
    if (!value) {
      if (required) problems.push(name + ' is required');
      return undefined;
    }
    let url;
    try { url = new URL(value); } catch { /* Reported below. */ }
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.pathname !== '/' || url.search || url.hash) {
      problems.push(name + ' must be an http(s) origin without a path');
      return undefined;
    }
    if (url.protocol === 'http:' && !loopback(url.hostname) && !insecure) problems.push(name + ' must use https');
    return url.origin;
  };
  const secret = (name, min, required) => {
    const value = text(name);
    if (!value ? required : value.length < min) problems.push(`${name} needs at least ${min} characters`);
    return value;
  };

  let targets = new Map();
  try { targets = parseTargets(env.REPLAY_TARGETS); } catch (error) { problems.push(error.message); }
  const config = {
    host, demo, targets,
    dataDir: text('DATA_DIR') ?? text('API_DATA_DIR') ?? '.data',
    databaseUrl: text('API_DATABASE_URL'),
    ports: {
      shop: integer('SHOP_PORT', 1, 65535, 3000),
      web: integer('WEB_PORT', 1, 65535, 3100),
      api: integer('API_PORT', 1, 65535, 4000)
    },
    publicUrls: {
      web: address('PUBLIC_WEB_URL', production),
      api: address('PUBLIC_API_URL', production),
      shop: address('PUBLIC_SHOP_URL', production && demo)
    },
    ingestKey: secret('INGEST_KEY', 16, authenticated),
    // The dashboard and the API share one process, so this token never needs configuring.
    apiToken: authenticated ? randomBytes(32).toString('hex') : undefined,
    admin: authenticated ? {username: text('ADMIN_USERNAME') ?? 'admin', password: env.ADMIN_PASSWORD || undefined} : undefined,
    retentionDays: integer('RETENTION_DAYS', 1, 3650, undefined),
    maxStorageBytes: (integer('MAX_STORAGE_MB', 1, 1048576, undefined) ?? 0) * 1048576 || undefined,
    trustProxy: flag('TRUST_PROXY'),
    log: flag('REQUEST_LOG', production)
  };
  if (problems.length) throw Error('Invalid configuration:\n- ' + problems.join('\n- '));
  return config;
}
