import { createApiServer } from './app.js';

const port = Number(process.env['API_PORT'] ?? 4000);
const databaseUrl = process.env['API_DATABASE_URL'];
const dataDir = process.env['API_DATA_DIR'];
const ingestKey = process.env['INGEST_KEY'];
const readToken = process.env['API_TOKEN'];
if (process.env['NODE_ENV'] === 'production' && !(ingestKey && readToken)) {
  throw new Error('INGEST_KEY and API_TOKEN are required in production');
}
const server = createApiServer({
  ...(ingestKey && { ingestKey }),
  ...(readToken && { readToken }),
  ...(databaseUrl && { databaseUrl }),
  ...(dataDir && { dataDir })
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Session API listening at http://127.0.0.1:${port}`);
});
