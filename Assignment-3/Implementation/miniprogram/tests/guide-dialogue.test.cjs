const test = require('node:test');
const assert = require('node:assert/strict');
const { answerTurn } = require('../../server/guide-dialogue.js');

function trip() {
  const rides = [
    { step_index: 2, line_name: '11号线短驳车', boarding_point: {}, reservation: { status: 'unspecified' },
      intermediate_stops: ['甲站', '乙站'] },
    { step_index: 5, line_name: '上海地铁11号线', boarding_point: { name: '丙站' }, reservation: { status: 'not_required' } },
  ];
  const itinerary = { itinerary_id: 'A', plan_id: 'P', version_id: 'V', steps: [], transfer_count: 1, fare_complete: false };
  const ctx = { result: { candidate_outcomes: [{ itinerary }, { itinerary: { ...itinerary, itinerary_id: 'B' } }] },
    guides: { A: rides, B: [rides[1]] } };
  const select = (_, id, index) => ({
    body: index == null ? { segment_options: ctx.guides[id] } : ctx.guides[id].find(ride => ride.step_index === index),
  });
  const ask = (key, question, extra, model = async () => { throw Error('offline'); }) =>
    answerTurn(ctx, { itinerary_id: 'A', guide_operation_id: key, question, ...extra }, select, model);
  return { ask, rides };
}

test('攻略说明具体缺项，未知费用和预约规则都不猜测', async () => {
  const { ask, rides } = trip();
  const info = await ask('a', '这个车在哪上，要预约吗？', { step_index: 2 });
  assert.match(info.text, /未提供上车点.*未说明是否需要预约/);
  assert.doesNotMatch(info.text, /无需预约/);
  assert.match((await ask('b', '全程多少钱？')).text, /无法确定总费用/);
  rides[0].reservation = { status: 'required' };
  const required = await ask('c', '短驳车要提前多久预约？');
  assert.match(required.text, /需要预约.*未提供预约渠道.*未注明预约截止时间/);
  assert.match((await ask('d', '地铁11号线要预约吗？')).text, /无需预约/);
});

test('同号短驳车与地铁只在歧义时追问，问过预约后仍能指代列表中的站点', async () => {
  const { ask } = trip();
  const result = await ask('a', '11号线在哪上车？');
  assert.equal(result.state, 'needs_selection');
  assert.deepEqual(result.segment_options.map(s => s.step_index), [2, 5]);
  assert.match((await ask('b', '短驳车途中停靠哪些地方？')).text, /甲站、乙站/);
  await ask('c', '要预约吗？', { previous_operation_id: 'b' });
  assert.match((await ask('d', '刚才第二个地方呢？', { previous_operation_id: 'c' })).text, /第 2 个中间站是乙站/);
  assert.match((await ask('e', '地铁11号线在哪上车？', { previous_operation_id: 'd' })).text, /丙站/);
  assert.match((await ask('f', '地铁11号线在哪上车？', { step_index: 2 })).text, /切换到「整段行程」/);
  assert.equal(await ask('g', '在哪上车？', { previous_operation_id: 'b', itinerary_id: 'B' }), null);
});

test('同次请求只识别一次，模型只提供主题，答案取自本次攻略', async () => {
  const { ask } = trip();
  let calls = 0;
  const model = async () => {
    calls++;
    return { output: { topics: ['stops'], text: '未经核对的站名' } };
  };
  const send = () => ask('a', '短驳车半道停哪？', {}, model);
  const [one, two] = await Promise.all([send(), send()]);
  assert.equal(calls, 1);
  assert.deepEqual(one, two);
  assert.equal(one.answer_mode, 'model_assisted');
  assert.match(one.text, /甲站、乙站/);
  assert.doesNotMatch(one.text, /未经核对/);
  assert.equal(await ask('a', '不同的问题'), null);
  const failure = await ask('b', '半道停哪？');
  assert.match(failure.text, /暂时无法识别.*原攻略仍可查看/);
  const invalid = await ask('c', '猜一下', {}, async () => ({ output: { topics: ['other'] } }));
  assert.equal(invalid.answer_mode, 'template_fallback');
});
