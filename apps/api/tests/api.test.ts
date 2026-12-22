import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RecordedSession } from '@bug-repro/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApiServer } from '../src/app.js';

const url = 'http://127.0.0.1:3000/';
function recording(sessionId = 's1', startedAt = 10): RecordedSession {
  return {
    sessionId, projectId: 'demo', appVersion: '1', startUrl: url, startedAt,
    viewport: { width: 800, height: 600 },
    events: [{ eventId: 'a', sessionId, seq: 1, ts: startedAt, type: 'navigate', url, candidates: [] }],
    errors: [{ errorId: 'e', sessionId, seq: 2, ts: startedAt + 1, kind: 'js_error', url, message: 'Oops' }]
  };
}

let server: Server;
let dir: string;
let endpoint: string;

async function start() {
  server = createApiServer({ dataDir: dir });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test port');
  endpoint = `http://127.0.0.1:${address.port}/api/sessions`;
}

async function stop() {
  server.close();
  await once(server, 'close');
}

function post(input: unknown) {
  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(input)
  });
}

describe('session HTTP API', () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'repro-api-'));
    await start();
  });

  afterEach(async () => {
    await stop();
    await rm(dir, { recursive: true, force: true });
  });

  it('keeps complete sessions across restarts and lists newest first', async () => {
    const first = recording();
    const second = recording('s2', 20);
    expect((await post(first)).status).toBe(201);
    expect(await (await post(second)).json()).toEqual({ sessionId: 's2' });
    await stop();
    await start();
    expect(await (await fetch(endpoint)).json()).toEqual([second, first]);
    expect(await (await fetch(endpoint + '/s1')).json()).toEqual(first);
    expect((await fetch(endpoint + '/missing')).status).toBe(404);
  });

  it('deduplicates individual records and concurrent retries without overwriting', async () => {
    const session = recording();
    const duplicate = {
      ...session, events: session.events.concat(session.events), errors: session.errors.concat(session.errors)
    };
    const results = await Promise.all([post(duplicate), post(session), post(session)]);
    expect(results.map(response => response.status).sort()).toEqual([200, 200, 201]);
    expect((await post({ ...session, appVersion: '2' })).status).toBe(409);
    expect(await (await fetch(endpoint)).json()).toEqual([session]);
    expect(await readdir(dir)).toHaveLength(1);
  });

  it('sanitizes nested data before any persistence', async () => {
    const session = recording();
    const input = {
      ...session, startUrl: url + '?token=private-value',
      viewport: { ...session.viewport, untrusted: 'private-value' },
      events: [{
        ...session.events[0], type: 'fill', value: 'private-value',
        candidates: [{ strategy: 'id', value: 'password', extra: 'private-value', matchCount: 1 }]
      }],
      errors: [{ ...session.errors[0], message: 'Bearer private-value' }]
    };
    expect((await post(input)).status).toBe(201);
    const [name] = await readdir(dir);
    const raw = await readFile(join(dir, name!), 'utf8');
    expect(raw).not.toContain('private-value');
    expect(JSON.parse(raw).events[0]).toMatchObject({ isMasked: true, paramKey: 'PASSWORD' });
  });

  it('rejects malformed, oversized and conflicting data without storing anything', async () => {
    const session = recording();
    const bad = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
    expect(bad.status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await post(recording('../bad'))).status).toBe(400);
    expect((await post({ ...session, extra: 'x'.repeat(2 * 1024 * 1024) })).status).toBe(413);
    const events = [...session.events, { ...session.events[0], seq: 10 }];
    expect((await post({ ...session, events })).status).toBe(409);
    expect(await readdir(dir)).toEqual([]);
  });

  it('allows demo preflight and denies untrusted origins', async () => {
    const origin = 'http://localhost:3000';
    const response = await fetch(endpoint, { method: 'OPTIONS', headers: { origin } });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(origin);
    expect((await fetch(endpoint, { headers: { origin: 'https://example.com' } })).status).toBe(403);
  });
});
