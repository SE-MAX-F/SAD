const { queryState } = require('../../state/query');
const { guideAnswer } = require('../../services/results');
const { changeIntent } = require('../../domain/trip-change');
const changes = require('./change');

const missingLabels = {
  boarding_point: '上车地点', reservation_status: '是否需要预约',
  reservation_channel: '预约方式', reservation_deadline_rule: '预约截止时间',
};
// 只用于减少重复推荐，问题原文交给服务端处理。
const boarding = { label: '在哪上车？', mentioned: /上车|哪里坐|候车点/ };
const stops = { label: '中间站有哪些？', mentioned: /中间站|中途|途中|沿途|停靠|途经|半道|几站|招手/ };
const booking = { label: '要预约吗？', mentioned: /预约|预订/ };
const alighting = { label: '在哪下车？', mentioned: /下车|哪里下|哪站下/ };
const direction = { label: '往哪个方向？', mentioned: /方向|往哪/ };
const sensitive = /\b(?:sk-[a-z0-9_-]{20,}|bearer\s+[a-z0-9._-]{24,})\b/i;

function emptyThread() {
  return { turns: [], answer: null, questionText: '', canSend: false, mapStep: null };
}

function initialChat() {
  return {
    ...emptyThread(), stepIndex: null, segment: null, pickingSegment: false, prompts: [],
    asking: false, answerError: '', expandedTurn: '', chatAnchor: '', keyboardHeight: 0, trialId: '',
  };
}

// 使用时间轴已经核对过的线路和站名，保留接口的步骤下标用于问答和地图。
function segmentView(detail, trip, guide) {
  const index = detail.step_index;
  const ride = trip?.rows.find(row => row.ride && row.index === index);
  const step = guide.steps?.[index];
  const title = detail.line_name || step?.title || '乘车';
  const from = step?.from || detail.from_name || '站名未提供';
  const to = step?.to || detail.to_name || '站名未提供';
  return {
    step_index: index, line_name: title, from_name: from, to_name: to,
    label: ride?.metro ? '地铁' + ride.line : ride?.line || title,
    route: (ride?.board || from) + ' → ' + (ride?.exit || to),
    metro: !!ride?.metro, start: ride?.start || '', color: ride?.color || '#1554e8',
  };
}

function guideChat(detail, trip, guide) {
  const multi = detail.state === 'needs_selection';
  const options = (detail.segment_options || []).map(item => segmentView(item, trip, guide));
  const segment = multi ? null : segmentView(detail, trip, guide);
  return {
    liveGuide: { ...detail, segment_options: options },
    segment, prompts: suggestions(segment, [], options),
    pickingSegment: false, mapStep: segment?.step_index ?? options[0]?.step_index ?? null,
  };
}

function suggestions(segment, turns, options) {
  if (!segment && !turns.length) {
    const bus = options.find(item => item.label.includes('短驳'));
    return ['全程换乘几次，多少钱？', bus ? '短驳车途中停靠哪些地方？' : '全程需要多久？', '在哪一站下车？'];
  }
  if (turns[turns.length - 1]?.choices) return [];
  const choices = segment?.metro ? [direction, stops, alighting, boarding] : [boarding, stops, booking, alighting, direction];
  return choices.filter(item => !turns.some(turn => turn.text && item.mentioned.test(turn.question)))
    .slice(0, turns.length ? 2 : 3).map(item => item.label);
}

function lastAnchor(turns) {
  return turns.length ? 'reply-' + turns[turns.length - 1].id : '';
}

// 允许直接回答“第一段”或“短驳车”。仅识别本轮列出的选项，不把新问题当成选项。
function chosenRide(choices, text) {
  const label = text.replace(/\s|[。！!]/g, '');
  const ordinal = label.match(/^第?([一二三四五六七八九]|\d+)(?:个|段|趟)?$/);
  if (ordinal) {
    const n = Number(ordinal[1]) || '零一二三四五六七八九'.indexOf(ordinal[1]);
    return choices[n - 1];
  }
  if (label.length < 2) return;
  const matches = choices.filter(item => item.label.includes(label) || item.line_name === label);
  if (matches.length === 1) return matches[0];
}

const assistant = {
  ...changes,
  openAssistant() {
    this.setData({
      panel: 'ask', pickingSegment: false, expandedTurn: '', keyboardHeight: 0,
      chatAnchor: lastAnchor(this.data.turns), mapError: '', mapTarget: null,
    });
  },

  toggleSegmentPicker() {
    if (this.data.liveGuide?.state !== 'needs_selection') return;
    this.cancelTripChange();
    this.setData({ pickingSegment: !this.data.pickingSegment, expandedTurn: '', keyboardHeight: 0,
      chatAnchor: lastAnchor(this.data.turns) });
  },

  pickAskStep(event) {
    const options = this.data.liveGuide?.segment_options;
    if (!options?.length) return;
    const index = event.currentTarget.dataset.step === 'all' ? null : Number(event.currentTarget.dataset.step);
    const segment = index == null ? null : options.find(item => item.step_index === index);
    if (segment === undefined) return;
    const { stepIndex, answer, turns, questionText, canSend } = this.data;
    if (stepIndex === index) {
      this.setData({ pickingSegment: false });
      return;
    }
    // 仅在当前攻略页保留已完成的问答。切换乘车段后，迟到的回复不进入新对话。
    if (this.data.liveGuide.state === 'needs_selection') {
      const saved = turns.map(turn => turn.pending ? { id: turn.id, question: turn.question, error: '已切换乘车段，这个问题还没有回答。' } : turn);
      this.threads.set(stepIndex, { turns: saved, answer, questionText, canSend, mapStep: this.data.mapStep });
    }
    this.answerOperation = null;
    this.tripTrial = null;
    this.changingTrip = null;
    this.mapOperation = null;
    const thread = this.threads.get(index) || emptyThread();
    this.setData({ ...thread, stepIndex: index, segment, pickingSegment: false, trialId: '',
      prompts: suggestions(segment, thread.turns, options), asking: false, expandedTurn: '',
      mapStep: thread.mapStep ?? index ?? options[0].step_index,
      chatAnchor: lastAnchor(thread.turns), keyboardHeight: 0, answerError: '',
      openingMap: false, mapError: '', mapTarget: null });
  },

  toggleAnswerSources(event) {
    const id = event.currentTarget.dataset.id;
    if (!this.data.turns.some(turn => turn.id === id && turn.text)) return;
    const open = this.data.expandedTurn !== id;
    this.setData({ expandedTurn: open ? id : '', chatAnchor: (open ? 'sources-' : 'reply-') + id });
  },

  resizeChat(event) {
    const height = event.type === 'blur' ? 0 : Math.max(0, Number(event.detail.height) || 0);
    if (this.data.panel !== 'ask' || this.data.pickingSegment || height === this.data.keyboardHeight) return;
    this.setData({ keyboardHeight: height, chatAnchor: height ? lastAnchor(this.data.turns) : '' });
  },

  typeQuestion(event) {
    const value = event.detail.value;
    this.setData({ questionText: value, canSend: !!value.trim(), answerError: '' });
  },

  async ask(event) {
    const context = queryState.read();
    const { guide, liveGuide, turns, stepIndex, questionText, asking } = this.data;
    const result = context?.response;
    if (!guide || !liveGuide || !result?.result_access?.token || asking || this.data.detailExpired) return;
    const { question: shortcut } = event.currentTarget.dataset;
    let { retry, choice } = event.currentTarget.dataset;
    const last = turns[turns.length - 1];
    const input = (event.detail?.value || questionText).trim();
    if (!retry && !shortcut && last?.choices) {
      const selected = chosenRide(last.choices, input);
      if (selected) {
        retry = last.id;
        choice = selected.step_index;
        this.setData({ questionText: '', canSend: false });
      }
    }
    const failed = retry && turns.find(turn => turn.id === retry && !turn.expired &&
      (choice != null ? turn.choices?.some(item => item.step_index === Number(choice)) : turn.error));
    if (retry && !failed) return;
    const multi = liveGuide.state === 'needs_selection';
    const step = choice != null ? Number(choice) : failed ? failed.step : multi ? stepIndex : liveGuide.step_index;
    const before = failed ? turns.slice(0, turns.indexOf(failed)) : turns;
    const previousId = before.slice().reverse().find(turn => turn.operation)?.operation;
    const question = (failed?.question || shortcut || input).trim();
    if (!question) return this.setData({ answerError: '先输入想了解的问题。' });
    if (sensitive.test(question)) {
      this.setData({ questionText: '', canSend: false, answerError: '请删除问题中的访问凭据后重试。' });
      return;
    }
    const operation = 'guide-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    this.answerOperation = operation;
    const current = () => this.answerOperation === operation && queryState.read() === context;
    const id = failed ? failed.id : operation;
    const update = turn => failed ? turns.map(item => item.id === id ? turn : item) : [...turns, turn];
    const intent = changeIntent(question, result.conditions?.departure_at);
    this.tripTrial = null;
    this.setData({ asking: true, trialId: '', answerError: '', expandedTurn: '', chatAnchor: 'question-' + id,
      turns: update({ id, question, step, pending: true, changing: !!intent }), mapError: '',
      ...(!failed && !shortcut ? { questionText: '', canSend: false } : {}) });
    if (intent) return this.askChange({ base: context, intent, operation, current, id, question, update });
    try {
      const answer = await guideAnswer(result, guide.itineraryId, step, operation, question, previousId);
      if (!current()) return;
      if (answer.query_id !== result.query_id || answer.request_revision !== result.request_revision ||
          answer.result_id !== result.result_id || answer.guide_operation_id !== operation ||
          answer.itinerary_id !== guide.itineraryId) throw new Error('回答与当前行程不一致');
      if (multi && answer.state === 'needs_selection') {
        const choices = liveGuide.segment_options.filter(item =>
          answer.segment_options?.some(option => option.step_index === item.step_index));
        if (!choices.length) throw new Error('未取得可选乘车段');
        this.setData({ asking: false, prompts: [], chatAnchor: 'reply-' + id,
          turns: update({ id, question, choices }) });
        return;
      }
      const whole = answer.scope === 'itinerary' && answer.step_index === null;
      const ride = multi ? liveGuide.segment_options.find(item => item.step_index === answer.step_index) : this.data.segment;
      if ((!whole && (!ride || (Number.isInteger(step) && answer.step_index !== step))) ||
          answer.plan_id !== guide.planId || answer.version_id !== guide.version ||
          typeof answer.text !== 'string' || !answer.text.trim()) {
        throw new Error('未取得当前乘车段的有效回答。');
      }
      const reply = {
        id, question, text: answer.text, mode: answer.answer_mode, operation,
        routeLabel: !whole && multi && (!this.data.segment || stepIndex !== answer.step_index) ? ride.label : '',
        edit: answer.action === 'edit_query',
        missing: [...new Set((answer.missing_fields || []).map(field => missingLabels[field] || '乘车资料'))],
        sources: guide.sources.filter(item => answer.source_refs?.includes(item.evidence_id))
          .map(item => ({ evidence_id: item.evidence_id, title: item.title || item.publisher || '未注明名称' })),
      };
      const completed = update(reply);
      this.setData({ turns: completed, answer: reply, asking: false, chatAnchor: 'reply-' + id,
        prompts: suggestions(ride || this.data.segment, completed, liveGuide.segment_options) });
    } catch (error) {
      if (!current()) return;
      const expired = error.status === 410 || error.status === 403;
      if (error.body?.error_code === 'PERSONAL_INFORMATION') {
        this.setData({ asking: false, turns, answerError: '请去掉个人信息后再提问。', chatAnchor: lastAnchor(turns) });
        return;
      }
      const message = expired ? '这次查询已失效，请重新查询行程。' :
        error.status === 400 ? '请检查问题内容后再发送。' : '暂时没能获取回答，原攻略仍可查看。';
      this.setData({ asking: false, chatAnchor: 'reply-' + id, turns: update({ id, question, step, error: message, expired }),
        ...(expired ? { detailExpired: true, keyboardHeight: 0 } : {}) });
    }
  },
};

module.exports = { initialChat, guideChat, assistant };
