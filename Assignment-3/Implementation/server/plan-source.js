import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultFeedbackDatabase } from './feedback/store.js';

// 按请求识别已初始化的公开库，允许先启动小程序服务，再启动维护后台。
export function planSource() {
  if (process.env.JISHICHUFA_PLAN_DATA) return resolve(process.env.JISHICHUFA_PLAN_DATA);
  const path = resolve(process.env.JIGO_MAINTENANCE_DB ?? defaultFeedbackDatabase);
  if (!existsSync(path)) return null;
  const store = new DatabaseSync(path, { readOnly: true });
  try {
    const ready = store.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='published_plan_versions'").get();
    return ready ? path : null;
  } finally {
    store.close();
  }
}
