import express from 'express';
import { createFeedbackRouter } from './feedback/routes.js';
import { createFeedbackStore, openFeedbackDatabase } from './feedback/store.js';
import { handleQuery, handleQueryBodyError } from './query.js';
import { generateTimetableConditions, importTimetable } from './timetable.js';
import { recognizeTimetable } from './timetable-ocr.js';
import { handleShuttleTimetable } from './shuttle-timetable.js';
import { handleBoardingWalk, handleJourneyComparison } from './journey-comparison.js';
import { handleJourneyPlaces } from './journey-places.js';
import { handleParse } from './parse.js';
import { handleTranscribe } from './speech.js';
import { handleExplanation, handleGuide, handleGuideAnswer, handleGuideVersion } from './result-handlers.js';

const app = express();
const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT 必须是 1 到 65535 的整数。');
}
const feedbackDatabase = openFeedbackDatabase();

app.get('/', (_request, response) => {
  response.sendFile('status.html', { root: import.meta.dirname });
});

app.get('/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.get('/api/v1/shuttle-timetable', handleShuttleTimetable);
app.get('/api/v1/journey-places', handleJourneyPlaces);
app.post('/api/v1/journey-comparison', express.json(), handleJourneyComparison, handleQueryBodyError);
app.post('/api/v1/boarding-walk', express.json({ limit: '4kb' }), handleBoardingWalk, handleQueryBodyError);
app.post('/api/v1/queries', express.json(), handleQuery, handleQueryBodyError);
app.post('/api/v1/timetables/imports', express.json(), importTimetable, handleQueryBodyError);
app.post('/api/v1/timetables/ocr', express.json({ limit: '7mb' }), recognizeTimetable, handleQueryBodyError);
app.post('/api/v1/timetables/:timetable_id/conditions', express.json(), generateTimetableConditions, handleQueryBodyError);
app.post('/api/v1/ai/parse', express.json(), handleParse, handleQueryBodyError);
app.post('/api/v1/ai/transcribe', express.json({ limit: '2mb' }), handleTranscribe, handleQueryBodyError);
app.get('/api/v1/results/:result_id/guides', handleGuide);
app.post('/api/v1/results/:result_id/explanations', express.json(), handleExplanation, handleQueryBodyError);
app.post('/api/v1/results/:result_id/guide-answers', express.json(), handleGuideAnswer, handleQueryBodyError);
app.get('/api/v1/plans/:plan_id/versions/:version_id/status', handleGuideVersion);
app.use('/api/v1', createFeedbackRouter(createFeedbackStore(feedbackDatabase)));

app.listen(port, host, (error) => {
  if (error) {
    feedbackDatabase.close();
    console.error(`后端启动失败 ${error.message}`);
    process.exitCode = 1;
    return;
  }

  console.log(`济时出发后端运行于 http://${host}:${port}`);
});
