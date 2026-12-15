import { redactSensitiveText } from './masking.js';
import type {
  ErrorSignature,
  ObservedError,
  RawErrorEvent,
  RunClassificationInput,
  RunClassificationResult
} from './types.js';

const UUID_SEGMENT_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_INLINE_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const NUMERIC_SEGMENT_PATTERN = /^\d+$/;
const LONG_HEX_SEGMENT_PATTERN = /^[0-9a-f]{16,}$/i;
const LINE_COL_SUFFIX_PATTERN = /:\d+:\d+\b/g;

export function normalizeErrorUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return '/';
  }

  let pathname: string;
  try {
    const parsed = /^https?:\/\//i.test(trimmed)
      ? new URL(trimmed)
      : new URL(trimmed, 'http://repro.local');
    pathname = parsed.pathname;
  } catch {
    pathname = trimmed.split('?')[0]?.split('#')[0] ?? '/';
  }

  const segments = pathname
    .split('/')
    .map((segment) => {
      if (
        NUMERIC_SEGMENT_PATTERN.test(segment) ||
        UUID_SEGMENT_PATTERN.test(segment) ||
        LONG_HEX_SEGMENT_PATTERN.test(segment)
      ) {
        return ':id';
      }
      return segment;
    });

  const normalized = segments.join('/');
  return normalized.length > 0 ? normalized : '/';
}

export function normalizeErrorMessage(message: string): string {
  return redactSensitiveText(message)
    .value.replace(UUID_INLINE_PATTERN, ':uuid')
    .replace(LINE_COL_SUFFIX_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildErrorSignature(
  error: RawErrorEvent,
  relatedStepOrder?: number
): ErrorSignature {
  const signature: ErrorSignature = {
    kind: error.kind,
    urlPattern: normalizeErrorUrl(error.url),
    messagePattern: normalizeErrorMessage(error.message)
  };

  if (error.httpStatus !== undefined) {
    signature.httpStatus = error.httpStatus;
  }
  if (error.httpMethod !== undefined) {
    signature.httpMethod = error.httpMethod.toUpperCase();
  }
  if (relatedStepOrder !== undefined) {
    signature.relatedStepOrder = relatedStepOrder;
  }

  return signature;
}

export interface MatchSignatureOptions {
  matchHttpClassFallback?: boolean;
}

export function matchErrorSignature(
  signature: ErrorSignature,
  observed: ObservedError,
  options: MatchSignatureOptions = {}
): boolean {
  if (signature.kind !== observed.kind) {
    return false;
  }

  if (signature.kind === 'network_error') {
    const expectedUrl = signature.urlPattern;
    const actualUrl = normalizeErrorUrl(observed.url);
    const urlMatches = expectedUrl.endsWith('/*')
      ? actualUrl.startsWith(expectedUrl.slice(0, -1))
      : actualUrl === expectedUrl;

    if (!urlMatches) {
      return false;
    }

    if (signature.httpMethod !== undefined) {
      if (
        observed.httpMethod === undefined ||
        observed.httpMethod.toUpperCase() !== signature.httpMethod.toUpperCase()
      ) {
        return false;
      }
    }

    if (signature.httpStatus !== undefined) {
      if (observed.httpStatus === undefined) {
        return false;
      }
      if (observed.httpStatus !== signature.httpStatus) {
        if (!options.matchHttpClassFallback) {
          return false;
        }
        const expectedClass = Math.floor(signature.httpStatus / 100);
        const actualClass = Math.floor(observed.httpStatus / 100);
        if (expectedClass !== actualClass) {
          return false;
        }
      }
    }

    return true;
  }

  const expectedMessage = signature.messagePattern.toLowerCase();
  if (expectedMessage.length === 0) {
    return false;
  }
  const actualMessage = normalizeErrorMessage(observed.message).toLowerCase();
  return actualMessage.includes(expectedMessage);
}

export function classifyRunOutcome(input: RunClassificationInput): RunClassificationResult {
  const isRegression = input.mode === 'regression';
  const missingParams = input.missingParams ?? [];

  if (input.blockedByAllowlist) {
    const result: RunClassificationResult = {
      reproductionStatus: 'inconclusive',
      summary: 'URL đích nằm ngoài danh sách được phép'
    };
    if (isRegression) {
      result.regressionStatus = 'inconclusive';
    }
    return result;
  }

  if (missingParams.length > 0) {
    const result: RunClassificationResult = {
      reproductionStatus: 'inconclusive',
      summary: `Thiếu tham số bắt buộc: ${missingParams.join(', ')}`
    };
    if (isRegression) {
      result.regressionStatus = 'inconclusive';
    }
    return result;
  }

  if (input.signatures.length === 0) {
    const result: RunClassificationResult = {
      reproductionStatus: 'inconclusive',
      summary: 'Phiên gốc không có dấu hiệu lỗi để đối chiếu'
    };
    if (isRegression) {
      result.regressionStatus = 'inconclusive';
    }
    return result;
  }

  for (const signature of input.signatures) {
    const matched = input.observedErrors.some((observed) =>
      matchErrorSignature(signature, observed)
    );
    if (matched) {
      const result: RunClassificationResult = {
        reproductionStatus: 'reproduced',
        matchedSignature: signature,
        summary: `Khớp dấu hiệu lỗi gốc (${signature.kind})`
      };
      if (isRegression) {
        result.regressionStatus = 'still_reproducing';
      }
      return result;
    }
  }

  if (input.executionError !== undefined && input.executionError.trim().length > 0) {
    const result: RunClassificationResult = {
      reproductionStatus: 'different_error',
      summary: `Lỗi thực thi khác: ${input.executionError.trim()}`
    };
    if (isRegression) {
      result.regressionStatus = 'different_error';
    }
    return result;
  }

  if (input.observedErrors.length > 0) {
    const result: RunClassificationResult = {
      reproductionStatus: 'different_error',
      summary: 'Phát sinh lỗi nhưng không khớp dấu hiệu lỗi gốc'
    };
    if (isRegression) {
      result.regressionStatus = 'different_error';
    }
    return result;
  }

  const result: RunClassificationResult = {
    reproductionStatus: 'inconclusive',
    summary: 'no_error_observed'
  };
  if (isRegression) {
    result.regressionStatus = 'fixed';
  }
  return result;
}
