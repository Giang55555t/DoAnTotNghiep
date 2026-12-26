import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import pg from 'pg';
import { expect, it } from 'vitest';
import type { RecordedSession } from '@bug-repro/shared';
import { createApiServer } from '../src/app.js';
import { PostgresStore } from '../src/store.js';

const url = process.env['API_TEST_DATABASE_URL'];

function recording(): RecordedSession {
  const sessionId = randomUUID();
  const startedAt = Date.now();
  return {
    sessionId, projectId: 'demo', appVersion: '1', startUrl: 'http://localhost:3000/',
    startedAt, viewport: { width: 1280, height: 720 },
    events: [{ sessionId, eventId: 'a', seq: 1, ts: startedAt, type: 'navigate', url: '/', candidates: [] }],
    errors: []
  };
}

async function cleanupSession(sessionId: string) {
  const cleanup = new pg.Client({ connectionString: url!, connectionTimeoutMillis: 5000 });
  await cleanup.connect();
  try {
    await cleanup.query('DELETE FROM recorder_sessions WHERE session_id = $1', [sessionId]);
  } finally {
    await cleanup.end();
  }
}

it.skipIf(!url)('round-trips a PostgreSQL session and rejects duplicate inserts', async () => {
  const session = recording();
  const store = new PostgresStore(url!);
  let inserted = false;
  try {
    inserted = await store.insert(session);
    expect(inserted).toBe(true);
    expect(await store.insert(session)).toBe(false);
    expect(await store.get(session.sessionId)).toEqual(session);
    expect(await store.list()).toContainEqual(session);
  } finally {
    await store.close();
    if (inserted) await cleanupSession(session.sessionId);
  }
}, 20000);

it.skipIf(!url)('persists one masked JSONB payload on concurrent HTTP retries and detects conflicts', async () => {
  const session = recording();
  const api = createApiServer({ databaseUrl: url! });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const store = new PostgresStore(url!);
  let inserted = false;
  try {
    const address = api.address();
    if (!address || typeof address === 'string') throw new Error('Missing test port');
    const endpoint = 'http://127.0.0.1:' + address.port + '/api/sessions';
    const input = {
      ...session,
      events: [...session.events, {
        eventId: 'b', sessionId: session.sessionId, seq: 2, ts: session.startedAt + 1, url: '/',
        type: 'fill', value: 'do-not-store', candidates: [{strategy: 'id', value: 'password', matchCount: 1}]
      }],
      errors: [{
        errorId: 'e', sessionId: session.sessionId, seq: 3, ts: session.startedAt + 2,
        kind: 'js_error', url: '/', message: 'Không thể đăng nhập'
      }]
    };
    async function submit(payload: unknown) {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      if (response.status === 201) inserted = true;
      return response.status;
    }
    const results = await Promise.all([submit(input), submit(input), submit(input)]);
    expect(results.sort()).toEqual([200, 200, 201]);
    expect(await submit({ ...input, appVersion: '2' })).toBe(409);
    const persisted = await store.get(session.sessionId);
    expect(persisted?.appVersion).toBe('1');
    expect(persisted?.errors).toEqual(input.errors);
    expect(persisted?.events[1]).toMatchObject({ isMasked: true, paramKey: 'PASSWORD' });
    expect(JSON.stringify(persisted)).not.toContain('do-not-store');
    expect(await (await fetch(endpoint + '/' + session.sessionId)).json()).toEqual(persisted);
  } finally {
    api.close();
    await once(api, 'close');
    await store.close();
    if (inserted) await cleanupSession(session.sessionId);
  }
}, 20000);

it.skipIf(!url)('searches, expires and deletes PostgreSQL sessions', async () => {
  const store = new PostgresStore(url!);
  // A unique project keeps this test independent of other rows.
  const projectId = 'p_' + randomUUID();
  const sessions = [1.5, 3, 2].map(startedAt => ({ ...recording(), projectId, startedAt }));
  try {
    await store.ping();
    const before = await store.size();
    for (const session of sessions) await store.insert(session);
    expect(await store.size()).toBeGreaterThan(before);
    const page = await store.summaries({ limit: 2, offset: 0, query: projectId });
    expect(page.total).toBe(3);
    expect(page.items.map(item => item.startedAt)).toEqual([3, 2]);
    expect(page.items[0]).toMatchObject({ sessionId: sessions[1]!.sessionId, events: 1, errors: 0 });
    // Wildcards in a search are ordinary characters.
    expect((await store.summaries({ limit: 2, offset: 0, query: projectId.replace('_', '%') })).total).toBe(0);
    const ids = sessions.map(s => s.sessionId);
    expect(await store.expired(new Date(Date.now() - 86_400_000))).not.toEqual(expect.arrayContaining([ids[0]]));
    expect(await store.expired(new Date(Date.now() + 86_400_000))).toEqual(expect.arrayContaining(ids));
    expect([await store.delete(ids[0]!), await store.delete(ids[0]!)]).toEqual([true, false]);
    // Deleting must free quota at once, without waiting for a vacuum.
    for (const id of ids) await store.delete(id);
    expect(await store.size()).toBe(before);
  } finally {
    for (const session of sessions) await store.delete(session.sessionId);
    await store.close();
  }
}, 20000);
