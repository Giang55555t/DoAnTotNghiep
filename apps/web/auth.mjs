import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const cost = {N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024};
const window = 15 * 60 * 1000;

/** What each role may do. The server checks these on every request. */
export const permissions = {
  developer: ['read', 'edit', 'reproduce'],
  tester: ['read', 'edit', 'reproduce', 'regression'],
  admin: ['read', 'edit', 'reproduce', 'regression', 'admin']
};

export class AuthError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const digest = token => createHash('sha256').update(token).digest('hex');

async function hashPassword(password, salt = randomBytes(16)) {
  return {salt: salt.toString('hex'), hash: (await scrypt(password.normalize('NFC'), salt, 32, cost)).toString('hex')};
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    throw new AuthError(400, 'Mật khẩu cần từ 12 đến 256 ký tự.');
  }
}

export class Auth {
  #file; #ttl; #users = new Map(); #sessions = new Map(); #attempts = new Map(); #queue = Promise.resolve(); #decoy;

  constructor(file, {ttlMs = 8 * 60 * 60 * 1000} = {}) {
    this.#file = file;
    this.#ttl = ttlMs;
  }

  /** Load accounts. The bootstrap password is used only while there are no accounts. */
  async init({username = 'admin', password} = {}) {
    this.#decoy = await hashPassword(randomBytes(16).toString('hex'));
    const raw = await readFile(this.#file, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (raw) for (const user of JSON.parse(raw)) this.#users.set(user.username, user);
    if (!this.#users.size) {
      if (!password) throw Error('ADMIN_PASSWORD is required to create the first administrator');
      await this.save({username, password, role: 'admin'});
    }
    return this;
  }

  // Writes are serialized and replace the file atomically.
  #change(update) {
    const next = this.#queue.then(async () => {
      const users = new Map(this.#users);
      update(users);
      if (![...users.values()].some(user => user.role === 'admin')) {
        throw new AuthError(409, 'Cần giữ lại ít nhất một quản trị viên.');
      }
      await mkdir(dirname(this.#file), {recursive: true});
      const temporary = this.#file + '.' + randomBytes(6).toString('hex') + '.tmp';
      await writeFile(temporary, JSON.stringify([...users.values()], null, 2), {mode: 0o600});
      await rename(temporary, this.#file);
      this.#users = users;
    });
    this.#queue = next.catch(() => {});
    return next;
  }

  #revoke(username, except) {
    for (const [key, session] of this.#sessions) {
      if (session.username === username && key !== except) this.#sessions.delete(key);
    }
  }

  list() {
    return [...this.#users.values()].map(({username, role}) => ({username, role}));
  }

  /** Create an account, or change its role and optionally its password. */
  async save({username, password, role}) {
    if (typeof username !== 'string' || !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
      throw new AuthError(400, 'Tên đăng nhập gồm 3–32 ký tự a-z, 0-9, dấu chấm, gạch ngang hoặc gạch dưới.');
    }
    if (typeof role !== 'string' || !Object.hasOwn(permissions, role)) throw new AuthError(400, 'Vai trò không hợp lệ.');
    if (password !== undefined || !this.#users.has(username)) checkPassword(password);
    const secret = password === undefined ? undefined : await hashPassword(password);
    await this.#change(users => {
      const current = users.get(username);
      if (!current && !secret) throw new AuthError(404, 'Không tìm thấy tài khoản.');
      users.set(username, {...current, ...secret, username, role});
    });
    this.#revoke(username);
  }

  async remove(username) {
    await this.#change(users => {
      if (!users.delete(username)) throw new AuthError(404, 'Không tìm thấy tài khoản.');
    });
    this.#revoke(username);
  }

  // Count before hashing, so parallel guesses cannot slip past the limit.
  #attempt(key, limit) {
    const now = Date.now();
    if (this.#attempts.size > 10000) {
      for (const [name, entry] of this.#attempts) if (entry.until <= now) this.#attempts.delete(name);
    }
    let entry = this.#attempts.get(key);
    if (!entry || entry.until <= now) this.#attempts.set(key, entry = {count: 0, until: now + window});
    if (entry.count >= limit) throw new AuthError(429, 'Đăng nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.');
    entry.count++;
    return entry;
  }

  async #verify(username, password, address) {
    const attempts = [this.#attempt('ip ' + address, 50), this.#attempt('user ' + username + ' ' + address, 10)];
    const user = this.#users.get(username);
    const {salt, hash} = user ?? this.#decoy;
    const actual = await hashPassword(password, Buffer.from(salt, 'hex'));
    if (!timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(actual.hash, 'hex')) || !user) {
      throw new AuthError(401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
    }
    for (const entry of attempts) entry.count--;
    return user;
  }

  async login({username, password} = {}, address = '') {
    if (typeof username !== 'string' || typeof password !== 'string' || username.length > 64 || password.length > 256) {
      throw new AuthError(400, 'Hãy nhập tên đăng nhập và mật khẩu.');
    }
    await this.#verify(username, password, address);
    const now = Date.now();
    for (const [key, session] of this.#sessions) if (session.expires <= now) this.#sessions.delete(key);
    const token = randomBytes(32).toString('base64url');
    this.#sessions.set(digest(token), {username, expires: now + this.#ttl});
    return token;
  }

  identify(token) {
    const session = token && this.#sessions.get(digest(token));
    if (!session || session.expires <= Date.now()) return undefined;
    const user = this.#users.get(session.username);
    return user && {username: user.username, role: user.role};
  }

  logout(token) {
    if (token) this.#sessions.delete(digest(token));
  }

  async changePassword(username, {current, password} = {}, token, address = '') {
    if (typeof current !== 'string' || current.length > 256) throw new AuthError(400, 'Hãy nhập mật khẩu hiện tại.');
    checkPassword(password);
    // A wrong current password is a form error. Status 401 would look like an expired session.
    await this.#verify(username, current, address).catch(error => {
      throw error.status === 401 ? new AuthError(400, 'Mật khẩu hiện tại không đúng.') : error;
    });
    const secret = await hashPassword(password);
    await this.#change(users => {
      const user = users.get(username);
      if (!user) throw new AuthError(404, 'Không tìm thấy tài khoản.');
      users.set(username, {...user, ...secret});
    });
    this.#revoke(username, digest(token));
  }
}
