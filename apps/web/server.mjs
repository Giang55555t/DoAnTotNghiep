import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { normalizeSession } from '@bug-repro/normalizer';
import { generateSpec } from '@bug-repro/codegen';
import { InvalidParams, replay } from '@bug-repro/runner';

async function readParams(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) throw new InvalidParams();
    chunks.push(chunk);
  }
  if (!size) return {};
  if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') throw new InvalidParams();
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new InvalidParams(); }
  if (!body || !Object.hasOwn(body, 'params') || Object.keys(body).length !== 1) throw new InvalidParams();
  return body.params;
}

export function dashboard({ api, shop, dataDir }) {
  let running = false;
  return createServer(async (req, res) => {
    const json = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    };
    try {
      if (req.headers.host !== '127.0.0.1:' + req.socket.localPort) return json(403, {});
      const path = req.url.split('?')[0];
      if (req.method === 'GET' && ['/', '/main.js', '/style.css'].includes(path)) {
        const asset = path === '/' ? 'index.html' : path === '/main.js' ? 'dist/main.js' : 'style.css';
        const content = await readFile(new URL('./' + asset, import.meta.url));
        res.writeHead(200, {'Content-Type': ({'/':'text/html','/main.js':'text/javascript','/style.css':'text/css'})[path] + '; charset=utf-8',
          'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'"});
        return res.end(content);
      }
      if (req.method === 'GET' && path === '/sessions') {
        const response = await fetch(api + '/api/sessions');
        if (!response.ok) return json(502, {});
        return json(200, {shop, sessions: (await response.json()).map(s => ({
          id:s.sessionId, started:s.startedAt, count:s.events.length, errors:s.errors.length, url:s.startUrl
        }))});
      }
      const match = /^\/sessions\/([\w-][\w.-]{0,127})(?:\/(reproduce|regression))?$/.exec(path);
      if (!match) return json(404, {});
      const [, id, mode] = match;
      const response = await fetch(api + '/api/sessions/' + id);
      if (!response.ok) return json(response.status, {});
      const session = await response.json();
      const ir = normalizeSession(session);
      const history = join(dataDir, createHash('sha256').update(id).digest('hex') + '.jsonl');
      if (!mode && req.method === 'GET') {
        const lines = await readFile(history,'utf8').catch(err => {
          if (err.code !== 'ENOENT') throw err;
          return '';
        });
        let code;
        try { code = generateSpec(ir, {allowedOrigins:[shop]}); } catch { code = null; }
        return json(200, {ir, code, runs:lines.split('\n').filter(Boolean).map(line => JSON.parse(line)).reverse()});
      }
      if (!mode || req.method !== 'POST' || req.headers.origin !== 'http://' + req.headers.host ||
          req.headers['x-replay'] !== '1') return json(403, {});
      const params = await readParams(req);
      if (running) return json(409, {});
      running = true;
      try {
        const at = Date.now();
        const started = performance.now();
        const result = await replay(ir, mode, shop, params);
        const run = {at, mode, ...result, durationMs: Math.round(performance.now() - started)};
        await mkdir(dataDir, {recursive:true});
        await appendFile(history, JSON.stringify(run) + '\n');
        return json(200, run);
      } finally { running = false; }
    } catch (err) {
      if (err instanceof InvalidParams) return json(400, {});
      console.error('Dashboard:', err.name);
      return json(500, {});
    }
  });
}
