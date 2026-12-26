import { hasSensitiveUrlContent, redactSensitiveText } from './masking.js';
import type {
  ErrorKind,
  EventType,
  LocatorStrategy,
  RecordedSession
} from './types.js';

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: ValidationIssue[] };

const VALID_EVENT_TYPES = new Set<EventType>([
  'click',
  'fill',
  'select',
  'check',
  'press',
  'navigate',
  'unsupported'
]);

const VALID_ERROR_KINDS = new Set<ErrorKind>([
  'js_error',
  'unhandled_rejection',
  'network_error',
  'business_error'
]);

const VALID_LOCATOR_STRATEGIES = new Set<LocatorStrategy>([
  'testid',
  'role',
  'label',
  'id',
  'css'
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFinitePositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateRecordedSession(
  input: unknown
): ValidationResult<RecordedSession> {
  const errors: ValidationIssue[] = [];

  if (!isRecord(input)) {
    return {
      ok: false,
      errors: [{ path: '$', message: 'Phiên ghi nhận phải là một đối tượng JSON' }]
    };
  }

  if (!isNonEmptyString(input['sessionId'])) {
    errors.push({ path: 'sessionId', message: 'sessionId không được để trống' });
  }
  if (!isNonEmptyString(input['projectId'])) {
    errors.push({ path: 'projectId', message: 'projectId không được để trống' });
  }
  if (!isNonEmptyString(input['appVersion'])) {
    errors.push({ path: 'appVersion', message: 'appVersion không được để trống' });
  }
  if (!isNonEmptyString(input['startUrl']) || !isHttpUrl(input['startUrl'])) {
    errors.push({
      path: 'startUrl',
      message: 'startUrl phải là URL http/https hợp lệ'
    });
  }
  if (!isFinitePositiveNumber(input['startedAt'])) {
    errors.push({
      path: 'startedAt',
      message: 'startedAt phải là timestamp dương hợp lệ'
    });
  }
  if (input['endedAt'] !== undefined) {
    if (!isFinitePositiveNumber(input['endedAt'])) {
      errors.push({
        path: 'endedAt',
        message: 'endedAt phải là timestamp dương hợp lệ'
      });
    } else if (
      isFinitePositiveNumber(input['startedAt']) &&
      input['endedAt'] < input['startedAt']
    ) {
      errors.push({
        path: 'endedAt',
        message: 'endedAt không được nhỏ hơn startedAt'
      });
    }
  }

  const viewport = input['viewport'];
  if (!isRecord(viewport)) {
    errors.push({ path: 'viewport', message: 'Thiếu thông tin viewport' });
  } else {
    if (!isNonNegativeInteger(viewport['width']) || viewport['width'] === 0) {
      errors.push({
        path: 'viewport.width',
        message: 'viewport.width phải là số nguyên dương'
      });
    }
    if (!isNonNegativeInteger(viewport['height']) || viewport['height'] === 0) {
      errors.push({
        path: 'viewport.height',
        message: 'viewport.height phải là số nguyên dương'
      });
    }
  }

  const sessionId = isNonEmptyString(input['sessionId']) ? input['sessionId'] : null;

  const events = input['events'];
  if (!Array.isArray(events)) {
    errors.push({ path: 'events', message: 'events phải là một mảng' });
  } else if (events.length === 0) {
    errors.push({
      path: 'events',
      message: 'Phiên ghi nhận phải có ít nhất một sự kiện'
    });
  } else {
    events.forEach((event, index) => {
      const basePath = `events[${index}]`;
      if (!isRecord(event)) {
        errors.push({ path: basePath, message: 'Sự kiện phải là đối tượng' });
        return;
      }
      if (!isNonEmptyString(event['eventId'])) {
        errors.push({ path: `${basePath}.eventId`, message: 'Thiếu eventId' });
      }
      if (!isNonEmptyString(event['sessionId'])) {
        errors.push({ path: `${basePath}.sessionId`, message: 'Thiếu sessionId' });
      } else if (sessionId !== null && event['sessionId'] !== sessionId) {
        errors.push({
          path: `${basePath}.sessionId`,
          message: 'sessionId của sự kiện không khớp phiên'
        });
      }
      if (!isNonNegativeInteger(event['seq'])) {
        errors.push({
          path: `${basePath}.seq`,
          message: 'seq phải là số nguyên không âm'
        });
      }
      if (!isFinitePositiveNumber(event['ts'])) {
        errors.push({
          path: `${basePath}.ts`,
          message: 'ts phải là timestamp dương hợp lệ'
        });
      }
      if (
        typeof event['type'] !== 'string' ||
        !VALID_EVENT_TYPES.has(event['type'] as EventType)
      ) {
        errors.push({
          path: `${basePath}.type`,
          message: 'type không thuộc danh sách sự kiện hỗ trợ'
        });
      }
      if (!isNonEmptyString(event['url'])) {
        errors.push({ path: `${basePath}.url`, message: 'Thiếu url' });
      }

      const candidates = event['candidates'];
      if (!Array.isArray(candidates)) {
        errors.push({
          path: `${basePath}.candidates`,
          message: 'candidates phải là mảng'
        });
      } else {
        candidates.forEach((candidate, candidateIndex) => {
          const cPath = `${basePath}.candidates[${candidateIndex}]`;
          if (!isRecord(candidate)) {
            errors.push({ path: cPath, message: 'Ứng viên locator phải là đối tượng' });
            return;
          }
          if (
            typeof candidate['strategy'] !== 'string' ||
            !VALID_LOCATOR_STRATEGIES.has(candidate['strategy'] as LocatorStrategy)
          ) {
            errors.push({
              path: `${cPath}.strategy`,
              message: 'strategy không hợp lệ'
            });
          }
          if (!isNonEmptyString(candidate['value'])) {
            errors.push({
              path: `${cPath}.value`,
              message: 'value locator không được để trống'
            });
          }
          if (!isNonNegativeInteger(candidate['matchCount'])) {
            errors.push({
              path: `${cPath}.matchCount`,
              message: 'matchCount phải là số nguyên không âm'
            });
          }
          if (
            candidate['roleName'] !== undefined &&
            typeof candidate['roleName'] !== 'string'
          ) {
            errors.push({
              path: `${cPath}.roleName`,
              message: 'roleName phải là chuỗi'
            });
          }
        });
      }

      if (
        event['value'] !== undefined &&
        typeof event['value'] !== 'string' &&
        typeof event['value'] !== 'boolean'
      ) {
        errors.push({
          path: `${basePath}.value`,
          message: 'value chỉ chấp nhận chuỗi hoặc boolean'
        });
      }
      if (event['isMasked'] !== undefined && typeof event['isMasked'] !== 'boolean') {
        errors.push({
          path: `${basePath}.isMasked`,
          message: 'isMasked phải là boolean'
        });
      }
      if (event['isMasked'] === true && event['value'] !== undefined) {
        errors.push({
          path: `${basePath}.value`,
          message: 'Không được gửi giá trị gốc khi isMasked = true'
        });
      }
      if (event['paramKey'] !== undefined && !isNonEmptyString(event['paramKey'])) {
        errors.push({
          path: `${basePath}.paramKey`,
          message: 'paramKey phải là chuỗi không rỗng'
        });
      }
      if (event['note'] !== undefined && typeof event['note'] !== 'string') {
        errors.push({ path: `${basePath}.note`, message: 'note phải là chuỗi' });
      }
    });
  }

  const rawErrors = input['errors'];
  if (!Array.isArray(rawErrors)) {
    errors.push({ path: 'errors', message: 'errors phải là một mảng' });
  } else {
    rawErrors.forEach((err, index) => {
      const basePath = `errors[${index}]`;
      if (!isRecord(err)) {
        errors.push({ path: basePath, message: 'Bản ghi lỗi phải là đối tượng' });
        return;
      }
      if (!isNonEmptyString(err['errorId'])) {
        errors.push({ path: `${basePath}.errorId`, message: 'Thiếu errorId' });
      }
      if (!isNonEmptyString(err['sessionId'])) {
        errors.push({ path: `${basePath}.sessionId`, message: 'Thiếu sessionId' });
      } else if (sessionId !== null && err['sessionId'] !== sessionId) {
        errors.push({
          path: `${basePath}.sessionId`,
          message: 'sessionId của lỗi không khớp phiên'
        });
      }
      if (!isNonNegativeInteger(err['seq'])) {
        errors.push({
          path: `${basePath}.seq`,
          message: 'seq phải là số nguyên không âm'
        });
      }
      if (!isFinitePositiveNumber(err['ts'])) {
        errors.push({
          path: `${basePath}.ts`,
          message: 'ts phải là timestamp dương hợp lệ'
        });
      }
      if (
        typeof err['kind'] !== 'string' ||
        !VALID_ERROR_KINDS.has(err['kind'] as ErrorKind)
      ) {
        errors.push({
          path: `${basePath}.kind`,
          message: 'kind lỗi không hợp lệ'
        });
      }
      if (!isNonEmptyString(err['url'])) {
        errors.push({ path: `${basePath}.url`, message: 'Thiếu url' });
      }
      if (typeof err['message'] !== 'string') {
        errors.push({ path: `${basePath}.message`, message: 'Thiếu message' });
      }
      if (err['httpStatus'] !== undefined) {
        const status = err['httpStatus'];
        if (
          typeof status !== 'number' ||
          !Number.isInteger(status) ||
          status < 100 ||
          status > 599
        ) {
          errors.push({
            path: `${basePath}.httpStatus`,
            message: 'httpStatus phải là số nguyên 100..599'
          });
        }
      }
      if (err['httpMethod'] !== undefined && !isNonEmptyString(err['httpMethod'])) {
        errors.push({
          path: `${basePath}.httpMethod`,
          message: 'httpMethod phải là chuỗi không rỗng'
        });
      }
      if (
        err['relatedEventId'] !== undefined &&
        !isNonEmptyString(err['relatedEventId'])
      ) {
        errors.push({
          path: `${basePath}.relatedEventId`,
          message: 'relatedEventId phải là chuỗi không rỗng'
        });
      }
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: input as unknown as RecordedSession };
}

export function findSensitiveLeaksInSession(
  session: RecordedSession
): ValidationIssue[] {
  const leaks: ValidationIssue[] = [];

  if (hasSensitiveUrlContent(session.startUrl)) {
    leaks.push({
      path: 'startUrl',
      message: 'startUrl chứa tham số hoặc dữ liệu nhạy cảm'
    });
  }

  session.events.forEach((event, index) => {
    const basePath = `events[${index}]`;
    if (event.isMasked && event.value !== undefined) {
      leaks.push({
        path: `${basePath}.value`,
        message: 'Sự kiện đã đánh dấu che nhưng vẫn còn giá trị gốc'
      });
    }
    if (hasSensitiveUrlContent(event.url)) {
      leaks.push({
        path: `${basePath}.url`,
        message: 'url chứa dữ liệu nhạy cảm'
      });
    }
    if (typeof event.value === 'string' && redactSensitiveText(event.value).redacted) {
      leaks.push({
        path: `${basePath}.value`,
        message: 'value chứa token hoặc số thẻ nhạy cảm'
      });
    }
    if (event.note !== undefined && redactSensitiveText(event.note).redacted) {
      leaks.push({
        path: `${basePath}.note`,
        message: 'note chứa token hoặc số thẻ nhạy cảm'
      });
    }
  });

  session.errors.forEach((err, index) => {
    const basePath = `errors[${index}]`;
    if (hasSensitiveUrlContent(err.url)) {
      leaks.push({
        path: `${basePath}.url`,
        message: 'url lỗi chứa dữ liệu nhạy cảm'
      });
    }
    if (redactSensitiveText(err.message).redacted) {
      leaks.push({
        path: `${basePath}.message`,
        message: 'message lỗi chứa token hoặc số thẻ nhạy cảm'
      });
    }
  });

  return leaks;
}
