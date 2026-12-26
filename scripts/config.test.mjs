import { expect, it } from 'vitest';
import { loadConfig } from './config.mjs';

const production = {
  NODE_ENV:'production', HOST:'0.0.0.0', INGEST_KEY:'0123456789abcdef',
  PUBLIC_WEB_URL:'https://repro.example', PUBLIC_API_URL:'https://api.example', PUBLIC_SHOP_URL:'https://shop.example'
};

it('needs no settings on loopback and leaves automatic deletion off', () => {
  const config = loadConfig({});
  expect(config).toMatchObject({host:'127.0.0.1', dataDir:'.data', demo:true});
  expect(config.admin).toBeUndefined();
  expect(config.retentionDays).toBeUndefined();
});

it('refuses to expose the services without credentials and public addresses', () => {
  for (const env of [{HOST:'0.0.0.0'}, {NODE_ENV:'production'}, {HOST:'192.168.1.5', AUTH:'off'}]) {
    expect(() => loadConfig(env)).toThrow(/INGEST_KEY[\s\S]*|PUBLIC_WEB_URL/);
  }
  for (const key of ['INGEST_KEY', 'PUBLIC_WEB_URL', 'PUBLIC_API_URL', 'PUBLIC_SHOP_URL']) {
    expect(() => loadConfig({...production, [key]:''})).toThrow(key);
  }
  expect(loadConfig({...production, PUBLIC_SHOP_URL:'', DEMO_SHOP:'off'}).demo).toBe(false);
});

it('accepts a complete deployment and requires https away from loopback', () => {
  const config = loadConfig({...production, RETENTION_DAYS:'30', TRUST_PROXY:'on'});
  expect(config).toMatchObject({retentionDays:30, trustProxy:true, log:true, admin:{username:'admin'}});
  expect(config.apiToken).toHaveLength(64);
  const http = {...production, PUBLIC_WEB_URL:'http://repro.example'};
  expect(() => loadConfig(http)).toThrow(/https/);
  expect(loadConfig({...http, ALLOW_INSECURE_HTTP:'on'}).publicUrls.web).toBe('http://repro.example');
  expect(loadConfig({...production, PUBLIC_WEB_URL:'http://127.0.0.1:3100'}).publicUrls.web).toBe('http://127.0.0.1:3100');
});

it('reports typing mistakes instead of ignoring them', () => {
  for (const [key, value] of [['RETENTION_DAYS', '0'], ['API_PORT', 'x'], ['AUTH', 'yes'], ['REPLAY_TARGETS', '{'], ['PUBLIC_WEB_URL', 'https://a.test/x']]) {
    expect(() => loadConfig({[key]:value})).toThrow(key);
  }
});
