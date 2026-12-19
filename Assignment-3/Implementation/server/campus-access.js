import { readFileSync } from 'node:fs';
import { amapRouting } from './amap-routing.js';

const catalog = JSON.parse(readFileSync(new URL('../query-design/data/demo-route.json', import.meta.url), 'utf8'));
const places = new Map(catalog.places.map(p => [p.place_id, p]));
const station = 'METRO-CHANGJIDONGLU';
const gate = places.get('STOP-JD-NORTH-GATE');
const entrance = places.get(station).entrances.find(e => e.recommended_from === gate.place_id);
const campus = places.get('CAMPUS-JD');
const stops = new Map();
for (const plan of catalog.plans) {
  if (plan.coverage_origin !== campus.place_id) continue;
  if (!stops.has(plan.coverage_destination)) stops.set(plan.coverage_destination, new Set());
  stops.get(plan.coverage_destination).add(plan.legs[0].from);
}

function campusStart(origin) {
  if (origin?.place_id !== campus.place_id) return;
  const start = origin.selection_source === 'authorized_location' ? origin : campus;
  if (start.coordinate_system !== 'GCJ-02' || !Number.isFinite(start.longitude) || !Number.isFinite(start.latitude)
    || Math.abs(start.longitude - campus.longitude) > 0.03 || Math.abs(start.latitude - campus.latitude) > 0.03) return;
  return start;
}

async function segment(maps, mode, a, b) {
  try {
    return await (mode === 'cycle' ? maps.cycling(a, b) : maps.walking(a, b));
  } catch {
    return null;
  }
}

// 两类行程共用北门、进站口和停车时间。缺少任一段时不拼接骑行方案。
async function toStation(maps, start, mode) {
  const parts = await Promise.all([segment(maps, mode, start, gate), segment(maps, mode, gate, entrance)]);
  if (parts.some(part => !part || !Number.isFinite(part.seconds) || !Number.isFinite(part.meters) ||
      part.seconds < 0 || part.meters < 0)) return null;
  return {
    seconds: parts[0].seconds + parts[1].seconds, meters: parts[0].meters + parts[1].meters,
    via: gate.name, parking_s: mode === 'cycle' ? 240 : 0,
  };
}

// 只为本校接驳到指定入口加途经点。已过北门或从校外重新定位时直接去入口。
export function cycleWaypoint(origin, destination) {
  if (destination.latitude !== entrance.latitude || destination.longitude !== entrance.longitude) return;
  if (origin.latitude >= gate.latitude || Math.abs(origin.latitude - campus.latitude) > 0.012 ||
      Math.abs(origin.longitude - campus.longitude) > 0.012) return;
  return gate;
}

export async function cycleToChangji(origin, maps) {
  const start = campusStart(origin);
  if (!start || !maps.cycling || maps.configured === false) return;
  const route = await toStation(maps, start, 'cycle');
  if (!route?.seconds || !route.meters) return;
  const { longitude, latitude, coordinate_system } = entrance;
  return { ...route, point: { name: '昌吉东路站' + entrance.name, longitude, latitude, coordinate_system } };
}

export async function campusAccess(conditions, maps = amapRouting()) {
  const { origin, destination } = conditions;
  const targets = stops.get(destination?.place_id);
  const start = campusStart(origin);
  if (!targets || !start) return;
  const located = origin.selection_source === 'authorized_location';
  if (!maps.configured) return { notice: '高德接驳未启用，按校区参考点估算步行。' };
  const routes = {};
  await Promise.all([...targets].map(async id => {
    if (id === station) {
      const [walk, cycle] = await Promise.all([toStation(maps, start, 'walk'), toStation(maps, start, 'cycle')]);
      routes[id] = { walk, cycle };
    } else {
      routes[id] = { walk: await segment(maps, 'walk', start, places.get(id)) };
    }
  }));
  const notes = [];
  if (Object.values(routes).some(route => !route.walk)) {
    notes.push(located ? '部分步行路线未取得，已略过。' : '部分步行路线按校区参考点估算。');
  }
  if (routes[station] && !routes[station].cycle) notes.push('暂未取得骑行路线。');
  return { located, routes, notice: notes.join('') };
}
