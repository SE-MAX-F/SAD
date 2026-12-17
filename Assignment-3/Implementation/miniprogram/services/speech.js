const config = require('../config/runtime');
const { requestJson } = require('./http');

// 16 kHz 单声道 MP3 满足极速版识别，60 秒录音约 360 KB。
const recordOptions = { duration: 60000, sampleRate: 16000, numberOfChannels: 1, encodeBitRate: 48000, format: 'mp3' };
const minDurationMs = 500;
const transcribeTimeoutMs = 20000;

const messages = {
  denied: '未获得麦克风权限。可在右上角「设置」中允许，或直接输入文字。',
  short: '说话时间太短，请点麦克风后说完整的出行需求。',
  noSpeech: '没有听清，请靠近手机再说一次，或直接输入文字。',
  recorder: '录音没有完成，请重试或直接输入文字。',
  read: '无法读取录音，请重试或直接输入文字。',
  unavailable: '语音识别暂时不可用，请直接输入文字。',
};

function authorize(client) {
  return new Promise((resolve) => {
    client.authorize({ scope: 'scope.record', success: () => resolve(true), fail: () => resolve(false) });
  });
}

function readBase64(client, filePath) {
  return new Promise((resolve, reject) => {
    client.getFileSystemManager().readFile({ filePath, encoding: 'base64', success: ({ data }) => resolve(data), fail: reject });
  });
}

// 录音和识别的状态都在这里管理。页面只展示状态，拿到文字后交给一句话查询。
function createVoiceInput({ client, settings = config, onState, onText, onError }) {
  const recorder = client.getRecorderManager();
  const session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  let sequence = 0;
  let active = null;
  let state = 'idle';
  // 录音机是全局单例。上一段录音停止回调到达前不开始新录音，避免把旧录音算进新操作。
  let recorderBusy = false;

  const setState = (next) => {
    state = next;
    onState(next);
  };
  const fail = (operation, message) => {
    if (active !== operation) return;
    active = null;
    setState('idle');
    onError(message);
  };

  recorder.onStart(() => {
    if (active && state === 'starting') setState('recording');
  });
  recorder.onError(() => {
    recorderBusy = false;
    fail(active, messages.recorder);
  });
  recorder.onStop(async ({ tempFilePath, duration }) => {
    recorderBusy = false;
    const operation = active;
    if (!operation || operation.discard) {
      if (operation === active) active = null;
      if (state !== 'idle') setState('idle');
      return;
    }
    if (!tempFilePath || !(duration >= minDurationMs)) return fail(operation, messages.short);
    setState('transcribing');
    let audio;
    try {
      audio = await readBase64(client, tempFilePath);
    } catch {
      return fail(operation, messages.read);
    }
    if (active !== operation) return;
    let result;
    try {
      result = await requestJson(client, { ...settings, REQUEST_TIMEOUT_MS: transcribeTimeoutMs }, '/api/v1/ai/transcribe', 'POST', {
        audio_base64: audio, format: recordOptions.format,
        duration_ms: Math.min(recordOptions.duration, Math.round(duration)), transcribe_operation_id: operation.id,
      });
    } catch (error) {
      return fail(operation, error.status >= 500 ? messages.unavailable : error.message);
    }
    if (active !== operation) return;
    if (result.transcribe_operation_id !== operation.id) return fail(operation, '识别结果与本次录音不一致，请重试。');
    const text = typeof result.text === 'string' ? result.text.trim() : '';
    if (result.state !== 'transcribed' || !text) return fail(operation, messages.noSpeech);
    active = null;
    setState('idle');
    onText(text);
  });

  async function start() {
    if (state !== 'idle' || recorderBusy) return;
    const operation = { id: 'voice-' + session + '-' + (++sequence), discard: false };
    active = operation;
    setState('starting');
    if (!(await authorize(client))) return fail(operation, messages.denied);
    if (active !== operation) return;
    recorderBusy = true;
    recorder.start(recordOptions);
  }

  function stop() {
    if (state === 'recording') recorder.stop();
  }

  // 离开页面或改用文字时丢弃本次录音和迟到的识别结果。
  function cancel() {
    if (recorderBusy && active) {
      active.discard = true;
      recorder.stop();
    } else {
      active = null;
    }
    if (state !== 'idle') setState('idle');
  }

  return { start, stop, cancel, state: () => state };
}

module.exports = { createVoiceInput, recordOptions, messages };
