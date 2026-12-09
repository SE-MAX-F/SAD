import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isObject, nowInShanghai } from './query.js';
import { completeModel } from './model.js';

const route = JSON.parse(readFileSync(new URL('../query-design/data/demo-route.json', import.meta.url), 'utf8'));
const placeIds = new Set(['CAMPUS-JD', 'CAMPUS-SP', 'HUB-HQ-RAIL']);
const places = new Map(route.places.filter(place => placeIds.has(place.place_id))
  .map(place => [place.name, {
    place_id: place.place_id, name: place.name, longitude: place.longitude,
    latitude: place.latitude, coordinate_system: place.coordinate_system, selection_source: 'manual',
  }]));
const airport = '虹桥机场';
const catalog = [...places.keys(), airport];
const metadataFields = ['identity_category', 'luggage', 'preferences', 'departure_mode'];
const intents = ['route_query', 'modify_query', 'arrival_check', 'guide_question', 'unclear'];
const operations = new Map();

function fingerprint(body) {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

function projectKnown(form) {
  const input = Object.fromEntries(metadataFields.filter(key => form[key] != null).map(key => [key, form[key]]));
  for (const field of ['origin', 'destination']) {
    const name = typeof form[field] === 'string' ? form[field] : form[field]?.name;
    if (catalog.includes(name)) input[field] = name;
  }
  for (const prefix of ['departure', 'latest_arrival']) {
    const at = form[prefix + '_at'];
    const date = form[prefix + '_date'] ?? at?.slice(0, 10);
    const time = form[prefix + '_time'] ?? at?.slice(11, 16);
    if (typeof date === 'string') input[prefix + '_date'] = date;
    if (typeof time === 'string') input[prefix + '_time'] = time;
  }
  return input;
}

function mergeForm(known, origins, parsed) {
  const form = { ...known };
  const provenance = { ...origins };
  for (const field of parsed.clear_fields) {
    delete form[field];
    delete provenance[field];
    if (field.endsWith('_date') || field.endsWith('_time')) {
      const at = field.replace(/_(date|time)$/, '_at');
      delete form[at];
      delete provenance[at];
    }
  }
  for (const prefix of ['departure', 'latest_arrival']) {
    const date = prefix + '_date';
    const time = prefix + '_time';
    if (Object.hasOwn(parsed.changes, date) || Object.hasOwn(parsed.changes, time)) {
      const unchanged = projectKnown(known);
      for (const field of [date, time]) {
        if (!parsed.clear_fields.includes(field) && unchanged[field] != null) form[field] = unchanged[field];
      }
      if (prefix === 'departure' && Object.hasOwn(parsed.changes, date)
          && !Object.hasOwn(parsed.changes, time) && origins.departure_at === 'default') delete form[time];
      delete form[prefix + '_at'];
      delete provenance[prefix + '_at'];
    }
  }
  for (const [field, value] of Object.entries(parsed.changes)) {
    form[field] = ['origin', 'destination'].includes(field) ? places.get(value) ?? value : value;
    provenance[field] = 'user';
  }
  return { form, provenance };
}

function toQueryConditions(form, date, useNow) {
  const conditions = { origin: form.origin, destination: form.destination, timezone: 'Asia/Shanghai' };
  for (const field of metadataFields) {
    if (form[field] !== undefined) conditions[field] = form[field];
  }
  if (!useNow) {
    conditions.departure_at = form.departure_at
      ?? `${form.departure_date ?? date}T${form.departure_time}:00+08:00`;
  }
  if (form.latest_arrival_at || form.latest_arrival_time) {
    const arrivalDate = form.latest_arrival_date ?? conditions.departure_at?.slice(0, 10) ?? date;
    conditions.latest_arrival_at = form.latest_arrival_at ?? `${arrivalDate}T${form.latest_arrival_time}:00+08:00`;
  }
  return conditions;
}

export async function handleParse(request, response) {
  const body = request.body ?? {};
  const { query_id, request_revision, parse_operation_id, text, selection } = body;
  const known = body.known_conditions ?? {};
  const origins = body.condition_origins ?? {};
  if (![query_id, parse_operation_id, text].every(value => typeof value === 'string' && value.trim())
      || !Number.isSafeInteger(request_revision) || request_revision < 1
      || !isObject(known) || !isObject(origins) || text.length > 500
      || ['departure_at', 'latest_arrival_at'].some(field => known[field] != null && typeof known[field] !== 'string')) {
    return response.status(400).json({ error_code: 'INVALID_PARSE_REQUEST' });
  }
  const meta = { query_id, request_revision, parse_operation_id };
  if (/(?:姓名|学号|身份证|手机号|电话|微信号)\s*[:：]?\s*[\p{L}\d]{2,}|(?<!\d)1[3-9]\d{9}(?!\d)|\S+@\S+\.\S+/u.test(text)) {
    return response.status(400).json({ ...meta, error_code: 'PERSONAL_INFORMATION', message: '请删除个人信息后重试，或使用手动表单。' });
  }
  const key = JSON.stringify([query_id, parse_operation_id]);
  const signature = fingerprint(body);
  const existing = operations.get(key);
  if (existing) {
    if (signature !== existing.signature) return response.status(409).json({ ...meta, error_code: 'PARSE_OPERATION_CONFLICT' });
    const { status, payload } = await existing.pending;
    return response.status(status).json(payload);
  }
  if (operations.size >= 256) return response.status(503).json({ ...meta, error_code: 'PARSE_BUSY', recovery: 'manual_form' });
  const pending = parseRequest(body, meta, known, origins, selection);
  operations.set(key, { signature, pending });
  setTimeout(() => operations.delete(key), 15 * 60_000).unref();
  const { status, payload } = await pending;
  return response.status(status).json(payload);
}

async function parseRequest(body, meta, known, origins, selection) {
  const { text, query_id, request_revision } = body;
  const reference_now = nowInShanghai();
  const today = reference_now.slice(0, 10);
  try {
    const projected = projectKnown(known);
    if (typeof projected.luggage === 'string') delete projected.luggage;
    const pending = body.pending_question;
    const { output } = await completeModel('parse', {
      text, reference_now, timezone: 'Asia/Shanghai', place_catalog: catalog,
      known_conditions: projected,
      pending_question: isObject(pending) ? { field: pending.field } : null,
    });
    const { intent, guide_topics, ride_segment_hint } = output;
    if (!intents.includes(intent) || !Array.isArray(guide_topics)
        || guide_topics.some(topic => !['boarding', 'reservation'].includes(topic))
        || (ride_segment_hint != null && typeof ride_segment_hint !== 'string')) throw new Error('MODEL_OUTPUT_INVALID');
    const changedCourse = [...Object.keys(output.changes), ...output.clear_fields].find(field =>
      origins[field] === 'course' || (/^departure_(date|time)$/.test(field) && origins.departure_at === 'course')
      || (/^latest_arrival_(date|time)$/.test(field) && origins.latest_arrival_at === 'course'));
    const locked = changedCourse || (output.departure_intent === 'now' && origins.departure_at === 'course' ? 'departure_at' : null);
    const { form, provenance } = locked ? { form: known, provenance: origins } : mergeForm(known, origins, output);
    const explicitlyNow = !locked && output.departure_intent === 'now';
    if (explicitlyNow && form.departure_mode !== 'earliest') {
      for (const field of ['departure_at', 'departure_date', 'departure_time']) {
        delete form[field];
        delete provenance[field];
      }
    }
    let state = 'needs_input';
    let clarification = null;
    let query_request = null;
    const question = (field, text, options = []) => ({ field, question: text, options });
    const clearedTime = output.clear_fields.some(field => ['departure_time', 'departure_date'].includes(field));
    const nowAllowed = form.departure_mode !== 'earliest' && provenance.departure_at !== 'course';
    const useNow = nowAllowed && !clearedTime && !form.departure_at && !form.departure_time
      && !(form.departure_date > today) && !(form.latest_arrival_date > today)
      && !(form.latest_arrival_at?.slice(0, 10) > today)
      && (explicitlyNow || !/凌晨|早上|上午|中午|下午|傍晚|晚上|下课后|明天|后天|周[一二三四五六日天]/.test(text));
    const departure_intent = useNow ? 'now' : 'scheduled';
    if (intent === 'guide_question') {
      if (isObject(selection) && typeof selection.result_id === 'string') state = 'guide_ready';
      else clarification = question('selection', '请先选择要查看的行程。');
    } else if (intent === 'unclear') clarification = question('intent', '你想查询路线，还是查看乘车攻略？');
    else if (locked) clarification = question(locked, '这项条件来自课表，请在表单确认是否更改。', ['保留课表条件', '手动修改']);
    else if (form.origin === airport || form.destination === airport
        || output.unsupported_conditions.some(item => item.code === 'place_out_of_scope')) state = 'out_of_scope';
    else if (output.unsupported_conditions.length) state = 'unsupported_condition';
    else if (output.ambiguities.length) {
      const item = output.ambiguities[0];
      clarification = question(item.field, item.question, item.candidates);
    } else if (!isObject(form.origin)) clarification = question('origin', '请指定出发地点。');
    else if (!isObject(form.destination)) clarification = question('destination', '请指定目的地。');
    else if (!useNow && !form.departure_at && !form.departure_time) clarification = question('departure_time', '请补充出发时刻。');
    else if (form.latest_arrival_date && !form.latest_arrival_at && !form.latest_arrival_time) {
      clarification = question('latest_arrival_time', '请补充最晚到达的钟点。');
    } else {
      state = 'query_ready';
      query_request = { query_id, request_revision, conditions: toQueryConditions(form, today, useNow),
        interaction_context: { condition_origins: provenance, departure_intent, place_precision: body.place_precision } };
    }
    return { status: 200, payload: {
      ...meta, state, intent, form_conditions: form, condition_origins: provenance, departure_intent,
      query_request, clarification, unsupported_conditions: output.unsupported_conditions,
      ...(state === 'guide_ready' ? { selection, guide_topics, ride_segment_hint } : {}),
      ...(state === 'out_of_scope' ? { supported_places: [...places.keys()] } : {}),
    } };
  } catch (error) {
    return { status: error.killed ? 504 : 502, payload: {
      ...meta, error_code: 'PARSE_UNAVAILABLE', recovery: 'manual_form', message: '解析服务暂不可用，请重试或使用手动表单。',
    } };
  }
}
