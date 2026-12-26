import {
  buildErrorSignature, isTestParameter, sanitizeRecordedSession, validateRecordedSession,
  type IrStep, type LocatorCandidate, type RawActionEvent, type RawErrorEvent,
  type RecordedSession, type SelectedLocator, type SessionIr
} from '@bug-repro/shared';

const keyPattern = /^(?:(?:ControlOrMeta|Alt|Shift)\+)*(?:[a-z0-9/.,]|Escape|Enter|Space|Delete|Backspace|Arrow(?:Up|Down|Left|Right)|F\d{1,2})$/;

const weights = { testid: 1, role: 0.9, label: 0.8, id: 0.65, css: 0.4 };

export function selectLocator(candidates: LocatorCandidate[]): SelectedLocator | undefined {
  let best: SelectedLocator | undefined;
  for (const { strategy, value, roleName, matchCount } of candidates) {
    if (strategy === 'role' && !roleName?.trim()) continue;
    const dynamic = strategy === 'id' && /(?:\d{5,}|[a-f\d]{8}-|(?:^|[-_:])(?=[a-f\d]*\d)[a-f\d]{6,}$)/i.test(value);
    const unique = matchCount === 1;
    const confidence = weights[strategy] * (dynamic || !matchCount ? 0.3 : unique ? 1 : 0.5);
    if (!best || (unique && !best.unique) || (unique === best.unique && confidence > best.confidence)) {
      best = { strategy, value, unique, confidence };
      if (strategy === 'role') best.roleName = roleName!;
    }
  }
  return best;
}

function compare(a: RawActionEvent | RawErrorEvent, b: RawActionEvent | RawErrorEvent) {
  const idA = 'eventId' in a ? a.eventId : a.errorId;
  const idB = 'eventId' in b ? b.eventId : b.errorId;
  return a.ts - b.ts || a.seq - b.seq || (idA < idB ? -1 : idA > idB ? 1 : 0);
}

function makeStep(event: RawActionEvent, order: number): IrStep {
  const { type, url, value } = event;
  const step: IrStep = {
    order, type, url, status: 'ready', sourceEventIds: [event.eventId],
    notes: event.note ? [event.note] : []
  };
  if (type === 'unsupported') return { ...step, status: 'unsupported' };
  if (type === 'navigate') return step;

  if (type === 'press') {
    const target = selectLocator(event.candidates);
    if (typeof value !== 'string' || !keyPattern.test(value)) {
      return { ...step, status: 'needs_input', notes: [...step.notes, 'TODO: phím không hợp lệ.'] };
    }
    step.value = value;
    if (target?.unique) return { ...step, locator: target };
    // Page-wide keys go to whatever has focus, as they did while recording.
    if (!event.candidates.length || /^(?:Escape|F\d+|(?:ControlOrMeta|Alt)\+.*)$/.test(value)) return step;
    return { ...step, ...(target && { locator: target }), status: 'needs_input',
      notes: [...step.notes, 'TODO: kiểm tra phần tử nhận phím.'] };
  }

  const locator = selectLocator(event.candidates);
  if (locator) step.locator = locator;
  if (!locator?.unique) {
    step.status = 'needs_input';
    step.notes.push('TODO: kiểm tra locator bị thiếu hoặc không duy nhất.');
  }
  if (event.paramKey || event.isMasked) {
    step.paramKey = event.paramKey || 'SENSITIVE_INPUT';
    step.status = 'needs_input';
    step.notes.push('TODO: cung cấp giá trị thử nghiệm.');
  } else if (type !== 'click') {
    if ((type === 'check' && typeof value === 'boolean') ||
        (type !== 'check' && typeof value === 'string')) {
      step.value = value;
    } else {
      step.status = 'needs_input';
      step.notes.push('TODO: thiếu giá trị hợp lệ.');
    }
  }
  return step;
}

function sameTarget(a: IrStep, b: IrStep) {
  if (a.type !== b.type || a.url !== b.url) return false;
  if (a.type === 'press') return false;
  if (a.type === 'navigate') return !b.notes.includes('resume');
  const x = a.locator;
  const y = b.locator;
  return x?.unique && y?.unique && x.strategy === y.strategy &&
    x.value === y.value && x.roleName === y.roleName;
}

// Different fields need separate values, for example a current and a new password.
function nameParameters(steps: IrStep[]) {
  const names = new Map<string, Map<string, string>>();
  for (const step of steps) {
    if (!step.paramKey) continue;
    const base = isTestParameter(step.paramKey) ? step.paramKey : 'INPUT';
    const { strategy, value, roleName } = step.locator ?? {};
    const field = step.locator ? JSON.stringify([step.url.split(/[?#]/)[0], strategy, value, roleName]) : 'step ' + step.order;
    const used = names.get(base) ?? new Map<string, string>();
    names.set(base, used);
    if (!used.has(field)) used.set(field, used.size ? base + '_' + (used.size + 1) : base);
    step.paramKey = used.get(field)!;
  }
}

function clamp(value: number) {
  return Math.min(Math.max(value, 200), 4096);
}

export function normalizeSession(input: RecordedSession): SessionIr {
  const validation = validateRecordedSession(input);
  if (!validation.ok) throw new Error(validation.errors.map(e => e.path + ': ' + e.message).join(', '));
  const { sessionId, appVersion, startUrl, viewport, events, errors } = sanitizeRecordedSession(input);
  const steps: IrStep[] = [];
  const warnings: string[] = [];
  const orders = new Map<string, number>();
  const timeline: RawActionEvent[] = [];
  let lastTs = 0;
  for (const event of events.sort(compare)) {
    if (orders.has(event.eventId)) continue;
    timeline.push(event);
    const step = makeStep(event, steps.length + 1);
    const last = steps.at(-1);
    if (last && sameTarget(last, step)) {
      if (step.type === 'fill') {
        last.sourceEventIds.push(event.eventId);
        // Masking remains in force even if a later input event lost its flag.
        if (!last.paramKey || step.paramKey || step.value === '') {
          step.order = last.order;
          step.sourceEventIds = last.sourceEventIds;
          steps[last.order - 1] = step;
        }
        orders.set(event.eventId, last.order);
        continue;
      }
      if (event.ts - lastTs <= 100 && last.value === step.value && last.paramKey === step.paramKey) {
        orders.set(event.eventId, last.order);
        continue;
      }
    }
    steps.push(step);
    orders.set(event.eventId, step.order);
    lastTs = event.ts;
  }

  // Keep raw timestamps for attribution even when several events share a step.
  let cursor = 0;
  const errorSignatures = errors.sort(compare).map(error => {
    while (cursor < timeline.length && compare(timeline[cursor]!, error) < 0) cursor++;
    const previous = timeline[cursor - 1];
    const relatedId = error.relatedEventId ??
      (previous && error.ts - previous.ts <= 5000 ? previous.eventId : undefined);
    const order = relatedId && orders.get(relatedId);
    if (!order) warnings.push('Không tìm thấy bước liên quan cho lỗi ' + error.errorId);
    return buildErrorSignature(error, order || undefined);
  });
  nameParameters(steps);
  const requiredParams = [...new Set(steps.flatMap(s => s.paramKey ? [s.paramKey] : []))];
  return {
    sessionId, appVersion, startUrl, viewport: { width: clamp(viewport.width), height: clamp(viewport.height) }, steps, requiredParams, errorSignatures, warnings
  };
}
