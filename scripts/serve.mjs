import { start } from './start.mjs';
const app = await start();
console.log('Demo Shop', app.shop, '\nDashboard', app.web, '\nAPI', app.api);
process.once('SIGINT', app.close);
process.once('SIGTERM', app.close);
if (process.argv.includes('--sample')) {
  const {sample} = await import('./sample.mjs');
  await sample(app).catch(e => console.error('Sample:', e.message));
}
