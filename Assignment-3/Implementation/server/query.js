import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { saveResult } from './result-access.js';
import { planSource } from './plan-source.js';
import { campusAccess } from './campus-access.js';

const queryScript = fileURLToPath(new URL('../query-design/run_query.py', import.meta.url));
const demoPlanData = fileURLToPath(new URL('../query-design/data/demo-route.json', import.meta.url));
const demoPlanIds = new Set(JSON.parse(readFileSync(demoPlanData, 'utf8')).plans.map(plan => plan.plan_id));
const shanghaiTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
  timeStyle: 'medium',
});

export function nowInShanghai() {
  return shanghaiTime.format(new Date()).replace(' ', 'T') + '+08:00';
}

export function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function bundledPlanData(mode, payload) {
  if (process.env.JISHICHUFA_PLAN_DATA) return null;
  if (mode === 'version') return demoPlanIds.has(payload.plan_id) ? demoPlanData : null;
  const conditions = mode === 'query' ? payload.conditions : mode === 'trial' ? payload.request?.conditions : null;
  if (!conditions) return null;
  const synthetic = [conditions.origin, conditions.destination].some(place => ['O', 'D'].includes(place?.place_id));
  return synthetic ? null : demoPlanData;
}

export function runCalculation(mode, payload, resultId) {
  const args = ['-B', queryScript, '--mode', mode];
  const source = planSource();
  if (source) args.push('--data', source);
  if (resultId) args.push('--result-id', resultId);
  if (mode === 'query' || mode === 'trial') args.push('--with-guide');
  return runPythonJson(args, payload);
}

export function runPythonJson(args, payload, timeout = 10_000, python = 'python', maxBuffer = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const child = execFile(python, args, {
      encoding: 'utf8',
      maxBuffer,
      timeout,
      windowsHide: true,
    }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }

      try {
        resolve(JSON.parse(stdout));
      } catch (parseError) {
        reject(parseError);
      }
    });

    // execFile 的回调统一处理进程退出，提前关闭的输入管道也要接收错误事件。
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(payload), 'utf8');
  });
}

const trialResults = new Map();

async function confirmAdjustment(selection, request, now, resultId, response) {
  const previous = isObject(selection) ? trialResults.get(selection.result_id) : undefined;
  const candidate = previous?.candidates.get(selection.candidate_id);
  const adjustment = candidate?.diagnosis.trial_adjustment;
  if (!adjustment || previous.expiresAt <= Date.now()
      || request.query_id === previous.request.query_id
      || request.request_revision <= previous.request.request_revision
      || !isDeepStrictEqual(request.conditions, adjustment.adjusted_conditions)) {
    return response.status(409).json({
      error_code: 'INVALID_ADJUSTMENT', message: '请重新查询，再选择当前结果的调整建议。',
    });
  }

  const result = await runCalculation('trial', {
    action: 'confirm',
    request: previous.request,
    confirmed_at: now,
    suggested_departure_at: adjustment.suggested_departure_at,
    target_plan_id: candidate.plan_id,
    target_access_mode: candidate.access_mode,
    expected_version_id: candidate.version_id,
    new_query_id: request.query_id,
    new_request_revision: request.request_revision,
  }, resultId);
  const { query_response, ...confirmation } = result;
  const { _guide_snapshot, ...publicResponse } = query_response ?? {};
  if (!result.applied) {
    return response.status(409).json({
      error_code: 'ADJUSTMENT_REJECTED', ...confirmation, query_response: query_response ? publicResponse : null,
    });
  }
  return response.json(saveResult({ ...query_response, adjustment_confirmation: confirmation }));
}

export async function handleQuery(request, response) {
  const { query_id, request_revision, conditions, interaction_context, adjustment_selection } = request.body ?? {};
  if (typeof query_id !== 'string' || !query_id.trim()
      || !Number.isSafeInteger(request_revision) || request_revision < 1
      || !isObject(conditions)
      || (interaction_context !== undefined && !isObject(interaction_context))) {
    return response.status(400).json({
      error_code: 'INVALID_REQUEST',
      message: '请提供非空的 query_id、正整数 request_revision 与 conditions 对象。interaction_context 可省略。',
    });
  }

  const useServerTime = interaction_context?.departure_intent === 'now'
    && interaction_context.condition_origins?.departure_at !== 'course'
    && conditions.departure_mode !== 'earliest';
  const now = nowInShanghai();
  const actualConditions = useServerTime && adjustment_selection === undefined ? {
    ...conditions,
    departure_at: now,
  } : conditions;
  const resultId = `R-${randomUUID()}`;
  const query = { query_id, request_revision, conditions: actualConditions };

  try {
    if (adjustment_selection !== undefined) {
      return await confirmAdjustment(adjustment_selection, query, now, resultId, response);
    }
    if (request.body.include_access_routes === true) {
      query._access = await campusAccess(actualConditions);
    }
    if (actualConditions.latest_arrival_at == null) {
      return response.json(saveResult(await runCalculation('query', query, resultId)));
    }
    const { query_response, adjustment_options, adjustment_issues } = await runCalculation('trial', {
      action: 'evaluate', request: query, confirmed_at: now,
    }, resultId);
    if (adjustment_options.length) {
      if (trialResults.size >= 256) trialResults.delete(trialResults.keys().next().value);
      const available = new Set(adjustment_options);
      trialResults.set(resultId, {
        request: query,
        expiresAt: Date.now() + 15 * 60_000,
        candidates: new Map(query_response.candidate_outcomes
          .filter(candidate => available.has(candidate.candidate_id))
          .map(candidate => [candidate.candidate_id, candidate])),
      });
      setTimeout(() => trialResults.delete(resultId), 15 * 60_000).unref();
    }
    return response.json(saveResult({ ...query_response, adjustment_options, adjustment_issues }));
  } catch (error) {
    const stage = error.code === 3 ? 'data' : 'calculation';
    console.error(`查询服务失败（${stage}，${error.killed ? 'timeout' : error.code ?? 'invalid_output'}）`);
    return response.json({
      query_id,
      request_revision,
      result_id: resultId,
      overall_state: 'service_failed',
      conditions: actualConditions,
      coverage_complete: false,
      field_issues: [],
      version_refs: [],
      candidate_outcomes: [],
      ranking: { preferences_used: [], ranked: [], unranked: [] },
      sources: [],
      explanation: { state: 'not_requested', result_id: resultId, text: null },
      recovery: { action: 'retry_query', stage },
    });
  }
}

export function handleQueryBodyError(error, _request, response, next) {
  if (error.status >= 400 && error.status < 500) {
    return response.status(error.status).json({
      error_code: 'INVALID_REQUEST_BODY',
      message: '请提交 UTF-8 编码的 JSON 请求对象。',
    });
  }

  return next(error);
}
