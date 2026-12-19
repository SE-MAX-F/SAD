const { identities, canChooseIdentity, initialForm, prepareConditions, editForm, nowPatch, withQueryLocation, activeLocation } = require('../domain/conditions');
const { nowPayload, nowError } = require('../domain/replan');

// 只保存用户主动选择的身份值，不随表单、课表或一句话查询自动写入。
const identityKey = 'jigo.defaultRideIdentity.v1';

// 接驳请求属于本次行程，不带入 AI 解析、课表或反馈的出行条件。
function accessOptions({ conditions }) {
  return conditions?.origin?.place_id === 'CAMPUS-JD' &&
    ['CAMPUS-SP', 'HUB-HQ-RAIL'].includes(conditions.destination?.place_id)
    ? { include_access_routes: true } : {};
}

function readDefaultIdentity() {
  try {
    const saved = wx.getStorageSync(identityKey);
    return Math.max(0, identities.findIndex(item => item.value === saved));
  } catch {
    return 0;
  }
}

function newForm() {
  return { ...initialForm, identityIndex: readDefaultIdentity(), preferences: [], preferenceNotes: [], courseSources: {} };
}

function hasMatchingItinerary(candidate, response) {
  const itinerary = candidate.itinerary;
  return candidate.state === 'applicable' && itinerary?.query_id === response.query_id &&
    itinerary.plan_id === candidate.plan_id && itinerary.version_id === candidate.version_id &&
    Array.isArray(itinerary.steps) && typeof itinerary.arrive_at === 'string';
}

function hasResultPlans(response) {
  const { ranking, candidate_outcomes: candidates, conditions } = response;
  if (!Array.isArray(ranking?.ranked) || !Array.isArray(ranking.unranked) ||
      !Array.isArray(ranking.preferences_used) || !Array.isArray(candidates) || candidates.some(item => !item) ||
      !conditions?.origin || !conditions.destination) return false;
  const ids = ranking.ranked.concat(ranking.unranked);
  return ids.length > 0 && new Set(ids).size === ids.length && ids.every(id => typeof id === 'string' && id &&
    candidates.filter(candidate => candidate.itinerary?.itinerary_id === id && hasMatchingItinerary(candidate, response)).length === 1);
}

function createQueryState() {
  let form = newForm();
  let revision = 0;
  let current = null;
  let pendingNow = null;
  let editorRevision = null;
  let nowRevision = 0;
  const session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const read = () => current;
  const readForm = () => form;
  const readRevision = () => revision;

  // 只响应「修改条件」按钮，系统后退仍返回原页面。
  function requestEditor() {
    editorRevision = revision;
  }

  function consumeEditor() {
    const requested = editorRevision === revision;
    editorRevision = null;
    return requested;
  }

  function edit(patch) {
    pendingNow = null;
    form = editForm(form, patch);
    revision += 1;
    current = null;
  }

  function reset({ keepLocation = false } = {}) {
    pendingNow = null;
    const fix = keepLocation && activeLocation(form);
    form = newForm();
    if (fix) form = editForm(form, { originIndex: fix.index, locationFix: fix });
    revision += 1;
    current = null;
  }

  function rememberIdentity(enabled) {
    const value = identities[form.identityIndex]?.value;
    if (enabled && !value) return false;
    try {
      if (enabled) wx.setStorageSync(identityKey, value);
      else wx.removeStorageSync(identityKey);
      return true;
    } catch {
      return false;
    }
  }

  function start(inputSource = '', parsedRequest, allowJourneyFallback = false) {
    if (current?.status === 'loading') return { duplicate: true };
    const payload = parsedRequest ? withQueryLocation(parsedRequest, form) : prepareConditions(form);
    if (payload.error) return payload;
    pendingNow = null;
    revision += 1;
    const request = { query_id: 'Q-' + session + '-' + revision, request_revision: revision, ...payload,
      ...accessOptions(payload) };
    current = {
      request, inputSource, allowJourneyFallback, journeyMode: false, preferenceNotes: form.preferenceNotes.slice(),
      status: 'loading', response: null, selection: null, dispatched: false,
    };
    return { request };
  }

  function startWithIdentity(identity, resultId) {
    const previous = current;
    const index = identities.findIndex(item => item.value === identity);
    if (index < 1 || previous?.status !== 'complete') return {};
    if (previous.journeyMode) {
      if (previous.journey?.resultId !== resultId ||
          !previous.journey.sections.some(section => section.state === 'needs_identity')) return {};
    } else if (previous.response?.result_id !== resultId || !canChooseIdentity(previous.response)) return {};
    const { conditions, interaction_context: context, request_revision } = previous.request;
    // 复用原始时间意图、课表约束及偏好。重新查询时使用新的请求编号。
    revision = Math.max(revision, request_revision);
    form = editForm(form, { identityIndex: index });
    return start(previous.inputSource, {
      conditions: { ...conditions, identity_category: identity },
      interaction_context: { ...context, condition_origins: { ...context?.condition_origins, identity_category: 'user' } },
    }, previous.allowJourneyFallback);
  }

  function startAdjustment(candidateId) {
    const previous = current;
    const response = previous?.response;
    if (!response?.adjustment_options?.includes(candidateId)) return {};
    const adjustment = response.candidate_outcomes.find(item => item.candidate_id === candidateId)?.diagnosis?.trial_adjustment;
    const conditions = adjustment?.adjusted_conditions;
    const requestedAt = adjustment?.suggested_departure_at;
    if (!adjustment?.verified || !requestedAt || conditions?.departure_at !== requestedAt ||
        conditions.origin?.selection_source === 'authorized_location' ||
        (form.courseLowerBound && requestedAt < form.courseLowerBound) ||
        conditions.latest_arrival_at !== response.conditions.latest_arrival_at) return {};
    revision = Math.max(revision, previous.request.request_revision);
    const { request } = start(previous.inputSource, {
      conditions,
      interaction_context: { ...previous.request.interaction_context, departure_intent: 'scheduled' },
      adjustment_selection: { result_id: response.result_id, candidate_id: candidateId },
    });
    if (request) current = { ...current, previous };
    return { request };
  }

  function restoreAdjustment(request) {
    if (current?.request !== request || !current.previous) return false;
    current = current.previous;
    return true;
  }

  function claim(request) {
    if (current?.request !== request || current.status !== 'loading' || current.dispatched) return false;
    current = { ...current, dispatched: true };
    return true;
  }

  function fail(request, error) {
    if (current?.request !== request || current.status !== 'loading') return false;
    current = { ...current, status: 'failed', error };
    return true;
  }

  function useJourneyFallback(request) {
    if (current?.request !== request || current.status !== 'complete' || !current.allowJourneyFallback ||
        current.response?.overall_state !== 'out_of_scope') return false;
    current = { ...current, status: 'loading', journeyMode: true, response: null };
    return true;
  }

  function completeJourney(request, journey) {
    if (current?.request !== request || current.status !== 'loading' || !current.journeyMode) return false;
    current = { ...current, status: 'complete', journey };
    return true;
  }

  function applySort(key, payload) {
    const source = current?.journey?.comparison || current?.response;
    const ranking = source?.sort_views?.[key]?.ranking;
    if (!payload || !ranking || ranking.preferences_used[0] !== key) return false;
    const ids = new Set(source.ranking.ranked.concat(source.ranking.unranked));
    if (!ranking.ranked.concat(ranking.unranked).every(id => ids.delete(id)) || ids.size) return false;
    form = editForm(form, { preferences: ranking.preferences_used, preferenceNotes: [] });
    current = { ...current, sortKey: key, preferenceNotes: [], request: { ...current.request, ...payload } };
    return true;
  }

  function complete(request, response) {
    if (current?.request !== request || current.status !== 'loading') return false;
    if (response.query_id !== request.query_id || response.request_revision !== request.request_revision ||
        typeof response.result_id !== 'string' || !response.result_id || typeof response.overall_state !== 'string') {
      return fail(request, '返回的查询标识或结果格式有误，请重试。');
    }
    if (response.overall_state === 'results' && !hasResultPlans(response)) {
      return fail(request, '接口缺少当前查询的方案或步骤，请重试。');
    }
    if (current.previous && response.adjustment_confirmation?.applied) {
      const at = response.conditions.departure_at;
      form = editForm(form, { date: at.slice(0, 10), time: at.slice(11, 16),
        departureIntent: 'scheduled', departureCleared: false, departureOrigin: 'user' });
    }
    const { previous, ...context } = current;
    current = { ...context, status: 'complete', response };
    return true;
  }

  function select(itineraryId) {
    const response = current?.response;
    if (response?.overall_state !== 'results') return false;
    const candidate = response.candidate_outcomes.find((item) =>
      item.itinerary?.itinerary_id === itineraryId && hasMatchingItinerary(item, response));
    if (!candidate) return false;
    pendingNow = null;
    current = {
      ...current,
      selection: { resultId: response.result_id, candidate },
    };
    return true;
  }

  // 重算期间保留当前攻略及其反馈依据，只有确认后才替换整组结果。
  function prepareNow() {
    if (current?.status !== 'complete' || !current.selection) return { error: '请先选择一条出行方案。' };
    const { earliestDeparture, ...payload } = nowPayload(current, form);
    nowRevision = Math.max(nowRevision, revision, current.request.request_revision) + 1;
    const request = { query_id: 'Q-now-' + session + '-' + nowRevision, request_revision: nowRevision,
      ...withQueryLocation(payload, form), ...accessOptions(payload) };
    pendingNow = { base: current, request, earliestDeparture };
    return { request };
  }

  function previewNow(base, request, response) {
    if (!pendingNow || !request || base !== current || pendingNow.base !== base || pendingNow.request !== request) {
      return { error: '当前方案已更换，请重新计算。' };
    }
    const { earliestDeparture } = pendingNow;
    pendingNow = null;
    const error = nowError(request, response, earliestDeparture);
    if (error) return { error };
    if (!hasResultPlans(response)) return { error: '重算结果缺少方案或步骤，请重试。' };
    const { ranked, unranked } = response.ranking;
    const id = ranked[0] || unranked[0];
    const candidate = response.candidate_outcomes.find(item =>
      item.itinerary?.itinerary_id === id && hasMatchingItinerary(item, response));
    const { departure_at, latest_arrival_at } = response.conditions;
    const arrival = Date.parse(candidate.itinerary.arrive_at);
    if (!(arrival >= Date.parse(departure_at)) ||
        (latest_arrival_at && !(arrival <= Date.parse(latest_arrival_at)))) {
      return { error: '重算结果不符合出行时间要求，请重新查询。' };
    }
    const context = {
      ...base, request, response, earliestDeparture, sortKey: '',
      selection: { resultId: response.result_id, candidate },
    };
    pendingNow = { base, context };
    return { context };
  }

  function adoptNow(base, context) {
    if (!pendingNow || !context || current !== base || pendingNow.base !== base || pendingNow.context !== context) return false;
    if (!context.earliestDeparture) form = editForm(form, { ...nowPatch, date: '', time: '' });
    revision = context.request.request_revision;
    current = context;
    pendingNow = null;
    return true;
  }

  // 试算不替换正在看的攻略，连同原来的反馈凭据一起保留到用户确认。
  function checkChange(base, next, request, response) {
    if (!base?.selection || current !== base || request.request_revision <= revision) {
      return { error: '当前方案已更换，请重新提问。' };
    }
    const payload = prepareConditions(next);
    if (payload.error) return payload;
    const expected = payload.conditions;
    const actual = response?.conditions;
    const error = nowError(request, response, next.courseLowerBound, '按新条件查询');
    if (error) return { error };
    if (!hasResultPlans(response) || (expected.departure_at && expected.departure_at !== actual.departure_at) ||
        (expected.departure_mode || 'fixed') !== (actual.departure_mode || 'fixed') ||
        (expected.luggage || '') !== (actual.luggage || '')) return { error: '新方案与查询条件不符，请重试。' };
    const id = response.ranking.ranked[0] || response.ranking.unranked[0];
    const candidate = response.candidate_outcomes.find(item => item.itinerary?.itinerary_id === id);
    const at = Date.parse(candidate.itinerary.arrive_at);
    if (!(at >= Date.parse(actual.departure_at)) || (expected.latest_arrival_at && !(at <= Date.parse(expected.latest_arrival_at)))) {
      return { error: '新方案不符合出发或到达时间要求。' };
    }
    return { candidate };
  }

  function applyChange(base, next, request, response) {
    if (checkChange(base, next, request, response).error) return false;
    form = next;
    revision = request.request_revision;
    pendingNow = null;
    current = { request, response, status: 'complete', selection: null, dispatched: true,
      preferenceNotes: form.preferenceNotes.slice(), inputSource: '出行助手', fromAssistant: true };
    return true;
  }

  function cancel(request) {
    if (current?.status === 'loading' && current.request === request) current = null;
  }

  const journeySelections = new WeakMap();
  function selectJourney(plan, plans = [plan]) {
    if (!current) return;
    if (plan) journeySelections.set(current, { context: current, plan, plans });
    else journeySelections.delete(current);
  }
  function readJourneySelection() {
    return journeySelections.get(current) || null;
  }

  return { read, readForm, readRevision, edit, reset, requestEditor, consumeEditor, readDefaultIdentity, rememberIdentity, start, startWithIdentity,
    startAdjustment, restoreAdjustment, claim, complete, useJourneyFallback, completeJourney, applySort, fail, select, selectJourney, readJourneySelection, cancel, prepareNow, previewNow, adoptNow,
    checkChange, applyChange };
}

module.exports = { createQueryState, queryState: createQueryState() };
