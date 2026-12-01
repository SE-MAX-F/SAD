import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const queryScript = fileURLToPath(new URL('../query-design/run_query.py', import.meta.url));
const shanghaiTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
  timeStyle: 'medium',
});

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function runQuery(payload, resultId) {
  return new Promise((resolve, reject) => {
    const child = execFile('python', ['-B', queryScript, '--mode', 'query', '--result-id', resultId], {
      encoding: 'utf8',
      timeout: 10_000,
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

export async function handleQuery(request, response) {
  const { query_id, request_revision, conditions, interaction_context } = request.body ?? {};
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
  const actualConditions = useServerTime ? {
    ...conditions,
    departure_at: shanghaiTime.format(new Date()).replace(' ', 'T') + '+08:00',
  } : conditions;
  const resultId = `R-${randomUUID()}`;

  try {
    const result = await runQuery({ query_id, request_revision, conditions: actualConditions }, resultId);
    return response.json(result);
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
