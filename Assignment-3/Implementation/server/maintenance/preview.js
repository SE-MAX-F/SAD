import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { createFeedbackReviewRouter, createFeedbackRouter } from '../feedback/routes.js';
import { createFeedbackStore, defaultFeedbackDatabase } from '../feedback/store.js';
import { handleQuery, handleQueryBodyError } from '../query.js';
import { handleGuide, handleGuideVersion } from '../result-handlers.js';
import { getResult } from '../result-access.js';
import { createDraftRouter } from './drafts.js';
import { createPreviewSamples, feedbackDemoScenario } from './preview-samples.js';
import { createPublisher } from './publication.js';
import { todayInShanghai } from './review.js';
import { createTimetableStore } from './timetable-store.js';
import { createMaintenanceWebRouter } from './web-router.js';

const host = '127.0.0.1';
const port = Number(process.env.JIGO_MAINTENANCE_PORT ?? 3001);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('JIGO_MAINTENANCE_PORT 必须是 0 到 65535 的整数。');
}

const extractionMode = process.env.JIGO_MAINTENANCE_EXTRACTION ?? 'live';
if (extractionMode !== 'live' && extractionMode !== 'sample') {
  throw new Error('JIGO_MAINTENANCE_EXTRACTION 必须是 live 或 sample。');
}

const databasePath = resolve(process.env.JIGO_MAINTENANCE_DB ?? defaultFeedbackDatabase);
mkdirSync(dirname(databasePath), { recursive: true });
const database = new DatabaseSync(databasePath);
database.exec('PRAGMA busy_timeout = 5000');
const runPublish = createPublisher(databasePath);
try {
  await runPublish({ action: 'init' });
} catch (error) {
  database.close();
  throw new Error('无法初始化演示公开版本库，请检查 Python 和数据库路径。', { cause: error });
}
process.env.JISHICHUFA_PLAN_DATA = databasePath;
const { readDraftBase, sampleModel } = createPreviewSamples(runPublish, extractionMode);
const feedbackStore = createFeedbackStore(database);
const timetableStore = createTimetableStore(database);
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
app.get('/maintenance/feedback-demo-scenario', authorizePreview, (_request, response) => response.json(feedbackDemoScenario));
app.get('/api/v1/admin/timetable', authorizePreview, (_request, response) => {
  response.set('Cache-Control', 'no-store');
  return response.json(timetableStore.list());
});
app.post('/api/v1/admin/timetable/trips', authorizePreview, express.json(), (request, response) => {
  try {
    return response.status(201).json({ trip: timetableStore.create(request.body) });
  } catch (error) {
    return response.status(error.status ?? 400).json({ message: error.message });
  }
});
app.put('/api/v1/admin/timetable/trips/:id', authorizePreview, express.json(), (request, response) => {
  try {
    return response.json({ trip: timetableStore.update(request.params.id, request.body) });
  } catch (error) {
    return response.status(error.status ?? 400).json({ message: error.message });
  }
});
app.delete('/api/v1/admin/timetable/trips/:id', authorizePreview, (request, response) => {
  try {
    return response.json(timetableStore.remove(request.params.id));
  } catch (error) {
    return response.status(error.status ?? 400).json({ message: error.message });
  }
});
app.post('/api/v1/queries', authorizePreview, express.json(), handleQuery, handleQueryBodyError);
app.get('/api/v1/results/:result_id/guides', authorizePreview, handleGuide);
app.get('/api/v1/plans/:plan_id/versions/:version_id/status', authorizePreview, handleGuideVersion);
app.get('/api/v1/admin/query-results/:result_id/ride-labels', authorizePreview, (request, response) => {
  response.set('Cache-Control', 'no-store');
  const result = getResult(request, response);
  if (!result) return;
  const rideLabels = Object.fromEntries(Object.entries(result.guides ?? {}).map(([itineraryId, rides]) => [
    itineraryId, rides.map(({ step_index, line_name, from_name, to_name }) => ({ step_index, line_name, from_name, to_name })),
  ]));
  return response.json({ ride_labels: rideLabels });
});
app.use('/api/v1/admin/feedback', createFeedbackReviewRouter({
  store: feedbackStore,
  authorizeMaintenance: authorizePreview,
  reviewerFor: () => '本机维护员',
}));
app.use('/api/v1/admin', createDraftRouter({
  database,
  authorizeMaintenance: authorizePreview,
  readDraftBase,
  getCheckDate: (draftId) => draftId === 'publish-demo' ? todayInShanghai() : '2026-11-18',
  extractionModel: sampleModel,
  runPublish,
}));
app.use('/api/v1', authorizePreview, createFeedbackRouter(feedbackStore));

const server = app.listen(port, host);
server.once('listening', () => {
  const actualPort = server.address().port;
  console.log(`维护后台本机预览 http://${host}:${actualPort}/maintenance/?draft=publish-demo`);
});
server.once('error', (error) => {
  database.close();
  console.error(`维护预览启动失败 ${error.message}`);
  process.exitCode = 1;
});
