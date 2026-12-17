import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  ASR_BASE, DEFAULT_RESOURCE_ID, createTranscribeHandler, recognizeSpeech, speechCredentials, validateTranscribeInput,
} from './speech.js';

const audio = Buffer.from('ID3 synthetic audio bytes').toString('base64');
const flash = { 'X-Api-Key': 'k', 'X-Api-Resource-Id': 'volc.bigasr.auc_turbo' };
const body = (extra = {}) => ({ audio_base64: audio, format: 'mp3', duration_ms: 2400, transcribe_operation_id: 'voice-1', ...extra });

function reply(code, payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status, headers: { 'content-type': 'application/json', 'x-api-status-code': code, 'x-tt-logid': 'LOG-TEST' },
  });
}

function fakeResponse() {
  return {
    statusCode: 200, payload: null,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.payload = value; return this; },
  };
}

test('极速版一次请求发送录音、资源标识和热词，识别成功返回文字与时长', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return reply('20000000', { audio_info: { duration: 2400 }, result: { text: ' 明天上午九点四十从嘉定校区去四平路校区。 ' } });
  };
  const result = await recognizeSpeech({ audio, format: 'mp3' },
    { credentials: { 'X-Api-Key': 'test-key', 'X-Api-Resource-Id': 'volc.bigasr.auc_turbo' }, fetchImpl, requestId: 'REQ-1' });
  assert.deepEqual(result, { status: 200, body: { state: 'transcribed', text: '明天上午九点四十从嘉定校区去四平路校区。', audio_duration_ms: 2400 } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, ASR_BASE + '/recognize/flash');
  const { headers } = calls[0].init;
  assert.equal(headers['X-Api-Key'], 'test-key');
  assert.equal(headers['X-Api-Resource-Id'], 'volc.bigasr.auc_turbo');
  assert.equal(headers['X-Api-Request-Id'], 'REQ-1');
  assert.equal(headers['X-Api-Sequence'], '-1');
  const sent = JSON.parse(calls[0].init.body);
  assert.deepEqual(sent.audio, { data: audio, format: 'mp3' });
  assert.equal(sent.request.model_name, 'bigmodel');
  assert.ok(JSON.parse(sent.request.corpus.context).hotwords.some(item => item.word === '四平路校区'));
  assert.doesNotMatch(JSON.stringify(sent.user), /test-key/);
});

test('标准版先提交再按同一请求标识查询，处理中继续查询，提交失败不再查询', async () => {
  const calls = [];
  const sleeps = [];
  const replies = [
    reply('20000000', {}),
    reply('20000001', {}),
    reply('20000000', { audio_info: { duration: 2600 }, result: { text: '明天上午9:40从嘉定校区去四平路校区。' } }),
  ];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return replies.shift(); };
  const credentials = { 'X-Api-Key': 'k', 'X-Api-Resource-Id': 'volc.seedasr.auc' };
  const result = await recognizeSpeech({ audio, format: 'mp3' },
    { credentials, fetchImpl, requestId: 'REQ-2', sleep: async ms => { sleeps.push(ms); } });
  assert.deepEqual(result.body, { state: 'transcribed', text: '明天上午9:40从嘉定校区去四平路校区。', audio_duration_ms: 2600 });
  assert.deepEqual(calls.map(call => call.url.slice(ASR_BASE.length)), ['/submit', '/query', '/query']);
  assert.ok(calls.every(call => call.init.headers['X-Api-Request-Id'] === 'REQ-2'));
  assert.ok(calls.every(call => call.init.headers['X-Api-Resource-Id'] === 'volc.seedasr.auc'));
  assert.deepEqual(JSON.parse(calls[0].init.body).audio, { data: audio, format: 'mp3' });
  assert.deepEqual(JSON.parse(calls[1].init.body), {});
  assert.deepEqual(sleeps, [400, 600]);

  let submits = 0;
  const denied = await recognizeSpeech({ audio, format: 'mp3' }, { credentials, sleep: async () => {},
    fetchImpl: async () => { submits += 1; return reply('45000030', {}, 403); } });
  assert.deepEqual([denied.status, denied.body.error_code, submits], [503, 'ASR_NOT_AUTHORIZED', 1]);
});

test('静音、空音频和空文字返回 no_speech，格式错误、繁忙、鉴权失败和超时各有对应状态', async () => {
  const cases = [
    [reply('20000003', {}), 200, 'no_speech'],
    [reply('45000002', {}), 200, 'no_speech'],
    [reply('20000000', { result: { text: '' } }), 200, 'no_speech'],
    [reply('45000151', {}, 400), 400, 'INVALID_AUDIO'],
    [reply('55000031', {}, 503), 503, 'ASR_BUSY'],
    [reply('45000030', { header: {} }, 403), 503, 'ASR_NOT_AUTHORIZED'],
    [reply('55000001', {}, 500), 503, 'ASR_UNAVAILABLE'],
  ];
  for (const [response, status, outcome] of cases) {
    const result = await recognizeSpeech({ audio, format: 'mp3' },
      { credentials: flash, fetchImpl: async () => response });
    assert.equal(result.status, status);
    assert.equal(result.body.state ?? result.body.error_code, outcome);
  }
  const timeout = await recognizeSpeech({ audio, format: 'mp3' }, {
    credentials: flash,
    fetchImpl: async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); },
  });
  assert.deepEqual([timeout.status, timeout.body.error_code], [504, 'ASR_TIMEOUT']);
});

test('输入校验拒绝缺少操作标识、格式、时长越界和非 Base64 数据', () => {
  assert.equal(validateTranscribeInput(body()), null);
  for (const extra of [
    { transcribe_operation_id: '' }, { transcribe_operation_id: 'a b' }, { format: 'aac' },
    { duration_ms: 100 }, { duration_ms: 61_000 }, { duration_ms: 1.5 }, { audio_base64: 'not base64!' }, { audio_base64: '' },
  ]) {
    assert.equal(validateTranscribeInput(body(extra))?.status, 400, JSON.stringify(extra));
  }
  const large = 'A'.repeat(2_000_004);
  assert.equal(validateTranscribeInput(body({ audio_base64: large }))?.status, 413);
});

test('凭据优先读环境变量，其次读本地配置；新版只需 API Key，旧版需两项', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jigo-asr-'));
  try {
    const path = join(dir, '.env.ai.local');
    writeFileSync(path, '﻿# 注释\nVOLC_ASR_APP_KEY=app\nVOLC_ASR_ACCESS_KEY="access"\n');
    assert.deepEqual(speechCredentials({}, path),
      { 'X-Api-App-Key': 'app', 'X-Api-Access-Key': 'access', 'X-Api-Resource-Id': DEFAULT_RESOURCE_ID });
    assert.deepEqual(speechCredentials({ VOLC_ASR_API_KEY: 'env-key' }, path),
      { 'X-Api-Key': 'env-key', 'X-Api-Resource-Id': 'volc.seedasr.auc' });
    assert.equal(speechCredentials({ VOLC_ASR_API_KEY: 'k', VOLC_ASR_RESOURCE_ID: 'volc.bigasr.auc_turbo' }, path)['X-Api-Resource-Id'],
      'volc.bigasr.auc_turbo');
    writeFileSync(path, 'VOLC_ASR_APP_KEY=app\n');
    assert.equal(speechCredentials({}, path), null);
    assert.equal(speechCredentials({}, join(dir, 'missing')), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('接口回传操作标识；重复提交沿用首次结果，失败后可重试，未配置时不调用识别', async () => {
  let calls = 0;
  let outcome = { status: 503, body: { error_code: 'ASR_BUSY', message: '忙' } };
  const handler = createTranscribeHandler({
    credentials: () => ({ 'X-Api-Key': 'k' }),
    recognize: async () => { calls += 1; return outcome; },
  });
  const first = fakeResponse();
  await handler({ body: body() }, first);
  assert.deepEqual([first.statusCode, first.payload.error_code, first.payload.transcribe_operation_id], [503, 'ASR_BUSY', 'voice-1']);
  outcome = { status: 200, body: { state: 'transcribed', text: '去虹桥火车站', audio_duration_ms: 1800 } };
  const retry = fakeResponse();
  await handler({ body: body() }, retry);
  const repeat = fakeResponse();
  await handler({ body: body() }, repeat);
  assert.equal(calls, 2);
  assert.deepEqual(repeat.payload, { transcribe_operation_id: 'voice-1', state: 'transcribed', text: '去虹桥火车站', audio_duration_ms: 1800 });

  const invalid = fakeResponse();
  await handler({ body: body({ format: 'flac' }) }, invalid);
  assert.equal(invalid.statusCode, 400);

  const unconfigured = createTranscribeHandler({ credentials: () => null, recognize: async () => assert.fail('不应调用识别') });
  const missing = fakeResponse();
  await unconfigured({ body: body() }, missing);
  assert.deepEqual([missing.statusCode, missing.payload.error_code], [503, 'ASR_NOT_CONFIGURED']);
});
