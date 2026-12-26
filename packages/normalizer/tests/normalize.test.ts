import { expect, it } from 'vitest';
import type { RawActionEvent, RawErrorEvent, RecordedSession } from '@bug-repro/shared';
import { normalizeSession, selectLocator } from '../src/index.js';

function action(seq: number, extra: Partial<RawActionEvent> = {}): RawActionEvent {
  return {
    seq, ts: seq * 1000, eventId: 'e' + seq, type: 'click', sessionId: 's', url: '/cart',
    candidates: [{ strategy: 'testid', value: 'coupon', matchCount: 1 }], ...extra
  };
}

function session(...events: RawActionEvent[]): RecordedSession {
  return {
    sessionId: 's', projectId: 'demo', appVersion: '1', startUrl: 'http://localhost:3000',
    startedAt: 1, viewport: { width: 1200, height: 800 }, events, errors: []
  };
}

const error: RawErrorEvent = {
  errorId: 'err1', sessionId: 's', seq: 2, ts: 1400, url: '/api/cart',
  kind: 'network_error', message: 'HTTP 500', httpStatus: 500
};

it('deduplicates event IDs even after a delay', () => {
  const ir = normalizeSession(session(action(1), action(2, { eventId: 'e1' })));
  expect(ir.steps).toHaveLength(1);
});

it.each([[50, 1], [100, 1], [300, 2]])('applies the debounce window at %i ms', (delay, size) => {
  const ir = normalizeSession(session(action(1), action(2, { ts: 1000 + delay })));
  expect(ir.steps).toHaveLength(size);
  expect(ir.steps[0]?.sourceEventIds).toEqual(['e1']);
});

it('preserves references to debounced actions', () => {
  const data = session(action(1), action(2, { ts: 1050 }));
  data.errors.push({ ...error, relatedEventId: 'e2' });
  expect(normalizeSession(data).errorSignatures[0]?.relatedStepOrder).toBe(1);
});

it('merges consecutive fills without mutating inputs', () => {
  const data = session(...['a', 'ab', 'abc'].map((value, i) => action(i + 1, { type: 'fill', value })));
  expect(normalizeSession(data).steps).toMatchObject([{ value: 'abc', sourceEventIds: ['e1', 'e2', 'e3'] }]);
  expect(data.events[0]?.value).toBe('a');
});

it('does not merge fills across clicks or URL changes', () => {
  const fill = { type: 'fill', value: '' } as const;
  const data = session(action(1, fill), action(2), action(3, fill), action(4, { ...fill, url: '/other' }));
  expect(normalizeSession(data).steps.map(step => step.status)).toEqual(Array(4).fill('ready'));
});

it('orders events by timestamp, sequence, then id', () => {
  const data = session(action(1, { ts: 4000 }), action(3, { ts: 2000, type: 'navigate' }), action(2));
  expect(normalizeSession(data).steps.flatMap(s => s.sourceEventIds)).toEqual(['e2', 'e3', 'e1']);
});

it('keeps masked inputs parameterized and scrubs sensitive content', () => {
  const data = session(action(1, { type: 'fill', isMasked: true, paramKey: 'PASSWORD' }),
    action(2, { type: 'fill', value: 'secret' }),
    action(3, { type: 'fill', value: '4111111111111111', url: '/checkout' }));
  const ir = normalizeSession(data);
  expect(ir.requiredParams).toEqual(['PASSWORD', 'CARD_NUMBER']);
  expect(ir.steps.every(s => s.status === 'needs_input' && s.value === undefined)).toBe(true);
  expect(JSON.stringify(ir)).not.toMatch(/secret|4111111111111111/);
});

it('prefers a unique test id over the other strategies', () => {
  expect(selectLocator([
    { strategy: 'css', value: '.a', matchCount: 1 },
    { strategy: 'id', value: 'a', matchCount: 1 },
    { strategy: 'label', value: 'A', matchCount: 1 },
    { strategy: 'role', value: 'button', roleName: 'A', matchCount: 1 },
    { strategy: 'testid', value: 'save', matchCount: 1 }
  ])).toMatchObject({ strategy: 'testid', confidence: 1 });
});

it('prefers labels over dynamic ids and ambiguous test ids', () => {
  expect(selectLocator([
    { strategy: 'testid', value: 'save', matchCount: 2 },
    { strategy: 'id', value: 'input-9f2adbec', matchCount: 1 },
    { strategy: 'label', value: 'Save', matchCount: 1 }
  ])?.strategy).toBe('label');
});

it('flags ambiguous, absent and missing input steps', () => {
  const data = session(action(1, { candidates: [{ strategy: 'testid', value: 'a', matchCount: 2 }] }),
    action(2, { candidates: [] }), action(3, { type: 'fill' }), action(4, { type: 'unsupported' }));
  const steps = normalizeSession(data).steps;
  expect(steps.map(s => s.status)).toEqual(['needs_input', 'needs_input', 'needs_input', 'unsupported']);
  expect(steps[0]?.locator).toMatchObject({ confidence: 0.5, unique: false });
  expect(steps[0]?.notes.join()).toContain('TODO');
});

it('links an HTTP 500 to a preceding click within 5000 ms only', () => {
  const data = session(action(1));
  data.errors.push({ ...error, errorId: 'err2', ts: 6001 }, error);
  const ir = normalizeSession(data);
  expect(ir.errorSignatures[0]).toMatchObject({ relatedStepOrder: 1, httpStatus: 500 });
  expect(ir.errorSignatures[1]?.relatedStepOrder).toBeUndefined();
  expect(ir.warnings).toHaveLength(1);
});

it('rejects empty sessions and missing start URL', () => {
  expect(() => normalizeSession(session())).toThrow(/events/);
  expect(() => normalizeSession({ ...session(action(1)), startUrl: '' })).toThrow(/startUrl/);
});

it('preserves a reload of the same URL even inside the debounce window', () => {
  const nav = {type: 'navigate', candidates: []} as const;
  const ir = normalizeSession(session(
    action(1, {...nav, candidates: [], note: 'start'}),
    action(2, {...nav, candidates: [], ts: 1050, note: 'resume'})
  ));
  expect(ir.steps).toHaveLength(2);
});

it('separates parameters by field but reuses them for the same field', () => {
  const field = (seq: number, value: string) => action(seq, { type: 'fill', isMasked: true, paramKey: 'PASSWORD',
    candidates: [{ strategy: 'label', value, matchCount: 1 }] });
  const ir = normalizeSession(session(field(1, 'old'), field(2, 'new'), action(3), field(4, 'old'),
    action(5, { type: 'fill', isMasked: true, paramKey: 'PATH' })));
  expect(ir.steps.map(step => step.paramKey)).toEqual(['PASSWORD', 'PASSWORD_2', undefined, 'PASSWORD', 'INPUT']);
  expect(ir.requiredParams).toEqual(['PASSWORD', 'PASSWORD_2', 'INPUT']);
  expect(ir.viewport).toEqual({ width: 1200, height: 800 });
});

it('keeps repeated keys and flags keys it cannot place', () => {
  const press = (seq: number, value: string, matchCount = 1) => action(seq, { type: 'press', value, ts: 1000 + seq,
    candidates: [{ strategy: 'css', value: 'div', matchCount }] });
  const steps = normalizeSession(session(press(1, 'ArrowDown'), press(2, 'ArrowDown'), press(3, 'Escape', 5),
    press(4, 'Enter', 5), press(5, 'rm -rf'))).steps;
  expect(steps.map(step => step.status)).toEqual(['ready', 'ready', 'ready', 'needs_input', 'needs_input']);
  expect(steps[2]?.locator).toBeUndefined();
});
