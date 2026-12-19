const { registerFeedback, saveFeedback, checkFeedback } = require('../../services/results');
const { queryState } = require('../../state/query');
const { guideView } = require('../../domain/presentation');

const types = Object.entries({
  schedule: '班次', fare: '费用', reservation: '预约', boarding_point: '乘车点', other: '其他',
}).map(([key, label]) => ({ key, label }));
const drafts = new Map();
const photoLimit = 2 * 1024 * 1024;

function readPhoto(filePath) {
  return new Promise((resolve, reject) => wx.getFileSystemManager().readFile({
    filePath, encoding: 'base64',
    success({ data }) {
      if (!data || data.length > Math.ceil(photoLimit / 3) * 4) return reject(new Error('请选用不超过 2 MB 的图片。'));
      resolve(data);
    },
    fail: () => reject(new Error('图片读取失败，请移除后重新选择。')),
  }));
}

Page({
  data: { types, typeIndex: 0, description: '', plan: '', version: '', busy: false, state: 'edit', message: '', canResend: false,
    photos: [], choosing: false, unavailable: '' },

  onLoad(options = {}) {
    const context = queryState.read();
    const candidate = context?.selection?.candidate;
    if (!candidate) return this.setData({ unavailable: '请先在方案比较中打开一份攻略。' });
    if (!context.response.result_access?.token) return this.setData({ unavailable: '这次查询已失效，请重新查询后再反馈。' });
    const step = /^\d+$/.test(options.step ?? '') ? Number(options.step) : undefined;
    const guide = guideView(context);
    const ride = guide?.steps[step];
    if (!guide) return this.setData({ unavailable: '当前方案已变化，请重新打开攻略。' });
    if (options.step !== undefined && !ride?.ride) {
      return this.setData({ unavailable: '这个乘车段不在当前攻略中，请返回攻略重新选择。' });
    }
    const key = JSON.stringify([context.response.result_id, candidate.itinerary.itinerary_id, step]);
    const draft = drafts.get(key) ?? { state: 'edit', typeIndex: 0, description: '', photos: [], message: '', busy: false };
    drafts.set(key, draft);
    this.draft = draft;
    this.context = { result: context.response, candidate, step };
    this.setData({ plan: guide.name, version: candidate.version_id, departure: guide.departure,
      scope: ride ? '单段乘车' : '整个方案',
      segment: ride ? ride.start + ' ' + ride.title + ' · ' + ride.from + ' → ' + ride.to : guide.route });
    this.render(draft);
  },

  onShow() {
    if (this.draft) this.render(this.draft);
  },

  onUnload() {
    this.draft = null;
  },

  render(draft) {
    if (this.draft === draft) {
      const { state, message, busy, typeIndex, description } = draft;
      this.setData({ state, message, busy, typeIndex, description, photos: (draft.photos || []).slice(), choosing: !!draft.choosing,
        checking: Boolean(draft.checking), canResend: Boolean(draft.canResend) });
    }
  },

  addPhotos() {
    const draft = this.draft;
    if (!draft || draft.busy || draft.choosing || !['edit', 'failed'].includes(draft.state)) return;
    if (!draft.photos) draft.photos = [];
    if (draft.photos.length >= 3) return;
    draft.choosing = true;
    this.render(draft);
    const finish = message => {
      draft.choosing = false;
      if (message !== undefined) draft.message = message;
      this.render(draft);
    };
    if (!wx.chooseMedia) return finish('当前微信无法选图，可继续提交文字。');
    wx.chooseMedia({
      count: 3 - draft.photos.length, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'],
      success: ({ tempFiles }) => {
        let rejected = false;
        for (const { tempFilePath, size } of tempFiles) {
          if (!tempFilePath || size > photoLimit) { rejected = true; continue; }
          if (draft.photos.length < 3 && !draft.photos.includes(tempFilePath)) draft.photos.push(tempFilePath);
        }
        finish(rejected ? '已跳过过大的图片，请选择 2 MB 以内的图片。' : '');
      },
      fail: err => finish(/cancel/i.test(err.errMsg || '') ? undefined : '无法获取图片，请检查相机或相册权限，也可直接提交文字。'),
    });
  },

  removePhoto(event) {
    const draft = this.draft;
    if (!draft || draft.busy || draft.choosing || !['edit', 'failed'].includes(draft.state)) return;
    draft.photos?.splice(Number(event.currentTarget.dataset.index), 1);
    draft.message = '';
    this.render(draft);
  },

  previewPhoto(event) {
    const urls = this.draft?.photos;
    const current = urls?.[event.currentTarget.dataset.index];
    if (current) wx.previewImage({ urls, current });
  },

  selectType(event) {
    if (!this.draft || this.draft.busy || !['edit', 'failed'].includes(this.draft.state)) return;
    const index = Number(event.currentTarget?.dataset?.index ?? event.detail?.value);
    if (!Number.isInteger(index) || !types[index]) return;
    this.draft.typeIndex = index;
    this.render(this.draft);
  },

  describe(event) {
    if (!this.draft || this.draft.busy || !['edit', 'failed'].includes(this.draft.state)) return;
    this.draft.description = event.detail.value;
    if (this.draft.description.trim()) this.draft.message = '';
    this.render(this.draft);
  },

  applyReceipt(draft, receipt) {
    if (receipt?.submission_key !== draft.submission.submission_key) return;
    if (receipt.state === 'saved' && typeof receipt.feedback_id === 'string' && receipt.feedback_id) {
      draft.state = 'saved';
      draft.payload = null;
      draft.photos = [];
      draft.message = '反馈编号 ' + receipt.feedback_id;
    } else if (receipt.state === 'failed') {
      draft.state = 'failed';
      draft.payload = null;
      draft.message = receipt.message || '服务确认本次反馈未保存。';
    }
  },

  async saveDraft(draft) {
    draft.state = 'unknown';
    draft.canResend = false;
    draft.message = '暂时无法确认是否提交成功。请先核查，避免重复提交。';
    this.render(draft);
    try {
      const receipt = await saveFeedback(draft.submission, draft.payload);
      this.applyReceipt(draft, receipt);
    } catch (error) {
      this.applyReceipt(draft, error.body);
      if (error.body?.error_code === 'INVALID_SUBMISSION_ACCESS') {
        draft.message = '提交凭据无效，无法确认本次反馈。';
      }
    }
  },

  async submit() {
    const draft = this.draft;
    if (!draft || draft.busy || draft.choosing || !['edit', 'failed'].includes(draft.state)) return;
    const description = draft.description.trim();
    if (!description || !types[draft.typeIndex]) {
      draft.message = !description ? '请填写问题描述。' : '请选择问题类型。';
      this.render(draft);
      return;
    }
    const { result, candidate, step } = this.context;
    const payload = {
      plan_id: candidate.plan_id, viewed_version_id: candidate.version_id,
      issue_type: types[draft.typeIndex].key, description,
    };
    draft.busy = true;
    this.render(draft);
    try {
      if (draft.photos?.length) payload.images = await Promise.all(draft.photos.map(readPhoto));
      const submission = await registerFeedback(result, candidate.itinerary.itinerary_id, step,
        draft.state === 'failed' ? draft.submission : undefined);
      if (!submission.submission_key || !submission.submission_access?.token) throw new Error('未取得反馈提交凭据。');
      draft.submission = submission;
      draft.payload = payload;
      await this.saveDraft(draft);
    } catch (error) {
      draft.message = error.message;
    } finally {
      draft.busy = false;
      this.render(draft);
    }
  },

  async resend() {
    const draft = this.draft;
    if (!draft || draft.busy || draft.state !== 'unknown' || !draft.canResend) return;
    draft.busy = true;
    try {
      await this.saveDraft(draft);
    } finally {
      draft.busy = false;
      this.render(draft);
    }
  },

  async check() {
    const draft = this.draft;
    if (!draft || draft.busy || draft.state !== 'unknown') return;
    draft.busy = true;
    draft.checking = true;
    draft.canResend = false;
    this.render(draft);
    try {
      const receipt = await checkFeedback(draft.submission);
      this.applyReceipt(draft, receipt);
      if (draft.state === 'unknown') {
        draft.canResend = receipt.submission_key === draft.submission.submission_key && receipt.state === 'pending';
        draft.message = draft.canResend ? '本次反馈尚未保存，可重发本次反馈。' : '服务尚未确认保存，请继续核查本次提交。';
      }
    } catch (error) {
      draft.message = '本次核查未完成。' + error.message;
    } finally {
      draft.checking = false;
      draft.busy = false;
      this.render(draft);
    }
  },
});
