const { request: normal } = require('../fixtures/normal');
const { campusPlaces } = require('../fixtures/courses-v1');
const { validCoordinates } = require('./coordinates');

const hongqiaoRail = {
  place_id: 'HUB-HQ-RAIL', name: '上海虹桥火车站', longitude: 121.320081, latitude: 31.193964,
  coordinate_system: 'GCJ-02', selection_source: 'manual',
};
const places = [normal.conditions.origin, normal.conditions.destination, campusPlaces['3'], campusPlaces['1'], hongqiaoRail];
const preferenceLabels = {
  duration_s: '最早到达', travel_s: '耗时最短', total_fare_fen: '费用', walk_distance_m: '步行距离', transfer_count: '换乘次数',
};
const identities = [
  { label: '未填写', value: null },
  { label: '学生', value: 'student' },
  { label: '教职工', value: 'staff' },
];

// 定位仅保留在内存中。新建查询沿用原定位时间，15 分钟后失效。
function activeLocation(form, now = Date.now()) {
  const fix = form.locationFix;
  return fix && form.departureIntent === 'now' && !form.departureCleared &&
    !form.courseSources.origin && !form.courseLowerBound &&
    fix.index === form.originIndex && validCoordinates(fix.latitude, fix.longitude) &&
    Number.isFinite(fix.receivedAt) && now >= fix.receivedAt && now - fix.receivedAt < 15 * 60_000 ? fix : null;
}

// AI 与课表接口继续接收目录地点。只有正式行程请求使用本次授权的实际点。
function withQueryLocation(payload, form) {
  const origin = payload.conditions?.origin;
  const place = places[form.originIndex];
  const fix = activeLocation(form);
  if (origin && place?.place_id === origin.place_id && fix &&
      payload.interaction_context?.departure_intent === 'now' && !payload.conditions.departure_at &&
      payload.conditions.departure_mode !== 'earliest' && payload.interaction_context.condition_origins?.origin !== 'course' &&
      payload.interaction_context.condition_origins?.departure_at !== 'course') {
    return { ...payload, conditions: { ...payload.conditions, origin: {
      ...origin, latitude: fix.latitude, longitude: fix.longitude,
      coordinate_system: 'GCJ-02', selection_source: 'authorized_location',
    } } };
  }
  if (origin?.selection_source === 'authorized_location') {
    const reference = places.find(item => item.place_id === origin.place_id);
    if (reference) return { ...payload, conditions: { ...payload.conditions, origin: reference } };
  }
  return payload;
}

function canChooseIdentity(response) {
  if (response?.overall_state === 'results') return response.can_add_identity === true;
  const issues = response?.field_issues;
  return response?.overall_state === 'needs_input' && issues?.length === 1 &&
    issues[0].field === 'identity_category' && issues[0].code === 'required';
}

const initialForm = {
  originIndex: -1,
  destinationIndex: -1,
  originPoint: null,
  destinationPoint: null,
  departureIntent: 'now',
  date: '',
  time: '',
  identityIndex: 0,
  luggage: '',
  departureOrigin: 'default',
  departureCleared: false,
  preferences: [],
  preferenceNotes: [],
  departureMode: 'fixed',
  courseLowerBound: '',
  arrivalDate: '',
  arrivalTime: '',
  courseSources: {},
};

function normalForm() {
  const conditions = normal.conditions;
  return {
    ...initialForm,
    originIndex: 0,
    destinationIndex: 1,
    departureIntent: 'scheduled',
    date: conditions.departure_at.slice(0, 10),
    time: conditions.departure_at.slice(11, 16),
    identityIndex: identities.findIndex((item) => item.value === conditions.identity_category),
    luggage: conditions.luggage,
    departureOrigin: 'user',
    preferences: conditions.preferences.slice(),
  };
}

function scheduledTime(date, time) {
  const value = date + 'T' + time + ':00+08:00';
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:00\+08:00$/.test(value)) return null;
  const millis = Date.parse(value);
  if (!Number.isFinite(millis)) return null;
  const shanghai = new Date(millis + 8 * 3600000).toISOString();
  return shanghai.slice(0, 16) === value.slice(0, 16) ? value : null;
}

function selectedPlace(form, field) {
  return form[field + 'Point'] || places[form[field + 'Index']];
}

function placeFields(field, point) {
  const index = places.findIndex(place => place.place_id === point?.place_id);
  const hasCoordinates = point?.coordinate_system === 'GCJ-02' &&
    Number.isFinite(point.longitude) && Number.isFinite(point.latitude);
  return { [field + 'Index']: index, [field + 'Point']: index < 0 && hasCoordinates ? point : null };
}

function prepareConditions(form) {
  const origin = selectedPlace(form, 'origin');
  const destination = selectedPlace(form, 'destination');
  if (!origin && !destination) return { error: '请选择出发地和目的地。' };
  if (!origin) return { error: '请选择出发地。' };
  if (!destination) return { error: '请选择目的地。' };
  if ((origin.place_id && origin.place_id === destination.place_id) ||
      (origin.longitude === destination.longitude && origin.latitude === destination.latitude)) return { error: '请选择不同的出发地和目的地。' };

  const scheduled = form.departureIntent === 'scheduled';
  const departureAt = scheduled ? scheduledTime(form.date, form.time) : null;
  if (form.departureCleared) return { error: '请补填出发时间或明确选择现在出发。' };
  if (scheduled && !departureAt) return { error: '请选择有效的出发日期和时间。' };
  if (!scheduled && (form.departureMode === 'earliest' || form.courseLowerBound)) {
    return { error: '请保留最早可离开时刻或修改出发条件。' };
  }
  if (departureAt && form.courseLowerBound && departureAt < form.courseLowerBound) {
    return { error: '出发时间不能早于课程给出的最早可离开时刻。' };
  }
  const arrivalAt = form.arrivalDate || form.arrivalTime ? scheduledTime(form.arrivalDate, form.arrivalTime) : null;
  if ((form.arrivalDate || form.arrivalTime) && !arrivalAt) return { error: '请补齐有效的最晚到达日期和时间。' };
  if (!scheduled && form.departureOrigin === 'default' && arrivalAt &&
      form.arrivalDate > new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)) {
    return { error: '已保留未来到达限制，请选择出发日期和时间。' };
  }
  if (departureAt && arrivalAt && departureAt > arrivalAt) return { error: '出发时间不能晚于最晚到达时间。' };

  const identity = identities[form.identityIndex]?.value || null;
  const luggage = form.luggage.trim() || null;
  const conditionOrigins = { origin: 'user', destination: 'user', departure_at: form.departureOrigin };
  if (identity) conditionOrigins.identity_category = 'user';
  if (luggage) conditionOrigins.luggage = 'user';
  if (form.preferences.length || form.preferenceNotes.length) conditionOrigins.preferences = 'user';
  if (form.departureMode === 'earliest') conditionOrigins.departure_mode = form.departureOrigin;
  if (arrivalAt) conditionOrigins.latest_arrival_at = 'user';
  const placePrecision = {};
  for (const [field, source] of Object.entries(form.courseSources)) {
    if (!source) continue;
    conditionOrigins[field] = 'course';
    if (field === 'origin' || field === 'destination') placePrecision[field] = 'campus';
  }

  return withQueryLocation({
    conditions: {
      origin,
      destination,
      ...(scheduled ? { departure_at: departureAt } : {}),
      ...(form.departureMode === 'earliest' ? { departure_mode: 'earliest' } : {}),
      ...(arrivalAt ? { latest_arrival_at: arrivalAt } : {}),
      timezone: 'Asia/Shanghai',
      identity_category: identity,
      luggage,
      preferences: form.preferences.slice(),
    },
    interaction_context: {
      departure_intent: form.departureIntent,
      condition_origins: conditionOrigins,
      ...(Object.keys(placePrecision).length ? { place_precision: placePrecision } : {}),
    },
  }, form);
}

function editForm(form, patch) {
  patch = {
    ...('originIndex' in patch ? { originPoint: null } : {}),
    ...('destinationIndex' in patch ? { destinationPoint: null } : {}),
    ...patch,
  };
  const courseSources = { ...form.courseSources };
  if (!('courseSources' in patch)) {
    if ('originIndex' in patch) delete courseSources.origin;
    if ('destinationIndex' in patch) delete courseSources.destination;
    if (['date', 'time', 'departureIntent'].some((key) => key in patch && patch[key] !== form[key])) delete courseSources.departure_at;
    if ('departureMode' in patch && patch.departureMode !== form.departureMode) delete courseSources.departure_mode;
    if ('arrivalDate' in patch || 'arrivalTime' in patch) delete courseSources.latest_arrival_at;
  }
  const next = { ...form, courseSources, ...patch };
  if (('originIndex' in patch && !('locationFix' in patch)) || !activeLocation(next)) delete next.locationFix;
  return next;
}

function nowConflict(form) {
  if (form.courseLowerBound || form.departureMode === 'earliest') return 'earliest';
  if (form.departureIntent === 'scheduled' && (form.date || form.time)) return 'scheduled';
  return '';
}

const nowPatch = {
  departureIntent: 'now', departureOrigin: 'user', departureMode: 'fixed', departureCleared: false,
};
const clearDeparturePatch = {
  departureIntent: 'scheduled', departureOrigin: 'user', departureCleared: true, time: '',
};

module.exports = {
  places, identities, canChooseIdentity, preferenceLabels, initialForm, normalForm, scheduledTime, prepareConditions, editForm,
  nowConflict, nowPatch, clearDeparturePatch, selectedPlace, placeFields, activeLocation, withQueryLocation,
};
