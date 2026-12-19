import { overviewFacts, walkTimeWarning } from './comparison-facts.js';

const metrics = ['duration_s', 'walk_distance_m', 'transfer_count', 'total_fare_fen'];
const known = (trip, key) => Number.isFinite(trip[key]) && (key !== 'total_fare_fen' || trip.fare_complete);

// 与 calculator.rank 一致。同一组的次指标只要有一个缺项，就不按次指标拆开这组。
export function rankTrips(trips, preferences) {
  const keys = preferences.length ? preferences : ['duration_s'];
  const fallback = keys[0] === 'duration_s' ? 'total_fare_fen' : 'duration_s';
  const byPlan = (a, b) => a.plan_id < b.plan_id ? -1 : a.plan_id > b.plan_id ? 1 : 0;
  const compare = (a, b) => {
    for (const key of keys) if (a[key] !== b[key]) return a[key] - b[key];
    return 0;
  };
  const ranked = [], unranked = [];
  for (const trip of trips) (keys.every(key => known(trip, key)) ? ranked : unranked).push(trip);
  ranked.sort((a, b) => compare(a, b) || byPlan(a, b));
  const order = { preferences_used: keys, ranked: [], unranked: unranked.sort(byPlan).map(t => t.itinerary_id) };
  for (let i = 0; i < ranked.length;) {
    let end = i + 1;
    while (end < ranked.length && !compare(ranked[i], ranked[end])) end++;
    const peers = ranked.slice(i, end);
    if (keys.length === 1 && peers.length > 1 && peers.every(t => known(t, fallback))
        && peers.some(t => t[fallback] !== peers[0][fallback])) {
      peers.sort((a, b) => a[fallback] - b[fallback]);
      order.tie_breaker = fallback;
    }
    order.ranked.push(...peers.map(t => t.itinerary_id));
    i = end;
  }
  return order;
}

// 四个标签只交换行程标识。保留原始首选顺序、候选、到达时刻和发布版本。
export function comparisonViews(result, trips) {
  if (result.overall_state !== 'results' || !trips.length) return;
  const initial = result.ranking.preferences_used;
  const views = {};
  for (const key of metrics) {
    const prefs = initial.length > 1 ? [key, ...initial.filter(k => k !== key)] : [key];
    const ranking = key === initial[0] && !trips.some(t => t.rental_excluded) ? result.ranking : rankTrips(trips, prefs);
    const snapshot = { ...result, ranking };
    const warning = walkTimeWarning(snapshot);
    snapshot.walk_time_warning = warning;
    const overview = overviewFacts(snapshot, true);
    views[key] = { ranking, walk_time_warning: warning,
      summary: warning?.text || overview.intro + overview.choices[0] };
  }
  return views;
}
