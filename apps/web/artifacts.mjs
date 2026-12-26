import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

export const maxSpecBytes = 256 * 1024;
const maxVersions = 50;

export class SpecError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Run history and edited specs, stored as one JSON Lines file per session. */
export class Artifacts {
  #runs; #specs; #choices; #queue = Promise.resolve();

  constructor({runs, specs, choices}) {
    this.#runs = runs;
    this.#specs = specs;
    this.#choices = choices;
  }

  #path(dir, id) {
    return join(dir, createHash('sha256').update(id).digest('hex') + '.jsonl');
  }

  async #read(dir, id) {
    const text = await readFile(this.#path(dir, id), 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    return text.split('\n').filter(Boolean).flatMap(line => {
      // A crash can cut off the last line. Keep the readable history.
      try { return [JSON.parse(line)]; } catch { return []; }
    });
  }

  async #append(dir, id, entry) {
    await mkdir(dir, {recursive: true});
    await appendFile(this.#path(dir, id), JSON.stringify(entry) + '\n', {mode: 0o600});
  }

  async runs(id) { return (await this.#read(this.#runs, id)).reverse(); }
  addRun(id, run) { return this.#append(this.#runs, id, run); }

  /** Key of the error marked as the main one, or undefined. The latest choice wins. */
  async primary(id) { return (await this.#read(this.#choices, id)).at(-1)?.key ?? undefined; }
  setPrimary(id, key, by) { return this.#append(this.#choices, id, {at:Date.now(), by, key}); }

  async specs(id) {
    return (await this.#read(this.#specs, id)).map(({version, at, by}) => ({version, at, by})).reverse();
  }

  async spec(id, version) {
    return (await this.#read(this.#specs, id)).find(spec => spec.version === version);
  }

  /** Save edited source as data. Nothing in this system executes it. */
  addSpec(id, {code, base}, by) {
    if (typeof code !== 'string' || !code.trim() || Buffer.byteLength(code) > maxSpecBytes) {
      throw new SpecError(400, 'Mã cần có nội dung và không vượt quá 256 KiB.');
    }
    const next = this.#queue.then(async () => {
      const latest = (await this.#read(this.#specs, id)).at(-1)?.version ?? 0;
      if (base !== latest) throw new SpecError(409, 'Mã đã có phiên bản mới hơn. Hãy tải lại trang trước khi lưu.');
      if (latest >= maxVersions) throw new SpecError(409, 'Phiên này đã đủ 50 bản lưu.');
      const entry = {version: latest + 1, at: Date.now(), by, code};
      await this.#append(this.#specs, id, entry);
      return {version: entry.version, at: entry.at, by};
    });
    this.#queue = next.catch(() => {});
    return next;
  }

  async remove(id) {
    await Promise.all([this.#runs, this.#specs, this.#choices].map(dir => rm(this.#path(dir, id), {force: true})));
  }
}
