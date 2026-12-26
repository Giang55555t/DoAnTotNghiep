import type { ObservedError } from '@bug-repro/shared';

export function observeNetwork(signal: AbortSignal, latest: () => string | undefined,
  report: (error: ObservedError, eventId: string | undefined) => void) {
  function request(method: string, rawUrl: string) {
    const eventId = latest();
    const url = new URL(rawUrl, document.baseURI).href;
    return (status: number) => {
      if (signal.aborted || (status > 0 && status < 400)) return;
      report({
        kind: 'network_error', url, httpMethod: method.toUpperCase(),
        message: status ? 'HTTP ' + status : 'Network error',
        ...(status ? { httpStatus: status } : {})
      }, eventId);
    };
  }

  const fetchOriginal = window.fetch;
  const wrappedFetch: typeof fetch = async (input, init) => {
    const req = input instanceof Request ? input : undefined;
    const done = request(init?.method ?? req?.method ?? 'GET', req?.url ?? String(input));
    try {
      const response = await fetchOriginal.call(window, input, init);
      if (response.type !== 'opaque' && response.type !== 'opaqueredirect') done(response.status);
      return response;
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) done(0);
      throw error;
    }
  };
  window.fetch = wrappedFetch;

  const xhr = XMLHttpRequest.prototype;
  const open = xhr.open;
  const send = xhr.send;
  const requests = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
  const wrappedOpen: typeof open = function (this: XMLHttpRequest, method: string, url: string | URL) {
    Reflect.apply(open, this, arguments);
    requests.set(this, { method, url: String(url) });
  };
  const wrappedSend: typeof send = function (this: XMLHttpRequest, body) {
    const meta = requests.get(this);
    if (meta) {
      const done = request(meta.method, meta.url);
      let cancelled = false;
      this.addEventListener('abort', () => { cancelled = true; }, { once: true, signal });
      this.addEventListener('loadend', () => { if (!cancelled) done(this.status); }, { once: true, signal });
    }
    send.call(this, body);
  };
  xhr.open = wrappedOpen;
  xhr.send = wrappedSend;
  signal.addEventListener('abort', () => {
    if (window.fetch === wrappedFetch) window.fetch = fetchOriginal;
    if (xhr.open === wrappedOpen) xhr.open = open;
    if (xhr.send === wrappedSend) xhr.send = send;
  }, { once: true });
}

export async function upload(endpoint: string, body: string, ingestKey?: string) {
  if (body.length <= 65536 || !endpoint.endsWith('/api/sessions')) {
    await post(endpoint, body, ingestKey);
    return;
  }

  // Keep surrogate pairs together so the API measures the original UTF-8 size.
  const chunks: string[] = [];
  for (let offset = 0; offset < body.length;) {
    let end = Math.min(offset + 65536, body.length);
    if (end < body.length && /[\uD800-\uDBFF]/.test(body.charAt(end - 1))) end--;
    chunks.push(body.slice(offset, end));
    offset = end;
  }
  for (let transfer = 0; transfer < 2; transfer++) {
    const uploadId = crypto.randomUUID();
    let restart = false;
    for (const [index, chunk] of chunks.entries()) {
      const status = await post(endpoint + '/batches', JSON.stringify({
        uploadId, index, total: chunks.length, chunk
      }), ingestKey, true);
      if (status === 410) { restart = true; break; }
      if (index === chunks.length - 1 ? status !== 200 && status !== 201 : status !== 202) {
        throw new Error('Unexpected batch acknowledgement');
      }
    }
    if (!restart) return;
  }
  throw new Error('Recorder transfer expired');
}

async function post(endpoint: string, body: string, ingestKey?: string, batch = false) {
  for (let attempt = 0; ; attempt++) {
    let response: Response | undefined;
    try {
      response = await window.fetch(endpoint, {
        method: 'POST', body,
        headers: { 'Content-Type': 'application/json', ...(ingestKey ? { 'X-Ingest-Key': ingestKey } : {}) },
        signal: AbortSignal.timeout(10000)
      });
    } catch (error) {
      if (attempt >= 2) throw error;
    }
    if (response?.ok || (batch && response?.status === 410)) return response.status;
    if (response && (attempt >= 2 || (response.status < 500 && ![408, 429].includes(response.status)))) {
      throw new Error('Recorder upload failed: HTTP ' + response.status);
    }
    await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
  }
}
