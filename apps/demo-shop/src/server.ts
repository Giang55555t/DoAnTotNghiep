import { createDemoShopServer } from './app.js';
import type { ShopMode } from './store.js';

const port = Number(process.env['PORT'] ?? '3000');
const rawMode = process.env['DEMO_SHOP_MODE'];
const mode: ShopMode = rawMode === 'fixed' ? 'fixed' : 'buggy';

const { server } = createDemoShopServer(mode);
server.listen(port, '127.0.0.1', () => {
  console.log(`Demo Shop listening at http://127.0.0.1:${port} (mode=${mode})`);
});
