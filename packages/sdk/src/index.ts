import {
  sanitizeActionEvent, sanitizeErrorEvent, sanitizeUrl, REDACTED,
  validateRecordedSession, findSensitiveLeaksInSession,
  type ObservedError, type RecordedSession
} from '@bug-repro/shared';
import { observeActions, type Action, type ActionOptions } from './actions.js';
import { observeNetwork, upload } from './network.js';

export interface RecorderOptions extends ActionOptions {
  projectId?: string;
  appVersion?: string;
  endpoint?: string;
  /** Sent as X-Ingest-Key. It is visible to visitors and must only allow uploads. */
  ingestKey?: string;
  /** Opt in to tab-scoped recovery. Use a separate key per project and endpoint. */
  recoveryKey?: string;
  onRecoveryError?: () => void;
}

function safeUrl(rawUrl: string) {
  const url = new URL(sanitizeUrl(rawUrl));
  // Avoid persisting OAuth fragments and remove redacted query keys entirely.
  url.hash = '';
  for (const [key, value] of [...url.searchParams]) {
    if (value.includes(REDACTED)) url.searchParams.delete(key);
  }
  return url.href;
}

let active = false;

function checkpoint(options: RecorderOptions) {
  if (!options.recoveryKey) return;
  try {
    const raw = sessionStorage.getItem(options.recoveryKey);
    if (!raw) return;
    const parsed = validateRecordedSession(JSON.parse(raw));
    if (!parsed.ok || findSensitiveLeaksInSession(parsed.value).length) throw Error('Invalid checkpoint');
    const session = parsed.value;
    if (session.projectId !== (options.projectId ?? 'demo-shop') ||
        session.appVersion !== (options.appVersion ?? '0.1.0') ||
        new URL(session.startUrl).origin !== new URL(location.href).origin) return;
    return session;
  } catch {
    options.onRecoveryError?.();
    return;
  }
}

export function resumeRecording(options: RecorderOptions) {
  const previous = checkpoint(options);
  return previous ? createRecorder(options, previous) : undefined;
}

export function startRecording(options: RecorderOptions = {}) {
  if (checkpoint(options)) throw Error('Resume the existing recording before starting a new one');
  return createRecorder(options);
}

function createRecorder(options: RecorderOptions, previous?: RecordedSession) {
  const { endpoint, projectId = 'demo-shop', appVersion = '0.1.0', recoveryKey, ingestKey } = options;
  if (active) throw new Error('Recording already in progress');
  // An invalid selector must fail here instead of losing values later.
  if (options.recordValues) document.querySelector(options.recordValues);
  const controller = new AbortController();
  const signal = controller.signal;
  const sessionId = previous?.sessionId ?? crypto.randomUUID();
  const session: RecordedSession = previous ?? {
    sessionId, projectId, appVersion, startUrl: safeUrl(location.href),
    startedAt: Date.now(), viewport: { width: innerWidth, height: innerHeight },
    events: [], errors: []
  };
  function clearCheckpoint() {
    if (!recoveryKey) return;
    try {
      const raw = sessionStorage.getItem(recoveryKey);
      if (raw && JSON.parse(raw).sessionId === sessionId) sessionStorage.removeItem(recoveryKey);
    } catch { options.onRecoveryError?.(); }
  }
  function persist() {
    if (!recoveryKey) return;
    try {
      sessionStorage.setItem(recoveryKey, JSON.stringify(session));
    } catch {
      // Never offer an older partial recording as if it were complete.
      clearCheckpoint();
      options.onRecoveryError?.();
    }
  }
  let seq = Math.max(session.events.at(-1)?.seq ?? 0, session.errors.at(-1)?.seq ?? 0);
  const latest = () => session.events.at(-1)?.eventId;
  let flush = () => {};
  function record(action: Action) {
    const last = session.events.at(-1);
    if (action.type === 'unsupported' && last?.type === 'unsupported' && last.note === action.note) return;
    session.events.push(sanitizeActionEvent({
      ...action, eventId: crypto.randomUUID(), sessionId, seq: ++seq, ts: Date.now(), url: safeUrl(location.href)
    }));
    persist();
  }
  function report(error: ObservedError, eventId: string | undefined) {
    if (signal.aborted) return;
    session.errors.push(sanitizeErrorEvent({
      ...error, errorId: crypto.randomUUID(), sessionId, seq: ++seq, ts: Date.now(),
      url: safeUrl(error.url), ...(eventId ? { relatedEventId: eventId } : {})
    }));
    persist();
  }
  if (session.endedAt !== undefined) {
    // An interrupted upload must retry the original payload without adding new events.
    controller.abort();
  } else {
    flush = observeActions(signal, record, options);

    function navigate(note: string) {
      if (!signal.aborted) record({ type: 'navigate', candidates: [], note });
    }
    window.addEventListener('popstate', () => navigate('popstate'), { signal });
    for (const key of ['pushState', 'replaceState'] as const) {
      const original = history[key];
      const wrapped: typeof original = (...args) => {
        const previous = location.href;
        original.apply(history, args);
        if (location.href !== previous) navigate(key);
      };
      history[key] = wrapped;
      signal.addEventListener('abort', () => {
        if (history[key] === wrapped) history[key] = original;
      }, { once: true });
    }

    window.addEventListener('error', event => {
      report({ kind: 'js_error', message: event.message || 'Script error', url: location.href }, latest());
    }, { signal });
    window.addEventListener('unhandledrejection', event => {
      const reason: unknown = event.reason;
      const message = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
      report({ kind: 'unhandled_rejection', message: message || 'Unhandled rejection', url: location.href }, latest());
    }, { signal });
    observeNetwork(signal, latest, report);
    active = true;
    navigate(previous ? 'resume' : 'start');
  }

  let pending: Promise<RecordedSession> | undefined;
  function stop(): Promise<RecordedSession> {
    if (pending) return pending;
    if (!signal.aborted) {
      flush();
      controller.abort();
      active = false;
      session.endedAt = Date.now();
      persist();
    }
    pending = (endpoint ? upload(endpoint, JSON.stringify(session), ingestKey) : Promise.resolve())
      .then(() => {
        clearCheckpoint();
        return session;
      })
      .catch(error => {
        pending = undefined;
        throw error;
      });
    return pending;
  }

  return {
    stop,
    get stopped() { return signal.aborted; },
    reportBusinessError(message: string) {
      report({ kind: 'business_error', url: location.href, message }, latest());
    }
  };
}
