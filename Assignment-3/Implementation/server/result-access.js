import { randomUUID } from 'node:crypto';
import { comparisonViews, rankTrips } from './comparison-views.js';
import { comparisonTrip } from './comparison-facts.js';

const resultLifetime = 15 * 60_000;
const results = new Map();

export function saveResult(output) {
  const { _guide_snapshot: guides, ...result } = output;
  // 首次渲染和随后请求的 AI 建议共用本次查询的提醒，解释服务异常也不误标推荐。
  const trips = result.candidate_outcomes.filter(c => c.state === 'applicable' && c.itinerary).map(c => comparisonTrip(c.itinerary));
  const excluded = trips.filter(t => t.rental_excluded).map(t => t.itinerary_id);
  if (excluded.length) result.rental_excluded_ids = excluded;
  const views = comparisonViews(result, trips);
  if (views) result.ranking = views[result.ranking.preferences_used[0] || 'duration_s'].ranking;
  if (views && trips.length > 1) result.sort_views = views;
  const warning = views?.[result.ranking?.preferences_used[0]]?.walk_time_warning;
  if (warning) result.walk_time_warning = warning;
  if (!result.candidate_outcomes.length) return result;
  return { ...result, result_access: register(result, guides) };
}

// 自选地点只保存服务端算出的比较事实。原始坐标和攻略不进入解释上下文。
export function saveJourneyComparison(journeyRoutes, conditions) {
  const trips = Array.from(journeyRoutes.values(), route => route.trip);
  if (!trips.length) return;
  const id = randomUUID();
  const comparison = { result_id: 'R-' + id, query_id: 'Q-' + id, request_revision: 1,
    ranking: rankTrips(trips, conditions.preferences) };
  const result = { ...comparison, journeyRoutes, conditions, overall_state: 'results', coverage_complete: true };
  result.sort_views = comparisonViews(result, trips);
  return { ...comparison, sort_views: result.sort_views, result_access: register(result) };
}

function register(result, guides) {
  if (results.size >= 256) return;
  const token = randomUUID();
  const expiresAt = Date.now() + resultLifetime;
  results.set(result.result_id, { result, guides, token, expiresAt, operations: new Map() });
  setTimeout(() => results.delete(result.result_id), resultLifetime).unref();
  return { token, expires_at: new Date(expiresAt).toISOString() };
}

export function getResult(request, response, resultId = request.params.result_id, forExplanation = false) {
  const context = results.get(resultId);
  if (!context || context.expiresAt <= Date.now()) {
    response.status(410).json({ error_code: 'RESULT_EXPIRED', message: '结果已失效，请重新查询。' });
    return null;
  }
  if ((!forExplanation && context.result.journeyRoutes) || request.get('authorization') !== `Bearer ${context.token}`) {
    response.status(403).json({ error_code: 'INVALID_RESULT_ACCESS', message: '结果访问凭据无效。' });
    return null;
  }
  return context;
}
