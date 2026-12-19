import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const localConfig = new URL('../../../.env.amap.local', import.meta.url);
const baseUrl = 'https://restapi.amap.com/';
let activeRouting;

function getKey() {
  if (process.env.AMAP_WEB_KEY || process.env.AMAP_WEB_SERVICE_KEY) {
    return (process.env.AMAP_WEB_KEY || process.env.AMAP_WEB_SERVICE_KEY).trim();
  }
  try {
    const env = parseEnv(readFileSync(localConfig, 'utf8').replace(/^\uFEFF/, ''));
    return (env.AMAP_WEB_KEY || env.AMAP_WEB_SERVICE_KEY || '').trim();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return '';
  }
}

export const metric = (value) => {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};

export function clockLabel(milliseconds) {
  return new Date(milliseconds + 8 * 3600000).toISOString().slice(0, 16);
}

function location(value) {
  if (typeof value !== 'string') return null;
  const [longitude, latitude, extra] = value.split(',').map(metric);
  return extra === undefined && longitude > 0 && longitude <= 180 && latitude > 0 && latitude <= 90
    ? { longitude, latitude } : null;
}

function rideDetails(line) {
  const stop = line.departure_stop;
  const entrance = location(stop?.entrance?.location);
  const coords = entrance || location(stop?.location);
  const name = stop?.name || '';
  const stops = Array.isArray(line.via_stops) ? line.via_stops.map(item => item?.name).filter(Boolean) : [];
  return {
    ...(coords && name ? { point: { ...coords, coordinate_system: 'GCJ-02',
      name: entrance && stop.entrance.name ? name.replace(/站$/, '') + '站' + stop.entrance.name : name } } : {}),
    duration_s: metric(line.cost?.duration), stops,
    direction: line.name?.match(/--([^()（）]+)[)）]$/)?.[1] || '',
  };
}

export function createAmapRouting({ key = getKey(), fetcher = fetch } = {}) {
  // 按接口排队，避免校园两种候车点并行试算挤占个人账号 QPS。
  const availableAt = new Map();
  async function request(path, params) {
    if (!key) throw new Error('未配置高德 Web 服务 Key。');
    const url = new URL(path, baseUrl);
    url.search = new URLSearchParams({ ...params, key });
    const time = Math.max(Date.now(), availableAt.get(path) ?? 0);
    const delay = time - Date.now();
    if (delay > 3500) throw new Error('地图查询繁忙，请稍后重试。');
    availableAt.set(path, time + 360);
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    const response = await fetcher(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('高德地图暂时不可用。');
    const body = await response.json();
    if (body.status !== '1') throw new Error('高德地图查询失败，请核对接口权限或配额。');
    return body;
  }

  async function direction(path, params, origin, destination) {
    const coordinate = ({ longitude, latitude }) => [longitude, latitude].map(value => value.toFixed(6)).join(',');
    const { route } = await request('v5/direction/' + path, {
      ...params, origin: coordinate(origin), destination: coordinate(destination),
    });
    return route;
  }

  async function activeRoute(mode, origin, destination) {
    if (origin.longitude === destination.longitude && origin.latitude === destination.latitude) {
      return { seconds: 0, meters: 0 };
    }
    const route = await direction(mode, { show_fields: 'cost' }, origin, destination);
    const path = route?.paths?.[0];
    const seconds = metric(path?.cost?.duration ?? path?.duration);
    const meters = metric(path?.distance);
    return seconds && meters ? { seconds: Math.ceil(seconds), meters: Math.ceil(meters) } : null;
  }

  // 仅在点击导航时请求折线和逐段指引。排序、候车试算继续使用轻量的 walking。
  async function routeGuide(mode, origin, destination) {
    const route = await direction(mode, { show_fields: 'cost,polyline,navi' }, origin, destination);
    const path = route?.paths?.[0];
    const seconds = metric(path?.cost?.duration ?? path?.duration);
    const meters = metric(path?.distance);
    if (!seconds || !meters || !Array.isArray(path.steps) || !path.steps.length) return null;
    const steps = [];
    for (const step of path.steps) {
      const instruction = typeof step?.instruction === 'string' && step.instruction.trim();
      const points = typeof step?.polyline === 'string' && step.polyline.split(';').map(location);
      if (!instruction || !points || points.length < 2 || points.some(p => !p)) return null;
      steps.push({ instruction, distance_m: metric(step.step_distance), points });
    }
    return { duration_s: Math.ceil(seconds), distance_m: Math.ceil(meters), steps };
  }

  async function transit(origin, destination, departure) {
    const local = clockLabel(departure);
    const route = await direction('transit/integrated', {
      city1: '021', city2: '021', strategy: '0', AlternativeRoute: '3', show_fields: 'cost',
      date: local.slice(0, 10), time: local.slice(11).replace(':', '-'),
    }, origin, destination);
    return (route?.transits ?? []).flatMap((candidate, index) => {
      const seconds = metric(candidate.cost?.duration);
      if (seconds === null || candidate.segments?.some(segment => metric(segment.taxi?.distance) > 0)) return [];
      const legs = (candidate.segments ?? []).flatMap((segment) => {
        const line = segment.bus?.buslines?.[0];
        const walkDistance = metric(segment.walking?.distance);
        const walking = walkDistance ? [{ kind: '步行', distance_m: walkDistance,
          duration_s: metric(segment.walking?.cost?.duration) }] : [];
        if (line) return [...walking, {
          kind: '乘车', title: line.name, from: line.departure_stop?.name, to: line.arrival_stop?.name,
          ...rideDetails(line),
        }];
        if (segment.railway?.name) return [...walking, {
          kind: '乘车', title: segment.railway.name,
          from: segment.railway.departure_stop?.name, to: segment.railway.arrival_stop?.name,
        }];
        return walking;
      });
      return [{
        id: 'amap-' + index, title: legs.filter(leg => leg.title).map(leg => leg.title.split('(')[0]).join(' → ') || '高德公共交通方案',
        arrive_at: clockLabel(departure + seconds * 1000), duration_s: seconds,
        walk_distance_m: metric(candidate.walking_distance), fare_yuan: metric(candidate.cost?.transit_fee), legs,
      }];
    }).sort((a, b) => a.duration_s - b.duration_s);
  }

  async function places(keywords) {
    const { tips } = await request('v3/assistant/inputtips', { keywords, city: '021', citylimit: 'true' });
    const seen = new Set();
    return (Array.isArray(tips) ? tips : []).flatMap(({ name, district, address, location }) => {
      if (typeof name !== 'string' || !name.trim() || name.length > 120 || typeof location !== 'string') return [];
      const [lng, lat, extra] = location.split(',');
      const longitude = metric(lng);
      const latitude = metric(lat);
      if (extra !== undefined || longitude === null || latitude === null || longitude > 180 || latitude > 90) return [];
      const id = [name, longitude, latitude].join('@');
      if (seen.has(id)) return [];
      seen.add(id);
      return [{
        id, place_id: null, name, longitude, latitude, coordinate_system: 'GCJ-02',
        address: [district, address].filter(value => typeof value === 'string' && value.trim()).join(' '),
      }];
    }).slice(0, 8);
  }

  return {
    configured: Boolean(key), transit, places,
    walkingGuide: (from, to) => routeGuide('walking', from, to),
    cyclingGuide: (from, to) => routeGuide('bicycling', from, to),
    walking: (from, to) => activeRoute('walking', from, to),
    cycling: (from, to) => activeRoute('bicycling', from, to),
  };
}

export function amapRouting() {
  return activeRouting ??= createAmapRouting();
}
