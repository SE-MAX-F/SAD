const config = require('../../config/runtime');
const { requestJson } = require('../../services/http');
const { timeParts } = require('../../domain/comparison');

const sections = [
  { kind: 'public', title: '公交 / 地铁', source: '高德地图' },
  { kind: 'shuttle', title: '同济校车接驳', source: '学校班次 · 高德接驳' },
];

const displayTime = value => value?.slice(0, 16).replace('T', ' ');

function journeyInput({ conditions, interaction_context: context }) {
  const { origin, destination, departure_at, latest_arrival_at, identity_category, preferences } = conditions;
  const now = context?.departure_intent === 'now';
  return {
    origin, destination, departure_mode: now ? 'now' : 'scheduled',
    ...(!now && departure_at ? { departure_at } : {}),
    ...(latest_arrival_at ? { latest_arrival_at } : {}),
    identity_category: identity_category ?? null, preferences: preferences ?? [],
  };
}

async function compare(request, { shuttleTypes } = {}) {
  const result = await requestJson(wx, config, '/api/v1/journey-comparison', 'POST', {
    ...journeyInput(request), ...(shuttleTypes ? { shuttle_only: true, shuttle_types: shuttleTypes } : {}),
  });
  if (typeof result?.departure_at !== 'string' || !Array.isArray(result.groups)) {
    throw new Error('服务返回的方案格式有误，请重试。');
  }
  return {
    departure: displayTime(result.departure_at),
    sections: sections.filter(section => !shuttleTypes || section.kind === 'shuttle').map(section => {
      const group = result.groups.find(item => item.kind === section.kind);
      if (!Array.isArray(group?.plans)) throw new Error('服务返回的方案格式有误，请重试。');
      return {
        ...section, ...group, plans: group.plans.map(plan => ({
          ...plan, minutes: Math.ceil(plan.duration_s / 60),
          ...(section.kind === 'shuttle' ? {
            durationParts: timeParts(plan.duration_s),
            arrivalDay: plan.arrive_at.slice(0, 10) === result.departure_at.slice(0, 10) ? '' : plan.arrive_at.slice(0, 10),
            arrivalTime: plan.arrive_at.slice(11, 16),
          } : {}),
          arrival: (plan.arrive_at.slice(0, 10) === result.departure_at.slice(0, 10) ? '' : plan.arrive_at.slice(5, 10) + ' ') +
            plan.arrive_at.slice(11, 16),
          legs: plan.legs.map((leg, index) => ({ ...leg, index })),
        })),
      };
    }),
  };
}

function journeyView(context) {
  const { conditions } = context.request;
  const { departure, sections: groups } = context.journey || {};
  return {
    origin: conditions.origin.name, destination: conditions.destination.name,
    departure: departure || displayTime(conditions.departure_at) || '',
    deadline: displayTime(conditions.latest_arrival_at) || '',
    earliest: conditions.departure_mode === 'earliest',
    luggage: conditions.luggage || '',
    identity: { student: '学生', staff: '教职工' }[conditions.identity_category] || '',
    sections: groups || sections, loading: context.status === 'loading', error: context.error || '',
  };
}

const journeyActions = {
  toggleJourney(event) {
    const { id } = event.currentTarget.dataset;
    this.setData({ openJourneyId: this.data.openJourneyId === id ? '' : id });
  },

  showJourneyPoint(event) {
    const { point } = event.currentTarget.dataset;
    wx.openLocation({
      name: point.name, latitude: point.latitude, longitude: point.longitude,
      fail: () => wx.showToast({ title: '暂时无法打开地图', icon: 'none' }),
    });
  },
};

module.exports = { compare, journeyView, journeyActions };
