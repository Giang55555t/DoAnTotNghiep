import { start } from './start.mjs';
let app;
try { app = await start(); } catch (error) {
  console.error(error.code === 'EADDRINUSE' ? 'Port already in use: ' + error.port : error.message);
  process.exit(1);
}
console.log('Demo Shop', app.shop ?? 'off', '\nDashboard', app.web, '\nAPI', app.api);
function stop() {
  app.close();
  // A replay in progress owns a browser, so do not wait for it indefinitely.
  setTimeout(() => process.exit(0), 5000).unref();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
if (process.argv.includes('--sample')) {
  if (!app.shop || app.apiToken) console.error('Sample: requires the Demo Shop without AUTH');
  else {
    const {sample} = await import('./sample.mjs');
    await sample(app).catch(e => console.error('Sample:', e.message));
  }
}
