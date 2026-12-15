import { describe, expect, it } from 'vitest';
import {
  findSensitiveLeaksInSession,
  validateRecordedSession,
  type RecordedSession
} from '../src/index.js';

function makeValidSession(): RecordedSession {
  return {
    sessionId: 's1',
    projectId: 'demo-shop',
    appVersion: '1.0.0',
    startUrl: 'http://localhost:3000/products',
    startedAt: 1765780000000,
    viewport: { width: 1280, height: 720 },
    events: [
      {
        eventId: 'e1',
        sessionId: 's1',
        seq: 1,
        ts: 1765780001000,
        type: 'click',
        url: '/products',
        candidates: [{ strategy: 'testid', value: 'add-cart-p1', matchCount: 1 }]
      }
    ],
    errors: [
      {
        errorId: 'err1',
        sessionId: 's1',
        seq: 2,
        ts: 1765780002000,
        kind: 'network_error',
        url: '/api/checkout',
        httpMethod: 'POST',
        httpStatus: 500,
        message: 'HTTP 500',
        relatedEventId: 'e1'
      }
    ]
  };
}

describe('validateRecordedSession', () => {
  it('accepts a valid recorded session with no sensitive leaks', () => {
    const session = makeValidSession();
    const res = validateRecordedSession(session);
    expect(res.ok).toBe(true);
    expect(findSensitiveLeaksInSession(session)).toEqual([]);
  });

  it('rejects empty events and missing startUrl', () => {
    const res = validateRecordedSession({
      ...makeValidSession(),
      startUrl: '',
      events: []
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const paths = res.errors.map((e) => e.path);
      expect(paths).toContain('startUrl');
      expect(paths).toContain('events');
    }
  });

  it('rejects masked event that still carries raw value', () => {
    const session = makeValidSession();
    session.events.push({
      eventId: 'e2',
      sessionId: 's1',
      seq: 3,
      ts: 1765780003000,
      type: 'fill',
      url: '/login',
      isMasked: true,
      paramKey: 'PASSWORD',
      value: 'plain-password',
      candidates: [{ strategy: 'label', value: 'Mật khẩu', matchCount: 1 }]
    });

    const res = validateRecordedSession(session);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.path === 'events[1].value')).toBe(true);
    }
  });

  it('rejects mismatched event sessionId and invalid httpStatus', () => {
    const session = makeValidSession();
    const firstEvent = session.events[0]!;
    firstEvent.sessionId = 'other-session';
    const firstError = session.errors[0]!;
    firstError.httpStatus = 999;

    const res = validateRecordedSession(session);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const paths = res.errors.map((e) => e.path);
      expect(paths).toContain('events[0].sessionId');
      expect(paths).toContain('errors[0].httpStatus');
    }
  });

  it('detects sensitive leaks inside unmasked value, URL, and error message', () => {
    const session = makeValidSession();
    session.events.push({
      eventId: 'e2',
      sessionId: 's1',
      seq: 3,
      ts: 1765780003000,
      type: 'fill',
      url: '/checkout?access_token=abc',
      value: '4111 1111 1111 1111',
      candidates: []
    });
    session.errors[0]!.message = 'Bearer secret123';

    const leaks = findSensitiveLeaksInSession(session);
    const paths = leaks.map((l) => l.path);
    expect(paths).toContain('events[1].url');
    expect(paths).toContain('events[1].value');
    expect(paths).toContain('errors[0].message');
  });
});
