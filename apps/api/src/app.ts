import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import {
  detectSensitiveParamKey,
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
    if (event.type === 'fill' && !event.isMasked) {
      const key = detectSensitiveParamKey({
        label: event.candidates.map(c => [c.value, c.roleName].join(' ')).join(' ')
      });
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

export function createApiServer(options: ApiOptions = {}) {
  const store: SessionStore = options.databaseUrl
    ? new PostgresStore(options.databaseUrl)
    : new FileStore(options.dataDir);
  const batches = new Batches();
  const allowed = new Set(options.allowedOrigins ?? origins);
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    const origin = req.headers.origin;
    if (origin !== undefined) {
      if (!allowed.has(origin)) return send(res, 403, { error: 'Origin denied' });
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    try {
      const path = req.url?.split('?')[0] ?? '';
      if (req.method === 'OPTIONS') return send(res, 204);
      if (req.method === 'GET' && path === '/api/health') return send(res, 200, { ok: true });
      const batch = path === '/api/sessions/batches' && req.method === 'POST';
      if (path === '/api/sessions' || batch) {
        if (req.method === 'GET') {
          const all = await store.list();
          return send(res, 200, all.sort((a, b) => b.startedAt - a.startedAt));
        }
        if (req.method === 'POST') {
          const body = await readBody(req);
          const input = batch ? batches.append(body) : body;
          if (input === undefined) return send(res, 202, { pending: true });
          const parsed = validateRecordedSession(input);
          if (!parsed.ok) return send(res, 400, { errors: parsed.errors });
          const session = prepare(parsed.value);
          const { sessionId } = session;
          if (await store.insert(session)) return send(res, 201, { sessionId });
          if (isDeepStrictEqual(await store.get(sessionId), session)) return send(res, 200, { sessionId });
          return send(res, 409, { error: 'Session ID already in use' });
        }
        return send(res, 405, { error: 'Method not allowed' });
      }
      const id = path.startsWith('/api/sessions/') ? path.slice('/api/sessions/'.length) : '';
      if (req.method === 'GET' && validId.test(id)) {
        const session = await store.get(id);
        if (session) return send(res, 200, session);
      }
      return send(res, 404, { error: 'Not found' });
    } catch (error) {
      if (error instanceof RequestError) return send(res, error.status, { error: error.message });
      return send(res, 500, { error: 'Session storage unavailable' });
    }
  });
  const cleanup = setInterval(() => batches.expire(), 15000).unref();
  server.once('close', () => clearInterval(cleanup));
  server.once('close', () => void store.close?.().catch(() => console.error('Session storage close failed')));
  return server;
}
