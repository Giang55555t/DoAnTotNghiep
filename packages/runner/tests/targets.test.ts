import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type RequestListener, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { SessionIr } from '@bug-repro/shared';
// @ts-expect-error The runner is plain JavaScript.
import { parseTargets, remoteTarget, replay } from '../index.mjs';

const recordedOrigin = 'https://shop.example';
const servers: Server[] = [];

async function serve(handler: RequestListener) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test port');
  return 'http://127.0.0.1:' + address.port;
}

function app(status: number): RequestListener {
  return (req, res) => {
    if (req.url === '/api/pay') {
      res.writeHead(status);
      return res.end('{}');
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<img src="https://cdn.invalid/logo.png"><button data-testid="pay" onclick="fetch('/api/pay',{method:'POST'})">Pay</button>`);
  };
}

function session(): SessionIr {
  const url = recordedOrigin + '/pay';
  return {
    sessionId: 's', appVersion: '1', startUrl: url, requiredParams: [], warnings: [],
    steps: [
      { order: 1, type: 'navigate', status: 'ready', url, sourceEventIds: [], notes: ['start'] },
      { order: 2, type: 'click', status: 'ready', url, sourceEventIds: [], notes: [],
        locator: { strategy: 'testid', value: 'pay', confidence: 1, unique: true } }
    ],
    errorSignatures: [{ kind: 'network_error', httpStatus: 500, httpMethod: 'POST',
      urlPattern: '/api/pay', messagePattern: 'HTTP 500', relatedStepOrder: 2 }]
  };
}

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
});

describe('configured replay targets', () => {
  it('compares the configured reproduce and regression environments', async () => {
    const target = remoteTarget({ recordedOrigin, reproduce: await serve(app(500)), regression: await serve(app(200)) });
    const [broken, fixed] = await Promise.all([replay(session(), 'reproduce', target), replay(session(), 'regression', target)]);
    expect(broken.reproductionStatus).toBe('reproduced');
    expect(fixed.regressionStatus).toBe('fixed');
    // Demo Shop business rules must not leak into other applications.
    expect(fixed.evidence.checks).toEqual([]);
  }, 40000);

  it('does not call a silent button fixed and keeps scrubbed error messages', async () => {
    const silent = await serve((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<button data-testid="pay">Pay</button>');
    });
    const failing = await serve((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<input data-testid="pin"><button data-testid="pay" onclick="throw Error(\'Bad pin \' + document.querySelector(\'input\').value)">Pay</button>');
    });
    const target = remoteTarget({ recordedOrigin, reproduce: failing, regression: silent });
    const ir = session();
    const pin = { order: 2, type: 'fill', status: 'needs_input', url: ir.startUrl, sourceEventIds: [], notes: [], paramKey: 'OTP_CODE',
      locator: { strategy: 'testid', value: 'pin', confidence: 1, unique: true } } as const;
    const withPin = { ...ir, requiredParams: ['OTP_CODE'], steps: [ir.steps[0]!, pin, { ...ir.steps[1]!, order: 3 }] };
    const [quiet, broken] = await Promise.all([
      replay(ir, 'regression', target), replay(withPin, 'reproduce', target, { OTP_CODE: 'secret-pin' })]);
    expect(quiet.regressionStatus).toBe('inconclusive');
    expect(broken.reproductionStatus).toBe('different_error');
    expect(broken.evidence.errors[0].message).toContain('Bad pin [PARAM]');
    expect(JSON.stringify(broken)).not.toContain('secret-pin');
  }, 40000);

  it('starts signed in and explains a redirect to the sign-in page', async () => {
    const page = await serve((req, res) => {
      if (req.url === '/pay' && !req.headers.cookie?.includes('sid=ok')) {
        res.writeHead(302, { Location: '/login' });
        return res.end();
      }
      app(500)(req, res);
    });
    const dir = await mkdtemp(join(tmpdir(), 'repro-state-'));
    try {
      const file = join(dir, 'state.json');
      const { hostname } = new URL(page);
      await writeFile(file, JSON.stringify({ origins: [], cookies: [{ name: 'sid', value: 'ok', domain: hostname, path: '/',
        expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }] }));
      const config = { recordedOrigin, reproduce: page, regression: page };
      const signedIn = await replay(session(), 'reproduce', remoteTarget({ ...config, storageState: { reproduce: file } }));
      expect(signedIn.reproductionStatus).toBe('reproduced');
      const ir = session();
      ir.steps[1]!.locator!.value = 'missing';
      expect((await replay(ir, 'reproduce', remoteTarget(config))).summary).toContain('có thể cần đăng nhập');
      const lost = await replay(session(), 'reproduce', remoteTarget({ ...config, storageState: { reproduce: file + 'x' } }));
      expect(lost.summary).toContain('trạng thái đăng nhập');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 40000);

  it('refuses sessions from another origin and redirects that leave the allowlist', async () => {
    const outside = await serve((_req, res) => res.end('outside'));
    const redirecting = await serve((_req, res) => {
      res.writeHead(302, { Location: outside + '/' });
      res.end();
    });
    const target = remoteTarget({ recordedOrigin, reproduce: redirecting, regression: redirecting });
    const result = await replay(session(), 'regression', target);
    expect(result.regressionStatus).toBe('inconclusive');
    const foreign = await replay({ ...session(), startUrl: 'https://other.example/' }, 'reproduce', target);
    expect(foreign.reproductionStatus).toBe('inconclusive');
  }, 40000);

  it('rejects malformed configuration', () => {
    const valid = { recordedOrigin, reproduce: 'https://a.test', regression: 'https://b.test' };
    expect(parseTargets('').size).toBe(0);
    expect(parseTargets(JSON.stringify({ shop: valid })).get('shop').recordedOrigin).toBe(recordedOrigin);
    for (const bad of [{ ...valid, reproduce: 'https://a.test/path' }, { ...valid, regression: 'file:///x' },
      { ...valid, recordedOrigin: 'https://u:p@a.test' }, { ...valid, typo: 1 }, { ...valid, timeoutMs: 1 },
      { ...valid, storageState: { other: 'x' } }, { ...valid, storageState: 'x' }]) {
      expect(() => parseTargets(JSON.stringify({ shop: bad }))).toThrow(/REPLAY_TARGETS\.shop/);
    }
    expect(() => parseTargets('{')).toThrow(/valid JSON/);
  });
});
