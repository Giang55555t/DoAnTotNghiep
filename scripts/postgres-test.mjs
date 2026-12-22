import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);

async function runTests(url) {
  const args = process.argv.includes('--verify')
    ? ['run', 'verify']
    : ['test', '--', 'apps/api/tests/postgres.test.ts'];
  const npm = process.env.npm_execpath || join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const test = spawn(process.execPath, [npm, ...args], {
    stdio: 'inherit', windowsHide: true,
    env: { ...process.env, API_TEST_DATABASE_URL: url }
  });
  const [code] = await once(test, 'exit');
  process.exitCode = code ?? 1;
}

async function freePort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  socket.close();
  await once(socket, 'close');
  return port;
}

async function withLocalDatabase() {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw Error('Set API_TEST_DATABASE_URL to a dedicated test database outside Windows x64.');
  }
  let { initdb, pg_ctl } = await import('@embedded-postgres/windows-x64');
  const root = await mkdtemp(join(tmpdir(), 'repro-pg-'));
  const data = join(root, 'cluster');
  const log = join(root, 'postgres.log');
  const file = join(root, 'password');
  const password = randomBytes(32).toString('hex');
  const options = { cwd: root, windowsHide: true, timeout: 60000 };
  try {
    // Windows PostgreSQL binaries use the system code page for the executable path.
    if (/[^\x00-\x7F]/.test(initdb)) {
      const native = join(root, 'native');
      await cp(dirname(dirname(initdb)), native, { recursive: true });
      initdb = join(native, 'bin', 'initdb.exe');
      pg_ctl = join(native, 'bin', 'pg_ctl.exe');
    }
    await writeFile(file, password + '\n', {mode: 0o600});
    await execute(initdb, ['-D', data, '--no-sync', '--locale=C', '--encoding=UTF8',
      '-U', 'recorder_test', '-A', 'scram-sha-256', '--pwfile', file], options);
    await rm(file);
    const port = await freePort();
    try {
      // Do not inherit pipes into the server process, otherwise pg_ctl never closes them on Windows.
      const control = spawn(pg_ctl, ['-D', data, '-l', log, '-o', '-h 127.0.0.1 -p ' + port,
        '-w', '-t', '30', 'start'], { ...options, stdio: 'ignore' });
      const [code] = await once(control, 'exit');
      if (code !== 0) throw Error('PostgreSQL failed to start');
    } catch (error) {
      console.error(await readFile(log, 'utf8').catch(() => ''));
      throw error;
    }
    console.log('Temporary PostgreSQL ready at 127.0.0.1:' + port);
    await runTests('postgres://recorder_test:' + password + '@127.0.0.1:' + port + '/postgres');
  } finally {
    const pid = await readFile(join(data, 'postmaster.pid'), 'utf8').catch(err => {
      if (err.code !== 'ENOENT') throw err;
    });
    if (pid) await execute(pg_ctl, ['-D', data, '-m', 'fast', '-w', 'stop'], options);
    await rm(root, {recursive: true, force: true, maxRetries: 5});
  }
}

if (process.env.API_TEST_DATABASE_URL) await runTests(process.env.API_TEST_DATABASE_URL);
else await withLocalDatabase();
