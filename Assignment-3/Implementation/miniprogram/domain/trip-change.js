const { prepareConditions, editForm, preferenceLabels, identities, places } = require('./conditions');
const { journey } = require('./journey');

// 先区分查看行程和改变条件。相对时间以已查看的行程为基准，交给原有解析接口提取完整条件。
const relative = /(推迟|延后|提前|晚|早)\s*(半个?小时|一刻钟|[\d零一二两三四五六七八九十]+\s*(?:分钟|分|个?小时))/;
const clock = /(?:\d{1,2}[:：]\d{2}|[\d零一二两三四五六七八九十]+\s*点(?:半|\d+分?)?|现在)\s*(?:再|就)?(?:出发|走|离开)/;

function duration(value) {
  if (value.startsWith('半')) return 30;
  if (value === '一刻钟') return 15;
  const digits = value.match(/^[\d零一二两三四五六七八九十]+/)[0].replace('两', '二');
  const digit = n => '零一二三四五六七八九'.indexOf(n);
  const [tens, ones] = digits.split('十');
  const count = /^\d+$/.test(digits) ? Number(digits) : ones === undefined ? digit(tens) :
    (tens ? digit(tens) : 1) * 10 + (ones ? digit(ones) : 0);
  return count * (value.endsWith('小时') ? 60 : 1);
}

function changeIntent(question, departure) {
  const match = relative.exec(question);
  const offset = match && !/(?:晚到|早到|候车|预约|发车|到站|下车|延误|等车|多久)/.test(question) &&
    (/出发|离开|再走|改|推迟|延后/.test(question) || question.trim().startsWith(match[0]));
  const modify = /改成|改为|改到|改去|改一下|换成|换到|变成|重新查|重查|帮我查|换个目的地|(?:想去|改去|改走|目的地是)|(?:我|如果)是(?:学生|老师|教职工)(?!.*(?:票价|预约|下车|上车|在哪|多少钱))|(?:按|用)(?:学生|老师|教职工)(?:身份)?查/.test(question);
  const preference = /(?:优先|我想|想要|尽量|能不能|能否|帮我|希望|可以).{0,5}(?:便宜|省钱|费用最低|少走|少换乘|用时最短|最快)|(?:少走路|少换乘|时间|费用|价格|耗时|步行|换乘)优先/.test(question);
  if (!offset && !modify && !preference && !clock.test(question)) return null;
  const trial = /如果|假如|要是|会不会|怎么样|怎样|如何|会(早|晚|多|少|有)|影响|赶得上|赶上吗|还(有|能)|能否|能不能|可以吗|试算|试试|呢[？?。]?$|[？?]$/.test(question.trim());
  if (!offset) return { trial, text: question };
  const minutes = duration(match[2]);
  const base = Date.parse(departure);
  if (!Number.isFinite(base) || !(minutes > 0 && minutes <= 1440)) return { error: '请直接告诉我新的出发日期和时间。' };
  const direction = ['早', '提前'].includes(match[1]) ? -1 : 1;
  const date = new Date(base + (480 + minutes * direction) * 60000).toISOString();
  const target = date.slice(0, 10) + ' ' + date.slice(11, 16);
  const rest = question.replace(match[0], '').replace(/^(如果|假如|要是|我|把|再|出发|走|离开|会怎样|会怎么样|呢|[，,？?。\s])+/g, '');
  return { trial, target, text: '改为 ' + target + ' 出发' + (rest ? '，' + rest : '') };
}

function proposedForm(form, parsed, intent) {
  if (parsed.question || !parsed.request) return { error: parsed.question?.text || '请补充想修改的出行条件。' };
  const next = editForm(form, parsed.patch);
  const payload = prepareConditions(next);
  if (payload.error) return payload;
  if (intent.target && (next.departureIntent !== 'scheduled' || next.date + ' ' + next.time !== intent.target)) {
    return { error: '无法核对调整后的时刻，请直接输入出发时间。' };
  }
  if (form.arrivalTime && (form.arrivalDate !== next.arrivalDate || form.arrivalTime !== next.arrivalTime)) {
    return { error: '本次查询有最晚到达限制。请在修改条件页核对到达时间。' };
  }
  if (Object.keys(form.courseSources).some(key => !next.courseSources[key]) ||
      (form.courseLowerBound && form.courseLowerBound !== next.courseLowerBound)) {
    return { error: '本次出行使用了课表限制，请先核对课次。' };
  }
  const original = prepareConditions(form);
  if (JSON.stringify(original.conditions) === JSON.stringify(payload.conditions) &&
      !(next.departureIntent === 'now' && intent.text.includes('现在'))) {
    return { error: '这次没有识别到新的条件。可以说「改成上午 10 点出发」。' };
  }
  return { next };
}

function compareTrips(base, response, candidate, form) {
  const original = base.selection.candidate.itinerary;
  const revised = candidate.itinerary;
  const delta = Math.round((Date.parse(revised.arrive_at) - Date.parse(original.arrive_at)) / 60000);
  const sameDestination = response.conditions.destination.place_id === base.response.conditions.destination.place_id;
  const arrival = delta ? '比原计划' + (delta > 0 ? '晚 ' : '早 ') + Math.abs(delta) + ' 分钟到达' : '预计到达时间不变';
  const row = (conditions, trip) => {
    const time = t => (t.slice(0, 10) === base.response.conditions.departure_at.slice(0, 10) ? '' : t.slice(5, 10) + ' ') + t.slice(11, 16);
    const fare = trip.fare_complete && Number.isFinite(trip.total_fare_fen) ? trip.total_fare_fen / 100 + ' 元' : '费用未齐';
    return { start: time(conditions.departure_at), end: time(trip.arrive_at), fare,
      details: [conditions.destination.name.replace(/^同济大学/, ''),
        Number.isFinite(trip.walk_distance_m) ? '步行 ' + trip.walk_distance_m + ' 米' : '',
        Number.isFinite(trip.transfer_count) ? '换乘 ' + trip.transfer_count + ' 次' : ''].filter(Boolean).join(' · ') };
  };
  const first = journey({ request: { conditions: response.conditions }, response, status: 'complete',
    selection: { resultId: response.result_id, candidate } })?.first;
  const detail = [first?.line ? first.start + ' 乘' + first.line : '',
    base.response.conditions.identity_category !== response.conditions.identity_category ? identities[form.identityIndex]?.label : '',
    ...form.preferences.map(key => preferenceLabels[key] + '优先')].filter(Boolean).join(' · ');
  return { text: sameDestination ? arrival + '。' : '目的地改为' + places[form.destinationIndex].name + '。',
    comparison: { before: row(base.response.conditions, original), after: row(response.conditions, revised), detail } };
}

module.exports = { changeIntent, proposedForm, compareTrips };
