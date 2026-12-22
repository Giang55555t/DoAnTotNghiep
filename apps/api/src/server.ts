import { createApiServer } from './app.js';

const port = Number(process.env['API_PORT'] ?? 4000);
const databaseUrl = process.env['API_DATABASE_URL'];
const dataDir = process.env['API_DATA_DIR'];
const server = createApiServer({
  ...(databaseUrl && { databaseUrl }),
  ...(dataDir && { dataDir })
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Session API listening at http://127.0.0.1:${port}`);
});
