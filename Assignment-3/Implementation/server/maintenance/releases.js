import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { json, Router } from 'express';
import { managedTrips, publicCatalog, record, typesByPlan, validateTrip } from './trips.js';
import { todayInShanghai } from './review.js';
import { verifyExtraction } from './extractions/extract.js';
import { completeModel } from '../model.js';
import { nowInShanghai } from '../query.js';
import { previewConditions, sampleNotice } from './preview-samples.js';

const seconds = time => Number(time.slice(0, 2)) * 3600 + Number(time.slice(3)) * 60;
const title = { fixed_shuttle: '定班车', teacher_shuttle: '教师班车', beian_bus: '北安跨线' };
const meta = new Set(['revision', 'origin_version', 'updated_at', 'id', 'type', 'announcement']);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const currentPlans = db => db.prepare('SELECT plan_json FROM published_plan_versions WHERE is_current=1 ORDER BY plan_id')
  .all().map(row => JSON.parse(row.plan_json));

function reject(message, status = 422) {
  throw Object.assign(new Error(message), { status });
}

function changes(draft, published) {
  return Object.keys(draft).filter(k => !meta.has(k) && !isDeepStrictEqual(draft[k], published?.[k]));
}

// 草稿与线路分别保留版本。即使两条班次同刻出发，也只按稳定的班次编号定位。
function board(db) {
  const plans = currentPlans(db);
  const current = publicCatalog(db, plans);
  const pending = [];
  for (const draft of managedTrips(db, current)) {
    const prior = current.trips.find(t => t.id === draft.id);
    const fields = changes(draft, prior);
    if (prior && prior.type !== draft.type) fields.push('type');
    if (!fields.length) continue;
    pending.push({ kind: 'trip', id: draft.id, type: draft.type, prior, draft, fields,
      summary: title[draft.type] + ' · ' + (prior ? prior.departure_start + ' → ' : '新增 ') + draft.departure_start });
  }
  for (const row of db.prepare('SELECT * FROM maintenance_trip_rules').all()) {
    const prior = current.rules[row.type];
    const draft = { ...prior, ...record(row) };
    const fields = changes(draft, prior);
    if (fields.length) pending.push({ kind: 'rule', id: row.type, type: row.type, prior, draft, fields,
      summary: title[row.type] + ' · 车型规则' });
  }
  return { plans, current, pending };
}

function applyRules(plan, d) {
  if (!d.source_rule?.trim() || !d.eligibility?.trim() || !d.reservation?.trim() || !d.fare?.trim()
    || ![d.student_fen, d.staff_fen].every(v => Number.isSafeInteger(v) && v >= 0)
    || !['student', 'staff', 'campus', 'public'].includes(d.access) || !['none', 'student', 'all'].includes(d.booking)) {
    reject('请补齐车型的计价、乘车资格、预约和规则来源。');
  }
  if (d.access === 'public' && d.student_fen !== d.staff_fen) reject('公众票价须一致，分身份收费请先设置乘车资格。');
  if ((d.booking !== 'none' && /无需预约|免预约乘车/.test(d.reservation)) ||
      (d.booking === 'none' && /须预约|必须预约|需提前预约/.test(d.reservation))) reject('预约条件和预约说明冲突。');
  plan.eligibility_state = d.access === 'public' ? 'unrestricted' : 'restricted';
  plan.allowed_identity_categories = { public: [], campus: ['student', 'staff'], student: ['student'], staff: ['staff'] }[d.access];
  plan.credential_note = [d.eligibility, d.boarding_note].filter(Boolean).join('。');
  plan.reservation_state = d.booking === 'none' ? 'not_required' : 'required';
  plan.reservation_exempt_identities = d.booking === 'student' ? ['staff'] : [];
  plan.reservation_channel = d.booking === 'none' ? null : d.reservation;
  plan.reservation_deadline_rule = null;
  const fare = plan.fare_components[0];
  fare.amount_fen = d.student_fen;
  fare.amount_fen_by_identity = { staff: d.staff_fen };
  fare.note = d.fare;
  const { revision, type, ...rules } = d;
  plan.shuttle_rules = rules;
}

function applyTrip(plan, item, catalog, today) {
  const { draft: d, prior, id } = item;
  const { error } = validateTrip(d);
  if (error) reject(error);
  const ref = prior ?? catalog.trips.find(t => t.type === d.type);
  if (!ref || ['type', 'origin', 'destination', 'boarding_stop', 'alighting_stop'].some(k => d[k] !== ref[k])) {
    reject('当前车型只支持已收录的方向和上下车点。请先补齐新线路的站点坐标、步行和换乘资料。');
  }
  if (!d.valid_from || !d.valid_to || d.valid_from < plan.valid_from || d.valid_to > plan.valid_to) {
    reject('班次日期须在当前线路有效期内（' + plan.valid_from + ' 至 ' + plan.valid_to + '）。');
  }
  if (d.valid_to < today) reject('班次适用期已过，请重新核对。');
  if (!d.duration_min || !d.duration_max) reject('请补充预计车程，再试算到达时间。');
  if (d.holiday_policy !== 'follow_weekdays') reject('请按公告逐日录入节假日的加班或停班日期，并将默认规则设为沿用每周运行日。');
  if (prior && d.origin_version && !prior.origin_version) reject('原班次已变动，请重读公开版本。', 409);
  if (!prior && d.origin_version) reject('原班次的公开编号已变动，请核对当前班次后重新编辑。', 409);
  const leg = plan.legs[0];
  const old = leg.trips.find(t => t.trip_id === id);
  const calId = 'MAINT-' + id;
  plan.calendars ??= {};
  plan.calendars[calId] = {
    valid_from: d.valid_from, valid_to: d.valid_to, weekdays: d.weekdays, note: d.calendar_note,
    exceptions: Object.fromEntries(d.exceptions.map(x => [x.date, x.action])),
  };
  const window = d.departure_kind === 'when_full';
  const note = window ? '坐满发车 ' + d.departure_start + '–' + d.departure_end + '，按时段开始前到站、最晚发车估算。' : '';
  const trip = {
    ...old, trip_id: id, service_run_key: old?.service_run_key ?? ('RUN-' + id),
    calendar_id: calId, departure_time_official: d.departure_start,
    departure_offset_s: seconds(d.departure_start),
    arrival_offset_s: seconds(d.departure_end || d.departure_start) + d.duration_max * 60,
    route_note: note + d.route_note, intermediate_stops: d.stops,
    timetable: { departure_kind: d.departure_kind, departure_end: d.departure_end, route_note: d.route_note,
      duration_min: d.duration_min, duration_max: d.duration_max, source: d.source, trip_note: d.trip_note },
  };
  if (old) Object.assign(old, trip);
  else leg.trips.push(trip);
  leg.trips.sort((a, b) => a.departure_offset_s - b.departure_offset_s);
}

function proposal(db, selection, today) {
  const { plans, current, pending } = board(db);
  const item = pending.find(x => x.kind === selection.kind && x.id === selection.id);
  if (!item || item.draft.revision !== selection.revision) reject('草稿已变动或已发布，请刷新列表。', 409);
  const base = plans.find(p => typesByPlan[p.plan_id] === item.type);
  if (!base || base.legs.length !== 1) reject('当前线路没有可用于试算的公开方案。');
  const plan = structuredClone(base);
  if (item.kind === 'rule') applyRules(plan, item.draft);
  else applyTrip(plan, item, current, today);
  const match = base.version_id.match(/^(.*-)(\d+)$/);
  if (!match) reject('当前版本号无法递增，请检查版本记录。');
  plan.version_id = match[1] + (Number(match[2]) + 1);
  plan.itinerary_id = plan.version_id.replace(/^V-/, 'I-');
  const fingerprint = hash([item, plans.map(p => p.version_id), plan]);
  return { item, plan, base: base.version_id, fingerprint };
}

export function createReleaseRouter({ database: db, runPublish, authorizeMaintenance, extractionModel, getCheckDate = todayInShanghai }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS maintenance_release_checks (
      ticket TEXT PRIMARY KEY, selection TEXT NOT NULL, fingerprint TEXT NOT NULL, checked_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS maintenance_releases (
      ticket TEXT PRIMARY KEY, plan_id TEXT NOT NULL, version_id TEXT NOT NULL,
      summary TEXT NOT NULL, published_at TEXT NOT NULL, snapshot TEXT NOT NULL
    ) STRICT;
  `);
  const router = Router();
  router.use(authorizeMaintenance, (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, json({ limit: '96kb' }));
  router.get('/', (_req, res) => {
    const { pending, current } = board(db);
    const history = db.prepare(`SELECT p.plan_id, p.version_id, p.published_at, p.change_summary AS summary, r.snapshot
      FROM published_plan_versions p LEFT JOIN maintenance_releases r
      ON p.plan_id=r.plan_id AND p.version_id=r.version_id
      WHERE r.ticket IS NOT NULL OR EXISTS (SELECT 1 FROM published_plan_versions old
        WHERE old.plan_id=p.plan_id AND old.rowid < p.rowid)
      ORDER BY p.rowid DESC LIMIT 50`).all().map(({snapshot,...row})=>({...row, ...JSON.parse(snapshot || '{}')}));
    res.json({ pending, current, history, sample: sampleNotice, mode: extractionModel ? 'sample' : 'live',
      date: previewConditions.departure_at.slice(0, 10) });
  });
  router.post('/extract', async (req, res) => {
    const text = req.body?.text;
    if (typeof text !== 'string' || !text.trim() || text.length > 8000) reject('请粘贴 8000 字以内的公告原文。');
    const paragraphs = text.split(/\r?\n/).map(p => p.trim()).filter(Boolean);
    try {
      const { output } = await (extractionModel ?? completeModel)('extract', {
        plan_id: 'announcement', direction: '按公告原文提取', paragraphs,
      });
      res.json(verifyExtraction(output, paragraphs));
    } catch {
      res.status(502).json({ message: extractionModel ? '样例模式仅支持示例公告。可改用手动录入。' : 'AI 暂时无法提取。已保留原文，可重试或手动录入。' });
    }
  });
  router.post('/preview', async (req, res) => {
    const { kind, id, revision, date, time, identity, verified } = req.body ?? {};
    if (verified !== true) reject('请先核对原文和修改内容。');
    if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date))
      || new Date(date).toISOString().slice(0,10) !== date || typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
      || !['student', 'staff'].includes(identity)) reject('请填写试算日期、时间和乘车身份。');
    const selection = { kind, id, revision };
    const { base, fingerprint, plan } = proposal(db, selection, getCheckDate());
    if (date < plan.valid_from || date > plan.valid_to) reject('试算日期须在当前线路有效期内。');
    const conditions = { ...previewConditions, departure_at: date + 'T' + time + ':00+08:00', identity_category: identity };
    const result = await runPublish({ action: 'preview_plan', plan, conditions, base_version_id: base });
    if (result.state !== 'ready') reject(result.message ?? '未完成试算，请重新检查。');
    if (proposal(db, selection, getCheckDate()).fingerprint !== fingerprint) reject('试算期间资料已更改，请重新检查。', 409);
    const ticket = randomUUID();
    db.prepare('INSERT INTO maintenance_release_checks VALUES (?, ?, ?, ?)')
      .run(ticket, JSON.stringify({ ...selection, date, time, identity }), fingerprint, nowInShanghai());
    res.json({ ...result, ticket, base, version: plan.version_id, plan_id: plan.plan_id });
  });
  router.post('/publish', (req, res) => {
    const { ticket } = req.body ?? {};
    if (typeof ticket !== 'string' || !ticket) reject('请先检查并试算当前修订。');
    const receipt = () => db.prepare('SELECT plan_id, version_id, summary, published_at FROM maintenance_releases WHERE ticket=?').get(ticket);
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!receipt()) {
        const check = db.prepare('SELECT * FROM maintenance_release_checks WHERE ticket=?').get(ticket);
        if (!check) reject('请先检查并试算当前修订。', 409);
        const selection = JSON.parse(check.selection);
        const { base, item, plan, fingerprint } = proposal(db, selection, getCheckDate());
        if (check.fingerprint !== fingerprint) reject('试算后资料已变化，请重新检查。', 409);
        const at = nowInShanghai();
        const changed = db.prepare('UPDATE published_plan_versions SET is_current=0 WHERE plan_id=? AND version_id=? AND is_current=1')
          .run(plan.plan_id, base);
        if (changed.changes !== 1) reject('公开版本已更改，请重新检查。', 409);
        db.prepare(`INSERT INTO published_plan_versions(plan_id, version_id, is_current, plan_json, change_summary, published_at)
          VALUES (?, ?, 1, ?, ?, ?)`).run(plan.plan_id, plan.version_id, JSON.stringify(plan), item.summary, at);
        db.prepare('INSERT INTO maintenance_releases VALUES (?, ?, ?, ?, ?, ?)').run(ticket, plan.plan_id,
          plan.version_id, item.summary, at, JSON.stringify({ base, item, selection, checked_at: check.checked_at }));
        if (item.kind === 'trip') db.prepare('UPDATE maintenance_trips SET origin_version=? WHERE id=?').run(plan.version_id, item.id);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    res.json({ state: 'published', ...receipt() });
  });
  router.use((error, _req, res, _next) => {
    const status = error.status ?? 500;
    res.status(status).json({ message: status === 500 ? '操作未完成，请重新读取发布记录。' :
      error.type ? '请求内容过长或格式有误。' : error.message });
  });
  return router;
}
