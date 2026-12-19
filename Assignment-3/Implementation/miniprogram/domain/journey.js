const { validCoordinates } = require('./coordinates');
const { guideView, resultsView, planDisplay } = require('./presentation');
const { planTiming } = require('./comparison');

const shanghai = ms => new Date(ms + 8 * 3600000).toISOString();
// 到站提示与卡片上的接驳分钟数一致，赶车判断仍按原始时间计算。
const arrivalClock = ms => shanghai(Math.ceil(ms / 60000) * 60000).slice(11, 16);
const day = ms => shanghai(ms).slice(0, 10);
const duration = seconds => {
  const m = Math.floor(seconds / 60);
  return [m >= 60 ? Math.floor(m / 60) + '小时' : '', m % 60 || !m ? m % 60 + '分' : '',
    seconds % 60 ? seconds % 60 + '秒' : ''].join('');
};
const shortPlace = s => (s || '').replace(/^同济大学|^上海(?=虹桥)/, '');
const lineName = title => title.replace(/^上海地铁/, '').replace(/（.*$/, '');
const tabName = title => lineName(title).replace('嘉定—四平', '').replace('11号线短驳车', '短驳车').replace('嘉定DZ1', 'DZ1');
const color = title => ({
  '2号线': '#4D8400', '10号线': '#9b6bb3', '11号线': '#922034', '14号线': '#777700',
}[title] || '#1554E8');

function tabsFor(context) {
  const plans = resultsView(context).plans;
  return plans.map((p, i) => {
    const candidate = context.response.candidate_outcomes.find(c => c.itinerary?.itinerary_id === p.id);
    const display = planDisplay(context.response, candidate);
    const { first, travelSeconds } = planTiming(candidate, display, p.access?.stationAccess);
    const name = display.line_names?.[first?.leg_id];
    const shared = plans.some(other => other.id !== p.id && other.planId === p.planId);
    const prefix = p.access && (shared || p.access.stationAccess || p.access.mode !== 'walk') ? p.access.modeLabel + '＋' : '';
    return { id: p.id, active: p.selected, key: 'plan-' + i,
      text: duration(Math.ceil(travelSeconds / 60) * 60) + ' · ' + prefix + (name ? tabName(name) : p.title) };
  });
}

function shortStation(place) {
  return place.replace(/（近.*号口）$/, '').replace(/^地铁(.+站)（.+号线.*）$/, '$1');
}

// 示意图只适用于核过的地标和坐标。上车点更新后回到当次结果提供的地图。
const landmarks = {
  'STOP-JD-JIA3-B7': ['youyuan7', '友园7号楼旁（嘉三路）', 121.217726, 31.285303],
  'STOP-JD-GUANGLOU': ['guang', '广楼南侧（G楼南侧）', 121.216022, 31.284957],
  'STOP-JD-F-SOUTH': ['fu', 'F楼南侧（复楼南侧）', 121.215702, 31.28573],
  'STOP-JD-SOUTH-GATE-EAST': ['south-gate', '嘉定校区正门东侧（曹安公路绿苑路站）', 121.212307, 31.281754],
};

function boardingPicture(point) {
  const ref = point.place_id ? landmarks[point.place_id] : Object.values(landmarks).find(item => item[1] === point.name);
  if (!ref || ref[1] !== point.name || ref[2] !== point.coordinates.longitude || ref[3] !== point.coordinates.latitude) return '';
  return '/assets/stops/' + ref[0] + '.jpg';
}

function rideRow(row, detail, step, fare) {
  const line = lineName(row.title);
  const stops = (detail.intermediate_stops || []).filter(Boolean);
  const count = Number.isInteger(detail.stop_count) ? detail.stop_count : 0;
  const note = detail.route_note || '';
  const unit = note.includes('招手即停') ? ' 个招手点' : ' 个中途站';
  const stopLabel = count ? count + ' 站' : stops.length ? stops.length + unit : '';
  const free = fare?.state === 'known' && fare.amount_fen === 0;
  let direction = detail.direction || '';
  if (line.includes('短驳车')) direction = direction.replace(/^往地铁\d+号线/, '往');
  if (line === '北安跨线' && direction === '往四平路校区（国康路四平路站）') direction = '往四平路校区';
  return {
    ...row, line, color: color(line), metro: /^\d+号线$/.test(line),
    board: shortStation(row.from), exit: shortStation(row.to),
    direction,
    stops, free,
    note: stops.length && note.endsWith('停靠' + stops.join('、')) ? note.split('停靠')[0] : note,
    stopLabel: stopLabel ? stopLabel + '（' + row.measure + '）' : '乘车约 ' + row.measure,
    times: detail.first_train && detail.last_train ? '首班 ' + detail.first_train + ' · 末班 ' + detail.last_train : '',
    at: Date.parse(step.start_at),
  };
}

function journey(context) {
  const guide = guideView(context);
  if (!guide) return null;
  const { candidate } = context.selection;
  const { steps } = candidate.itinerary;
  const display = planDisplay(context.response, candidate);
  const { origin, destination, departure_at: requested, latest_arrival_at: deadline } = context.response.conditions;
  const departure = candidate.itinerary.leave_at || requested;
  const shifted = Math.max(0, (Date.parse(departure) - Date.parse(requested)) / 1000);
  const firstWait = steps.findIndex(s => s.type === 'wait');
  const rows = [];
  let first;
  guide.steps.forEach((row, index) => {
    const step = steps[index];
    if (row.ride) {
      const detail = display.leg_details?.[step.leg_id] || {};
      const fare = candidate.itinerary.fare_components?.find(item => item.covered_leg_ids?.includes(step.leg_id));
      const ride = rideRow({ ...row, index }, detail, step, fare);
      if (!first) {
        const point = display.place_details?.[step.from];
        const coord = point?.coordinates;
        const mapped = coord?.coordinate_system === 'GCJ-02' && validCoordinates(coord.latitude, coord.longitude);
        const access = steps.slice(0, index).filter(s => s.type !== 'wait');
        const meters = access.every(s => Number.isFinite(s.distance_m)) ?
          access.reduce((sum, s) => sum + s.distance_m, 0) : null;
        const seconds = access.every(s => Number.isFinite(s.duration_s)) ? access.reduce((sum, s) => sum + s.duration_s, 0) : null;
        const accessTime = seconds === null ? '耗时未知' : duration(seconds).replace(/分$/, '分钟');
        const modeLabel = guide.access?.modeLabel || '接驳';
        const approach = guide.access;
        const station = approach?.stationAccess;
        const distance = approach?.distanceM;
        const distanceLabel = distance >= 1000 ? (distance / 1000).toFixed(2) + ' 公里' : distance + ' 米';
        first = {
          index, line: ride.line, stop: row.from, fromId: step.from, at: ride.at, start: row.start,
          station, color: ride.color, mode: approach?.mode, via: approach?.via,
          parkingMinutes: (approach?.parkingS || 0) / 60,
          approachText: station && Number.isFinite(distance) && Number.isFinite(approach.durationS)
            ? modeLabel + ' ' + distanceLabel + ' · 约 ' + Math.ceil(approach.durationS / 60) + ' 分钟' : '',
          address: point?.address || '', coords: mapped ? coord : null,
          picture: mapped ? boardingPicture(point) : '',
          // 就绪用时包含计算结果中首段乘车前的所有必要步骤，只去掉候车。
          accessMs: seconds === null ? null : seconds * 1000,
          access: access.length ? modeLabel + (meters == null ? '' : '约 ' + meters + ' 米 · ') + accessTime : '',
          accessDetails: guide.access,
          circles: mapped ? [{ longitude: coord.longitude, latitude: coord.latitude, radius: 8,
            color: '#FFFFFF', strokeWidth: 3, fillColor: '#1554E8' }] : [],
        };
      }
      rows.push(ride);
    } else if (!row.skipWait) {
      const entry = !row.wait && !row.sameStation && index > 0 && steps[index + 1] &&
        display.place_details?.[step.to]?.address?.match(/近([\d/、]+号口)/);
      const label = row.wait ? '预计候车 ' : row.sameStation ? '站内换乘 ' :
        row.type === 'cycle' ? '骑行 ' : row.type === 'park' ? '停车进站 ' : '步行 ';
      const measure = index === firstWait && shifted ? duration(steps[index].duration_s - shifted).replace(/分$/, '分钟') : row.measure;
      rows.push({ index, id: row.id, wait: row.wait, access: row.access, type: row.type, label: label + measure +
        (entry ? ' · 近' + entry[1] : '') });
    }
  });
  const tabs = tabsFor(context);
  const date = departure?.slice(0, 10);
  return {
    rows, first, tabs, selectedKey: tabs.find(item => item.active)?.key, access: guide.access,
    startAt: Date.parse(departure), start: departure?.slice(11, 16), date,
    dateLabel: date?.slice(5).replace('-', '月') + '日',
    end: candidate.itinerary.arrive_at.slice(0, 10) === date ? guide.arrival : guide.arrivalFull,
    limit: deadline?.slice(0, 10) === date ? deadline?.slice(11, 16) : guide.arrivalLimit,
    deadlineTight: Date.parse(candidate.itinerary.arrive_at) === Date.parse(deadline),
    origin: guide.locatedAccess ? '我的位置' : origin.name, destination: destination.name,
    from: guide.locatedAccess ? '我的位置' : shortPlace(origin.name), to: shortPlace(destination.name),
    reservation: display.reservation || null, credential: display.credential_note || '',
  };
}

// 展示时的余量仅供用户判断是否需要重算。改乘必须采用服务端新结果。
function readiness(trip, now) {
  if (!trip?.first) return null;
  const { first, startAt, date } = trip;
  if (![startAt, first.at, first.accessMs, now].every(Number.isFinite)) return null;
  const history = day(now) > date;
  const readyPoint = first.parkingMinutes ? ' 到站台' : first.station ? ' 到地铁口' : ' 到上车点';
  if (history) return {
    history, tone: 'history', later: false, missed: false,
    title: '本次班次已结束', hint: '原计划 ' + arrivalClock(startAt + first.accessMs) + readyPoint,
  };
  const later = now > startAt;
  const ready = (later ? now : startAt) + first.accessMs;
  const ms = first.at - ready;
  const tone = ms < 0 ? 'miss' : ms === 0 ? 'tight' : ms < 300000 ? 'warn' : 'safe';
  const delta = Math.floor(Math.abs(ms) / 60000);
  const gap = delta ? ' ' + delta + ' 分钟' : '不足 1 分钟';
  const passed = later && now > first.at;
  const title = passed ? '已过这班车的发车时间' : ms < 0 ? '预计赶不上这班车' :
    ms === 0 ? '预计到站时正好发车' : '预计' + (ms < 300000 ? '仅' : '') + '提前' + gap + '到站';
  const when = later ? '若现在出发' : '按 ' + trip.start + ' 出发';
  return {
    tone, title, history, missed: ms < 0, later,
    countdown: first.at > now && first.at - now <= 3600000 ?
      '距发车 ' + Math.ceil((first.at - now) / 60000) + ' 分钟' : '',
    hint: passed ? '若还未出发，请重新查询可用班次。' :
      when + '，预计 ' + arrivalClock(ready) + readyPoint + (ms < 0 ? '，晚到' + gap : ms === 0 ? '，时间紧张' : ''),
  };
}

module.exports = { journey, readiness, duration, boardingPicture, shortPlace, tabName };
