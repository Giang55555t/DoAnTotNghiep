import { describe, expect, it } from 'vitest';
import {
  buildErrorSignature,
  classifyRunOutcome,
  matchErrorSignature,
  normalizeErrorMessage,
  normalizeErrorUrl
} from '../src/index.js';

describe('error-signature', () => {
  it('normalizes dynamic URL segments and strips query strings', () => {
    expect(normalizeErrorUrl('http://localhost:3000/api/orders/12345?foo=bar')).toBe(
      '/api/orders/:id'
    );
    expect(
      normalizeErrorUrl('/api/sessions/550e8400-e29b-41d4-a716-446655440000/items')
    ).toBe('/api/sessions/:id/items');
    expect(normalizeErrorUrl('/api/items/0123456789abcdef0123')).toBe('/api/items/:id');
  });

  it('normalizes dynamic UUIDs, line/col suffixes, and extra whitespace in messages', () => {
    expect(
      normalizeErrorMessage(
        'Error  at  550e8400-e29b-41d4-a716-446655440000  app.js:42:13 '
      )
    ).toBe('Error at :uuid app.js');
  });

  it('matches network_error signatures by normalized URL, method, and status', () => {
    const signature = buildErrorSignature(
      {
        errorId: 'err1',
        sessionId: 's1',
        seq: 1,
        ts: 1000,
        kind: 'network_error',
        url: '/api/orders/42',
        httpMethod: 'post',
        httpStatus: 500,
        message: 'HTTP 500'
      },
      5
    );

    expect(signature.httpMethod).toBe('POST');
    expect(signature.relatedStepOrder).toBe(5);

    expect(
      matchErrorSignature(signature, {
        kind: 'network_error',
        url: 'http://localhost:3000/api/orders/999?retry=1',
        httpMethod: 'POST',
        httpStatus: 500,
        message: 'Internal Server Error'
      })
    ).toBe(true);

    expect(
      matchErrorSignature(signature, {
        kind: 'network_error',
        url: '/api/orders/999',
        httpMethod: 'POST',
        httpStatus: 502,
        message: 'Bad Gateway'
      })
    ).toBe(false);

    expect(
      matchErrorSignature(
        signature,
        {
          kind: 'network_error',
          url: '/api/orders/999',
          httpMethod: 'POST',
          httpStatus: 502,
          message: 'Bad Gateway'
        },
        { matchHttpClassFallback: true }
      )
    ).toBe(true);
  });

  it('classifies reproduce and regression runs according to precedence rules', () => {
    const signature = buildErrorSignature({
      errorId: 'err1',
      sessionId: 's1',
      seq: 1,
      ts: 1000,
      kind: 'business_error',
      url: '/checkout',
      message: 'Không thể xử lý đơn hàng'
    });

    expect(
      classifyRunOutcome({
        mode: 'reproduce',
        signatures: [signature],
        observedErrors: [],
        blockedByAllowlist: true
      }).reproductionStatus
    ).toBe('inconclusive');

    expect(
      classifyRunOutcome({
        mode: 'reproduce',
        signatures: [signature],
        observedErrors: [],
        missingParams: ['CARD_NUMBER']
      }).reproductionStatus
    ).toBe('inconclusive');

    expect(
      classifyRunOutcome({
        mode: 'reproduce',
        signatures: [],
        observedErrors: []
      }).reproductionStatus
    ).toBe('inconclusive');

    const reproduced = classifyRunOutcome({
      mode: 'regression',
      signatures: [signature],
      observedErrors: [
        { kind: 'business_error', url: '/checkout', message: 'Lỗi: Không thể xử lý đơn hàng' }
      ],
      executionError: 'Timeout after matching error'
    });
    expect(reproduced.reproductionStatus).toBe('reproduced');
    expect(reproduced.regressionStatus).toBe('still_reproducing');
    expect(reproduced.matchedSignature).toEqual(signature);

    const different = classifyRunOutcome({
      mode: 'reproduce',
      signatures: [signature],
      observedErrors: [],
      executionError: 'Locator timeout'
    });
    expect(different.reproductionStatus).toBe('different_error');

    const fixed = classifyRunOutcome({
      mode: 'regression',
      signatures: [signature],
      observedErrors: []
    });
    expect(fixed.reproductionStatus).toBe('inconclusive');
    expect(fixed.regressionStatus).toBe('fixed');
    expect(fixed.summary).toBe('no_error_observed');
  });
});
