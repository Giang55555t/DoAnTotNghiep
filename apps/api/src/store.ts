import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RecordedSession } from '@bug-repro/shared';
import type { Pool } from 'pg';

export interface SessionStore {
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
      await pool.query(`CREATE TABLE IF NOT EXISTS recorder_sessions (
        session_id TEXT PRIMARY KEY, payload JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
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
