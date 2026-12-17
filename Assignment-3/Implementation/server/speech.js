import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ASR_BASE = 'https://openspeech.bytedance.com/api/v3/auc/bigmodel';
// 默认用「豆包录音文件识别模型 2.0」标准版；开通极速版后可设 VOLC_ASR_RESOURCE_ID=volc.bigasr.auc_turbo。
export const DEFAULT_RESOURCE_ID = 'volc.seedasr.auc';
const envFile = fileURLToPath(new URL('../../../.env.ai.local', import.meta.url));
const formats = new Set(['mp3', 'wav', 'ogg']);
const maxAudioBytes = 1_500_000;
const maxDurationMs = 60_000;
const minDurationMs = 300;
const maxTextLength = 500;
const timeoutMs = 15_000;
const firstPollMs = 400;
const pollIntervalMs = 600;
const operationTtlMs = 10 * 60_000;
// 帮助模型识别演示线路的地名，减少同音字。
const hotwords = ['嘉定校区', '四平路校区', '同济大学', '上海虹桥火车站', '虹桥火车站', '昌吉东路', '北安跨线', '教师班车', '定班车'];

function readEnvFile(path) {
  try {
    const values = {};
    for (const line of readFileSync(path, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
      const index = line.indexOf('=');
      if (index < 1 || line.trimStart().startsWith('#')) continue;
      values[line.slice(0, index).trim()] = line.slice(index + 1).trim().replace(/^["']|["']$/g, '');
    }
    return values;
  } catch {
    return {};
  }
}

// 环境变量优先，其次读取仓库根目录被忽略的 .env.ai.local。新版控制台用 API Key，旧版用 App Key 与 Access Key。
export function speechCredentials(env = process.env, path = envFile) {
  const file = readEnvFile(path);
  const pick = name => env[name] || file[name] || '';
  const resource = { 'X-Api-Resource-Id': pick('VOLC_ASR_RESOURCE_ID') || DEFAULT_RESOURCE_ID };
  const apiKey = pick('VOLC_ASR_API_KEY');
  if (apiKey) return { 'X-Api-Key': apiKey, ...resource };
  const appKey = pick('VOLC_ASR_APP_KEY');
  const accessKey = pick('VOLC_ASR_ACCESS_KEY');
  return appKey && accessKey ? { 'X-Api-App-Key': appKey, 'X-Api-Access-Key': accessKey, ...resource } : null;
}

const failure = (status, error_code, message, extra = {}) => ({ status, body: { error_code, message, ...extra } });

export function validateTranscribeInput(body) {
  const { audio_base64: audio, format, duration_ms: duration, transcribe_operation_id: operationId } = body ?? {};
  if (typeof operationId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(operationId)) {
    return failure(400, 'INVALID_TRANSCRIBE_INPUT', '缺少有效的语音操作标识。');
  }
  if (!formats.has(format)) return failure(400, 'INVALID_TRANSCRIBE_INPUT', '仅支持 MP3、WAV 或 OGG 录音。');
  if (!Number.isInteger(duration) || duration < minDurationMs || duration > maxDurationMs) {
    return failure(400, 'INVALID_TRANSCRIBE_INPUT', '录音时长须在 0.3 至 60 秒之间。');
  }
  if (typeof audio !== 'string' || !audio || audio.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) {
    return failure(400, 'INVALID_TRANSCRIBE_INPUT', '录音数据格式有误，请重新录制。');
  }
  const bytes = audio.length / 4 * 3 - (audio.endsWith('==') ? 2 : audio.endsWith('=') ? 1 : 0);
  if (bytes > maxAudioBytes) return failure(413, 'AUDIO_TOO_LARGE', '录音文件过大，请缩短后重试。');
  return null;
}

// 只记录状态码、耗时和服务日志号，不输出音频、识别文字或凭据。
function logReceipt(receipt) {
  if (process.env.JIGO_MODEL_METRICS === '1') console.info(JSON.stringify({ task: 'transcribe', ...receipt }));
}

const timedOut = error => error?.name === 'TimeoutError' || error?.name === 'AbortError';
const queryPendingCodes = new Set(['20000001', '20000002']);

function mapStatus(code, httpStatus, payload) {
  if (code === '20000000') {
    const text = typeof payload?.result?.text === 'string' ? payload.result.text.trim().slice(0, maxTextLength) : '';
    return { status: 200, body: { state: text ? 'transcribed' : 'no_speech', text,
      audio_duration_ms: Number.isFinite(payload?.audio_info?.duration) ? payload.audio_info.duration : null } };
  }
  if (code === '20000003' || code === '45000002') {
    return { status: 200, body: { state: 'no_speech', text: '', audio_duration_ms: null } };
  }
  if (code === '45000001' || code === '45000151') {
    return failure(400, 'INVALID_AUDIO', '录音格式无法识别，请重新录制。');
  }
  if (code === '55000031') return failure(503, 'ASR_BUSY', '语音识别服务繁忙，请稍后重试或直接输入文字。');
  if (httpStatus === 401 || httpStatus === 403 || code.startsWith('450000')) {
    return failure(503, 'ASR_NOT_AUTHORIZED', '语音识别暂时不可用，请直接输入文字。');
  }
  return failure(503, 'ASR_UNAVAILABLE', '语音识别暂时不可用，请重试或直接输入文字。');
}

// 资源以 _turbo 结尾时走极速版一次返回，否则走录音文件识别标准版：提交后按同一请求标识查询结果。
export async function recognizeSpeech({ audio, format }, {
  credentials, fetchImpl = fetch, requestId = randomUUID(), sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  now = Date.now,
} = {}) {
  const started = now();
  const resource = credentials['X-Api-Resource-Id'];
  const flash = resource.endsWith('_turbo');
  const deadline = AbortSignal.timeout(timeoutMs);
  const call = async (path, body) => {
    const response = await fetchImpl(ASR_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...credentials, 'X-Api-Request-Id': requestId, 'X-Api-Sequence': '-1' },
      body: JSON.stringify(body),
      signal: deadline,
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    return { httpStatus: response.status, code: response.headers.get('x-api-status-code') ?? '',
      logid: response.headers.get('x-tt-logid') ?? '', payload };
  };
  let reply;
  try {
    reply = await call(flash ? '/recognize/flash' : '/submit', {
      user: { uid: 'jishichufa-miniprogram' },
      audio: { data: audio, format },
      request: {
        model_name: 'bigmodel', enable_itn: true, enable_punc: true,
        corpus: { context: JSON.stringify({ hotwords: hotwords.map(word => ({ word })) }) },
      },
    });
    if (!flash && reply.code === '20000000') {
      let polls = 0;
      do {
        await sleep(polls ? pollIntervalMs : firstPollMs);
        if (deadline.aborted) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
        reply = await call('/query', {});
        polls += 1;
      } while (queryPendingCodes.has(reply.code));
    }
  } catch (error) {
    logReceipt({ resource, outcome: timedOut(error) ? 'timeout' : 'network_error', elapsed_ms: now() - started });
    return timedOut(error) ? failure(504, 'ASR_TIMEOUT', '语音识别等待时间过长，请重试或直接输入文字。')
      : failure(503, 'ASR_UNAVAILABLE', '语音识别暂时不可用，请重试或直接输入文字。');
  }
  logReceipt({ resource, http_status: reply.httpStatus, status_code: reply.code, elapsed_ms: now() - started,
    audio_duration_ms: reply.payload?.audio_info?.duration ?? null, logid: reply.logid });
  return mapStatus(reply.code, reply.httpStatus, reply.payload);
}

export function createTranscribeHandler({ credentials = speechCredentials, recognize = recognizeSpeech, now = Date.now } = {}) {
  const operations = new Map();
  return async function handleTranscribe(request, response) {
    const invalid = validateTranscribeInput(request.body);
    if (invalid) return response.status(invalid.status).json(invalid.body);
    const { audio_base64: audio, format, transcribe_operation_id: operationId } = request.body;
    for (const [id, entry] of operations) {
      if (now() - entry.at > operationTtlMs) operations.delete(id);
    }
    const reply = result => response.status(result.status).json({ transcribe_operation_id: operationId, ...result.body });
    // 同一操作重复提交时沿用首次识别，不再次调用计费接口；失败后允许用同一标识重试。
    const previous = operations.get(operationId);
    if (previous) return reply(await previous.result);
    const keys = credentials();
    if (!keys) return reply(failure(503, 'ASR_NOT_CONFIGURED', '语音识别尚未配置，请直接输入文字。'));
    const result = recognize({ audio, format }, { credentials: keys });
    operations.set(operationId, { at: now(), result });
    const settled = await result;
    if (settled.status !== 200 && operations.get(operationId)?.result === result) operations.delete(operationId);
    return reply(settled);
  };
}

export const handleTranscribe = createTranscribeHandler();
