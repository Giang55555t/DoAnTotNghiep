import { once } from 'node:events';
import { createDemoShopServer } from '../../apps/demo-shop/dist/app.js';

const shopPaths = ['/', '/products', '/cart', '/checkout', '/login'];

// Default target: a fresh in-memory shop per run, so state never leaks between runs.
export function demoTarget(origin) {
  return {
    recordedOrigin: origin,
    allowsPath: path => shopPaths.includes(path),
    businessErrorEvent: 'demo-business-error',
    extraOrigins: [],
    waitUntil: 'networkidle',
    timeoutMs: 30000,
    async open(mode) {
      const {server, store} = createDemoShopServer(mode === 'regression' ? 'fixed' : 'buggy');
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      return {
        store,
        base: 'http://127.0.0.1:' + server.address().port,
        close() { server.close(); server.closeAllConnections(); }
      };
    }
  };
}

function origin(value, name) {
  let url;
  try { url = new URL(value); } catch { throw Error(name + ' must be an http(s) origin'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) throw Error(name + ' must be an http(s) origin');
  return url.origin;
}

// Replays against test environments that an operator configured explicitly.
export function remoteTarget(config, name = 'target') {
  if (!config || typeof config !== 'object') throw Error(name + ' must be an object');
  const known = ['recordedOrigin', 'reproduce', 'regression', 'extraOrigins', 'businessErrorEvent', 'timeoutMs', 'storageState'];
  for (const key of Object.keys(config)) if (!known.includes(key)) throw Error(name + '.' + key + ' is not supported');
  const {extraOrigins = [], businessErrorEvent = 'bug-repro:business-error', timeoutMs = 60000, storageState = {}} = config;
  if (!Array.isArray(extraOrigins)) throw Error(name + '.extraOrigins must be an array');
  if (typeof businessErrorEvent !== 'string' || !businessErrorEvent) throw Error(name + '.businessErrorEvent must be a string');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000) {
    throw Error(name + '.timeoutMs must be 1000-120000');
  }
  if (!storageState || typeof storageState !== 'object' || Object.entries(storageState).some(([mode, file]) =>
    !['reproduce', 'regression'].includes(mode) || typeof file !== 'string' || !file)) {
    throw Error(name + '.storageState must map reproduce or regression to a file');
  }
  const bases = {
    reproduce: origin(config.reproduce, name + '.reproduce'),
    regression: origin(config.regression, name + '.regression')
  };
  return {
    recordedOrigin: origin(config.recordedOrigin, name + '.recordedOrigin'),
    allowsPath: () => true,
    businessErrorEvent,
    extraOrigins: extraOrigins.map(value => origin(value, name + '.extraOrigins')),
    waitUntil: 'load',
    // Exported files start in the environment that still has the bug.
    exportOrigin: bases.reproduce,
    timeoutMs,
    signedIn: Object.keys(storageState).length > 0,
    // The file is read for every run, so a renewed sign-in needs no restart.
    async open(mode) { return {base: bases[mode], storageState: storageState[mode], close() {}}; }
  };
}

/** Parse REPLAY_TARGETS: a JSON object keyed by the SDK projectId. */
export function parseTargets(json) {
  const targets = new Map();
  if (!json?.trim()) return targets;
  let input;
  try { input = JSON.parse(json); } catch { throw Error('REPLAY_TARGETS must be valid JSON'); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('REPLAY_TARGETS must be an object');
  for (const [project, config] of Object.entries(input)) {
    targets.set(project, remoteTarget(config, 'REPLAY_TARGETS.' + project));
  }
  return targets;
}
