import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
// @ts-expect-error The dashboard server is plain JavaScript.
import { Auth } from '../auth.mjs';
// @ts-expect-error The dashboard server is plain JavaScript.
import { Artifacts } from '../artifacts.mjs';

const password = 'Admin-Test-Pass-1';
let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'repro-web-')); });
afterEach(() => rm(dir, { recursive: true, force: true }));
const file = () => join(dir, 'users.json');

it('creates the first administrator once and keeps accounts across restarts', async () => {
  await expect(new Auth(file()).init({})).rejects.toThrow(/ADMIN_PASSWORD/);
  await expect(new Auth(file()).init({ password: 'short' })).rejects.toThrow(/12/);
  await new Auth(file()).init({ password });
  const auth = await new Auth(file()).init({ password: 'Another-Password-2' });
  await expect(auth.login({ username: 'admin', password: 'Another-Password-2' })).rejects.toMatchObject({ status: 401 });
  const token = await auth.login({ username: 'admin', password });
  expect(auth.identify(token)).toEqual({ username: 'admin', role: 'admin' });
  expect(await readFile(file(), 'utf8')).not.toContain(password);
  auth.logout(token);
  expect(auth.identify(token)).toBeUndefined();
});

it('expires sessions and ends them when the account changes', async () => {
  const expired = await new Auth(file(), { ttlMs: -1 }).init({ password });
  expect(expired.identify(await expired.login({ username: 'admin', password }))).toBeUndefined();
  const auth = await new Auth(file()).init({});
  await auth.save({ username: 'tester', password: 'Tester-Password-1', role: 'tester' });
  const token = await auth.login({ username: 'tester', password: 'Tester-Password-1' });
  await auth.save({ username: 'tester', role: 'developer' });
  expect(auth.identify(token)).toBeUndefined();
  const [first, second] = await Promise.all([1, 2].map(() => auth.login({ username: 'tester', password: 'Tester-Password-1' })));
  await auth.changePassword('tester', { current: 'Tester-Password-1', password: 'Tester-Password-2' }, first);
  expect(auth.identify(first)).toMatchObject({ role: 'developer' });
  expect(auth.identify(second)).toBeUndefined();
});

it('keeps an administrator and rejects unknown roles', async () => {
  const auth = await new Auth(file()).init({ password });
  await expect(auth.remove('admin')).rejects.toMatchObject({ status: 409 });
  await expect(auth.save({ username: 'admin', role: 'tester' })).rejects.toMatchObject({ status: 409 });
  for (const role of ['root', 'constructor', ['admin']]) {
    await expect(auth.save({ username: 'other', password, role })).rejects.toMatchObject({ status: 400 });
  }
  expect(auth.list()).toEqual([{ username: 'admin', role: 'admin' }]);
});

it('limits parallel password guesses for known and unknown accounts', async () => {
  const auth = await new Auth(file()).init({ password });
  for (const username of ['admin', 'nobody']) {
    const results = await Promise.allSettled(Array.from({ length: 12 }, () =>
      auth.login({ username, password: 'wrong' }, '10.0.0.1')));
    const codes = results.map(r => r.status === 'rejected' ? r.reason.status : 200).sort();
    expect(codes).toEqual([...Array(10).fill(401), 429, 429]);
  }
  await expect(auth.login({ username: 'admin', password }, '10.0.0.1')).rejects.toMatchObject({ status: 429 });
  expect(await auth.login({ username: 'admin', password }, '10.0.0.2')).toBeTypeOf('string');
}, 20000);

it('versions edited specs, detects stale edits and removes related files', async () => {
  const artifacts = new Artifacts({ runs: join(dir, 'runs'), specs: join(dir, 'specs'), choices: join(dir, 'choices') });
  const results = await Promise.allSettled([1, 2].map(n => artifacts.addSpec('s', { code: 'v' + n, base: 0 }, 'a')));
  expect(results.map(r => r.status)).toEqual(['fulfilled', 'rejected']);
  await artifacts.addSpec('s', { code: 'next', base: 1 }, 'b');
  expect((await artifacts.specs('s')).map((s: { version: number }) => s.version)).toEqual([2, 1]);
  expect((await artifacts.spec('s', 1)).code).toBe('v1');
  await expect(async () => artifacts.addSpec('s', { code: 'x'.repeat(300000), base: 2 }, 'a')).rejects.toMatchObject({ status: 400 });
  await artifacts.addRun('s', { at: 1 });
  await artifacts.setPrimary('s', 'first', 'a');
  await artifacts.setPrimary('s', 'second', 'a');
  expect(await artifacts.primary('s')).toBe('second');
  await artifacts.remove('s');
  expect([await artifacts.specs('s'), await artifacts.runs('s'), await artifacts.primary('s')]).toEqual([[], [], undefined]);
});
