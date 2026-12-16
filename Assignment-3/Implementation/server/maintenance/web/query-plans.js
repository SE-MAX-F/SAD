const dialog = document.getElementById('query-plans');
const viewButton = document.getElementById('view-query-plans');
const context = document.getElementById('query-plans-context');
const list = document.getElementById('query-plans-list');
const stepTypes = { walk: '步行', wait: '候车', ride: '乘车' };
viewButton.addEventListener('click', () => dialog.showModal());

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function timeOf(timestamp, departureDate) {
  if (!timestamp) return '—';
  const date = timestamp.slice(0, 10);
  const time = timestamp.slice(11, 16);
  return date === departureDate ? time : `${date.slice(5)} ${time}`;
}

export function planSteps(itinerary, rides, conditions) {
  const { origin, destination, departure_at: departure } = conditions;
  const departureDate = departure.slice(0, 10);
  const placeNames = new Map([[origin.place_id, origin.name], [destination.place_id, destination.name]]);
  const rideNames = new Map();
  for (const ride of rides) {
    const step = itinerary.steps[ride.step_index];
    if (ride.from_name) placeNames.set(step.from, ride.from_name);
    if (ride.to_name) placeNames.set(step.to, ride.to_name);
    if (ride.line_name) rideNames.set(ride.step_index, ride.line_name);
  }
  const steps = element('ol', '', 'query-plan-steps');
  itinerary.steps.forEach((step, i) => {
    const line = rideNames.size > 1 ? rideNames.get(i) : null;
    const name = line ? `乘车 · ${line}` : stepTypes[step.type] ?? step.type;
    const from = placeNames.get(step.from) ?? step.from;
    const to = placeNames.get(step.to) ?? step.to;
    const place = from === to ? from : `${from} → ${to}`;
    const timeRange = `${timeOf(step.start_at, departureDate)}–${timeOf(step.end_at, departureDate)}`;
    const item = element('li');
    item.append(element('strong', name), element('span', timeRange), element('p', place));
    steps.append(item);
  });
  return steps;
}

function planCard(itinerary, rides, conditions, index) {
  const departure = conditions.departure_at;
  const title = [...new Set(rides.map(ride => ride.line_name).filter(Boolean))].join(' → ') || `方案 ${index + 1}`;
  const card = element('article', '', 'query-plan');
  const firstRide = itinerary.steps.find(({ type }) => type === 'ride');
  const start = firstRide?.start_at ?? departure;
  const schedule = element('dl', '', 'query-plan-times');
  for (const [label, timestamp] of [[firstRide ? '发车时间' : '出发时间', start], ['到达目的地', itinerary.arrive_at]]) {
    const item = element('div');
    item.append(element('dt', label), element('dd', timeOf(timestamp, departure.slice(0, 10))));
    schedule.append(item);
  }
  card.append(element('h3', title), schedule, planSteps(itinerary, rides, conditions));
  return card;
}

export function clearQueryPlans() {
  viewButton.hidden = true;
}

export function showQueryPlans(result, phase, ridesByItinerary) {
  const itineraries = new Map(result.candidate_outcomes
    .filter(({ itinerary }) => itinerary)
    .map(({ itinerary }) => [itinerary.itinerary_id, itinerary]));
  const rankedIds = [...result.ranking.ranked, ...result.ranking.unranked];
  const plans = rankedIds.map((id) => itineraries.get(id));
  const cards = plans.map((itinerary, i) =>
    planCard(itinerary, ridesByItinerary[itinerary.itinerary_id] ?? [], result.conditions, i));
  const label = phase === '本次查询' ? phase : `${phase}查询`;
  context.textContent = plans.length ? `${label} · ${plans.length} 个可乘方案` : `${label} · 无可乘方案`;
  list.replaceChildren(...cards);
  viewButton.hidden = false;
}
