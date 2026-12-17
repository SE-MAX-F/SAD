import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { planSource } from './plan-source.js';
import { readShuttleTimetable } from './maintenance/trips.js';

export function handleShuttleTimetable(_request, response) {
  let database;
  response.set('Cache-Control', 'no-store');
  try {
    const filename = planSource();
    if (filename && /\.json$/i.test(filename)) {
      const { plans } = JSON.parse(readFileSync(filename, 'utf8'));
      return response.json(readShuttleTimetable(null, plans));
    }
    if (filename) {
      database = new DatabaseSync(filename, { readOnly: true });
      database.exec('PRAGMA busy_timeout = 5000; BEGIN');
      if (!database.prepare("SELECT 1 FROM sqlite_schema WHERE name='published_plan_versions'").get()) {
        throw new Error('指定的数据库尚未初始化公开版本。');
      }
    }
    return response.json(readShuttleTimetable(database));
  } catch (error) {
    console.error(`读取班车时刻表失败 ${error.message}`);
    return response.status(503).json({ message: '班车时刻表暂时不可用，请稍后重试。' });
  } finally {
    database?.close();
  }
}
