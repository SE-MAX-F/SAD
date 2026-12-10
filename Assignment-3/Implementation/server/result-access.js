import { randomUUID } from 'node:crypto';

const resultLifetime = 15 * 60_000;
const results = new Map();

export function saveResult(output) {
  const { _guide_snapshot: guides, ...result } = output;
  if (!result.candidate_outcomes.length || results.size >= 256) return result;
  const token = randomUUID();
  const expiresAt = Date.now() + resultLifetime;
  results.set(result.result_id, { result, guides, token, expiresAt, operations: new Map() });
  setTimeout(() => results.delete(result.result_id), resultLifetime).unref();
  return { ...result, result_access: { token, expires_at: new Date(expiresAt).toISOString() } };
}

export function getResult(request, response, resultId = request.params.result_id) {
  const context = results.get(resultId);
  if (!context || context.expiresAt <= Date.now()) {
    response.status(410).json({ error_code: 'RESULT_EXPIRED', message: '结果已失效，请重新查询。' });
    return null;
  }
  if (request.get('authorization') !== `Bearer ${context.token}`) {
    response.status(403).json({ error_code: 'INVALID_RESULT_ACCESS', message: '结果访问凭据无效。' });
    return null;
  }
  return context;
}
