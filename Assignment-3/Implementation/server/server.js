import express from 'express';
import { handleQuery, handleQueryBodyError } from './query.js';
import { generateTimetableConditions, importTimetable } from './timetable.js';

const app = express();
const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT 必须是 1 到 65535 的整数。');
}

app.get('/', (_request, response) => {
  response.sendFile('status.html', { root: import.meta.dirname });
});

app.get('/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.post('/api/v1/queries', express.json(), handleQuery, handleQueryBodyError);
app.post('/api/v1/timetables/imports', express.json(), importTimetable, handleQueryBodyError);
app.post('/api/v1/timetables/:timetable_id/conditions', express.json(), generateTimetableConditions, handleQueryBodyError);

app.listen(port, host, (error) => {
  if (error) {
    console.error(`后端启动失败 ${error.message}`);
    process.exitCode = 1;
    return;
  }

  console.log(`济时出发后端运行于 http://${host}:${port}`);
});
