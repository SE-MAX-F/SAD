const { prepareConditions } = require('../../domain/conditions');
const { proposedForm, compareTrips } = require('../../domain/trip-change');
const { samePlan } = require('../../domain/replan');
const { parseNatural } = require('../../services/inputs');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');

function correlation(base, operation) {
  return {
    query_id: 'Q-' + operation,
    request_revision: Math.max(queryState.readRevision(), base.request.request_revision) + 1,
    parse_operation_id: 'parse-' + operation,
  };
}

// 模型只解析修改意图。查询、可行性和比较全部取自查询程序的结果。
async function evaluateChange(base, next, operation, current) {
  const payload = prepareConditions(next);
  if (payload.error) return payload;
  const { query_id, request_revision } = correlation(base, operation);
  const request = { query_id, request_revision, ...payload };
  const response = await queryService().query(request);
  if (!current()) return null;
  const { error, candidate } = queryState.checkChange(base, next, request, response);
  if (error) return { error };
  return { request, response, candidate };
}

function apply(page, base, next, evaluated) {
  if (!queryState.applyChange(base, next, evaluated.request, evaluated.response)) return false;
  page.changingTrip = null;
  page.answerOperation = null;
  page.tripTrial = null;
  wx.navigateBack({ delta: 1, fail: () => wx.reLaunch({ url: '/pages/results/index' }) });
  return true;
}

const changes = {
  async askChange({ base, intent, operation, current, id, question, update }) {
    this.changingTrip = id;
    const finish = reply => {
      if (!current()) return;
      this.changingTrip = null;
      this.setData({ asking: false, turns: update({ id, question, ...reply }),
        chatAnchor: 'reply-' + id, prompts: [], trialId: this.tripTrial?.id || '' });
    };
    if (intent.error) return finish({ text: intent.error, edit: true });
    try {
      const form = queryState.readForm();
      const parsed = await parseNatural({ text: intent.text, form, correlation: correlation(base, operation) });
      if (!current()) return;
      if (parsed.courseConflict) {
        return finish({ text: '这个改动与课表冲突，原行程已保留。请先核对课表限制，再决定是否解除。', edit: true, course: true });
      }
      const { next, error } = proposedForm(form, parsed, intent);
      if (error) return finish({ text: error, edit: true });
      const result = await evaluateChange(base, next, operation, current);
      if (!result) return;
      if (result.error) return finish({ text: result.error + ' 原攻略已保留。', edit: true });
      if (!intent.trial) {
        if (apply(this, base, next, result)) return;
        return finish({ text: '条件已变化，请重新查询。', edit: true });
      }
      this.tripTrial = { id, base, next, candidate: result.candidate };
      finish(compareTrips(base, result.response, result.candidate, next));
    } catch (error) {
      if (error.body?.error_code === 'PERSONAL_INFORMATION') return finish({ text: '请去掉个人信息后再提问。' });
      finish({ error: error.message || '暂时无法修改行程，原攻略已保留。' });
    }
  },

  async decideTrial(event) {
    const { id, action } = event.currentTarget.dataset;
    const trial = this.tripTrial;
    if (!trial || trial.id !== id || this.data.asking || this.data.trialId !== id) return;
    const { base, next } = trial;
    const update = label => this.data.turns.map(item => item.id === id ? { ...item, decision: label } : item);
    if (action !== 'apply' || queryState.read() !== base) {
      this.tripTrial = null;
      this.setData({ trialId: '', turns: update('已保留原方案。'), answerError: '' });
      return;
    }
    const operation = 'confirm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    this.answerOperation = operation;
    this.changingTrip = id;
    const current = () => this.answerOperation === operation && this.tripTrial === trial && queryState.read() === base;
    this.setData({ asking: true, answerError: '' });
    try {
      // 重新向服务端查询，按此刻的时间、班次和课表约束判断。失败时仍保留原攻略。
      const result = await evaluateChange(base, next, operation, current);
      if (!result) return;
      if (!result.error && !samePlan({ selection: trial }, { selection: result })) {
        const revised = compareTrips(base, result.response, result.candidate, next);
        trial.candidate = result.candidate;
        this.setData({
          turns: this.data.turns.map(turn => turn.id === id
            ? { ...turn, ...revised, text: '方案有变化，请重新确认。' + revised.text } : turn),
          chatAnchor: 'reply-' + id,
        });
        return;
      }
      if (!result.error && apply(this, base, next, result)) return;
      this.tripTrial = null;
      this.setData({ trialId: '', turns: update((result.error || '未能采用这项修改。') + ' 已保留原方案。') });
    } catch {
      if (current()) this.setData({ answerError: '重新查询失败，原攻略已保留。请重试。' });
    } finally {
      if (this.answerOperation === operation) {
        this.changingTrip = null;
        this.setData({ asking: false });
      }
    }
  },

  cancelTripChange() {
    if (!this.changingTrip) return;
    const id = this.changingTrip;
    this.changingTrip = null;
    this.answerOperation = null;
    this.setData({ asking: false, turns: this.data.turns.map(item => item.id === id && item.pending ?
      { ...item, pending: false, error: '已停止本次修改，原攻略已保留。' } : item) });
  },
};

module.exports = changes;
