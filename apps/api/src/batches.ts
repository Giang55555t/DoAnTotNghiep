export class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const maxBytes = 2 * 1024 * 1024;

const maxPerClient = 8;
const maxPending = 64;
const maxPendingBytes = 64 * 1024 * 1024;

interface Upload {
  client: string;
  total: number;
  parts: string[];
  bytes: number;
  expires: number;
}

// Hold only incomplete transfers in memory. Completed data goes through the
// same validation, masking and atomic insert as a single POST.
export class Batches {
  private readonly pending = new Map<string, Upload>();

  expire(now = Date.now()) {
    for (const [id, upload] of this.pending) {
      if (upload.expires <= now) this.pending.delete(id);
    }
  }

  append(input: unknown, client = ''): unknown {
    if (!input || typeof input !== 'object') throw new RequestError(400, 'Invalid batch');
    const { uploadId, index, total, chunk } = input as Record<string, unknown>;
    if (typeof uploadId !== 'string' || !/^[a-f0-9-]{36}$/i.test(uploadId) ||
        typeof total !== 'number' || !Number.isInteger(total) || total < 2 || total > 64 ||
        typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= total ||
        typeof chunk !== 'string' || !chunk || chunk.length > 65536) {
      throw new RequestError(400, 'Invalid batch');
    }
    this.expire();
    const key = client + ' ' + uploadId;
    let upload = this.pending.get(key);
    if (!upload) {
      if (index !== 0) throw new RequestError(410, 'Restart transfer');
      // One visitor must not be able to use up the space of all others.
      const own = [...this.pending.values()].filter(item => item.client === client).length;
      if (own >= maxPerClient || this.pending.size >= maxPending) throw new RequestError(429, 'Too many pending transfers');
      upload = { client, total, parts: [], bytes: 0, expires: 0 };
      this.pending.set(key, upload);
    }
    if (total !== upload.total || index > upload.parts.length ||
        (index < upload.parts.length && chunk !== upload.parts[index])) {
      throw new RequestError(409, 'Conflicting batch');
    }
    if (index === upload.parts.length) {
      upload.bytes += Buffer.byteLength(chunk);
      const total = [...this.pending.values()].reduce((sum, item) => sum + item.bytes, 0);
      if (upload.bytes > maxBytes || total > maxPendingBytes) {
        this.pending.delete(key);
        throw upload.bytes > maxBytes ? new RequestError(413, 'Session exceeds 2 MiB')
          : new RequestError(429, 'Too many pending transfers');
      }
      upload.parts.push(chunk);
    }
    upload.expires = Date.now() + 60000;
    if (upload.parts.length < total) return undefined;
    this.pending.delete(key);
    try {
      return JSON.parse(upload.parts.join(''));
    } catch {
      throw new RequestError(400, 'Invalid session JSON');
    }
  }
}
