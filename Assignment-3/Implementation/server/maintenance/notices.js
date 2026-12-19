import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { json, Router } from 'express';
import { runPythonJson } from '../query.js';
import { managedTrips, publicCatalog, validateTrip } from './trips.js';

const script = fileURLToPath(new URL('../../timetable-ocr/notice.py', import.meta.url));
const recognize = image => runPythonJson(['-B', script], { image_base64: image }, 90_000,
  process.env.JIGO_OCR_PYTHON || 'python');

function problem(message, status = 422) {
  throw Object.assign(new Error(message), { status });
}

function catalog(db) {
  const current = publicCatalog(db);
  return { current: current.trips, managed: managedTrips(db, current) };
}

function sameRoute(row, trip) {
  if (trip.type !== 'teacher_shuttle') return true;
  if (row.color === 'black') return /中环/.test(trip.route_note);
  return /内环/.test(trip.route_note);
}

// 按方向、运行日、时刻和走向关联。不能用发车时刻单独匹配两个 17:20。
export function inspectRow(row, group, { current, managed }) {
  const template = current.find(t => t.type === row.type);
  const issues = [...row.issues];
  if (!template || group.points.length !== 2) issues.push('上下车点不全，请手动核对');
  if (!row.duration) issues.push('请补充车程范围');
  if (issues.length) return { blocked: issues.join('，') };
  const origin = row.reverse ? template.destination : template.origin;
  const destination = row.reverse ? template.origin : template.destination;
  const overlaps = t => t.type === row.type && t.origin === origin && t.destination === destination
    && t.departure_start === row.start && (!row.weekdays.length || row.weekdays.some(d => t.weekdays.includes(d)));
  const overlapping = managed.filter(overlaps);
  const previous = current.find(t => overlaps(t) && sameRoute(row, t));
  if (previous && !overlapping.some(t => t.id === previous.id && sameRoute(row, t))) {
    return { blocked: '原班次已有改时或调整路线的草稿，请先处理', id: previous.id };
  }
  const matches = overlapping.filter(t => sameRoute(row, t));
  if (matches.length > 1 || (!matches.length && overlapping.some(t =>
    t.type !== 'teacher_shuttle' || !/中环|内环/.test(t.route_note)))) return { blocked: '同刻班次有冲突，请手动核对' };
  const match = matches[0];
  if (match && (match.departure_kind !== (row.end ? 'when_full' : 'fixed')
      || (row.weekdays.length && row.weekdays.some(day => !match.weekdays.includes(day))))) {
    return { blocked: '发车方式或运行日有冲突，请手动核对' };
  }
  const live = match && current.find(t => t.id === match.id);
  if (match && (!live || Object.keys(live).some(key => key !== 'origin_version' && !isDeepStrictEqual(live[key], match[key])))) {
    return { blocked: '已有待发布草稿，请先处理', id: match.id };
  }
  const days = row.weekdays.length ? row.weekdays : template.weekdays;
  const reference = current.find(t => t.type === row.type && isDeepStrictEqual(t.weekdays, days));
  const weekdays = match?.weekdays ?? days;
  const exceptions = match?.exceptions ?? reference?.exceptions ?? [];
  const points = row.reverse ? [group.points[1], group.points[0]] : [template.boarding_stop, template.alighting_stop];
  const data = {
    type: row.type, origin, destination,
    boarding_stop: match?.boarding_stop ?? points[0], alighting_stop: match?.alighting_stop ?? points[1],
    departure_kind: row.end ? 'when_full' : 'fixed', departure_start: row.start, departure_end: row.end,
    valid_from: match?.valid_from ?? template.valid_from, valid_to: match?.valid_to ?? template.valid_to,
    weekdays, exceptions, holiday_policy: match?.holiday_policy ?? 'follow_weekdays',
    calendar_note: match?.calendar_note || (row.weekdays.length ? row.period : '按同线路每周运行日核对'),
    duration_min: row.duration[0], duration_max: row.duration[1],
    route_note: match?.route_note || row.route, stops: match?.stops ?? row.stops,
    trip_note: [...new Set([...(match?.trip_note || '').split('\n'), row.quote])]
      .filter(s => s && s !== '预计车程为原查询库中的演示估算。').join('\n'),
  };
  return { id: match?.id, revision: match?.revision ?? 0, data, version: template.origin_version,
    previous: match ? [match.duration_min, match.duration_max] : null };
}

function prepare(table, db) {
  const base = catalog(db);
  return table.rows.map(row => inspectRow(row, table.groups.find(g => g.type === row.type), base));
}

function saveSelection(db, pending, selection, source) {
  const insert = db.prepare('INSERT INTO maintenance_trips (id, revision, details_json, updated_at) VALUES (?, 1, ?, ?)');
  const update = db.prepare('UPDATE maintenance_trips SET details_json=?, revision=revision+1, updated_at=? WHERE id=? AND revision=?');
  const now = new Date().toISOString();
  const ids = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    const base = catalog(db);
    for (const index of selection) {
      const row = pending.table.rows[index];
      const group = pending.table.groups.find(g => g.type === row.type);
      const candidate = inspectRow(row, group, base);
      if (candidate.blocked || !isDeepStrictEqual(candidate, pending.choices[index])) {
        problem('关联班次或草稿已变化，请重新识别并核对。', 409);
      }
      // 同一张表内也要检查重叠，避免把两列的同一班次重复导入。
      const id = candidate.id || randomUUID();
      if (ids.includes(id)) problem('选择的时刻对应同一班次，请只选一条。');
      const text = [row.quote, group.text, row.type === 'beian_bus' ? '' : pending.table.shared].filter(Boolean).join('\n');
      const announcement = { text, fields: [{ field: 'departure_time', evidence_quote: row.quote, evidence_paragraph: 1 }] };
      const { trip, error } = validateTrip({ ...candidate.data, source, announcement });
      if (error) problem(error);
      if (candidate.revision) {
        if (!update.run(JSON.stringify(trip), now, id, candidate.revision).changes) problem('班次已更新，请重新核对。', 409);
      } else {
        insert.run(id, JSON.stringify(trip), now);
        base.managed.push({ ...trip, id });
      }
      ids.push(id);
    }
    db.exec('COMMIT');
    return ids;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createNoticeRouter({ database, authorizeMaintenance, read = recognize }) {
  const router = Router();
  const previews = new Map();
  let busy = false;
  router.use(authorizeMaintenance, (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    for (const [key, value] of previews) if (value.expires < Date.now()) previews.delete(key);
    next();
  });
  router.post('/recognize', json({ limit: '7mb' }), async (req, res) => {
    const image = req.body?.image_base64;
    if (typeof image !== 'string' || !image || image.length > 6990508) problem('请选择 5 MB 以内的 PNG 或 JPEG 图片。', 400);
    if (busy) problem('上一张图片正在识别，请稍后再试。', 503);
    busy = true;
    try {
      const result = await read(image).catch(() => null);
      if (!result || result.unavailable) problem('图片识别暂不可用，请检查 OCR 环境或粘贴文字。', 503);
      if (result.error) problem(result.error);
      if (result.text.length > 8000) problem('文字超过 8000 字，请分段截图识别。');
      if (req.body.text_only === true) return res.json({ text: result.text });
      if (!result.table) return res.json(result);
      const choices = prepare(result.table, database);
      const token = randomUUID();
      if (previews.size >= 10) previews.delete(previews.keys().next().value);
      previews.set(token, { table: result.table, choices, expires: Date.now() + 20 * 60000 });
      return res.json({ ...result, token, choices });
    } finally {
      busy = false;
    }
  });
  router.post('/drafts', json({ limit: '24kb' }), (req, res) => {
    const { token, selection, source, verified } = req.body ?? {};
    const pending = previews.get(token);
    if (!pending) problem('识别结果已失效或已导入，请刷新班次后再核对。', 409);
    if (verified !== true || typeof source !== 'string' || !source.trim() || source.length > 3000) {
      problem('请填写资料来源并确认已核对所选班次。');
    }
    if (!Array.isArray(selection) || !selection.length || new Set(selection).size !== selection.length ||
        selection.some(i => !Number.isInteger(i) || !pending.choices[i] || pending.choices[i].blocked)) {
      problem('请勾选可导入的班次。');
    }
    const ids = saveSelection(database, pending, selection, source.trim());
    previews.delete(token);
    res.status(201).json({ ids });
  });
  router.use((error, _req, res, _next) => {
    res.status(error.status || 500).json({ message: error.type ? '图片过大或格式有误。' :
      error.status ? error.message : '处理未完成，请刷新后重新核对。' });
  });
  return router;
}
