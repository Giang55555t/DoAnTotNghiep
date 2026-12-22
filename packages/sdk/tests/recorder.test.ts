import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { validateRecordedSession, findSensitiveLeaksInSession } from '@bug-repro/shared';
import { resumeRecording, startRecording } from '../src/index.js';

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  const data = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key)
  });
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { fetch: fetchStub.mockReset() }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { baseURI: 'https://demo.test/' }));
  vi.stubGlobal('location', { href: 'https://demo.test/?token=secret#token=secret' });
  vi.stubGlobal('history', { pushState() {}, replaceState() {} });
  vi.stubGlobal('XMLHttpRequest', class extends EventTarget {
    status = 502;
    open() {}
    send() { this.dispatchEvent(new Event('loadend')); }
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('correlates errors with the action at request time and restores browser APIs', async () => {
  fetchStub.mockResolvedValueOnce(new Response('', { status: 500 }));
  const original = history.pushState;
  const recorder = startRecording();
  const response = window.fetch('/checkout?token=secret', { method: 'post' });
  window.dispatchEvent(new Event('popstate'));
  await response;
  const xhr = new XMLHttpRequest();
  xhr.open('GET', '/lookup');
  xhr.send();
  window.dispatchEvent(Object.assign(new Event('error'), { message: 'Bearer secret' }));
  window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('Rejected') }));
  recorder.reportBusinessError('Wrong discount');

  const session = await recorder.stop();
  window.dispatchEvent(new Event('popstate'));
  expect(window.fetch).toBe(fetchStub);
  expect(history.pushState).toBe(original);
  expect(session.events).toHaveLength(2);
  expect(session.errors.map(e => e.kind)).toEqual([
    'network_error', 'network_error', 'js_error', 'unhandled_rejection', 'business_error'
  ]);
  expect(session.errors[0]).toMatchObject({ relatedEventId: session.events[0]?.eventId, httpStatus: 500 });
  expect(session.errors[1]).toMatchObject({ relatedEventId: session.events[1]?.eventId, httpStatus: 502 });
  expect(JSON.stringify(session)).not.toContain('secret');
  expect(validateRecordedSession(session).ok).toBe(true);
  expect(findSensitiveLeaksInSession(session)).toEqual([]);
});

it('shares concurrent stops and retries the identical batch after temporary failures', async () => {
  fetchStub.mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(new Response('', { status: 201 }));
  const recorder = startRecording({ endpoint: '/api/sessions' });
  const result = recorder.stop();
  expect(recorder.stop()).toBe(result);
  await vi.advanceTimersByTimeAsync(750);
  const body = JSON.stringify(await result);
  expect(fetchStub.mock.calls.map(([, init]) => init?.body)).toEqual([body, body, body]);
});

it('surfaces conflicts immediately', async () => {
  fetchStub.mockResolvedValueOnce(new Response('', { status: 409 }));
  await expect(startRecording({ endpoint: '/api/sessions' }).stop()).rejects.toThrow('409');
  expect(fetchStub).toHaveBeenCalledTimes(1);
});

const recovery = { recoveryKey: 'test:session' };

it('restores sanitized actions and errors in sequence in the same tab', async () => {
  const recorder = startRecording(recovery);
  recorder.reportBusinessError('Bearer secret');
  const saved = sessionStorage.getItem(recovery.recoveryKey)!;
  expect(saved).not.toContain('secret');
  await recorder.stop();
  sessionStorage.setItem(recovery.recoveryKey, saved);
  expect(resumeRecording({ ...recovery, projectId: 'other' })).toBeUndefined();
  expect(() => startRecording(recovery)).toThrow('Resume');
  const resumed = resumeRecording(recovery)!;
  expect(resumed.stopped).toBe(false);
  const result = await resumed.stop();
  expect(result.sessionId).toBe(JSON.parse(saved).sessionId);
  expect(result.events.map(e => e.seq)).toEqual([1, 3]);
  expect(result.events[1]?.note).toBe('resume');
  expect(result.errors[0]?.seq).toBe(2);
  expect(sessionStorage.getItem(recovery.recoveryKey)).toBeNull();
});

it('retries a stopped session after reload without changing the body or recording new actions', async () => {
  const opts = { ...recovery, endpoint: '/api/sessions' };
  fetchStub.mockResolvedValueOnce(new Response('', { status: 400 }))
    .mockResolvedValueOnce(new Response('', { status: 200 }));
  await expect(startRecording(opts).stop()).rejects.toThrow('400');
  const frozen = sessionStorage.getItem(opts.recoveryKey);
  expect(frozen).toBe(fetchStub.mock.calls[0]?.[1]?.body);
  const resumed = resumeRecording(opts)!;
  expect(resumed.stopped).toBe(true);
  resumed.reportBusinessError('not recorded');
  window.dispatchEvent(new Event('popstate'));
  await resumed.stop();
  expect(fetchStub.mock.calls[1]?.[1]?.body).toBe(frozen);
  expect(sessionStorage.getItem(opts.recoveryKey)).toBeNull();
});

it('keeps working in memory if storage is full and avoids restoring stale data', async () => {
  const onRecoveryError = vi.fn();
  const recorder = startRecording({ ...recovery, onRecoveryError });
  sessionStorage.setItem = () => { throw Error('quota'); };
  recorder.reportBusinessError('warning');
  expect(onRecoveryError).toHaveBeenCalled();
  expect(sessionStorage.getItem(recovery.recoveryKey)).toBeNull();
  expect((await recorder.stop()).errors[0]?.message).toBe('warning');
});

it('ignores corrupt checkpoints and avoids persistence when not opted in', async () => {
  sessionStorage.setItem(recovery.recoveryKey, 'broken');
  expect(resumeRecording(recovery)).toBeUndefined();
  await startRecording().stop();
  expect(sessionStorage.getItem(recovery.recoveryKey)).toBe('broken');
});
