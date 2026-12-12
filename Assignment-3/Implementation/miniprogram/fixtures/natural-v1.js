const { normalForm, places, clearDeparturePatch } = require('../domain/conditions');
const { campusPlaces } = require('./courses-v1');

const version = 'natural-v1';
const examples = {
  complete: '2026年11月2日17:50从测试起点O去测试终点D，我是学生，携带行李，优先少走路，其次少换乘。',
  partial: '2026年11月2日从测试起点O去测试终点D，我是学生，携带行李，少走路、少换乘。',
  answer: '17:50出发',
  time: '改成18:00出发',
  destination: '目的地改为同济大学四平路校区',
  now: '现在出发',
  clear: '清空出发时间',
  future: '2027年1月15日从测试起点O去测试终点D',
};

const { originIndex, destinationIndex, date, time, identityIndex, luggage } = normalForm();
const trip = {
  originIndex, destinationIndex, date, time, identityIndex, luggage,
  departureIntent: 'scheduled', departureOrigin: 'user',
};
const preferences = ['walk_distance_m', 'transfer_count'];
const timeQuestion = { field: 'departure_at', text: '你希望几点出发？' };

function withDeparture(form, date, patch, question = timeQuestion) {
  const reusableTime = form.departureIntent === 'scheduled' && !form.departureCleared ? form.time : '';
  return {
    patch: { ...patch, date, time: reusableTime, departureIntent: 'scheduled', departureOrigin: 'user' },
    question: reusableTime ? null : question,
  };
}

async function parseExample({ text, form, pending }) {
  if (pending) {
    if (pending.field === 'departure_at' && text === examples.answer) {
      return { patch: { time, departureCleared: false }, question: null };
    }
    throw new Error('此合成补问支持填写「' + examples.answer + '」。');
  }
  switch (text) {
    case examples.complete:
      if (form.departureMode === 'earliest' || form.courseLowerBound) throw new Error('请先在表单中调整现有的最早可离开条件。');
      return { patch: { ...trip, departureCleared: false, preferences, preferenceNotes: [] }, question: null };
    case examples.partial:
      if (form.departureMode === 'earliest' || form.courseLowerBound) throw new Error('请先在表单中调整现有的最早可离开条件。');
      return withDeparture(form, date, { ...trip, preferences: [], preferenceNotes: preferences });
    case examples.time:
      if (!form.date) throw new Error('请先选择出发日期。');
      if (form.courseLowerBound) throw new Error('请先在表单中调整课程给出的最早可离开时刻。');
      return { patch: { time: '18:00', departureIntent: 'scheduled', departureOrigin: 'user', departureCleared: false }, question: null };
    case examples.destination:
      if (form.courseSources.destination) throw new Error('请先在表单中调整课程目的地。');
      return { patch: { destinationIndex: places.indexOf(campusPlaces['1']) }, question: null };
    case examples.now:
      return { chooseNow: true };
    case examples.clear:
      if (form.courseLowerBound) throw new Error('请保留课程下界，并在表单中明确修改出发条件。');
      return { patch: clearDeparturePatch, question: timeQuestion };
    case examples.future:
      if (form.courseLowerBound) throw new Error('请先在表单中调整当前课程的出发条件。');
      return withDeparture(form, '2027-01-15', { originIndex, destinationIndex },
        { ...timeQuestion, text: '2027-01-15 你希望几点出发？' });
    default:
      throw new Error('当前使用合成句子，请选择页面给出的样例，或直接手动填写条件。');
  }
}

module.exports = { version, examples, parseExample };
