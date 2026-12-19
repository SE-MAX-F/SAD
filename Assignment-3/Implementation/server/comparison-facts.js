// 按自有车比较交通支出。共享单车收费不在报价内，缺失的乘车票价仍然缺失。
export function comparisonTrip(trip) {
  return { ...trip, travel_s: trip.travel_s ?? trip.duration_s, own_bike: trip.steps?.[0]?.type === 'cycle' };
}

// 比较对象和数值全部来自同一份查询结果。模型仅选择要展示的事实。
function describe(result, id) {
  if (result.journeyRoutes) return result.journeyRoutes.get(id);
  const row = result.candidate_outcomes.find(c => c.state === 'applicable' && c.itinerary?.itinerary_id === id);
  if (!row) return;
  const info = result.plan_display?.[row.plan_id];
  const trip = comparisonTrip(row.itinerary);
  const ride = trip.steps?.find(step => step.type === 'ride');
  const line = info?.line_names?.[ride?.leg_id]?.replace(/（.*$/, '');
  const approach = ride?.from === 'METRO-CHANGJIDONGLU' ? (trip.steps[0].type === 'cycle' ? '骑行' : '步行') : '';
  const name = line && approach ? approach + '至昌吉东路转' + line.replace(/^上海地铁/, '') : line;
  if (!name || !ride || info.version_id !== row.version_id || row.version_id !== trip.version_id ||
      row.plan_id !== trip.plan_id || trip.query_id !== result.query_id) return;
  return { trip, ride, name, approach, reservation: info.reservation?.status, standbyNote: info.reservation?.standby_note || '' };
}

function span(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  return [h && h + ' 小时', m && m + ' 分钟', s && s + ' 秒'].filter(Boolean).join(' ');
}

const duration = 'duration_s', fare = 'total_fare_fen', walk = 'walk_distance_m', transfers = 'transfer_count';
const known = (trip, key) => Number.isInteger(trip[key]) && (key !== fare || trip.fare_complete);
const WALK_DELAY_MS = 60 * 60 * 1000;

// 排序保持不变。只比较本次可排序的行程，按实际到达时刻找出较早的选择。
export function walkTimeWarning(result) {
  const ranking = result.ranking;
  if (result.overall_state !== 'results' || ranking?.preferences_used?.[0] !== walk ||
      ranking.ranked.length < 2) return;
  const [first, ...others] = ranking.ranked.map(id => describe(result, id));
  if (!first || !known(first.trip, walk)) return;
  let earlier;
  for (const route of others) {
    if (!route || !known(route.trip, walk) || route.trip[walk] <= first.trip[walk]) continue;
    const gap = Date.parse(first.trip.arrive_at) - Date.parse(route.trip.arrive_at);
    if (gap >= WALK_DELAY_MS && (!earlier || gap > earlier.gap)) earlier = { route, gap };
  }
  if (!earlier) return;
  const { route, gap } = earlier;
  const meters = route.trip[walk] - first.trip[walk];
  const delay = span(gap / 1000);
  const label = first.name === route.name ? '首个方案比另一方案' : first.name + '比' + route.name;
  return { alternative_id: route.trip.itinerary_id, extra_walk_m: meters, earlier_by_s: gap / 1000,
    text: label + '少走 ' + meters + ' 米，但晚到 ' + delay + '。' };
}

function equalText(key, trip) {
  if (key === fare) return '票价均为 ' + trip[fare] / 100 + ' 元';
  if (key === transfers) return trip[transfers] ? '均换乘 ' + trip[transfers] + ' 次' : '均可直达';
  if (key === walk) return '均需步行 ' + trip[walk] + ' 米';
  return key === duration ? '到达时间相同' : '出门后耗时相同';
}

function deltaText(key, a, b) {
  const diff = a[key] - b[key];
  const amount = Math.abs(diff);
  if (key === fare) return (diff < 0 ? '省 ' : '多花 ') + amount / 100 + ' 元';
  if (key === walk) return (diff < 0 ? '少走 ' : '多走 ') + amount + ' 米';
  if (key === transfers) return (diff < 0 ? '少换乘 ' : '多换乘 ') + amount + ' 次';
  const comparableArrival = key === duration;
  const verb = comparableArrival ? (diff < 0 ? '早到 ' : '晚到 ') : (diff < 0 ? '出门后少用 ' : '出门后多用 ');
  return verb + span(amount);
}

// 在同一对方案内陈述收益与代价，避免把不同备选的最低费用、最少步行拼成一条路线。
function comparePair(first, other, preferences, common, compact = false) {
  const a = first.trip, b = other.trip;
  const positives = [], negatives = [];
  for (const key of new Set([...preferences, duration, fare, walk, transfers])) {
    if (!known(a, key) || !known(b, key) || a[key] === b[key]) continue;
    if (key === duration && preferences[0] === 'travel_s' && a.travel_s - b.travel_s === a[key] - b[key]) continue;
    (a[key] < b[key] ? positives : negatives).push(deltaText(key, a, b));
  }
  const equal = preferences[0];
  const intro = !common && known(a, equal) && a[equal] === b[equal] ? '两者' + equalText(equal, a) + '。' : '';
  const gains = compact ? positives[0] : positives.join('，');
  const losses = compact ? negatives[0] : negatives.join('，');
  const changes = gains && losses ? gains + '，但' + losses : gains || losses;
  if (first.approach && other.approach && a.plan_id === b.plan_id) {
    const both = '到昌吉东路站，' + first.approach + '和' + other.approach;
    return changes ? intro + '前往昌吉东路站，' + first.approach + '比' + other.approach + changes + '。'
      : both + '的已知指标相同。';
  }
  if (!changes) return first.name + '与' + other.name + '的已知指标相同。';
  return intro + first.name + '比' + other.name + changes + '。';
}

function tripStamp(at, departure) {
  return (at.slice(0, 10) === departure?.slice(0, 10) ? '' : at.slice(5, 10) + ' ') + at.slice(11, 16);
}

function singleSummary(trip, line, conditions) {
  const ride = trip.steps.find(step => step.type === 'ride');
  const stamp = at => tripStamp(at, conditions.departure_at);
  const start = line?.scheduled ? line.name + '发车，' :
    ride?.start_at ? (line?.name || '首段') + ' ' + stamp(ride.start_at) + ' 发车，' :
    line ? line.name + '，' : '';
  const wait = trip.steps.find(step => step.type === 'wait');
  const buffer = wait && trip.steps.indexOf(wait) < trip.steps.indexOf(ride) && wait.duration_s <= 180 ?
    (wait.duration_s ? '预计仅提前 ' + span(wait.duration_s) + ' 到站，请留意步行时间。' : '到站后没有候车余量。') : '';
  const slack = (Date.parse(conditions.latest_arrival_at) - Date.parse(trip.arrive_at)) / 1000;
  const margin = slack === 0 ? '恰好赶上最晚到达时间。' : slack > 0 ? '距最晚到达还有 ' + span(slack) + '。' : '';
  return start + '预计 ' + stamp(trip.arrive_at) + ' 到达。' + buffer + margin;
}

// 两种提醒都须指出代价和具体可乘班次。模型只能选其一，不得删除提醒或更改数值。
function walkingAdvice(first, earlier, warning, departure) {
  const walkMore = '多走 ' + warning.extra_walk_m + ' 米';
  const arriveSooner = '早到 ' + span(warning.earlier_by_s);
  const ride = earlier.ride.start_at && !earlier.scheduled ? tripStamp(earlier.ride.start_at, departure) + ' 的' + earlier.name : earlier.name;
  const arrival = '预计 ' + tripStamp(earlier.trip.arrive_at, departure) + ' 到达';
  const action = earlier.reservation === 'required' ? '如已预约，建议优先乘 ' : '建议优先乘 ';
  return [
    warning.text + action + ride + '，' + arrival + '。',
    action + ride + '，' + arrival + '。比' + first.name + walkMore + '，可' + arriveSooner + '。',
  ];
}

// 整页建议覆盖排序中的所有路线，包含小程序收起的晚班。只让模型选择首屏要解释的对比。
export function overviewFacts(result, focusFirstPair = false) {
  const { ranked, unranked, preferences_used: prefs, tie_breaker: secondary } = result.ranking;
  const ids = ranked.concat(unranked);
  const routes = ids.map(id => describe(result, id));
  const trips = ids.map((id, index) => routes[index]?.trip || result.candidate_outcomes.find(c =>
    c.state === 'applicable' && c.itinerary?.itinerary_id === id)?.itinerary);
  const notes = [], details = [];
  const overview = { intro: '', choices: [], notes, details };
  const first = routes[0];
  if (trips.some(t => !t)) throw new Error('INVALID_RANKING');
  if (trips.some(t => t.own_bike) && (prefs.includes(fare) || trips[0].own_bike)) {
    notes.push('骑行按自有车计算，共享单车租车费另计。');
  }
  if (trips.some(t => !t.fare_complete)) {
    const note = !ranked.length ? '票价不全，暂不能比较总价。' : '票价不全的方案单列在后。';
    if (trips.length === 1) notes.push('总票价未知。');
    else if (prefs.includes(fare)) notes.push(note);
    else (focusFirstPair ? details : notes).push('部分路线票价未知。');
  }
  if (trips.length === 1) {
    overview.choices.push(singleSummary(trips[0], first, result.conditions));
    if (first?.reservation === 'required') notes.push('乘车需提前预约。' + first.standbyNote);
    return overview;
  }
  const warning = result.walk_time_warning;
  const earlier = warning && routes.slice(1, ranked.length).find(r => r?.trip.itinerary_id === warning.alternative_id);
  const complete = result.coverage_complete || (result.can_add_identity && result.recovery?.stage === 'eligibility');
  if (!complete || routes.some(r => !r) || new Set(routes.map(r => r.name)).size !== ids.length || !ranked.length) {
    if (earlier) notes.push(warning.text);
    overview.choices.push('已查到 ' + ids.length + ' 个方案，请查看各方案的发车和到达时间。');
    return overview;
  }
  if (ranked.length === 1) {
    overview.choices.push(singleSummary(first.trip, first, result.conditions));
  } else {
    const group = routes.slice(0, ranked.length);
    const primary = prefs[0];
    const same = group.every(r => known(r.trip, primary) && r.trip[primary] === first.trip[primary]);
    overview.intro = same ? group.length + ' 条' + (unranked.length ? '可比' : '') + '路线' +
      equalText(primary, first.trip) + '。' : '';
    const keys = secondary ? [...prefs, secondary] : prefs;
    if (earlier) {
      overview.walkWarning = true;
      overview.choices = walkingAdvice(first, earlier, warning, result.conditions.departure_at);
      const otherMetrics = [fare, transfers].filter(key => known(earlier.trip, key) && known(first.trip, key)
        && earlier.trip[key] !== first.trip[key]).map(key => deltaText(key, earlier.trip, first.trip));
      if (otherMetrics.length) notes.push(earlier.name + '比' + first.name + otherMetrics.join('，') + '。');
    }
    for (const other of group.slice(1)) {
      if (other === earlier) continue;
      const comparison = comparePair(first, other, keys, same);
      if (earlier || (focusFirstPair && other !== group[1])) details.push(comparison);
      else {
        overview.choices.push(comparison);
        if (focusFirstPair) {
          const brief = comparePair(first, other, keys, same, true);
          if (brief !== comparison) overview.choices.push(brief);
        }
      }
    }
    const backup = !result.journeyRoutes && sameStopBackup(result, first, group[1]);
    if (backup) details.push(backup);
  }
  for (const route of routes) {
    if (route.reservation !== 'required') continue;
    const featured = route === first || route === earlier;
    if (focusFirstPair && featured) {
      if (route === first) notes.push('乘车需提前预约。');
      if (route.standbyNote) details.push(route.name + '需提前预约。' + route.standbyNote);
    } else {
      (featured ? notes : details).push(route.name + '需提前预约。' + route.standbyNote);
    }
  }
  return overview;
}

function difference(a, b, preference) {
  const pieces = [];
  if (preference === 'travel_s' && Number.isFinite(a.travel_s) && Number.isFinite(b.travel_s)) {
    pieces.push(a.travel_s === b.travel_s ? '出门后用时相同' : deltaText('travel_s', a, b));
  } else if (preference === 'walk_distance_m' && Number.isInteger(a.walk_distance_m) && Number.isInteger(b.walk_distance_m)) {
    const meters = a.walk_distance_m - b.walk_distance_m;
    pieces.push(meters ? (meters < 0 ? '少走 ' : '多走 ') + Math.abs(meters) + ' 米' : '步行距离相同');
  } else if (preference === 'transfer_count' && Number.isInteger(a.transfer_count) && Number.isInteger(b.transfer_count)) {
    const count = a.transfer_count - b.transfer_count;
    pieces.push(count ? (count < 0 ? '少换乘 ' : '多换乘 ') + Math.abs(count) + ' 次' : '换乘次数相同');
  } else if (a.fare_complete && b.fare_complete && Number.isInteger(a.total_fare_fen) && Number.isInteger(b.total_fare_fen)) {
    const cost = (a.total_fare_fen - b.total_fare_fen) / 100;
    pieces.push(cost ? (cost < 0 ? '省 ' : '多花 ') + Math.abs(cost) + ' 元' :
      '全程票价相同，均为 ' + a.total_fare_fen / 100 + ' 元');
  }
  const delta = (Date.parse(a.arrive_at) - Date.parse(b.arrive_at)) / 60000;
  if (delta && Number.isInteger(delta)) pieces.push((delta < 0 ? '早到 ' : '晚到 ') + Math.abs(delta) + ' 分钟');
  return pieces.join('，');
}

function sameTravelDay(result, primary, other) {
  const day = result.conditions.departure_at?.slice(0, 10);
  return [primary, other].every(({ ride, trip }) =>
    day && ride.start_at.slice(0, 10) === day && trip.arrive_at.slice(0, 10) === day);
}

function sameStopBackup(result, primary, other) {
  if (primary.approach && primary.trip.plan_id === other.trip.plan_id) return;
  const time = at => at.slice(11, 16);
  const a = primary.ride;
  const b = other.ride;
  if (result.ranking.preferences_used?.[0] === duration && sameTravelDay(result, primary, other) &&
      a.from && a.from === b.from && Date.parse(a.start_at) < Date.parse(b.start_at) && other.reservation === 'not_required') {
    return '若错过 ' + time(a.start_at) + ' 的' + primary.name + '，可在原站改乘 ' +
      time(b.start_at) + ' 的' + other.name + '，预计 ' + time(other.trip.arrive_at) + ' 到达。';
  }
}

export function comparisonFacts(result, id) {
  const ranked = result.ranking?.ranked;
  if (!result.coverage_complete || !ranked?.includes(id) || ranked.length < 2) return [];
  const primary = describe(result, id);
  const other = describe(result, ranked.find(key => key !== id));
  if (!primary || !other || primary.name === other.name) return [];
  const options = [];
  const backup = sameStopBackup(result, primary, other);
  if (backup) options.push(backup);
  const diff = difference(primary.trip, other.trip, result.ranking.preferences_used?.[0]);
  if (diff) options.push(primary.name + '与' + other.name + '相比，' + diff + '。');
  if (primary.reservation === 'required' && other.reservation === 'not_required' && sameTravelDay(result, primary, other)) {
    options.push(primary.name + '需要预约。' + primary.standbyNote +
      (primary.standbyNote ? '也可考虑 ' : '未预约可考虑 ') + other.ride.start_at.slice(11, 16) +
      ' 的' + other.name + '，请留意上车点。');
  }
  return options;
}
