import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const localConfig = new URL('../../../.env.amap.local', import.meta.url);
const baseUrl = 'https://restapi.amap.com/v5/direction/';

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

export function createAmapRouting({ key = getKey(), fetcher = fetch } = {}) {
  // 按接口排队，避免校园两种候车点并行试算挤占个人账号 QPS。
  const availableAt = new Map();
  async function request(path, params, origin, destination) {
    if (!key) throw new Error('未配置高德 Web 服务 Key。');
    const coordinate = ({ longitude, latitude }) => [longitude, latitude].map(value => value.toFixed(6)).join(',');
    const url = new URL(path, baseUrl);
    url.search = new URLSearchParams({
      origin: coordinate(origin), destination: coordinate(destination), key, ...params,
    });
    const time = Math.max(Date.now(), availableAt.get(path) ?? 0);
    const delay = time - Date.now();
    if (delay > 3500) throw new Error('地图查询繁忙，请稍后重试。');
    availableAt.set(path, time + 360);
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    const response = await fetcher(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('高德地图暂时不可用。');
    const body = await response.json();
    if (body.status !== '1') throw new Error('高德地图查询失败，请核对接口权限或配额。');
    return body.route;
  }

  async function walking(origin, destination) {
    if (origin.longitude === destination.longitude && origin.latitude === destination.latitude) {
      return { seconds: 0, meters: 0 };
    }
    const route = await request('walking', { show_fields: 'cost' }, origin, destination);
    const path = route?.paths?.[0];
    const seconds = metric(path?.cost?.duration);
    const meters = metric(path?.distance);
    return seconds === null || meters === null ? null : { seconds, meters };
  }

  async function transit(origin, destination, departure) {
    const local = clockLabel(departure);
    const route = await request('transit/integrated', {
      city1: '021', city2: '021', strategy: '0', AlternativeRoute: '3', show_fields: 'cost',
      date: local.slice(0, 10), time: local.slice(11).replace(':', '-'),
    }, origin, destination);
    return (route?.transits ?? []).flatMap((candidate, index) => {
      const seconds = metric(candidate.cost?.duration);
      if (seconds === null || candidate.segments?.some(segment => metric(segment.taxi?.distance) > 0)) return [];
      const legs = (candidate.segments ?? []).flatMap((segment) => {
        const line = segment.bus?.buslines?.[0];
        const walkDistance = metric(segment.walking?.distance);
        const walking = walkDistance ? [{ kind: '步行', distance_m: walkDistance }] : [];
        if (line) return [...walking, {
          kind: '乘车', title: line.name, from: line.departure_stop?.name, to: line.arrival_stop?.name,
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

  return { walking, transit };
}
