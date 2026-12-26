import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { normalizeSession } from '@bug-repro/normalizer';
import { signatureKey } from '@bug-repro/shared';
import { generateSpec } from '@bug-repro/codegen';
import { demoTarget, InvalidParams, replay } from '@bug-repro/runner';
import { AuthError, permissions } from './auth.mjs';
import { maxSpecBytes, SpecError } from './artifacts.mjs';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function readJson(req, max = 65536) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw new HttpError(413, 'Dữ liệu gửi lên quá lớn.');
    chunks.push(chunk);
  }
  if (!size) return {};
  if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') throw new HttpError(415, 'Cần dữ liệu JSON.');
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400, 'JSON không hợp lệ.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'JSON không hợp lệ.');
  return body;
}

function cookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, value] = part.trim().split('=');
    if (key === name) return value;
  }
}

const assets = {
  '/': ['index.html', 'text/html'],
  '/main.js': ['dist/main.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css']
};

/**
 * api: internal API address. shop: public Demo Shop address, or undefined when disabled.
 * auth: undefined means a single local user with every permission.
 */
export function dashboard({api, shop, artifacts, auth, apiToken, publicUrl, targets = new Map(), trustProxy = false, log}) {
  const demo = shop ? demoTarget(shop) : undefined;
  const site = publicUrl && new URL(publicUrl);
  const secure = site?.protocol === 'https:';
  // The __Host- prefix stops other subdomains from planting a session cookie.
  const cookieName = secure ? '__Host-repro_session' : 'repro_session';
  const setCookie = (value, age) => cookieName + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + (secure ? '; Secure' : '');
  let running = false;

  async function callApi(path, method = 'GET') {
    const response = await fetch(api + path, {
      method, headers: apiToken ? {Authorization: 'Bearer ' + apiToken} : {}, signal: AbortSignal.timeout(15000)
    });
    if (response.status === 404) throw new HttpError(404, 'Không tìm thấy phiên.');
    if (!response.ok) throw new HttpError(502, 'Kho phiên tạm thời không phản hồi.');
    return response.json();
  }

  return createServer(async (req, res) => {
    const started = performance.now();
    const [path = '/', search] = (req.url ?? '/').split('?', 2);
    let user;
    res.once('finish', () => log?.({
      event: 'request', service: 'web', method: req.method, path, status: res.statusCode,
      ms: Math.round(performance.now() - started), ...(user && {user: user.username})
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const json = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method === 'GET' && path === '/healthz') return json(200, {ok:true});
      const host = site?.host ?? '127.0.0.1:' + req.socket.localPort;
      const origin = site?.origin ?? 'http://' + host;
      if (req.headers.host !== host) throw new HttpError(403, 'Địa chỉ truy cập không hợp lệ.');
      if (req.method === 'GET' && Object.hasOwn(assets, path)) {
        const [file, type] = assets[path];
        const content = await readFile(new URL('./' + file, import.meta.url));
        res.writeHead(200, {'Content-Type': type + '; charset=utf-8',
          'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
        return res.end(content);
      }
      // Browsers always send Origin on these methods, so this also blocks cross-site forms.
      if (req.method !== 'GET' && req.headers.origin !== origin) throw new HttpError(403, 'Nguồn yêu cầu không hợp lệ.');

      const address = (trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()) ||
        req.socket.remoteAddress;
      const token = cookie(req, cookieName);
      user = auth ? auth.identify(token) : {username:'local', role:'admin'};
      const route = req.method + ' ' + path;
      if (route === 'GET /auth/me') {
        return json(200, {enabled:!!auth, user:user && {...user, can:permissions[user.role]}});
      }
      if (auth && route === 'POST /auth/login') {
        const body = await readJson(req);
        const created = await auth.login(body, address);
        user = auth.identify(created);
        res.setHeader('Set-Cookie', setCookie(created, 8 * 60 * 60));
        return json(200, {user:{...user, can:permissions[user.role]}});
      }
      if (!user) throw new HttpError(401, 'Hãy đăng nhập để tiếp tục.');
      const need = permission => {
        if (!permissions[user.role].includes(permission)) throw new HttpError(403, 'Vai trò của bạn không có quyền này.');
      };

      if (auth) {
        if (route === 'POST /auth/logout') {
          auth.logout(token);
          res.setHeader('Set-Cookie', setCookie('', 0));
          return json(200, {});
        }
        if (route === 'POST /auth/password') {
          await auth.changePassword(user.username, await readJson(req), token, address);
          return json(200, {});
        }
        if (path === '/users') {
          need('admin');
          if (req.method === 'GET') return json(200, auth.list());
          if (req.method === 'POST') {
            const {username, password, role} = await readJson(req);
            await auth.save({username, password, role});
            log?.({event:'user_saved', by:user.username, username, role});
            return json(200, auth.list());
          }
        }
        const account = /^\/users\/([a-z0-9._-]{3,32})$/.exec(path)?.[1];
        if (account && req.method === 'DELETE') {
          need('admin');
          await auth.remove(account);
          log?.({event:'user_removed', by:user.username, username:account});
          return json(200, auth.list());
        }
      }

      need('read');
      if (route === 'GET /sessions') {
        const input = new URLSearchParams(search);
        const query = new URLSearchParams({view:'summary', limit:'50'});
        for (const key of ['offset', 'q']) if (input.get(key)) query.set(key, input.get(key));
        const {total, items} = await callApi('/api/sessions?' + query);
        return json(200, {shop, total, sessions:items.map(s => ({
          id:s.sessionId, started:s.startedAt, count:s.events, errors:s.errors, url:s.startUrl
        }))});
      }
      const match = /^\/sessions\/([\w-][\w.-]{0,127})(?:\/(reproduce|regression|specs|primary)(?:\/(\d{1,3}))?)?$/.exec(path);
      if (!match) throw new HttpError(404, 'Không tìm thấy nội dung.');
      const [, id, action, version] = match;
      if (!action && req.method === 'DELETE') {
        need('admin');
        await callApi('/api/sessions/' + id, 'DELETE');
        log?.({event:'session_deleted', by:user.username, session:id});
        return json(200, {});
      }
      if (action === 'specs' && version && req.method === 'GET') {
        const spec = await artifacts.spec(id, Number(version));
        if (!spec) throw new HttpError(404, 'Không tìm thấy bản lưu.');
        return json(200, spec);
      }
      const session = await callApi('/api/sessions/' + id);
      if (action === 'specs' && !version && req.method === 'POST') {
        need('edit');
        // JSON escaping can expand source text up to six times.
        return json(201, await artifacts.addSpec(id, await readJson(req, maxSpecBytes * 6 + 1024), user.username));
      }
      const target = targets.get(session.projectId) ?? demo;
      const ir = normalizeSession(session);
      const saved = await artifacts.primary(id);
      const primary = ir.errorSignatures.find(signature => signatureKey(signature) === saved);
      if (action === 'primary' && !version && req.method === 'POST') {
        need('edit');
        const {index} = await readJson(req);
        if (index !== null && !(Number.isInteger(index) && ir.errorSignatures[index])) throw new HttpError(400, 'Lỗi được chọn không tồn tại.');
        await artifacts.setPrimary(id, index === null ? null : signatureKey(ir.errorSignatures[index]), user.username);
        return json(200, {});
      }
      if (!action && req.method === 'GET') {
        let code = null;
        try { if (target) code = generateSpec(primary ? {...ir, errorSignatures:[primary]} : ir, {
          allowedOrigins:[target.recordedOrigin], ...(target.exportOrigin && {baseUrl:target.exportOrigin}), signedIn:target.signedIn
        }); } catch {}
        return json(200, {ir, code, primary:primary ? ir.errorSignatures.indexOf(primary) : null, specs:await artifacts.specs(id), runs:await artifacts.runs(id)});
      }
      if (!['reproduce', 'regression'].includes(action) || version || req.method !== 'POST') {
        throw new HttpError(405, 'Thao tác không được hỗ trợ.');
      }
      need(action);
      if (req.headers['x-replay'] !== '1') throw new HttpError(403, 'Yêu cầu chạy không hợp lệ.');
      const body = await readJson(req);
      if (Object.keys(body).some(key => key !== 'params')) throw new InvalidParams();
      if (!target) throw new HttpError(422, 'Dự án của phiên này chưa có môi trường chạy lại.');
      if (running) throw new HttpError(409, 'Đã có phiên đang chạy.');
      running = true;
      try {
        const at = Date.now();
        const clock = performance.now();
        const result = await replay(ir, action, target, body.params ?? {}, {primary});
        const run = {at, mode:action, by:user.username, ...result, durationMs: Math.round(performance.now() - clock)};
        // The session may have been deleted while the browser was running.
        await callApi('/api/sessions/' + id);
        await artifacts.addRun(id, run);
        return json(200, run);
      } finally { running = false; }
    } catch (err) {
      if (err instanceof InvalidParams) return json(400, {error:'Dữ liệu thử không hợp lệ. Hãy kiểm tra các tham số.'});
      if (err instanceof HttpError || err instanceof AuthError || err instanceof SpecError) {
        if (err.status === 413) res.setHeader('Connection', 'close');
        return json(err.status, {error:err.message});
      }
      console.error('Dashboard:', err.name, err.code ?? '');
      return json(500, {error:'Máy chủ gặp lỗi. Hãy thử lại.'});
    }
  });
}
