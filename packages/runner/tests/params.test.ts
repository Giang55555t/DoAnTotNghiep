import {expect, it} from 'vitest';
import {InvalidParams, resolveParams} from '../params.mjs';

const step = {type:'fill', status:'needs_input', locator:{unique:true}, paramKey:'PASSWORD'};
const ir = {requiredParams:['PASSWORD'], steps:[step]};
const params = {PASSWORD:'fake-test-only'};

it('supplies masked values to a single run without changing the saved IR', () => {
  const before = JSON.stringify(ir);
  const {values, runnable} = resolveParams(ir, params);
  expect(runnable).toBe(true);
  expect(values.get('PASSWORD')).toBe(params.PASSWORD);
  expect(JSON.stringify(ir)).toBe(before);
  expect(resolveParams(ir, {}).missingParams).toEqual(['PASSWORD']);
});

it('reports missing parameters and preserves unmasked sessions', () => {
  expect(resolveParams(ir, {PASSWORD:''}).missingParams).toEqual(['PASSWORD']);
  expect(resolveParams({...ir,requiredParams:['PASSWORD','OTP_CODE']}, params).missingParams).toEqual(['OTP_CODE']);
  expect(resolveParams({requiredParams:[],steps:[{status:'ready'}]},{}).runnable).toBe(true);
});

it('rejects unexpected parameters, non-strings and oversized values without echoing input', () => {
  for (const supplied of [null, [], 'secret', {PASSWORD:9}, {PASSWORD:'x'.repeat(4097)},
    {EXTRA:'secret'}, JSON.parse('{"__proto__":"secret"}')]) {
    expect(() => resolveParams(ir, supplied)).toThrow(InvalidParams);
    expect(() => resolveParams(ir, supplied)).not.toThrow(/secret/);
  }
});

it('keeps ambiguous locators and unsupported steps blocked even with all values', () => {
  for (const change of [{locator:{}}, {locator:{unique:false}}, {type:'click'},
    {status:'unsupported'}, {paramKey:'OTHER'}, {paramKey:undefined}]) {
    expect(resolveParams({...ir,steps:[{...step,...change}]}, params).runnable).toBe(false);
  }
  expect(resolveParams({...ir,steps:[{...step,type:'select'}]}, params).runnable).toBe(true);
});
