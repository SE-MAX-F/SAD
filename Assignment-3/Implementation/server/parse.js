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
const placeAliases = new Map([
  ['嘉定校区', '同济大学嘉定校区'], ['同济嘉定校区', '同济大学嘉定校区'],
  ['四平校区', '同济大学四平路校区'], ['四平路校区', '同济大学四平路校区'], ['同济四平路校区', '同济大学四平路校区'],
  ['虹桥火车站', '上海虹桥火车站'], ['上海虹桥站', '上海虹桥火车站'],
]);
const metadataFields = ['identity_category', 'luggage', 'preferences', 'departure_mode'];
const intents = ['route_query', 'modify_query', 'arrival_check', 'guide_question', 'unclear'];
const operations = new Map();

function fingerprint(body) {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

function knownSelectedPoint(point) {
  return point?.coordinate_system === 'GCJ-02' && Number.isFinite(point.longitude) && Number.isFinite(point.latitude) &&
    typeof point.name === 'string' && point.name.trim() && point.name.length <= 120;
}

function projectKnown(form) {
  const input = Object.fromEntries(metadataFields.filter(key => form[key] != null).map(key => [key, form[key]]));
  for (const field of ['origin', 'destination']) {
    const name = typeof form[field] === 'string' ? form[field] : form[field]?.name;
    if (catalog.includes(name) || knownSelectedPoint(form[field])) input[field] = name;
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
    provenance[field] = 'user';
    if (field === 'origin' || field === 'destination') {
      const other = field === 'origin' ? 'destination' : 'origin';
      const confirmed = [known[field], known[other]].find(point => knownSelectedPoint(point) && point.name === value);
      form[field] = confirmed ?? places.get(value) ?? places.get(placeAliases.get(value)) ?? value;
    } else {
      form[field] = value;
    }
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
  const { query_id, request_revision, parse_operation_id, text } = body;
  const known = body.known_conditions ?? {};
  const origins = body.condition_origins ?? {};
  if (![query_id, parse_operation_id, text].every(value => typeof value === 'string' && value.trim())
      || !Number.isSafeInteger(request_revision) || request_revision < 1
      || !isObject(known) || !isObject(origins) || text.length > 500
      || (body.allow_place_search != null && typeof body.allow_place_search !== 'boolean')
      || (body.course_lower_bound != null && !Number.isFinite(Date.parse(body.course_lower_bound)))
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
  const pending = parseRequest(body, meta, known);
  operations.set(key, { signature, pending });
  setTimeout(() => operations.delete(key), 15 * 60_000).unref();
  const { status, payload } = await pending;
  return response.status(status).json(payload);
}

// 明确的钟点和已收录的地点可直接校验，仍走同一套条件合并与课表冲突处理。
function explicitReply(text, pending, answers, placeCatalog) {
  const field = pending?.field;
  const value = text.trim();
  const valid = (key, input) => typeof input === 'string' && (
    (['departure_time', 'latest_arrival_time'].includes(key) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input)) ||
    (['origin', 'destination'].includes(key) && placeCatalog.includes(input)));
  const changes = {};
  if (Array.isArray(pending?.items)) {
    if (!isObject(answers) || !pending.items.length) return null;
    for (const item of pending.items) {
      if (!valid(item?.field, answers[item?.field])) return null;
      changes[item.field] = answers[item.field];
    }
  } else {
    if (!valid(field, value)) return null;
    changes[field] = value;
  }
  return {
    intent: 'route_query', changes, clear_fields: [], ambiguities: [],
    guide_topics: [], ride_segment_hint: null, unsupported_conditions: [],
  };
}

async function parseRequest(body, meta, known) {
  const reference_now = nowInShanghai();
  try {
    const projected = projectKnown(known);
    if (typeof projected.luggage === 'string') delete projected.luggage;
    const pending = body.pending_question;
    const placeCatalog = [...new Set([...catalog, ...[projected.origin, projected.destination].filter(Boolean)])];
    const reply = explicitReply(body.text, pending, body.clarification_answers, placeCatalog);
    if (body.clarification_answers != null && !reply) {
      return { status: 400, payload: { ...meta, error_code: 'INVALID_CLARIFICATION' } };
    }
    if (reply) return { status: 200, payload: { ...meta, ...resolveParse(body, reply, reference_now) } };
    const { output } = await completeModel('parse', {
      text: body.text, reference_now, timezone: 'Asia/Shanghai', place_catalog: placeCatalog,
      known_conditions: projected, ...(body.allow_place_search ? { allow_place_search: true } : {}),
      pending_question: isObject(pending) ? { field: pending.field,
        fields: Array.isArray(pending.items) ? pending.items.map(item => item?.field) : undefined } : null,
    });
    const { intent, guide_topics, ride_segment_hint } = output;
    if (!intents.includes(intent) || !Array.isArray(guide_topics)
        || guide_topics.some(topic => !['boarding', 'reservation'].includes(topic))
        || (ride_segment_hint != null && typeof ride_segment_hint !== 'string')) throw new Error('MODEL_OUTPUT_INVALID');
    return { status: 200, payload: { ...meta, ...resolveParse(body, output, reference_now) } };
  } catch (error) {
    return { status: error.killed ? 504 : 502, payload: {
      ...meta, error_code: 'PARSE_UNAVAILABLE', recovery: 'manual_form', message: '解析服务暂不可用，请重试或使用手动表单。',
    } };
  }
}

function sourceField(field) {
  return field.replace(/_(date|time)$/, '_at');
}

// 仅生成备选条件。地点可以沿用，课表时间和来源须在用户选择后一起解除。
function withoutCourse(known, origins) {
  const form = { ...known };
  const provenance = { ...origins };
  for (const [field, source] of Object.entries(origins)) {
    if (source !== 'course') continue;
    delete provenance[field];
    if (field === 'origin' || field === 'destination') {
      provenance[field] = 'user';
    } else {
      delete form[field];
      if (field.endsWith('_at')) {
        delete form[field.replace(/_at$/, '_date')];
        delete form[field.replace(/_at$/, '_time')];
      }
    }
  }
  if (origins.departure_at === 'course' && form.departure_mode === 'earliest') delete form.departure_mode;
  return { form, provenance };
}

export function resolveParse(body, output, referenceNow) {
  const { known_conditions: known = {}, condition_origins: origins = {} } = body;
  const projected = projectKnown(known);
  const changes = Object.fromEntries(Object.entries(output.changes).filter(([key, value]) =>
    origins[sourceField(key)] !== 'course' ||
      projected[key] !== (['origin', 'destination'].includes(key) ? placeAliases.get(value) ?? value : value)));
  const ambiguousFields = body.allow_place_search ? output.ambiguities.map(item => item.field) : [];
  const changed = [...Object.keys(changes), ...output.clear_fields, ...ambiguousFields]
    .find(key => origins[sourceField(key)] === 'course');
  const merged = mergeForm(known, origins, { ...output, changes });
  const proposed = buildParseResult(body, output, referenceNow, merged);
  const now = output.departure_intent === 'now';
  const proposedForm = proposed.form_conditions;
  const draftDeparture = proposed.place_queries && (proposedForm.departure_at ??
    (proposedForm.departure_date && proposedForm.departure_time
      ? proposedForm.departure_date + 'T' + proposedForm.departure_time + ':00+08:00' : null));
  const newTime = proposed.query_request?.conditions.departure_at ?? draftDeparture;
  const early = body.course_lower_bound && (now || (newTime && Date.parse(newTime) < Date.parse(body.course_lower_bound)));
  const late = proposed.clarification?.code === 'invalid_time_order' && origins.latest_arrival_at === 'course';
  const departureConflict = early || (now && origins.departure_at === 'course');
  const arrivalConflict = late || (now && origins.latest_arrival_at === 'course');
  if (!changed && !departureConflict && !arrivalConflict) return proposed;
  if (['out_of_scope', 'unsupported_condition'].includes(proposed.state)) return proposed;
  if (['guide_question', 'unclear'].includes(output.intent) || (!body.allow_place_search && output.ambiguities.length)) {
    return { ...proposed, form_conditions: known, condition_origins: origins,
      departure_intent: body.departure_intent ?? 'scheduled' };
  }

  const independent = withoutCourse(known, origins);
  const alternative = buildParseResult(body, output, referenceNow,
    mergeForm(independent.form, independent.provenance, output));
  return {
    state: 'needs_input', intent: output.intent, form_conditions: known, condition_origins: origins,
    departure_intent: body.departure_intent ?? 'scheduled', query_request: null,
    clarification: { field: changed || (departureConflict ? 'departure_at' : 'latest_arrival_at'),
      code: 'course_conflict', question: '这次出行要沿用课表条件吗？',
      options: ['保留课表条件', '解除课表限制'] },
    course_alternative: alternative, unsupported_conditions: [],
  };
}

function missingConditions(form, ambiguities, useNow, queries) {
  const fields = new Map();
  const add = (field, question, options = []) => {
    if (!fields.has(field)) fields.set(field, { field, question, options });
  };
  for (const item of ambiguities) {
    if (!queries[item.field]) add(item.field, item.question, item.candidates);
  }
  if (!isObject(form.origin) && !queries.origin) {
    add('origin', '从哪里出发？', [...places.keys()].filter(name => name !== form.destination?.name));
  }
  if (!isObject(form.destination) && !queries.destination) {
    add('destination', '想去哪里？', [...places.keys()].filter(name => name !== form.origin?.name));
  }
  if (!useNow && !form.departure_at && !form.departure_time) add('departure_time', '请补充出发时刻。');
  if (form.latest_arrival_date && !form.latest_arrival_at && !form.latest_arrival_time) {
    add('latest_arrival_time', '请补充最晚到达的钟点。');
  }
  const items = [...fields.values()];
  if (items.length < 2) return items[0] || null;
  // 保留原来单项补问的字段，支持新页面一次展示和提交全部必要项。
  return { ...items[0], question: items.map(item => item.question).join(' '), items };
}

function placeQueries(form, ambiguities) {
  const queries = {};
  const unresolved = field => typeof form[field] === 'string' ? [form[field]] : [];
  for (const field of ['origin', 'destination']) {
    const terms = ambiguities.find(item => item.field === field)?.candidates || unresolved(field);
    if (terms.length) {
      queries[field] = [...new Set(terms)];
      delete form[field];
    }
  }
  return queries;
}

function buildParseResult(body, output, referenceNow, { form, provenance }) {
  const { text, query_id, request_revision, selection } = body;
  const { intent, guide_topics, ride_segment_hint } = output;
  const allowPlaceSearch = body.allow_place_search === true && ['route_query', 'modify_query', 'arrival_check'].includes(intent);
  const queries = allowPlaceSearch ? placeQueries(form, output.ambiguities) : {};
  const needsPlace = Object.keys(queries).length > 0;
  const today = referenceNow.slice(0, 10);
  const explicitlyNow = output.departure_intent === 'now';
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
  const useNow = nowAllowed && (explicitlyNow || !clearedTime) && !form.departure_at && !form.departure_time
    && !(form.departure_date > today) && !(form.latest_arrival_date > today)
    && !(form.latest_arrival_at?.slice(0, 10) > today)
    && (explicitlyNow || !/凌晨|早上|上午|中午|下午|傍晚|晚上|下课后|明天|后天|周[一二三四五六日天]/.test(text));
  const departure_intent = useNow ? 'now' : 'scheduled';
  if (needsPlace && !useNow && form.departure_time && !form.departure_at && !form.departure_date) {
    form.departure_date = today;
  }
  if (needsPlace && form.latest_arrival_time && !form.latest_arrival_date) {
    form.latest_arrival_date = form.departure_at?.slice(0, 10) || form.departure_date || today;
  }
  if (intent === 'guide_question') {
    if (isObject(selection) && typeof selection.result_id === 'string') state = 'guide_ready';
    else clarification = question('selection', '请先选择要查看的行程。');
  } else if (intent === 'unclear') clarification = question('intent', '你想查询路线，还是查看乘车攻略？');
  else if (!allowPlaceSearch && (form.origin === airport || form.destination === airport
      || output.unsupported_conditions.some(item => item.code === 'place_out_of_scope'))) state = 'out_of_scope';
  else if (output.unsupported_conditions.length) state = 'unsupported_condition';
  else clarification = missingConditions(form, output.ambiguities, useNow, queries);
  if (!clarification && state === 'needs_input' && needsPlace) {
    clarification = { ...question(Object.keys(queries)[0], '请先确认地点。'), code: 'place_search_required' };
  }
  const timeReady = useNow || form.departure_at || form.departure_time;
  if (state === 'needs_input' && (!clarification || (needsPlace && timeReady))) {
    const conditions = toQueryConditions(form, today, useNow);
    if (conditions.latest_arrival_at && Date.parse(conditions.latest_arrival_at) < Date.parse(conditions.departure_at ?? referenceNow)) {
      clarification = { ...question('latest_arrival_time', '最晚到达时间早于出发时间，请修改出发时间或到达限制。'),
        code: 'invalid_time_order' };
    } else if (!clarification) {
      state = 'query_ready';
      const precision = { ...body.place_precision };
      for (const field of ['origin', 'destination']) {
        if (Object.hasOwn(output.changes, field) && provenance[field] !== 'course') delete precision[field];
      }
      query_request = { query_id, request_revision, conditions,
        interaction_context: { condition_origins: provenance, departure_intent, place_precision: precision } };
    }
  }
  return {
    state, intent, form_conditions: form, condition_origins: provenance, departure_intent,
    query_request, clarification, unsupported_conditions: output.unsupported_conditions,
    ...(needsPlace && state === 'needs_input' ? { place_queries: queries } : {}),
    ...(state === 'guide_ready' ? { selection, guide_topics, ride_segment_hint } : {}),
    ...(state === 'out_of_scope' ? { supported_places: [...places.keys()] } : {}),
  };
}
