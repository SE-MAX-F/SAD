const assert = require('node:assert/strict');
const test = require('node:test');
const { prepareConditions } = require('../domain/conditions');
const { queryState } = require('../state/query');

function mount(t, name, wx) {
  const path = require.resolve('../pages/' + name + '/index');
  let page;
  global.wx = wx;
  global.Page = definition => {
    page = { ...definition, data: structuredClone(definition.data),
      setData(patch) { Object.assign(this.data, patch); } };
  };
  t.after(() => {
    delete global.Page;
    delete global.wx;
    delete require.cache[path];
    queryState.reset();
  });
  queryState.reset();
  require(path);
  return page;
}

test('开发者工具首次显示占位示例，直接查询才将示例作为需求发送', async t => {
  const page = mount(t, 'query', { getDeviceInfo: () => ({ platform: 'devtools' }) });
  t.mock.method(queryState, 'readRevision', () => 0);
  page.onLoad();
  page.onShow();
  const sent = [];
  page.natural.send = async text => { sent.push(text); return { error: '模拟解析失败' }; };
  const example = page.data.demoText;
  assert.match(example, /^明天上午 9:40 .*虹桥火车站。$/);
  assert.equal(page.data.naturalEnabled, false);
  page.setTyping({ type: 'focus' });
  page.setTyping({ type: 'blur' });
  page.edit({ identityIndex: 1 });
  assert.equal(page.data.naturalText, '');
  assert.deepEqual(sent, []);
  await page.sendNatural();
  assert.deepEqual(sent, [example]);
  assert.equal(page.data.naturalText, example);
  assert.equal(page.data.demoText, '');
});

test('开发者工具删空后恢复占位示例，版本不明的手机及已有条件不代填', async t => {
  let platform = 'devtools';
  const page = mount(t, 'query', { getDeviceInfo: () => ({ platform }), request: () => assert.fail('空白不能发起查询') });
  t.mock.method(queryState, 'readRevision', () => 0);
  page.onLoad();
  page.onShow();
  const sent = [];
  page.natural.send = async text => { sent.push(text); return { error: '模拟解析失败' }; };
  page.changeNaturalText({ detail: { value: '明天下午去四平路校区' } });
  assert.equal(page.data.demoText, '');
  assert.equal(page.data.naturalText, '明天下午去四平路校区');
  await page.sendNatural();
  page.changeNaturalText({ detail: { value: '' } });
  const example = page.data.demoText;
  assert.match(example, /^明天上午 9:40 .*虹桥火车站。$/);
  assert.equal(page.data.naturalText, '');
  assert.deepEqual(sent, ['明天下午去四平路校区']);
  await page.sendNatural();
  assert.deepEqual(sent, ['明天下午去四平路校区', example]);
  page.newQuery();
  page.onShow();
  assert.equal(page.data.demoText, example);
  assert.equal(page.data.naturalText, '');
  page.natural.send = async text => { sent.push(text); return { error: '模拟解析失败' }; };
  await page.sendNatural();
  assert.deepEqual(sent, ['明天下午去四平路校区', example, example]);
  platform = 'ios';
  page.onLoad();
  page.newQuery();
  page.updateSentence('临时输入');
  page.updateSentence('');
  assert.equal(page.data.naturalText, '');
  assert.equal(page.data.demoText, '');
  await page.sendNatural();
  assert.match(page.data.naturalError, /请先输入/);
  platform = 'devtools';
  page.onLoad();
  assert.equal(page.data.demoText, example);
  page.edit({ destinationIndex: 3 });
  page.updateSentence('改成明天');
  page.updateSentence('');
  assert.equal(page.data.naturalText, '');
  assert.equal(page.data.demoText, '');
});

for (const envVersion of ['develop', 'trial', 'release', undefined]) {
  const enabled = envVersion === 'develop' || envVersion === 'trial';
  test('手机空白查询 · ' + (envVersion || '未知版本') + (enabled ? ' 发送示例' : ' 保留空白'), async t => {
    const page = mount(t, 'query', { getDeviceInfo: () => ({ platform: 'android' }),
      getAccountInfoSync: () => ({ miniProgram: { envVersion } }) });
    t.mock.method(queryState, 'readRevision', () => 0);
    page.onLoad();
    page.onShow();
    assert.equal(!!page.data.demoText, enabled);
    page.newQuery();
    const sent = [];
    page.natural.send = async text => { sent.push(text); return { error: '模拟响应' }; };
    page.updateSentence('临时输入');
    page.updateSentence('');
    assert.equal(page.data.naturalText, '');
    assert.deepEqual(sent, []);
    await page.sendNatural();
    assert.deepEqual(sent, enabled ? ['明天上午 9:40 从同济大学嘉定校区去上海虹桥火车站。'] : []);
    if (!enabled) assert.match(page.data.naturalError, /请先输入/);
  });
}

test('补问、课表约束、显式时间和合成输入下删空不会带入虹桥样例', t => {
  const page = mount(t, 'query', { getDeviceInfo: () => ({ platform: 'devtools' }) });
  page.onLoad();
  for (const patch of [{ date: '2026-12-17' }, { departureCleared: true }, { arrivalTime: '11:05' },
    { departureOrigin: 'user' }, { courseLowerBound: '2026-11-06T09:40:00+08:00' }]) {
    page.newQuery();
    page.edit(patch);
    page.updateSentence('一些文字');
    page.updateSentence('');
    assert.equal(page.data.demoText, '');
  }
  for (const pending of [{ question: '几点出发？' }, { naturalEnabled: true }]) {
    page.newQuery();
    page.setData(pending);
    page.updateSentence('');
    assert.equal(page.data.demoText, '');
  }
});

test('回车只提交一次，粘贴多行文字和输入法组合输入不触发查询', async t => {
  const page = mount(t, 'query', { getDeviceInfo: () => ({ platform: 'devtools' }) });
  page.onLoad();
  page.onShow();
  const sent = [];
  page.natural.send = async text => { sent.push(text); return { error: '模拟解析失败' }; };
  const input = (value, more = {}) => page.changeNaturalText({ detail: { value, cursor: value.length, ...more } });
  input('明天上午\n去虹桥');
  input('明天上午\n去虹桥\n', { inputType: 'insertFromPaste' });
  input('明天上午\n去虹桥\n\n', { isComposing: true });
  assert.equal(page.data.naturalText, '明天上午\n去虹桥\n\n');
  assert.deepEqual(sent, []);
  input('明天上午\n去虹桥');
  assert.equal(input('明天上午\n去虹桥\n'), undefined);
  await page.confirmNatural({ detail: { value: '明天上午\n去虹桥' } });
  assert.deepEqual(sent, ['明天上午\n去虹桥']);
  assert.equal(page.data.naturalText, '明天上午\n去虹桥');
});

test('手机端正常输入换行，键盘搜索按最终输入内容查询', async t => {
  const page = mount(t, 'query', { getDeviceInfo: () => ({ platform: 'ios' }) });
  page.onLoad();
  page.onShow();
  const sent = [];
  page.natural.send = async text => { sent.push(text); return { error: '模拟解析失败' }; };
  page.changeNaturalText({ detail: { value: '明天上午', cursor: 4 } });
  page.changeNaturalText({ detail: { value: '明天上午\n', cursor: 5 } });
  assert.deepEqual(sent, []);
  await page.confirmNatural({ detail: { value: '明天上午\n去虹桥' } });
  assert.deepEqual(sent, ['明天上午\n去虹桥']);
});

test('虹桥示例经确认才新建查询，保留已导入的课表及本机默认身份，等待手动提交', t => {
  let modal;
  const page = mount(t, 'query', {
    showModal(options) { modal = options; },
    getStorageSync: () => 'staff',
    setStorageSync: () => assert.fail('示例不得修改本机身份'),
    request: () => assert.fail('示例不自动查询'),
  });
  const courses = [{ course_session_id: 'demo' }];
  page.setData({ homeView: 'me', courses });
  const revision = queryState.readRevision();
  page.loadHongqiao();
  modal.success({ confirm: false });
  assert.equal(queryState.readRevision(), revision);
  page.loadHongqiao();
  modal.success({ confirm: true });
  assert.equal(page.data.homeView, 'manual');
  assert.equal(page.data.courses, courses);
  assert.equal(page.data.defaultIdentity, 2);
  const { conditions } = prepareConditions(page.data.form);
  assert.equal(conditions.identity_category, 'student');
  assert.equal(conditions.origin.place_id, 'CAMPUS-JD');
  assert.equal(conditions.destination.place_id, 'HUB-HQ-RAIL');
  assert.equal(conditions.departure_at, '2026-12-15T09:40:00+08:00');
  assert.equal(queryState.read(), null);
});

test('选中课次或已有课表限制时，虹桥示例不能覆盖原条件，过期确认同样无效', t => {
  let modal;
  const page = mount(t, 'query', { showModal(options) { modal = options; } });
  page.loadHongqiao();
  const stale = modal;
  page.setData({ targetIndex: 1 });
  page.loadHongqiao();
  assert.equal(modal.showCancel, false);
  page.setData({ targetIndex: 0 });
  queryState.edit({ courseSources: { latest_arrival_at: '上课时间' } });
  const revision = queryState.readRevision();
  page.loadHongqiao();
  assert.equal(modal.showCancel, false);
  stale.success({ confirm: true });
  assert.equal(queryState.readRevision(), revision);
});

test('反馈类型点选和空白校验，丢失回执后锁定正文，重复核查只发出一次请求', async t => {
  const calls = [];
  const page = mount(t, 'feedback', { request(options) { calls.push(options); } });
  page.draft = { state: 'edit', description: ' ', typeIndex: 0, busy: false };
  page.selectType({ currentTarget: { dataset: { index: 3 } } });
  assert.equal(page.data.types[page.data.typeIndex].key, 'boarding_point');
  await page.submit();
  assert.match(page.data.message, /填写问题描述/);
  page.describe({ detail: { value: '乘车点有误' } });
  assert.equal(page.data.message, '');
  assert.equal(calls.length, 0);
  page.draft.submission = { submission_key: 'demo', submission_access: { token: 'test' } };
  const saving = page.saveDraft(page.draft);
  calls[0].fail();
  await saving;
  page.selectType({ currentTarget: { dataset: { index: 0 } } });
  page.describe({ detail: { value: '不允许替换正文' } });
  const checking = page.check();
  await page.check();
  assert.equal(page.data.checking, true);
  assert.deepEqual(calls.map(call => call.method), ['POST', 'GET']);
  calls[1].success({ statusCode: 200, data: { submission_key: 'demo', state: 'saved', feedback_id: 'F-demo' } });
  await checking;
  assert.equal(page.data.checking, false);
  assert.equal(page.data.state, 'saved');
  assert.equal(page.data.typeIndex, 3);
  assert.equal(page.data.description, '乘车点有误');
  assert.match(page.data.message, /F-demo$/);
});
