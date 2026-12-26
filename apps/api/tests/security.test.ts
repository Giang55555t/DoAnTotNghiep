import { once } from 'node:events';
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApiServer, type ApiOptions } from '../src/app.js';

let dir: string;
let server: Server;
let base: string;

async function start(options: ApiOptions = {}) {
  server = createApiServer({ dataDir: dir, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test port');
  base = `http://127.0.0.1:${address.port}/api/`;
}

function upload(sessionId: string, startedAt = 1, headers: Record<string, string> = {}) {
  const url = 'http://127.0.0.1:3000/' + sessionId;
  return fetch(base + 'sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      sessionId, projectId: 'demo', appVersion: '1', startUrl: url, startedAt, viewport: { width: 1, height: 1 },
      events: [{ eventId: 'a', sessionId, seq: 1, ts: 1, type: 'navigate', url, candidates: [] }], errors: []
    })
  });
}

beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'repro-api-')); });
afterEach(async () => {
  server.close();
  server.closeAllConnections();
  await rm(dir, { recursive: true, force: true });
});

it('separates upload and read credentials', async () => {
  await start({ ingestKey: 'ingest', readToken: 'read' });
  expect((await upload('a')).status).toBe(401);
  expect((await upload('a', 1, { 'X-Ingest-Key': 'read' })).status).toBe(401);
  expect((await upload('a', 1, { 'X-Ingest-Key': 'ingest' })).status).toBe(201);
  const read = (token: string, method = 'GET') =>
    fetch(base + 'sessions/a', { method, headers: { Authorization: 'Bearer ' + token } }).then(r => r.status);
  expect([await read('ingest'), await read('ingest', 'DELETE'), await read('read')]).toEqual([401, 401, 200]);
  expect((await fetch(base + 'health')).status).toBe(200);
  expect((await fetch(base + 'ready')).status).toBe(200);
});

it('limits uploads per client', async () => {
  await start({ ingestPerMinute: 2 });
  const codes = [];
  for (const id of ['a', 'b', 'c']) codes.push((await upload(id)).status);
  expect(codes).toEqual([201, 201, 429]);
  expect((await fetch(base + 'sessions')).status).toBe(200);
});

it('pages and searches summaries without returning recorded events', async () => {
  await start();
  for (const [id, at] of [['a1', 1], ['a2', 3], ['b1', 2]] as const) await upload(id, at);
  const list = async (query: string) => (await fetch(base + 'sessions?view=summary&' + query)).json();
  const first = await list('limit=2');
  expect(first).toMatchObject({ total: 3, items: [{ sessionId: 'a2', events: 1, errors: 0 }, { sessionId: 'b1' }] });
  expect((await list('limit=2&offset=2')).items).toHaveLength(1);
  expect(await list('q=A')).toMatchObject({ total: 2 });
  expect((await fetch(base + 'sessions?view=summary&limit=9999')).status).toBe(400);
});

it('deletes expired sessions and their related data using the time received', async () => {
  const removed: string[] = [];
  await start();
  // The client clock says 1970, which must not matter.
  await upload('old');
  const [oldFile] = await readdir(dir);
  await upload('new');
  const past = new Date(Date.now() - 3 * 86_400_000);
  await utimes(join(dir, oldFile!), past, past);
  const leftover = join(dir, '123e4567-e89b-12d3-a456-426614174000.tmp');
  await writeFile(leftover, '{}');
  await utimes(leftover, past, past);
  server.close();
  await start({ retentionDays: 2, onDelete: async id => { removed.push(id); } });
  await vi.waitFor(async () => expect(await readdir(dir)).toHaveLength(1));
  expect(removed).toEqual(['old']);
  expect((await fetch(base + 'sessions/new')).status).toBe(200);
});

it('keeps a session when deleting its related data fails', async () => {
  await start({ onDelete: async () => { throw new Error('disk'); } });
  await upload('a');
  expect((await fetch(base + 'sessions/a', { method: 'DELETE' })).status).toBe(500);
  expect((await fetch(base + 'sessions/a')).status).toBe(200);
});

it('survives a malformed request target', async () => {
  await start();
  const socket = connect(Number(new URL(base).port), '127.0.0.1');
  socket.end('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  const [data] = await once(socket, 'data');
  expect(String(data)).toContain('404');
  expect((await fetch(base + 'health')).status).toBe(200);
});

it('masks typed values that the page owner did not allow', async () => {
  await start();
  const url = 'http://127.0.0.1:3000/';
  const fill = (eventId: string, value: string, extra = {}) => ({ eventId, sessionId: 'm', seq: 1, ts: 1, type: 'fill', url, value,
    candidates: [{ strategy: 'id', value: 'field-' + eventId, matchCount: 1 }], ...extra });
  const response = await fetch(base + 'sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: 'm', projectId: 'p', appVersion: '1', startUrl: url, startedAt: 1, viewport: { width: 1, height: 1 }, errors: [],
      events: [fill('a', 'Nguyen Van Test'), fill('b', 'SALE10', { isMasked: false }), fill('c', 'x@example.com', { isMasked: false })] })
  });
  expect(response.status).toBe(201);
  const { events } = await (await fetch(base + 'sessions/m')).json();
  expect(events[0]).toMatchObject({ isMasked: true, paramKey: 'INPUT' });
  expect(events[1]).toMatchObject({ isMasked: false, value: 'SALE10' });
  expect(events[2]).toMatchObject({ isMasked: true, paramKey: 'EMAIL' });
  expect(JSON.stringify(events)).not.toMatch(/Nguyen|example/);
});

it('refuses new sessions when storage is full but confirms stored ones', async () => {
  await start({ maxStorageBytes: 600 });
  const codes = [];
  for (const id of ['a', 'b', 'c', 'a']) codes.push((await upload(id)).status);
  expect(codes).toEqual([201, 201, 507, 200]);
  await fetch(base + 'sessions/a', { method: 'DELETE' });
  expect((await upload('c')).status).toBe(201);
});
