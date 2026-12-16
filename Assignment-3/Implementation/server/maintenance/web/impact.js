import { element, planSteps, timeOf } from './query-plans.js';

const dialog = document.getElementById('impact-preview');
const versions = ['当前公开版', '草稿试算版'];
const fare = plan => plan.total_fare_fen == null ? '票价未明' : `${plan.total_fare_fen / 100} 元`;
const minutes = seconds => `${Math.ceil(seconds / 60)} 分钟`;

function fastest(plans) {
  return plans.reduce((best, plan) => !best || plan.duration_s < best.duration_s ? plan : best, null);
}

function headline([before, after]) {
  if (!before && !after) return '两版均无可选方案';
  if (!before) return '调整后有车可乘';
  if (!after) return '调整后没有可选方案';
  const delta = before.duration_s - after.duration_s;
  if (!delta) return '最早到校时间不变';
  return `最早到校时间${delta > 0 ? '提前' : '推迟'} ${minutes(Math.abs(delta))}`;
}

function showMetrics(sides, date) {
  const best = sides.map(fastest);
  const title = document.getElementById('impact-title');
  title.textContent = headline(best);
  title.classList.toggle('later', Boolean(best[0] && (!best[1] || best[0].duration_s < best[1].duration_s)));
  const metrics = [
    ['可选方案', sides.map(plans => `${plans.length} 条`)],
    ['最早到校', best.map(plan => plan && timeOf(plan.arrive_at, date))],
    ['最短耗时', best.map(plan => plan && minutes(plan.duration_s))],
    ['最快方案票价', best.map(plan => plan && fare(plan))],
  ];
  document.getElementById('impact-metrics').replaceChildren(...metrics.map(([label, values]) => {
    const metric = element('div');
    const value = element('dd');
    value.append(element('span', values[0] ?? '—'), element('span', '→'), element('strong', values[1] ?? '—'));
    value.setAttribute('aria-label', `公开版 ${values[0] ?? '无'}，草稿版 ${values[1] ?? '无'}`);
    metric.append(element('dt', label), value);
    return metric;
  }));
}

function difference([before, after]) {
  if (!before) return ['新增可选', 'added'];
  if (!after) return ['不再可选', 'removed'];
  if (before.steps.length !== after.steps.length || before.steps.some((step, i) =>
    step.start_at !== after.steps[i].start_at || step.end_at !== after.steps[i].end_at)) {
    return ['时间变化', 'changed'];
  }
  return ['保持不变', 'same'];
}

function unavailableRide(other, current, preview) {
  // 改时仅替换同一班次。另一版实际乘坐该班次时，可对照相同步行路段的到站时刻。
  const ride = other.steps.find(step => step.type === 'ride');
  const walk = other.steps[0];
  const tripId = current ? preview.new_trip_id : preview.trip_id;
  const departure = current ? preview.from_departure_time : preview.departure_time;
  if (other.plan_id !== preview.plan_id || ride?.trip_id !== tripId || walk.type !== 'walk'
      || walk.to !== ride.from || walk.end_at.slice(0, 10) !== ride.service_date) return null;
  const atStop = walk.end_at.slice(11, 16);
  return atStop > departure ? [`未赶上 ${departure} 班次`, `${atStop} 到上车点`] : null;
}

function routeRow(pair, conditions, preview) {
  const [label, kind] = difference(pair);
  const plan = pair[1] ?? pair[0];
  const date = conditions.departure_at.slice(0, 10);
  const row = element('details', '', 'impact-row');
  const summary = element('summary', '', 'impact-grid');
  const title = [...new Set(plan.rides.map(ride => ride.line_name).filter(Boolean))].join(' → ') || plan.name;
  summary.append(element('strong', title, 'impact-name'));
  const steps = element('div', '', 'impact-steps');
  pair.forEach((item, i) => {
    const cell = element('span', '', 'impact-time');
    cell.append(element('span', versions[i], 'impact-version'));
    if (item) {
      const ride = item.steps.find(step => step.type === 'ride');
      const start = timeOf(ride?.start_at ?? conditions.departure_at, date);
      cell.append(element('b', `${start} 发 → ${timeOf(item.arrive_at, date)} 到`),
        element('span', `${minutes(item.duration_s)} · ${fare(item)}`));
      if (kind !== 'same' || i === 0) {
        const group = element('div');
        group.append(element('strong', kind === 'same' ? '两版行程相同' : versions[i]),
          planSteps(item, item.rides, conditions));
        steps.append(group);
      }
    } else {
      const missed = unavailableRide(plan, i === 0, preview);
      if (missed) cell.append(element('b', missed[0]), element('span', missed[1]));
      else cell.append(element('span', '未匹配此班次'));
    }
    summary.append(cell);
  });
  summary.append(element('span', label, `impact-change ${kind}`));
  row.append(summary, steps);
  return row;
}

export function showImpact({ conditions, draft_revision: revision, before, after }, preview) {
  const { departure_at: departure, origin, destination, identity_category: identity } = conditions;
  const rider = { student: '学生', staff: '教职工' }[identity];
  document.getElementById('impact-context').textContent = [
    `${departure.slice(0, 16).replace('T', ' ')} 出发`, `${origin.name} → ${destination.name}`, rider,
    `发车 ${preview.from_departure_time} → ${preview.departure_time}`, `草稿修订 ${revision}`,
  ].filter(Boolean).join(' · ');
  showMetrics([before, after], departure.slice(0, 10));
  // 同一路线发布后行程编号会变化，使用稳定的方案编号配对。
  const sides = [before, after].map(plans => new Map(plans.map(plan => [plan.plan_id, plan])));
  const ids = new Set([...sides[1].keys(), ...sides[0].keys()]);
  const rows = Array.from(ids, id => routeRow(sides.map(side => side.get(id)), conditions, preview));
  document.getElementById('impact-routes').replaceChildren(...rows);
  dialog.showModal();
  dialog.scrollTop = 0;
}
