import { expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Batches } from '../src/batches.js';

it('accepts identical retries, rejects conflicts and never returns partial JSON', () => {
  const buffer = new Batches();
  const part = {uploadId:randomUUID(), index:0, total:2, chunk:'{"id":'};
  expect(buffer.append(part)).toBeUndefined();
  expect(buffer.append(part)).toBeUndefined();
  expect(() => buffer.append({...part, chunk:'{' })).toThrow(/Conflicting/);
  expect(() => buffer.append({...part, total:3})).toThrow(/Conflicting/);
  const last = {...part,index:1,chunk:'4}'};
  expect(buffer.append(last)).toEqual({id:4});
  expect(() => buffer.append(last)).toThrow(/Restart/);
});

it('limits pending uploads and frees stale parts', () => {
  const buffer = new Batches();
  const part = {uploadId:randomUUID(),index:0,total:2,chunk:'['};
  for (let i=0;i<8;i++) buffer.append({...part,uploadId:randomUUID()});
  expect(() => buffer.append(part)).toThrow(/Too many/);
  // Another client still has room and cannot touch transfers it did not start.
  expect(buffer.append(part, 'other')).toBeUndefined();
  expect(() => buffer.append({...part,index:1}, 'third')).toThrow(/Restart/);
  buffer.expire(Date.now()+61000);
  expect(buffer.append(part)).toBeUndefined();
  expect(() => buffer.append({...part,index:1,chunk:'?'})).toThrow(/Invalid session JSON/);
  expect(() => buffer.append({...part,chunk:'x'.repeat(65537)})).toThrow(/Invalid batch/);
});

it('enforces the aggregate limit in UTF-8 bytes', () => {
  const buffer = new Batches();
  const part = {uploadId:randomUUID(),total:17,chunk:'é'.repeat(65536)};
  for (let index=0; index<16; index++) buffer.append({...part,index});
  expect(() => buffer.append({...part,index:16})).toThrow(/2 MiB/);
});
