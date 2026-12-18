const naturalFixture = require('../fixtures/natural-v1');
const courseFixture = require('../fixtures/courses-v1');
const { generateCourseForm } = require('../domain/timetable');
const { placeFields, selectedPlace, identities, scheduledTime, activeLocation } = require('../domain/conditions');
const config = require('../config/runtime');
const { requestJson } = require('./http');

// 页面消费本地表单结果，HTTP 交换字段由正式适配器转换。
const naturalInput = {
  ...naturalFixture,
  source: '自然语言合成输入 · ' + naturalFixture.version,
};

const apiNaturalSource = '自然语言 · 正式解析';

function parseContext(form) {
  const known = {
    origin: selectedPlace(form, 'origin'), destination: selectedPlace(form, 'destination'),
    identity_category: identities[form.identityIndex]?.value, luggage: form.luggage || undefined,
    preferences: form.preferences.slice(), departure_mode: form.departureMode,
    departure_date: form.departureIntent === 'scheduled' ? form.date || undefined : undefined,
    departure_time: form.departureIntent === 'scheduled' ? form.time || undefined : undefined,
    latest_arrival_date: form.arrivalDate || undefined, latest_arrival_time: form.arrivalTime || undefined,
  };
  const origins = { departure_at: form.departureOrigin };
  const precision = {};
  for (const field of Object.keys(form.courseSources)) {
    origins[field] = 'course';
    if (field === 'origin' || field === 'destination') precision[field] = 'campus';
  }
  if (origins.departure_at === 'course') known.departure_at = scheduledTime(form.date, form.time) || undefined;
  if (origins.latest_arrival_at === 'course') {
    known.latest_arrival_at = scheduledTime(form.arrivalDate, form.arrivalTime) || undefined;
  }
  return { known_conditions: known, condition_origins: origins, place_precision: precision,
    departure_intent: form.departureIntent, course_lower_bound: form.courseLowerBound || undefined };
}

function readTime(conditions, prefix) {
  const at = conditions[prefix + '_at'];
  return [conditions[prefix + '_date'] ?? at?.slice(0, 10) ?? '',
    conditions[prefix + '_time'] ?? at?.slice(11, 16) ?? ''];
}

async function parseNatural({ text, answers, form, pending, correlation }, allowPlaceSearch = false) {
  let result;
  try {
    result = await requestJson(wx, config, '/api/v1/ai/parse', 'POST', {
      ...parseContext(form), ...correlation, text, pending_question: pending?.protocol,
      ...(allowPlaceSearch ? { allow_place_search: true } : {}),
      ...(answers ? { clarification_answers: answers } : {}),
    });
  } catch (error) {
    if (error.status === 502 || error.status === 503 || error.status === 504) {
      throw new Error('暂时无法解析这句话。输入已保留，请重试或在下方手动填写。');
    }
    throw error;
  }
  if (Object.keys(correlation).some(key => result[key] !== correlation[key])) {
    throw new Error('解析响应与当前操作不一致，请重试。');
  }
  if (result.clarification?.code === 'course_conflict') {
    if (result.state !== 'needs_input' || result.query_request || !result.course_alternative) {
      throw new Error('未能核对课表条件，请重新发送需求。');
    }
    return { courseConflict: parseResult(result.course_alternative, form, correlation, true) };
  }
  return parseResult(result, form, correlation);
}

function parseResult(result, form, correlation, releaseCourse = false) {
  if (result.state === 'out_of_scope') throw new Error('地点超出收录范围，请修改需求或使用手动表单。');
  if (result.state !== 'query_ready' && result.state !== 'needs_input') {
    throw new Error('暂无法处理这项需求，请修改输入或使用手动表单。');
  }
  const conditions = result.form_conditions;
  const request = result.query_request;
  const question = result.clarification;
  if (!conditions || (result.state === 'query_ready' && (!request?.conditions ||
      request.query_id !== correlation.query_id || request.request_revision !== correlation.request_revision)) ||
      (result.state === 'needs_input' && !question?.question)) {
    throw new Error('解析接口缺少当前条件，请重试。');
  }
  if (question?.options?.includes('保留课表条件')) throw new Error(question.question);
  const [date, time] = readTime(result.departure_intent === 'now' ? conditions : request?.conditions ?? conditions, 'departure');
  const [arrivalDate, arrivalTime] = readTime(request?.conditions ?? conditions, 'latest_arrival');
  const patch = {
    ...placeFields('origin', conditions.origin),
    ...placeFields('destination', conditions.destination),
    identityIndex: Math.max(0, identities.findIndex(item => item.value === conditions.identity_category)),
    luggage: conditions.luggage || '', preferences: conditions.preferences ?? [], preferenceNotes: [],
    departureIntent: result.departure_intent, departureMode: conditions.departure_mode ?? 'fixed',
    departureOrigin: result.condition_origins?.departure_at ?? (time ? 'user' : 'default'),
    departureCleared: result.departure_intent === 'scheduled' && !time,
    date: result.departure_intent === 'now' && !releaseCourse ? form.date : date,
    time: result.departure_intent === 'now' && !releaseCourse ? form.time : time,
    arrivalDate, arrivalTime, courseSources: releaseCourse ? {} : form.courseSources,
    ...(releaseCourse ? { courseLowerBound: '', timetableSource: '' } : {}),
  };
  // 未显式改选起点时保留本机定位。解析回执的 user 来源表示本轮明确填写了起点。
  const fix = activeLocation(form);
  if (fix && patch.originIndex === form.originIndex && result.condition_origins?.origin !== 'user' &&
      !releaseCourse && result.departure_intent === 'now') patch.locationFix = fix;
  return {
    patch, request, placeQueries: result.place_queries,
    question: question && question.code !== 'place_search_required' ? { text: question.question, protocol: question } : null,
  };
}

const parseJourneyNatural = input => parseNatural(input, true);

const courseInput = {
  version: courseFixture.version,
  source: '课次合成输入 · ' + courseFixture.version,
  campuses: Object.entries(courseFixture.campusPlaces).map(([code, place]) => ({ code, name: place.name })),
  load(sample) {
    const courses = courseFixture.courses.map((course) => ({ ...course }));
    if (sample === 'missing') courses[courses.length - 1].start_time = '';
    return courses;
  },
  generate(courses, previousId, targetId, form) {
    return generateCourseForm(courses, previousId, targetId, form, courseFixture.campusPlaces);
  },
};

module.exports = { naturalInput, courseInput, parseNatural, parseJourneyNatural, apiNaturalSource };
