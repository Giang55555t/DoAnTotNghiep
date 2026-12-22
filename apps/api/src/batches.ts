export class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const maxBytes = 2 * 1024 * 1024;

interface Upload {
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

  append(input: unknown): unknown {
    if (!input || typeof input !== 'object') throw new RequestError(400, 'Invalid batch');
    const { uploadId, index, total, chunk } = input as Record<string, unknown>;
    if (typeof uploadId !== 'string' || !/^[a-f0-9-]{36}$/i.test(uploadId) ||
        typeof total !== 'number' || !Number.isInteger(total) || total < 2 || total > 64 ||
        typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= total ||
        typeof chunk !== 'string' || !chunk || chunk.length > 65536) {
      throw new RequestError(400, 'Invalid batch');
    }
    this.expire();
    let upload = this.pending.get(uploadId);
    if (!upload) {
      if (index !== 0) throw new RequestError(410, 'Restart transfer');
      if (this.pending.size >= 8) throw new RequestError(429, 'Too many pending transfers');
      upload = { total, parts: [], bytes: 0, expires: 0 };
      this.pending.set(uploadId, upload);
    }
    if (total !== upload.total || index > upload.parts.length ||
        (index < upload.parts.length && chunk !== upload.parts[index])) {
      throw new RequestError(409, 'Conflicting batch');
    }
    if (index === upload.parts.length) {
      upload.bytes += Buffer.byteLength(chunk);
      if (upload.bytes > maxBytes) {
        this.pending.delete(uploadId);
        throw new RequestError(413, 'Session exceeds 2 MiB');
      }
      upload.parts.push(chunk);
    }
    upload.expires = Date.now() + 60000;
    if (upload.parts.length < total) return undefined;
    this.pending.delete(uploadId);
    try {
      return JSON.parse(upload.parts.join(''));
    } catch {
      throw new RequestError(400, 'Invalid session JSON');
    }
  }
}
