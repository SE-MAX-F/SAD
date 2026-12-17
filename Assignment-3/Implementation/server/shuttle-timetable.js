import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultFeedbackDatabase } from './feedback/store.js';
import { readShuttleTimetable } from './maintenance/trips.js';

export function handleShuttleTimetable(_request, response) {
  const filename = resolve(process.env.JIGO_MAINTENANCE_DB ?? defaultFeedbackDatabase);
  let database;
  response.set('Cache-Control', 'no-store');
  try {
    if (existsSync(filename)) {
      database = new DatabaseSync(filename, { readOnly: true });
      database.exec('PRAGMA busy_timeout = 5000; BEGIN');
    }
    return response.json(readShuttleTimetable(database));
  } catch (error) {
    console.error(`读取班车时刻表失败 ${error.message}`);
    return response.status(503).json({ message: '班车时刻表暂时不可用，请稍后重试。' });
  } finally {
    database?.close();
  }
}
