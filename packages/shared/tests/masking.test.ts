import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  detectPersonalParamKey,
  detectSensitiveParamKey,
  hasSensitiveUrlContent,
  isSensitiveHeaderName,
  isTestParameter,
  isValidLuhn,
  redactSensitiveText,
  sanitizeActionEvent,
  sanitizeErrorEvent,
  sanitizeUrl
} from '../src/index.js';

describe('masking', () => {
  it('detects sensitive fields by type, autocomplete, metadata, and mask attribute', () => {
    expect(detectSensitiveParamKey({ type: 'password' })).toBe('PASSWORD');
    expect(detectSensitiveParamKey({ autocomplete: 'section-billing cc-number' })).toBe(
      'CARD_NUMBER'
    );
    expect(detectSensitiveParamKey({ autocomplete: 'cc-csc' })).toBe('CARD_CVV');
    expect(detectSensitiveParamKey({ autocomplete: 'one-time-code' })).toBe('OTP_CODE');
    expect(detectSensitiveParamKey({ label: 'Nhập mật khẩu' })).toBe('PASSWORD');
    expect(detectSensitiveParamKey({ label: 'Số thẻ thanh toán' })).toBe('CARD_NUMBER');
    expect(detectSensitiveParamKey({ name: 'user_mat_khau' })).toBe('PASSWORD');
    expect(detectSensitiveParamKey({ testId: 'api-key-field' })).toBe('SECRET_TOKEN');
    expect(detectSensitiveParamKey({ id: 'so_the_thanh_toan' })).toBe('CARD_NUMBER');
    expect(detectSensitiveParamKey({ hasMaskAttribute: true })).toBe('SENSITIVE_INPUT');
    expect(detectSensitiveParamKey({ type: 'text', name: 'coupon', label: 'Mã giảm giá' })).toBeNull();
  });

  it('validates card numbers with Luhn', () => {
    expect(isValidLuhn('4111 1111 1111 1111')).toBe(true);
    expect(isValidLuhn('4111-1111-1111-1112')).toBe(false);
    expect(isValidLuhn('123456')).toBe(false);
  });

  it('redacts Bearer tokens, JWTs, and Luhn-valid card numbers in text', () => {
    const fakeJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signaturePart';
    const result = redactSensitiveText(
      `Authorization: Bearer my-secret-token jwt=${fakeJwt} card=4111 1111 1111 1111`
    );

    expect(result.redacted).toBe(true);
    expect(result.value).not.toContain('my-secret-token');
    expect(result.value).not.toContain(fakeJwt);
    expect(result.value).not.toContain('4111 1111 1111 1111');
    expect(result.value).toContain(`Bearer ${REDACTED}`);
  });

  it('keeps normal text untouched', () => {
    const result = redactSensitiveText('Áp dụng mã SALE10 thất bại');
    expect(result.redacted).toBe(false);
    expect(result.value).toBe('Áp dụng mã SALE10 thất bại');
  });

  it('sanitizes sensitive query params while preserving relative URLs', () => {
    const relative = sanitizeUrl('/callback?code=abc123&tab=orders');
    expect(relative).toBe(`/callback?code=${encodeURIComponent(REDACTED)}&tab=orders`);

    const absolute = sanitizeUrl('http://localhost:3000/checkout?access_token=secret&q=ao%20thun');
    expect(absolute.startsWith('http://localhost:3000/checkout?')).toBe(true);
    expect(absolute).not.toContain('secret');
    expect(hasSensitiveUrlContent('/search?q=ao%20thun')).toBe(false);
    expect(hasSensitiveUrlContent('/callback?token=xyz')).toBe(true);
  });

  it('identifies sensitive HTTP header names case-insensitively', () => {
    expect(isSensitiveHeaderName('Authorization')).toBe(true);
    expect(isSensitiveHeaderName('set-cookie')).toBe(true);
    expect(isSensitiveHeaderName('X-API-Key')).toBe(true);
    expect(isSensitiveHeaderName('Content-Type')).toBe(false);
  });

  it('sanitizes action and error events without leaking values', () => {
    const cardEvent = sanitizeActionEvent({
      eventId: 'e1',
      sessionId: 's1',
      seq: 1,
      ts: 1765780001000,
      type: 'fill',
      url: '/checkout?token=abc',
      value: '4111 1111 1111 1111',
      candidates: [{ strategy: 'testid', value: 'card-input', matchCount: 1 }]
    });

    expect(cardEvent.isMasked).toBe(true);
    expect(cardEvent.paramKey).toBe('CARD_NUMBER');
    expect('value' in cardEvent).toBe(false);
    expect(cardEvent.url).not.toContain('abc');

    const maskedEvent = sanitizeActionEvent({
      eventId: 'e2',
      sessionId: 's1',
      seq: 2,
      ts: 1765780002000,
      type: 'fill',
      url: '/login',
      isMasked: true,
      value: 'super-secret-password',
      candidates: []
    });
    expect(maskedEvent.paramKey).toBe('SENSITIVE_INPUT');
    expect('value' in maskedEvent).toBe(false);

    const errEvent = sanitizeErrorEvent({
      errorId: 'err1',
      sessionId: 's1',
      seq: 3,
      ts: 1765780003000,
      kind: 'network_error',
      url: '/api/orders?api_key=leak',
      message: 'Failed with Bearer tok_12345'
    });
    expect(errEvent.url).not.toContain('leak');
    expect(errEvent.message).not.toContain('tok_12345');
  });

  it('redacts contact details in free text without touching ordinary numbers', () => {
    expect(redactSensitiveText('Email a.b+c@mail.example.com đã tồn tại').value).toBe(`Email ${REDACTED} đã tồn tại`);
    for (const phone of ['0912345678', '+84 912 345 678', '091.234.5678']) {
      expect(redactSensitiveText('Gọi ' + phone)).toMatchObject({ value: 'Gọi ' + REDACTED, detectedParamKey: 'PHONE' });
    }
    for (const text of ['Đơn 1765780001000', '177000', 'v1.0.912345678', 'p1@2x']) {
      expect(redactSensitiveText(text).redacted).toBe(false);
    }
    const started = performance.now();
    redactSensitiveText('a'.repeat(1_000_000));
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('names personal fields and accepts only known parameter names', () => {
    const names = ['Họ và tên', 'Địa chỉ nhận hàng', 'Số điện thoại', 'Tên đăng nhập', 'Ngày sinh', 'Mã giảm giá'];
    expect(names.map((label) => detectPersonalParamKey({ label })))
      .toEqual(['FULL_NAME', 'ADDRESS', 'PHONE', 'LOGIN_NAME', 'BIRTH_DATE', null]);
    for (const key of ['PASSWORD', 'INPUT_2']) expect(isTestParameter(key)).toBe(true);
    for (const key of ['PATH', 'PASSWORD_X', 'INPUT_0', 'INPUT_2;x']) expect(isTestParameter(key)).toBe(false);
  });
});
