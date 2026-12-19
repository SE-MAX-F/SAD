const assert = require('node:assert/strict');
const test = require('node:test');
const { createVoiceInput, recordOptions, messages } = require('../services/speech');

const settings = { API_BASE_URL: 'http://127.0.0.1:3000/', REQUEST_TIMEOUT_MS: 15000 };
const tick = () => new Promise(resolve => setImmediate(resolve));

function fakeClient({ granted = true, reply, readFails = false } = {}) {
  const handlers = {};
  const client = {
    started: [], stops: 0, requests: [],
    authorize({ success, fail }) { (granted ? success : fail)(); },
    getRecorderManager() {
      return {
        onStart: fn => { handlers.start = fn; }, onStop: fn => { handlers.stop = fn; }, onError: fn => { handlers.error = fn; },
        start(options) { client.started.push(options); handlers.start(); },
        stop() { client.stops += 1; },
      };
    },
    getFileSystemManager() {
      return { readFile({ filePath, encoding, success, fail }) {
        assert.equal(encoding, 'base64');
        if (readFails) fail(new Error('read')); else success({ data: 'QUJD' + filePath.length });
      } };
    },
    request(options) {
      client.requests.push(options);
      const response = typeof reply === 'function' ? reply(options) : reply;
      if (response.fail) options.fail({ errMsg: response.fail });
      else options.success(response);
    },
    finish(result) { return handlers.stop(result); },
    error() { handlers.error({ errMsg: 'fail' }); },
  };
  return client;
}

function voiceWith(client) {
  const log = { states: [], texts: [], errors: [] };
  const voice = createVoiceInput({
    client, settings,
    onState: state => log.states.push(state), onText: text => log.texts.push(text), onError: error => log.errors.push(error),
  });
  return { voice, log };
}

const ok = (data) => ({ statusCode: 200, data });

test('录音参数满足识别要求，识别成功后交出文字并带回同一操作标识', async () => {
  const client = fakeClient({ reply: options => ok({ transcribe_operation_id: options.data.transcribe_operation_id,
    state: 'transcribed', text: ' 明天上午九点四十从嘉定校区去四平路校区。 ' }) });
  const { voice, log } = voiceWith(client);
  await voice.start();
  assert.deepEqual(client.started, [recordOptions]);
  assert.deepEqual(recordOptions, { duration: 60000, sampleRate: 16000, numberOfChannels: 1, encodeBitRate: 48000, format: 'mp3' });
  assert.equal(voice.state(), 'recording');
  voice.stop();
  assert.equal(client.stops, 1);
  await client.finish({ tempFilePath: 'wxfile://voice.mp3', duration: 2400.6 });
  await tick();
  const [request] = client.requests;
  assert.equal(request.url, 'http://127.0.0.1:3000/api/v1/ai/transcribe');
  assert.equal(request.method, 'POST');
  assert.equal(request.timeout, 20000);
  assert.deepEqual({ ...request.data, transcribe_operation_id: undefined },
    { audio_base64: 'QUJD18', format: 'mp3', duration_ms: 2401, transcribe_operation_id: undefined });
  assert.match(request.data.transcribe_operation_id, /^voice-[a-z0-9-]+-1$/);
  assert.deepEqual(log.texts, ['明天上午九点四十从嘉定校区去四平路校区。']);
  assert.deepEqual(log.states, ['starting', 'recording', 'transcribing', 'idle']);
  assert.deepEqual(log.errors, []);
});

test('拒绝麦克风权限、录音过短、读取失败、没听清和服务失败时提示改用文字，不发出查询文字', async () => {
  const denied = fakeClient({ granted: false });
  const a = voiceWith(denied);
  await a.voice.start();
  assert.deepEqual([denied.started.length, a.log.errors, a.voice.state()], [0, [messages.denied], 'idle']);

  const short = fakeClient();
  const b = voiceWith(short);
  await b.voice.start();
  await short.finish({ tempFilePath: 'wxfile://a.mp3', duration: 300 });
  assert.deepEqual([short.requests.length, b.log.errors], [0, [messages.short]]);

  const unreadable = fakeClient({ readFails: true });
  const c = voiceWith(unreadable);
  await c.voice.start();
  await unreadable.finish({ tempFilePath: 'wxfile://a.mp3', duration: 2000 });
  assert.deepEqual(c.log.errors, [messages.read]);

  const silent = fakeClient({ reply: options => ok({ transcribe_operation_id: options.data.transcribe_operation_id, state: 'no_speech', text: '' }) });
  const d = voiceWith(silent);
  await d.voice.start();
  await silent.finish({ tempFilePath: 'wxfile://a.mp3', duration: 2000 });
  await tick();
  assert.deepEqual([d.log.texts, d.log.errors], [[], [messages.noSpeech]]);

  const unavailable = fakeClient({ reply: { statusCode: 503, data: { error_code: 'ASR_NOT_CONFIGURED', message: '语音识别尚未配置，请直接输入文字。' } } });
  const e = voiceWith(unavailable);
  await e.voice.start();
  await unavailable.finish({ tempFilePath: 'wxfile://a.mp3', duration: 2000 });
  await tick();
  assert.deepEqual([e.log.texts, e.log.errors, e.voice.state()], [[], [messages.unavailable], 'idle']);

  const broken = fakeClient();
  const f = voiceWith(broken);
  await f.voice.start();
  broken.error();
  assert.deepEqual([f.log.errors, f.voice.state()], [[messages.recorder], 'idle']);
});

test('取消录音丢弃音频；识别中取消时忽略迟到结果；停止回调到达前不开始新录音', async () => {
  const client = fakeClient({ reply: options => ok({ transcribe_operation_id: options.data.transcribe_operation_id, state: 'transcribed', text: '去虹桥' }) });
  const { voice, log } = voiceWith(client);
  await voice.start();
  voice.cancel();
  assert.equal(voice.state(), 'idle');
  await voice.start();
  assert.equal(client.started.length, 1, '上一段录音尚未停止');
  await client.finish({ tempFilePath: 'wxfile://discard.mp3', duration: 3000 });
  assert.equal(client.requests.length, 0);

  let respond;
  const slow = fakeClient({ reply: () => ({ pending: true }) });
  slow.request = options => { slow.requests.push(options); respond = () => options.success(ok({
    transcribe_operation_id: options.data.transcribe_operation_id, state: 'transcribed', text: '旧结果' })); };
  const later = voiceWith(slow);
  await later.voice.start();
  // 识别请求挂起，不等待停止回调完成。
  slow.finish({ tempFilePath: 'wxfile://slow.mp3', duration: 2000 });
  await tick();
  await tick();
  assert.equal(later.voice.state(), 'transcribing');
  later.voice.cancel();
  respond();
  await tick();
  assert.deepEqual([later.log.texts, later.log.errors, later.voice.state()], [[], [], 'idle']);
  assert.deepEqual(log.texts, []);
});

test('结果的操作标识不一致时不采用', async () => {
  const client = fakeClient({ reply: ok({ transcribe_operation_id: 'other', state: 'transcribed', text: '去四平' }) });
  const { voice, log } = voiceWith(client);
  await voice.start();
  await client.finish({ tempFilePath: 'wxfile://a.mp3', duration: 2000 });
  await tick();
  assert.deepEqual([log.texts, log.errors], [[], ['识别结果与本次录音不一致，请重试。']]);
});

test('查询页：点麦克风录音，再点结束，识别文字填入输入框并按一句话查询发出', async (t) => {
  const { queryState } = require('../state/query');
  const { initialForm } = require('../domain/conditions');
  queryState.edit(initialForm);
  let definition;
  global.Page = (page) => { definition = page; };
  const client = fakeClient({ reply: (options) => {
    if (options.url.endsWith('/api/v1/ai/transcribe')) {
      return ok({ transcribe_operation_id: options.data.transcribe_operation_id, state: 'transcribed', text: '现在从嘉定校区去四平路校区' });
    }
    return { statusCode: 503, data: { error_code: 'MODEL_UNAVAILABLE' } };
  } });
  global.wx = client;
  t.after(() => {
    delete global.Page;
    delete global.wx;
    queryState.edit(initialForm);
  });
  const path = '../pages/query/index';
  delete require.cache[require.resolve(path)];
  require(path);
  const page = { ...definition, data: structuredClone(definition.data), setData(patch) { Object.assign(this.data, patch); } };
  page.onLoad();
  assert.equal(page.data.voiceAvailable, true);
  page.toggleVoice();
  await tick();
  assert.equal(page.data.voiceState, 'recording');
  page.toggleVoice();
  assert.equal(client.stops, 1);
  await client.finish({ tempFilePath: 'wxfile://page.mp3', duration: 2600 });
  await tick();
  await tick();
  assert.equal(page.data.naturalText, '现在从嘉定校区去四平路校区');
  const parse = client.requests.find(item => item.url.endsWith('/api/v1/ai/parse'));
  assert.equal(parse?.data.text, '现在从嘉定校区去四平路校区');
  assert.equal(page.data.voiceState, 'idle');

  page.toggleVoice();
  await tick();
  page.onHide();
  assert.equal(page.data.voiceState, 'idle');
  assert.equal(client.stops, 2);
});

test('同一麦克风先说行程再补时间，第二轮带回原起终点并且只跳转一次', async t => {
  const { queryState } = require('../state/query');
  const { resolveParse } = await import('../../server/parse.js');
  const phrases = ['明天从嘉定校区去四平路校区。', '上午九点四十出发。'];
  const parsed = [];
  const navigations = [];
  let definition;
  global.Page = page => { definition = page; };
  global.wx = fakeClient({ reply: ({ url, data }) => {
    if (url.endsWith('/transcribe')) return ok({
      transcribe_operation_id: data.transcribe_operation_id, state: 'transcribed', text: phrases[parsed.length],
    });
    parsed.push(data);
    const { query_id, request_revision, parse_operation_id } = data;
    const changes = parsed.length === 1 ? { origin: '嘉定校区', destination: '四平路校区', departure_date: '2026-12-19' }
      : { departure_time: '09:40' };
    return ok({ query_id, request_revision, parse_operation_id, ...resolveParse(data, {
      intent: 'route_query', changes, clear_fields: [], ambiguities: [], unsupported_conditions: [],
    }, '2026-12-18T15:50:00+08:00') });
  } });
  wx.navigateTo = ({ url }) => navigations.push(url);
  queryState.reset();
  t.after(() => { queryState.reset(); delete global.Page; delete global.wx; });
  const path = '../pages/query/index';
  delete require.cache[require.resolve(path)];
  require(path);
  const page = { ...definition, data: structuredClone(definition.data), setData(patch) { Object.assign(this.data, patch); } };
  page.onLoad();
  for (let i = 0; i < 2; i++) {
    page.toggleVoice();
    await tick();
    assert.equal(page.data.voiceState, 'recording');
    page.toggleVoice();
    await wx.finish({ tempFilePath: 'wxfile://test.mp3', duration: 2400 });
    await tick();
    if (!i) assert.equal(page.data.replyTime, true);
  }
  assert.equal(page.data.naturalText, phrases[0]);
  assert.equal(parsed[1].text, phrases[1]);
  assert.equal(parsed[1].pending_question.field, 'departure_time');
  assert.equal(parsed[1].known_conditions.destination.place_id, 'CAMPUS-SP');
  assert.equal(queryState.read().request.conditions.departure_at, '2026-12-19T09:40:00+08:00');
  assert.deepEqual(navigations, ['/pages/results/index']);
});
