import { once } from 'node:events';
import { join } from 'node:path';
import { createApiServer } from '../apps/api/dist/app.js';
import { createDemoShopServer } from '../apps/demo-shop/dist/app.js';
import { dashboard } from '../apps/web/server.mjs';

export async function start({dataDir = process.env.API_DATA_DIR || '.data', databaseUrl = process.env.API_DATABASE_URL, temporary = false} = {}) {
  const servers = [];
  async function listen(server, port) {
    server.listen(temporary ? 0 : port, '127.0.0.1');
    await once(server, 'listening');
    servers.push(server);
    return 'http://127.0.0.1:' + server.address().port;
  }
  function close() {
    for (const server of servers) {
      server.close();
      server.closeAllConnections();
    }
  }
  try {
    const shopServer = createDemoShopServer();
    const shop = await listen(shopServer.server, 3000);
    const api = await listen(createApiServer({dataDir:join(dataDir,'sessions'), databaseUrl, allowedOrigins:[shop]}), 4000);
    const web = await listen(dashboard({api, shop, dataDir:join(dataDir,'runs')}), 3100);
    shopServer.setRecorderEndpoints({api, web});
    return {shop, api, web, close};
  } catch (e) { close(); throw e; }
}
