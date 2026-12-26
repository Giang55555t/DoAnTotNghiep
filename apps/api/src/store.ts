import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RecordedSession } from '@bug-repro/shared';
import type { Pool } from 'pg';

export interface SessionSummary {
  sessionId: string;
  projectId: string;
  startedAt: number;
  startUrl: string;
  events: number;
  errors: number;
}

export interface SummaryQuery {
  limit: number;
  offset: number;
  query: string;
}

export interface SessionStore {
  ping(): Promise<void>;
  /** Approximate bytes used by stored sessions. */
  size(): Promise<number>;
  summaries(query: SummaryQuery): Promise<{ total: number; items: SessionSummary[] }>;
  /** IDs of sessions received before the given time, regardless of client clocks. */
  expired(before: Date): Promise<string[]>;
  delete(id: string): Promise<boolean>;
  list(): Promise<RecordedSession[]>;
  get(id: string): Promise<RecordedSession | undefined>;
  insert(session: RecordedSession): Promise<boolean>;
  close?(): Promise<void>;
}

export class FileStore implements SessionStore {
  constructor(private readonly dir = fileURLToPath(new URL('../.data/', import.meta.url))) {}

  private path(id: string) {
    return join(this.dir, createHash('sha256').update(id).digest('hex') + '.json');
  }

  private async read(path: string): Promise<RecordedSession> {
    return JSON.parse(await readFile(path, 'utf8'));
  }

  async ping() {
    await mkdir(this.dir, { recursive: true });
    await readdir(this.dir);
  }

  async size() {
    await mkdir(this.dir, { recursive: true });
    let bytes = 0;
    for (const file of await readdir(this.dir)) {
      bytes += (await stat(join(this.dir, file)).catch(() => undefined))?.size ?? 0;
    }
    return bytes;
  }

  async summaries({ limit, offset, query }: SummaryQuery) {
    const needle = query.toLowerCase();
    const matching = (await this.list())
      .filter(s => !needle || [s.sessionId, s.projectId, s.startUrl].some(text => text.toLowerCase().includes(needle)))
      .sort((a, b) => b.startedAt - a.startedAt || (a.sessionId < b.sessionId ? -1 : 1));
    return {
      total: matching.length,
      items: matching.slice(offset, offset + limit).map(s => ({
        sessionId: s.sessionId, projectId: s.projectId, startedAt: s.startedAt, startUrl: s.startUrl,
        events: s.events.length, errors: s.errors.length
      }))
    };
  }

  async expired(before: Date) {
    await mkdir(this.dir, { recursive: true });
    const ids: string[] = [];
    for (const file of await readdir(this.dir)) {
      const path = join(this.dir, file);
      const temporary = /^[a-f0-9-]{36}\.tmp$/.test(file);
      if (!temporary && !/^[a-f0-9]{64}\.json$/.test(file)) continue;
      if ((await stat(path)).mtime >= before) continue;
      // An interrupted write can leave a complete recording behind under a temporary name.
      if (temporary) await unlink(path);
      else ids.push((await this.read(path)).sessionId);
    }
    return ids;
  }

  async delete(id: string) {
    try {
      await unlink(this.path(id));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  }

  async list() {
    await mkdir(this.dir, { recursive: true });
    const files = await readdir(this.dir);
    const sessions: RecordedSession[] = [];
    for (const file of files) {
      if (/^[a-f0-9]{64}\.json$/.test(file)) sessions.push(await this.read(join(this.dir, file)));
    }
    return sessions;
  }

  async get(id: string) {
    try {
      return await this.read(this.path(id));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }

  async insert(session: RecordedSession) {
    await mkdir(this.dir, { recursive: true });
    const tmp = join(this.dir, randomUUID() + '.tmp');
    // Publish only complete files. link fails atomically when another request won.
    await writeFile(tmp, JSON.stringify(session), { flag: 'wx', mode: 0o600 });
    try {
      await link(tmp, this.path(session.sessionId));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw error;
    } finally {
      await unlink(tmp);
    }
  }
}

// The API accepts immutable sessions, so a single JSONB insert commits all events together.
export class PostgresStore implements SessionStore {
  private pool?: Promise<Pool>;

  constructor(private readonly url: string) {}

  private async connect() {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: this.url, connectionTimeoutMillis: 5000 });
    pool.on('error', () => console.error('Session database connection lost'));
    try {
      // One simple query runs as one transaction, so the lock covers concurrent first starts.
      await pool.query(`SELECT pg_advisory_xact_lock(7203411);
        CREATE TABLE IF NOT EXISTS recorder_sessions (
          session_id TEXT PRIMARY KEY, payload JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS recorder_sessions_created ON recorder_sessions (created_at);
        CREATE INDEX IF NOT EXISTS recorder_sessions_started
          ON recorder_sessions (((payload->>'startedAt')::numeric) DESC, session_id)`);
      return pool;
    } catch (error) {
      await pool.end();
      throw error;
    }
  }

  private db() {
    return this.pool ??= this.connect().catch(error => {
      delete this.pool;
      throw error;
    });
  }

  async ping() {
    await (await this.db()).query('SELECT 1');
  }

  async size() {
    const db = await this.db();
    const result = await db.query<{ bytes: string }>(
      'SELECT coalesce(sum(pg_column_size(payload)), 0)::text AS bytes FROM recorder_sessions');
    return Number(result.rows[0]?.bytes ?? 0);
  }

  async summaries({ limit, offset, query }: SummaryQuery) {
    const db = await this.db();
    const pattern = '%' + query.replace(/[\\%_]/g, '\\$&') + '%';
    const where = `WHERE session_id ILIKE $1 OR payload->>'projectId' ILIKE $1 OR payload->>'startUrl' ILIKE $1`;
    const count = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM recorder_sessions ' + where, [pattern]);
    const rows = await db.query<Omit<SessionSummary, 'startedAt'> & { startedAt: string }>(
      `SELECT session_id AS "sessionId", payload->>'projectId' AS "projectId",
        payload->>'startedAt' AS "startedAt", payload->>'startUrl' AS "startUrl",
        jsonb_array_length(payload->'events') AS events, jsonb_array_length(payload->'errors') AS errors
      FROM recorder_sessions ${where}
      ORDER BY (payload->>'startedAt')::numeric DESC, session_id LIMIT $2 OFFSET $3`, [pattern, limit, offset]);
    return {
      total: count.rows[0]?.total ?? 0,
      items: rows.rows.map(row => ({ ...row, startedAt: Number(row.startedAt) }))
    };
  }

  async expired(before: Date) {
    const db = await this.db();
    const result = await db.query<{ session_id: string }>(
      'SELECT session_id FROM recorder_sessions WHERE created_at < $1', [before]);
    return result.rows.map(row => row.session_id);
  }

  async delete(id: string) {
    const db = await this.db();
    return (await db.query('DELETE FROM recorder_sessions WHERE session_id = $1', [id])).rowCount === 1;
  }

  async list() {
    const db = await this.db();
    const result = await db.query<{ payload: RecordedSession }>('SELECT payload FROM recorder_sessions');
    return result.rows.map(row => row.payload);
  }

  async get(id: string) {
    const db = await this.db();
    const result = await db.query<{ payload: RecordedSession }>(
      'SELECT payload FROM recorder_sessions WHERE session_id = $1', [id]
    );
    return result.rows[0]?.payload;
  }

  async insert(session: RecordedSession) {
    const db = await this.db();
    const result = await db.query(
      'INSERT INTO recorder_sessions(session_id, payload) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [session.sessionId, session]
    );
    return result.rowCount === 1;
  }

  async close() {
    await (await this.pool)?.end();
  }
}
