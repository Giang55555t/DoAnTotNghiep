import { once } from 'node:events';
import { join } from 'node:path';
import { createApiServer } from '../apps/api/dist/app.js';
import { createDemoShopServer } from '../apps/demo-shop/dist/app.js';
import { Artifacts } from '../apps/web/artifacts.mjs';
import { Auth } from '../apps/web/auth.mjs';
import { dashboard } from '../apps/web/server.mjs';
import { loadConfig } from './config.mjs';

/** Start all services. temporary uses free loopback ports and ignores the environment. */
export async function start({temporary = false, ...overrides} = {}) {
  const config = {...loadConfig(temporary ? {} : process.env), ...overrides};
  const {host, ports, publicUrls, dataDir, databaseUrl, targets, ingestKey, apiToken, trustProxy} = config;
  const log = config.log ? entry => console.log(JSON.stringify({time:new Date().toISOString(), ...entry})) : undefined;
  const servers = [];
  async function listen(server, port) {
    server.listen(temporary ? 0 : port, host);
    await once(server, 'listening');
    servers.push(server);
    const reachable = ['0.0.0.0', '::'].includes(host) ? '127.0.0.1' : host.includes(':') ? '[' + host.replace(/[[\]]/g, '') + ']' : host;
    return 'http://' + reachable + ':' + server.address().port;
  }
  function close() {
    for (const server of servers) {
      server.close();
      server.closeAllConnections();
    }
  }
  try {
    const auth = config.admin && await new Auth(join(dataDir, 'users.json')).init(config.admin);
    const artifacts = new Artifacts({runs:join(dataDir, 'runs'), specs:join(dataDir, 'specs'), choices:join(dataDir, 'choices')});
    const demo = config.demo ? createDemoShopServer() : undefined;
    const shop = demo && (publicUrls.shop ?? await listen(demo.server, ports.shop));
    if (demo && publicUrls.shop) await listen(demo.server, ports.shop);
    // Requests between services stay on loopback. Browsers use the public addresses.
    const internalApi = await listen(createApiServer({
      dataDir:join(dataDir, 'sessions'), ingestKey, readToken:apiToken, trustProxy,
      onDelete:id => artifacts.remove(id),
      allowedOrigins:[...(shop ? [shop] : []), ...[...targets.values()].map(target => target.recordedOrigin)],
      ...(databaseUrl && {databaseUrl}), ...(config.maxStorageBytes && {maxStorageBytes:config.maxStorageBytes}), ...(config.retentionDays && {retentionDays:config.retentionDays}), ...(log && {log})
    }), ports.api);
    const internalWeb = await listen(dashboard({
      api:internalApi, shop, artifacts, auth, apiToken, publicUrl:publicUrls.web, targets, trustProxy, log
    }), ports.web);
    const api = publicUrls.api ?? internalApi;
    const web = publicUrls.web ?? internalWeb;
    demo?.setRecorderEndpoints({api, web, ingestKey});
    return {shop, api, web, close, apiToken};
  } catch (e) { close(); throw e; }
}
