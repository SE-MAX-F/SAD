const { request: normal } = require('../fixtures/normal');

const places = [normal.conditions.origin, normal.conditions.destination];
const identities = [
  { label: '未填写', value: null },
  { label: '学生', value: 'student' },
  { label: '教职工', value: 'staff' },
];

const initialForm = {
  originIndex: -1,
  destinationIndex: -1,
  departureIntent: 'now',
  date: '',
  time: '',
  identityIndex: 0,
  luggage: '',
  departureOrigin: 'default',
  durationPreference: false,
};

function normalForm() {
  const conditions = normal.conditions;
  return {
    originIndex: 0,
    destinationIndex: 1,
    departureIntent: 'scheduled',
    date: conditions.departure_at.slice(0, 10),
    time: conditions.departure_at.slice(11, 16),
    identityIndex: identities.findIndex((item) => item.value === conditions.identity_category),
    luggage: conditions.luggage,
    departureOrigin: 'user',
    durationPreference: true,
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

function prepareConditions(form) {
  const origin = places[form.originIndex];
  const destination = places[form.destinationIndex];
  if (!origin || !destination) return { error: '请选择出发地和目的地。' };
  if (origin.place_id === destination.place_id) return { error: '请选择不同的出发地和目的地。' };

  const scheduled = form.departureIntent === 'scheduled';
  const departureAt = scheduled ? scheduledTime(form.date, form.time) : null;
  if (scheduled && !departureAt) return { error: '请选择有效的出发日期和时间。' };

  const identity = identities[form.identityIndex]?.value || null;
  const luggage = form.luggage.trim() || null;
  const conditionOrigins = { origin: 'user', destination: 'user', departure_at: form.departureOrigin };
  if (identity) conditionOrigins.identity_category = 'user';
  if (luggage) conditionOrigins.luggage = 'user';
  if (form.durationPreference) conditionOrigins.preferences = 'user';

  return {
    conditions: {
      origin,
      destination,
      ...(scheduled ? { departure_at: departureAt } : {}),
      timezone: 'Asia/Shanghai',
      identity_category: identity,
      luggage,
      preferences: form.durationPreference ? ['duration_s'] : [],
    },
    interaction_context: {
      departure_intent: form.departureIntent,
      condition_origins: conditionOrigins,
    },
  };
}

module.exports = { places, identities, initialForm, normalForm, prepareConditions };
