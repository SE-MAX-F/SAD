import { createHash } from 'node:crypto';
import { completeModel } from './model.js';

const topics = {
  boarding: /上车|乘车点|哪里坐|在哪上|哪[儿里]上|哪一?站上|在哪里等/,
  alighting: /在哪下|哪里下|哪儿下|哪一?站下|下车/,
  reservation: /预约|预订|截止时间/,
  direction: /方向|往哪/,
  stops: /中途|途中|途经|经停|经过|中间站|招手|几站|沿途/,
  transfers: /换乘几次|几次换乘|转几次|换几[趟次]|换乘次数|换几辆/,
  duration: /全程.*(多久|多长|几分钟)|总耗时|一共.*多久/,
  fare: /全程.*(费用|多少钱|票价)|总(共|计)?.*(费用|多少钱|票价)|一共.*(钱|元)|总价/,
  arrival: /几点(能|可以|钟)?到|什么时候(能)?到达|预计.*到达时间/,
  walk: /步行.*(最远|最长|多少|多远)|走路.*(最远|最长)|走多远/,
};
const tripTopics = new Set(['duration', 'fare', 'transfers', 'arrival', 'walk']);
const numbers = '零一二三四五六七八九';
function numberOf(label) {
  if (/^\d+$/.test(label)) return Number(label);
  if (!label.includes('十')) return numbers.indexOf(label);
  const [tens, ones] = label.split('十');
  return (tens ? numbers.indexOf(tens) : 1) * 10 + (ones ? numbers.indexOf(ones) : 0);
}
const normalize = text => text.replace(/\s/g, '').replace(/[一二三四五六七八九十]+(?=号线)/g, numberOf).toUpperCase();

// 仅从本次攻略匹配。同一线路号可指短驳车或地铁。
function mentionedRides(question, rides) {
  const text = normalize(question);
  const lines = [...text.matchAll(/(?:地铁)?\d+号线(?:短驳车?)?|DZ\d+|北安跨线|短驳|地铁(?!站)|公交(?!站)|班车|校车/g)];
  if (!lines.length) return null;
  const candidates = new Set();
  for (const [word] of lines) {
    const name = word === '校车' ? '班车' : word;
    const matches = rides.filter(ride => {
      const line = normalize(ride.line_name || '');
      if (name === '公交') return /公交|北安跨线/.test(line);
      if (name.startsWith('DZ')) return line.match(/DZ\d+/)?.[0] === name;
      if (name.includes('号线') && line.match(/\d+号线/)?.[0] !== name.match(/\d+号线/)[0]) return false;
      return line.includes(name);
    });
    if (!matches.length) return [];
    matches.forEach(ride => candidates.add(ride));
  }
  return [...candidates];
}

function itinerarySummary(trip, kinds, text) {
  const parts = [];
  if (kinds.has('transfers')) parts.push(trip.transfer_count === 0 ? '全程无需换乘。' : '全程换乘 ' + trip.transfer_count + ' 次。');
  if (kinds.has('duration')) {
    const start = trip.travel_s < trip.duration_s && trip.leave_at ? '建议 ' + trip.leave_at.slice(11, 16) + ' 出门，' : '';
    parts.push(start + '预计全程用时 ' + Math.ceil((trip.travel_s ?? trip.duration_s) / 60) + ' 分钟。');
  }
  if (kinds.has('arrival')) parts.push('预计 ' + trip.arrive_at.slice(0,16).replace('T',' ') + ' 到达。');
  if (kinds.has('fare')) parts.push(trip.fare_complete && Number.isFinite(trip.total_fare_fen)
    ? '全程费用 ' + trip.total_fare_fen / 100 + ' 元。' : '部分票价未收录，无法确定总费用。');
  if (kinds.has('fare') && trip.steps[0]?.type === 'cycle') parts.push('按自有车计算，共享单车租车费另计。');
  if (kinds.has('walk')) {
    const walks = trip.steps.filter(step => step.type === 'walk');
    const longest = /最远|最长/.test(text);
    const meters = longest ? Math.max(...walks.map(step => step.distance_m)) : trip.walk_distance_m;
    parts.push(Number.isFinite(meters) ? (longest ? '最长的步行段是第 ' +
      (walks.findIndex(step => step.distance_m === meters) + 1) + ' 段步行，约 ' : '全程步行约 ') + meters + ' 米。'
      : '这份攻略没有完整的步行距离。');
  }
  return parts.join('');
}

function segmentAnswer(guide, kinds, nth, question, credential) {
  const { boarding_point: start, alighting_point: end, reservation, intermediate_stops: stops } = guide;
  const parts = [];
  if (kinds.has('boarding')) parts.push(start.name
    ? '上车点为' + start.name + (start.address ? '，地址为' + start.address : '') + '。'
    : '当前资料未提供上车点。');
  if (kinds.has('reservation')) {
    if (reservation.status === 'required') {
      const channel = reservation.channel ? '预约渠道为' + reservation.channel + '。' : '资料未提供预约渠道，请查看原公告。';
      const deadline = reservation.deadline_rule || (/截止|提前|最晚/.test(question) ? '资料未注明预约截止时间。' : '');
      parts.push('此乘车段需要预约。' + channel + deadline);
      if (/出示[^。]{0,20}预约(?:成功)?凭证/.test(credential || '') && !/预约(?:成功)?凭证/.test(channel + deadline)) {
        parts.push('已预约的乘客请出示对应班次的预约成功凭证。');
      }
    } else if (reservation.status === 'not_required') parts.push('此乘车段无需预约。');
    else parts.push('当前资料未说明是否需要预约，请查看原公告。');
  }
  if (kinds.has('direction')) parts.push(guide.direction ? guide.direction + '。' : '这段行程未收录乘车方向。');
  if (kinds.has('stops')) {
    const hail = guide.route_note?.includes('招手即停');
    if (stops?.length && nth != null) {
      const n = nth === 'last' ? stops.length : nth;
      parts.push(stops[n - 1] ? '第 ' + n + ' 个' + (hail ? '招手点' : '中间站') + '是' + stops[n - 1] + '。'
        : '这段车列出了 ' + stops.length + ' 个中途停靠点，没有第 ' + n + ' 个。');
    } else if (stops?.length) {
      parts.push((hail ? '招手点有' : '中间站依次为') + stops.join('、') + '。' + (hail ? guide.route_note : ''));
    } else parts.push(guide.route_note || '这段行程未收录中间站。');
  }
  if (kinds.has('alighting')) parts.push(end?.name ? '在' + end.name + '下车。' : '这段行程未收录下车点。');
  return parts.join('');
}

// 上下文只保留经服务端确认的段号和主题。绝不把来自客户端的历史答案作为交通资料。
async function resolveTurn(context, body, select, previous, model) {
  const { question, itinerary_id: id, step_index: pin } = body;
  const rides = context.guides[id];
  const trip = context.result.candidate_outcomes.find(c => c.itinerary?.itinerary_id === id).itinerary;
  const whole = (text, extra = {}) => ({
    state: 'ready', scope: 'itinerary', itinerary_id: id, plan_id: trip.plan_id, version_id: trip.version_id,
    source_refs: trip.source_refs, step_index: null, missing_fields: [], text, answer_mode: 'template', ...extra,
  });
  if (/错过|赶不上|来不及|改成|改到|重新查|换个时间|提前.*出发|晚.*出发|推迟|改.*时间/.test(question)) {
    return whole('出发时间改变后，需要重新计算班次和换乘。原方案已保留。', { action: 'edit_query' });
  }
  const mentioned = mentionedRides(question, rides);
  if (mentioned && !mentioned.length) return whole('这趟车不在当前方案中。请核对路线，或修改条件重新查询。', { action: 'edit_query' });
  const kinds = new Set(body.guide_topics ?? []);
  for (const [topic, pattern] of Object.entries(topics)) if (pattern.test(question)) kinds.add(topic);
  const ordinal = question.match(/第([零一二三四五六七八九十\d]+)(?:个|站|处)|最后一(?:个|站|处)/);
  let nth = null;
  if (ordinal && !/第.*(?:个方案|段车|个行程|个路线)/.test(question) &&
      (previous?.listedStops || /中间站|招手点|停靠点|第.+站/.test(question))) {
    nth = ordinal[1] ? numberOf(ordinal[1]) : 'last';
    kinds.add('stops');
  }
  if (!kinds.size && mentioned && previous && /呢|怎么样/.test(question)) {
    for (const kind of previous.kinds) if (!tripTopics.has(kind)) kinds.add(kind);
  }
  let mode = 'template';
  let unavailable = false;
  if (!kinds.size && (context.guideCalls ?? 0) < 8) {
    context.guideCalls = (context.guideCalls ?? 0) + 1;
    try {
      const { output } = await model('guide', { question, previous_topics: previous?.kinds || [] });
      if (Array.isArray(output?.topics) && output.topics.length && output.topics.every(k => Object.hasOwn(topics, k))) {
        output.topics.forEach(topic => kinds.add(topic));
        mode = 'model_assisted';
      }
    } catch { unavailable = true; }
  }
  if (!kinds.size) return whole(unavailable
    ? '暂时无法识别这句话，原攻略仍可查看。可以换个说法，比如“短驳车中间站有哪些？”'
    : '可以问我全程耗时、换乘次数，或具体哪趟车在哪里上车、途中停靠哪几站。', { answer_mode: 'template_fallback' });
  const summary = itinerarySummary(trip, kinds, question);
  if ([...kinds].every(topic => tripTopics.has(topic))) return whole(summary, { answer_mode: mode });
  const last = pin == null ? previous?.step : Number(pin);
  const candidates = mentioned ?? rides;
  if (pin != null && !candidates.some(choice => choice.step_index === last)) {
    return whole('这趟车与当前选中的乘车段不同。点上方线路名切换到「整段行程」后再问。', { answer_mode: 'template_fallback' });
  }
  const only = candidates.length === 1 ? candidates[0] : null;
  const ride = only || candidates.find(choice => choice.step_index === last);
  if (!ride) {
    const allowed = new Set(candidates.map(choice => choice.step_index));
    const options = select(context, id, null).body.segment_options.filter(item => allowed.has(item.step_index));
    return { state: 'needs_selection', itinerary_id: id, segment_options: options, answer_mode: mode };
  }
  const guide = select(context, id, ride.step_index).body;
  return { ...guide, scope: 'ride', answer_mode: mode,
    text: summary + segmentAnswer(guide, kinds, nth, question, context.result.plan_display?.[trip.plan_id]?.credential_note),
    memory: { step: ride.step_index, kinds: [...kinds], listedStops: !!ride.intermediate_stops?.length &&
      (kinds.has('stops') || (previous?.step === ride.step_index && previous.listedStops)) } };
}

// 同一请求重发只执行一次。结果到期时与攻略快照一起释放，不记录用户原话。
export async function answerTurn(context, body, select, model = completeModel) {
  const turns = context.guideTurns ??= new Map();
  const { guide_operation_id: key, previous_operation_id: prior, itinerary_id: id } = body;
  const signature = createHash('sha256').update(JSON.stringify([
    id, body.step_index, body.question, body.guide_topics, prior,
  ])).digest('hex');
  const duplicate = turns.get(key);
  if (duplicate) return duplicate.signature === signature ? duplicate.pending : null;
  const last = prior && turns.get(prior);
  if (last && last.id !== id) return null;
  const previous = last?.memory;
  const record = { id, signature };
  const pending = resolveTurn(context, body, select, previous, model).then(({ memory, ...result }) => {
    record.memory = memory || (result.scope === 'itinerary' && !result.action ? previous : null);
    return result;
  });
  record.pending = pending;
  if (turns.size >= 64) turns.delete(turns.keys().next().value);
  turns.set(key, record);
  return pending;
}
