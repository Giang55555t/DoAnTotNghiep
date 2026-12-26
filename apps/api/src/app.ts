import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import {
  detectPersonalParamKey,
  detectSensitiveParamKey,
  isTestParameter,
  redactSensitiveText,
  sanitizeRecordedSession,
  validateRecordedSession,
  type RecordedSession
} from '@bug-repro/shared';
import { Batches, maxBytes, RequestError } from './batches.js';
import { FileStore, PostgresStore, type SessionStore } from './store.js';

export interface ApiOptions {
  dataDir?: string;
  databaseUrl?: string;
  allowedOrigins?: string[];
  /** Required in X-Ingest-Key for uploads when set. Visible to browsers, so it never allows reads. */
  ingestKey?: string;
  /** Required as a bearer token for every read and delete when set. Keep it on the server. */
  readToken?: string;
  /** Upload requests accepted per client address and minute. */
  ingestPerMinute?: number;
  /** Refuse new uploads once stored sessions reach this size. */
  maxStorageBytes?: number;
  /** Use the last X-Forwarded-For entry. Enable only behind a trusted reverse proxy. */
  trustProxy?: boolean;
  /** Delete sessions this many days after they were received. Off by default. */
  retentionDays?: number;
  /** Remove data derived from a session before the session itself is deleted. */
  onDelete?: (sessionId: string) => Promise<void>;
  log?: (entry: Record<string, unknown>) => void;
}

const origins = ['localhost', '127.0.0.1'].flatMap(host =>
  [3000, 3100].map(port => `http://${host}:${port}`)
);
const validId = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,127}$/;

function send(res: ServerResponse, status: number, body?: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  if (req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Expected application/json');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new RequestError(413, 'Session exceeds 2 MiB');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'Invalid JSON');
  }
}

function deduplicate<T>(items: T[], key: (item: T) => string): T[] {
  const unique = new Map<string, T>();
  for (const item of items) {
    const id = key(item);
    if (unique.has(id) && !isDeepStrictEqual(unique.get(id), item)) {
      throw new RequestError(409, 'Conflicting records with the same ID');
    }
    unique.set(id, item);
  }
  return [...unique.values()];
}

function prepare(input: RecordedSession) {
  const session = sanitizeRecordedSession(input);
  if (!validId.test(session.sessionId)) throw new RequestError(400, 'Invalid session ID');
  const { width, height } = session.viewport;
  session.viewport = { width, height };
  for (const event of session.events) {
    // Project nested objects onto their schema to discard undeclared fields from clients.
    event.candidates = event.candidates.map(({ strategy, value, matchCount, roleName }) => ({
      strategy, value: redactSensitiveText(value).value, matchCount,
      ...(roleName === undefined ? {} : { roleName: redactSensitiveText(roleName).value })
    }));
    if (event.paramKey !== undefined && !isTestParameter(event.paramKey)) event.paramKey = 'INPUT';
    if (event.type === 'fill' && !event.isMasked && event.value !== '') {
      const hint = { label: event.candidates.map(c => [c.value, c.roleName].join(' ')).join(' ') };
      // Typed text is private unless the page owner explicitly allowed this field.
      const key = detectSensitiveParamKey(hint) ??
        (event.isMasked === false ? null : detectPersonalParamKey(hint) ?? 'INPUT');
      if (key) {
        delete event.value;
        event.isMasked = true;
        event.paramKey = key;
      }
    }
  }
  session.events = deduplicate(session.events, event => event.eventId);
  session.errors = deduplicate(session.errors, error => error.errorId);
  return session;
}

function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

function secretMatches(expected: string | undefined, actual: string | undefined) {
  return expected === undefined || (actual !== undefined && timingSafeEqual(digest(expected), digest(actual)));
}

export function clientAddress(req: IncomingMessage, trustProxy = false) {
  const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() : '';
  return forwarded || req.socket.remoteAddress || '';
}

function integer(value: string | null, fallback: number, max: number) {
  if (value === null) return fallback;
  if (!/^\d{1,9}$/.test(value) || Number(value) > max) throw new RequestError(400, 'Invalid pagination');
  return Number(value);
}

export function createApiServer(options: ApiOptions = {}) {
  const store: SessionStore = options.databaseUrl
    ? new PostgresStore(options.databaseUrl)
    : new FileStore(options.dataDir);
  const batches = new Batches();
  const allowed = new Set(options.allowedOrigins ?? origins);
  const limit = options.ingestPerMinute ?? 600;
  let writes = new Map<string, number>();
  let stored: { bytes: number; until: number } | undefined;

  async function requireSpace(bytes: number) {
    if (!options.maxStorageBytes) return;
    if (!stored || stored.until < Date.now()) stored = { bytes: await store.size(), until: Date.now() + 30000 };
    if (stored.bytes + bytes > options.maxStorageBytes) throw new RequestError(507, 'Session storage is full');
    stored.bytes += bytes;
  }

  // Related files go first. A failure keeps the session, so the next attempt can finish the job.
  async function remove(id: string) {
    await options.onDelete?.(id);
    stored = undefined;
    return store.delete(id);
  }

  async function purge() {
    if (!options.retentionDays) return;
    const before = new Date(Date.now() - options.retentionDays * 86_400_000);
    let count = 0;
    for (const id of await store.expired(before)) if (await remove(id)) count++;
    if (count) options.log?.({ event: 'sessions_expired', count });
  }

  const server = createServer(async (req, res) => {
    const started = performance.now();
    // Do not use the URL constructor on the raw target: '//' throws and would end the process.
    const [path = '', search] = (req.url ?? '/').split('?', 2);
    const query = new URLSearchParams(search);
    res.once('finish', () => options.log?.({
      event: 'request', service: 'api', method: req.method, path, status: res.statusCode,
      ms: Math.round(performance.now() - started)
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    const origin = req.headers.origin;
    if (origin !== undefined) {
      if (!allowed.has(origin)) return send(res, 403, { error: 'Origin denied' });
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Ingest-Key');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    try {
      if (req.method === 'OPTIONS') return send(res, 204);
      if (req.method === 'GET' && path === '/api/health') return send(res, 200, { ok: true });
      if (req.method === 'GET' && path === '/api/ready') {
        try { await store.ping(); } catch { return send(res, 503, { ok: false }); }
        return send(res, 200, { ok: true });
      }
      const batch = path === '/api/sessions/batches' && req.method === 'POST';
      const ingest = req.method === 'POST' && (batch || path === '/api/sessions');
      if (ingest) {
        // The ingest key ships to browsers. It identifies the project but grants no read access.
        const key = req.headers['x-ingest-key'];
        if (!secretMatches(options.ingestKey, typeof key === 'string' ? key : undefined)) {
          return send(res, 401, { error: 'Invalid ingest key' });
        }
        const address = clientAddress(req, options.trustProxy);
        const count = (writes.get(address) ?? 0) + 1;
        writes.set(address, count);
        if (count > limit) {
          res.setHeader('Retry-After', '60');
          return send(res, 429, { error: 'Too many requests' });
        }
      } else if (!secretMatches(options.readToken, /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1])) {
        return send(res, 401, { error: 'Unauthorized' });
      }

      if (path === '/api/sessions' || batch) {
        if (req.method === 'GET') {
          if (query.get('view') === 'summary') {
            return send(res, 200, await store.summaries({
              limit: Math.max(1, integer(query.get('limit'), 50, 200)),
              offset: integer(query.get('offset'), 0, 1e9),
              query: (query.get('q') ?? '').trim().slice(0, 200)
            }));
          }
          const all = await store.list();
          return send(res, 200, all.sort((a, b) => b.startedAt - a.startedAt));
        }
        if (req.method === 'POST') {
          const body = await readBody(req);
          const input = batch ? batches.append(body, clientAddress(req, options.trustProxy)) : body;
          if (input === undefined) return send(res, 202, { pending: true });
          const parsed = validateRecordedSession(input);
          if (!parsed.ok) return send(res, 400, { errors: parsed.errors.slice(0, 50) });
          const session = prepare(parsed.value);
          const { sessionId } = session;
          // A retry of a stored session needs no space and must succeed even when storage is full.
          const existing = await store.get(sessionId);
          if (!existing) {
            await requireSpace(Buffer.byteLength(JSON.stringify(session)));
            if (await store.insert(session)) return send(res, 201, { sessionId });
          }
          if (isDeepStrictEqual(existing ?? await store.get(sessionId), session)) return send(res, 200, { sessionId });
          return send(res, 409, { error: 'Session ID already in use' });
        }
        return send(res, 405, { error: 'Method not allowed' });
      }
      const id = path.startsWith('/api/sessions/') ? path.slice('/api/sessions/'.length) : '';
      if (validId.test(id)) {
        if (req.method === 'GET') {
          const session = await store.get(id);
          if (session) return send(res, 200, session);
        }
        if (req.method === 'DELETE' && await remove(id)) return send(res, 200, { deleted: true });
      }
      return send(res, 404, { error: 'Not found' });
    } catch (error) {
      if (error instanceof RequestError) return send(res, error.status, { error: error.message });
      options.log?.({ event: 'error', service: 'api', path, name: (error as Error)?.name, code: (error as NodeJS.ErrnoException)?.code });
      return send(res, 500, { error: 'Session storage unavailable' });
    }
  });
  const runPurge = () => void purge().catch(error =>
    console.error('Session cleanup failed:', (error as Error)?.name));
  const cleanup = [
    setInterval(() => batches.expire(), 15000),
    setInterval(() => { writes = new Map(); }, 60000),
    ...(options.retentionDays ? [setInterval(runPurge, 3_600_000)] : [])
  ].map(timer => timer.unref());
  server.once('listening', runPurge);
  server.once('close', () => cleanup.forEach(timer => clearInterval(timer)));
  server.once('close', () => void store.close?.().catch(() => console.error('Session storage close failed')));
  return server;
}
