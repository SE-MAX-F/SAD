import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createDraftRouter } from './drafts.js';
import { createMaintenanceWebRouter } from './web-router.js';
import { createExtractionHandler } from './extractions/extract.js';

const host = '127.0.0.1';
const port = Number(process.env.JIGO_MAINTENANCE_PORT ?? 3001);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('JIGO_MAINTENANCE_PORT 必须是 0 到 65535 的整数。');
}

const fixtureFile = new URL(
  '../../../../Assignment-2/Prototypes/high-fi/src/assets/demo-data.json',
  import.meta.url,
);
const { maintainer } = JSON.parse(readFileSync(fixtureFile, 'utf8'));
const fixture = maintainer.fixtures.normal;
const fields = Object.fromEntries(fixture.fields.map(({ key, value }) => [key, value]));
const publishedExample = {
  plan_id: 'P-DEMO-JD-SP',
  version_id: 'V-DEMO-JD-SP-1',
  origin: fields.origin,
  destination: fields.destination,
  departure_time: fields.depart,
  arrival_time: fields.arrive,
  source: { title: fixture.title, publisher: fixture.publisher, original: fixture.original },
};

const defaultDatabase = new URL('../../../../tmp/a3-maintenance-drafts/drafts.sqlite', import.meta.url);
const databasePath = resolve(process.env.JIGO_MAINTENANCE_DB ?? fileURLToPath(defaultDatabase));
mkdirSync(dirname(databasePath), { recursive: true });
const database = new DatabaseSync(databasePath);
const app = express();

function authorizePreview(request, response, next) {
  const hostHeader = `${host}:${request.socket.localPort}`;
  const origin = request.get('Origin');
  if (request.get('Host') !== hostHeader || (origin && origin !== `http://${hostHeader}`)) {
    return response.status(403).json({ state: 'forbidden', message: '请从本机预览地址打开页面。' });
  }
  return next();
}

app.use('/maintenance', authorizePreview, createMaintenanceWebRouter());
const extractionSamples = Object.fromEntries(['normal', 'missing-eligibility'].map(name => {
  const { source_snapshot, response } = JSON.parse(readFileSync(new URL(`./extractions/samples/${name}.json`, import.meta.url), 'utf8'));
  return [response.draft_id, { ...source_snapshot, draft_revision: response.draft_revision }];
}));
app.post('/api/v1/admin/drafts/:draft_id/extractions', authorizePreview, express.json(),
  createExtractionHandler({ readExtractionSource: draftId =>
    Object.hasOwn(extractionSamples, draftId) ? extractionSamples[draftId] : null }));
app.use('/api/v1/admin', createDraftRouter({
  database,
  authorizeMaintenance: authorizePreview,
  readDraftBase: (draftId) => (draftId === 'demo' ? publishedExample : null),
}));

const server = app.listen(port, host);
server.once('listening', () => {
  const actualPort = server.address().port;
  console.log(`维护草稿本机预览 http://${host}:${actualPort}/maintenance/`);
});
server.once('error', (error) => {
  database.close();
  console.error(`维护预览启动失败 ${error.message}`);
  process.exitCode = 1;
});
