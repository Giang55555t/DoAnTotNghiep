import type { RawActionEvent, RawErrorEvent, RecordedSession } from './types.js';

export const REDACTED = '[REDACTED]';

export interface SensitiveFieldHint {
  type?: string;
  autocomplete?: string;
  name?: string;
  id?: string;
  testId?: string;
  label?: string;
  hasMaskAttribute?: boolean;
}

const AUTOCOMPLETE_PARAM_MAP = new Map<string, string>([
  ['current-password', 'PASSWORD'],
  ['new-password', 'PASSWORD'],
  ['one-time-code', 'OTP_CODE'],
  ['cc-number', 'CARD_NUMBER'],
  ['cc-csc', 'CARD_CVV'],
  ['cc-exp', 'CARD_EXP'],
  ['cc-exp-month', 'CARD_EXP'],
  ['cc-exp-year', 'CARD_EXP']
]);

const FIELD_KEYWORD_RULES: ReadonlyArray<{ pattern: RegExp; paramKey: string }> = [
  { pattern: /(?:password|passwd|pwd|mat[\s_-]?khau)/i, paramKey: 'PASSWORD' },
  { pattern: /(?:cvv|cvc|security[\s_-]?code|card[\s_-]?csc)/i, paramKey: 'CARD_CVV' },
  { pattern: /(?:cc[\s_-]?exp|card[\s_-]?exp|expir)/i, paramKey: 'CARD_EXP' },
  { pattern: /(?:card|credit|debit|so[\s_-]?the|\bpan\b)/i, paramKey: 'CARD_NUMBER' },
  { pattern: /(?:\botp\b|one[\s_-]?time|\bpin\b)/i, paramKey: 'OTP_CODE' },
  {
    pattern: /(?:token|secret|api[\s_-]?key|authorization|cookie|csrf|xsrf)/i,
    paramKey: 'SECRET_TOKEN'
  }
];

// These rules only choose a readable parameter name. Typed text is masked with or without a match.
const PERSONAL_RULES: ReadonlyArray<{ pattern: RegExp; paramKey: string }> = [
  { pattern: /e-?mail/i, paramKey: 'EMAIL' },
  { pattern: /(?:phone|mobile|\btel\b|dien[\s_-]?thoai|\bsdt\b)/i, paramKey: 'PHONE' },
  { pattern: /(?:user[\s_-]?name|login|ten[\s_-]?dang[\s_-]?nhap|tai[\s_-]?khoan)/i, paramKey: 'LOGIN_NAME' },
  { pattern: /(?:cccd|cmnd|passport|ho[\s_-]?chieu|can[\s_-]?cuoc|national[\s_-]?id)/i, paramKey: 'NATIONAL_ID' },
  { pattern: /(?:birth|\bbday|\bdob\b|ngay[\s_-]?sinh)/i, paramKey: 'BIRTH_DATE' },
  { pattern: /(?:address|dia[\s_-]?chi|street|postal|\bzip\b)/i, paramKey: 'ADDRESS' },
  { pattern: /(?:(?:full|first|last|given|family)[\s_-]?name|\bho[\s_-]?(?:va[\s_-]?)?ten\b|^name$)/i, paramKey: 'FULL_NAME' }
];

const TEST_PARAMETER_PATTERN =
  /^(?:PASSWORD|OTP_CODE|CARD_NUMBER|CARD_CVV|CARD_EXP|SECRET_TOKEN|SENSITIVE_INPUT|EMAIL|PHONE|LOGIN_NAME|NATIONAL_ID|BIRTH_DATE|ADDRESS|FULL_NAME|INPUT)(?:_[1-9]\d{0,2})?$/;

/** Only these names may become parameters, and environment variables in exported files. */
export function isTestParameter(key: string): boolean {
  return TEST_PARAMETER_PATTERN.test(key);
}

export function detectPersonalParamKey(hint: SensitiveFieldHint): string | null {
  const meta = [hint.type, hint.autocomplete, hint.name, hint.id, hint.testId, hint.label].filter(Boolean) as string[];
  for (const rule of PERSONAL_RULES) {
    if (meta.some((item) => rule.pattern.test(stripDiacritics(item)))) return rule.paramKey;
  }
  return null;
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'access_token',
  'id_token',
  'refresh_token',
  'code',
  'api_key',
  'apikey',
  'password',
  'passwd',
  'pwd',
  'secret',
  'sig',
  'signature',
  'auth',
  'session_id',
  'sessionid',
  'cookie'
]);

const SENSITIVE_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-csrf-token',
  'x-xsrf-token',
  'x-api-key'
]);

const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const BEARER_PATTERN = /\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi;
const EMAIL_PATTERN =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,8}/g;
const PHONE_PATTERN = /(?<![\d.])(?:\+84|0)[ .-]?[35789](?:[ .-]?\d){8}(?!\d)/g;
const CARD_CANDIDATE_PATTERN = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;

export function isSensitiveHeaderName(headerName: string): boolean {
  return SENSITIVE_HEADERS.has(headerName.trim().toLowerCase());
}

export function isValidLuhn(input: string): boolean {
  const digits = input.replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(digits)) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i -= 1) {
    const ch = digits.charAt(i);
    let digit = ch.charCodeAt(0) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

export function detectSensitiveParamKey(hint: SensitiveFieldHint): string | null {
  const inputType = hint.type?.trim().toLowerCase();
  if (inputType === 'password') {
    return 'PASSWORD';
  }

  if (hint.autocomplete) {
    const tokens = hint.autocomplete.trim().toLowerCase().split(/\s+/);
    for (const token of tokens) {
      const mapped = AUTOCOMPLETE_PARAM_MAP.get(token);
      if (mapped) {
        return mapped;
      }
    }
  }

  const combinedMeta = [hint.name, hint.id, hint.testId, hint.label]
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .join(' ');

  if (combinedMeta.length > 0) {
    const normalizedMeta = stripDiacritics(combinedMeta);
    for (const rule of FIELD_KEYWORD_RULES) {
      if (rule.pattern.test(normalizedMeta)) {
        return rule.paramKey;
      }
    }
  }

  if (hint.hasMaskAttribute) {
    return 'SENSITIVE_INPUT';
  }

  return null;
}

export interface RedactResult {
  value: string;
  redacted: boolean;
  detectedParamKey?: string;
}

export function redactSensitiveText(text: string): RedactResult {
  let redacted = false;
  let detectedParamKey: string | undefined;

  let next = text.replace(BEARER_PATTERN, (_match, scheme: string) => {
    redacted = true;
    detectedParamKey ??= 'SECRET_TOKEN';
    return `${scheme} ${REDACTED}`;
  });

  next = next.replace(JWT_PATTERN, () => {
    redacted = true;
    detectedParamKey ??= 'SECRET_TOKEN';
    return REDACTED;
  });

  next = next.replace(CARD_CANDIDATE_PATTERN, (candidate) => {
    if (!isValidLuhn(candidate)) {
      return candidate;
    }
    redacted = true;
    detectedParamKey ??= 'CARD_NUMBER';
    return REDACTED;
  });

  for (const [pattern, key] of [[EMAIL_PATTERN, 'EMAIL'], [PHONE_PATTERN, 'PHONE']] as const) {
    next = next.replace(pattern, () => {
      redacted = true;
      detectedParamKey ??= key;
      return REDACTED;
    });
  }

  if (detectedParamKey !== undefined) {
    return { value: next, redacted, detectedParamKey };
  }
  return { value: next, redacted };
}

export function hasSensitiveUrlContent(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return false;
  }

  const isAbsolute = /^https?:\/\//i.test(trimmed);
  let parsed: URL;
  try {
    parsed = isAbsolute ? new URL(trimmed) : new URL(trimmed, 'http://repro.local');
  } catch {
    return redactSensitiveText(trimmed).redacted;
  }

  for (const [key, val] of parsed.searchParams.entries()) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      return true;
    }
    if (redactSensitiveText(val).redacted) {
      return true;
    }
  }

  return parsed.hash ? redactSensitiveText(parsed.hash).redacted : false;
}

export function sanitizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }

  const isAbsolute = /^https?:\/\//i.test(trimmed);
  const sentinelOrigin = 'http://repro.local';

  let parsed: URL;
  try {
    parsed = isAbsolute ? new URL(trimmed) : new URL(trimmed, sentinelOrigin);
  } catch {
    return redactSensitiveText(trimmed).value;
  }

  const sanitizedParams = new URLSearchParams();
  for (const [key, val] of parsed.searchParams.entries()) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      sanitizedParams.append(key, REDACTED);
    } else {
      sanitizedParams.append(key, redactSensitiveText(val).value);
    }
  }

  const query = sanitizedParams.toString();
  const hash = parsed.hash ? redactSensitiveText(parsed.hash).value : '';
  const suffix = `${query.length > 0 ? `?${query}` : ''}${hash}`;

  if (isAbsolute) {
    return `${parsed.origin}${parsed.pathname}${suffix}`;
  }
  return `${parsed.pathname}${suffix}`;
}

export function sanitizeActionEvent(event: RawActionEvent): RawActionEvent {
  const safeUrl = sanitizeUrl(event.url);
  const result: RawActionEvent = {
    eventId: event.eventId,
    sessionId: event.sessionId,
    seq: event.seq,
    ts: event.ts,
    type: event.type,
    url: safeUrl,
    candidates: event.candidates.map((c) => ({ ...c }))
  };

  if (event.note !== undefined) {
    result.note = redactSensitiveText(event.note).value;
  }

  if (event.isMasked) {
    result.isMasked = true;
    result.paramKey = event.paramKey?.trim() || 'SENSITIVE_INPUT';
    return result;
  }

  if (typeof event.value === 'string') {
    const check = redactSensitiveText(event.value);
    if (check.redacted) {
      result.isMasked = true;
      result.paramKey = event.paramKey?.trim() || check.detectedParamKey || 'SENSITIVE_INPUT';
      return result;
    }
    result.value = event.value;
    if (event.isMasked === false) result.isMasked = false;
  } else if (typeof event.value === 'boolean') {
    result.value = event.value;
  }

  if (event.paramKey !== undefined) {
    result.paramKey = event.paramKey;
  }

  return result;
}

export function sanitizeErrorEvent(event: RawErrorEvent): RawErrorEvent {
  const result: RawErrorEvent = {
    errorId: event.errorId,
    sessionId: event.sessionId,
    seq: event.seq,
    ts: event.ts,
    kind: event.kind,
    url: sanitizeUrl(event.url),
    message: redactSensitiveText(event.message).value
  };

  if (event.httpStatus !== undefined) {
    result.httpStatus = event.httpStatus;
  }
  if (event.httpMethod !== undefined) {
    result.httpMethod = event.httpMethod;
  }
  if (event.relatedEventId !== undefined) {
    result.relatedEventId = event.relatedEventId;
  }

  return result;
}

export function sanitizeRecordedSession(session: RecordedSession): RecordedSession {
  const sanitized: RecordedSession = {
    sessionId: session.sessionId,
    projectId: session.projectId,
    appVersion: session.appVersion,
    startUrl: sanitizeUrl(session.startUrl),
    startedAt: session.startedAt,
    viewport: { ...session.viewport },
    events: session.events.map(sanitizeActionEvent),
    errors: session.errors.map(sanitizeErrorEvent)
  };

  if (session.endedAt !== undefined) {
    sanitized.endedAt = session.endedAt;
  }

  return sanitized;
}
