const config = require('../../config/runtime');
const {
  places, identities, preferenceLabels, normalForm, scheduledTime, nowConflict, nowPatch, clearDeparturePatch,
} = require('../../domain/conditions');
const { naturalInput, courseInput, parseNatural, apiNaturalSource } = require('../../services/inputs');
const { courseLabel } = require('../../domain/timetable');
const { createNaturalFlow } = require('../../state/natural');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');

const preferenceOptions = Object.entries(preferenceLabels).map(([key, label]) => ({ key, label }));
const courseFields = { date: '上课日期', start_time: '上课时间', end_time: '下课时间', campus_code: '校区' };
const courseCampuses = courseInput.campuses;
const preferenceSummary = (form) =>
  (form.preferences.length ? form.preferences.map((key) => preferenceLabels[key]).join(' → ') :
    form.preferenceNotes.map((key) => preferenceLabels[key]).join('、')) || '按耗时';

Page({
  data: {
    mode: config.MODE,
    placeOptions: [{ name: '请选择' }, ...places],
    identities,
    preferenceOptions,
    preferenceSummary: preferenceSummary(queryState.readForm()),
    naturalVersion: naturalInput.version,
    courseVersion: courseInput.version,
    courseCampuses,
    naturalExamples: [
      { key: 'complete', label: '完整需求' }, { key: 'partial', label: '缺出发时间' },
      { key: 'time', label: '修改出发时间' }, { key: 'destination', label: '修改目的地' },
      { key: 'now', label: '现在出发' }, { key: 'clear', label: '清空出发时间' },
      { key: 'future', label: '未来日期缺钟点' },
    ],
    naturalEnabled: false,
    naturalText: '',
    answer: '',
    question: '',
    parsing: false,
    naturalError: '',
    timeChoice: null,
    courses: [],
    courseOptions: [],
    previousIndex: 0,
    targetIndex: 0,
    coursePreview: null,
    courseMissing: [],
    courseError: '',
    form: queryState.readForm(),
    error: '',
    healthMessage: '',
    checkingHealth: false,
    opening: false,
  },

  onLoad() {
    if (config.MODE === 'API') this.natural = createNaturalFlow(queryState, parseNatural);
  },

  onShow() {
    this.syncForm({ opening: false });
  },

  onUnload() {
    this.natural?.cancel();
    this.healthOperation = null;
    this.intentOperation = null;
  },

  syncForm(data = {}) {
    const form = queryState.readForm();
    this.setData({ form, preferenceSummary: preferenceSummary(form), ...data });
  },

  edit(patch) {
    this.cancelNatural();
    queryState.edit(patch);
    this.clearPreview();
    this.syncForm({ error: '' });
  },

  changeOption(event) {
    this.edit({ [event.currentTarget.dataset.field]: Number(event.detail.value) });
  },

  changePlace(event) {
    this.edit({ [event.currentTarget.dataset.field]: Number(event.detail.value) - 1 });
  },

  changeIntent(event) {
    const intent = event.currentTarget.dataset.intent;
    const form = queryState.readForm();
    if (form.departureIntent === intent && (intent !== 'now' || form.departureOrigin === 'user')) return;
    if (intent === 'now') this.requestNow();
    else this.edit({ departureIntent: 'scheduled', departureOrigin: 'user' });
  },

  requestNow(inputSource) {
    const form = queryState.readForm();
    this.cancelNatural();
    const conflict = nowConflict(form);
    if (!conflict) {
      if (form.departureIntent !== 'now' || form.departureCleared || form.departureOrigin !== 'user') this.edit(nowPatch);
      if (inputSource) this.openResults(inputSource);
      return;
    }
    this.intentOperation = { inputSource, revision: queryState.readRevision() };
    this.setData({ timeChoice: {
      conflict, date: form.date, time: form.time, arrival: [form.arrivalDate, form.arrivalTime].filter(Boolean).join(' '),
      lowerBound: form.courseLowerBound ? form.courseLowerBound.slice(0, 16).replace('T', ' ') : '',
      editing: false, error: '',
    }, error: '' });
  },

  resolveTimeChoice(event) {
    const operation = this.intentOperation;
    if (!operation || operation.revision !== queryState.readRevision()) return;
    const action = event.currentTarget.dataset.action;
    const choice = this.data.timeChoice;
    if (action === 'edit') {
      this.setData({ timeChoice: { ...choice, editing: true } });
      return;
    }
    if (action === 'save') {
      const form = queryState.readForm();
      const departure = scheduledTime(choice.date, choice.time);
      const arrival = scheduledTime(form.arrivalDate, form.arrivalTime);
      const error = !departure ? '请选择有效的出发日期和时间。' :
        form.courseLowerBound && departure < form.courseLowerBound ? '不能早于课程给出的最早可离开时刻。' :
          arrival && departure > arrival ? '不能晚于最晚到达时间。' : '';
      if (error) {
        this.setData({ timeChoice: { ...choice, error } });
        return;
      }
      this.edit({
        date: choice.date, time: choice.time, departureIntent: 'scheduled', departureOrigin: 'user',
        departureCleared: false,
      });
    } else if (action === 'now' && choice.conflict === 'scheduled') {
      this.edit(nowPatch);
    } else if (action !== 'keep') {
      this.cancelNatural();
      return;
    }
    this.cancelNatural();
    if (operation.inputSource) this.openResults(operation.inputSource);
  },

  editTimeChoice(event) {
    if (!this.data.timeChoice?.editing) return;
    this.setData({ timeChoice: {
      ...this.data.timeChoice, [event.currentTarget.dataset.field]: event.detail.value, error: '',
    } });
  },

  changeTime(event) {
    const field = event.currentTarget.dataset.field;
    this.edit({
      [field]: event.detail.value,
      ...(['date', 'time'].includes(field) ? { departureOrigin: 'user' } : {}),
      ...(field === 'time' ? { departureCleared: false } : {}),
    });
  },

  changeDepartureMode(event) {
    const departureMode = event.currentTarget.dataset.mode;
    if (queryState.readForm().departureMode !== departureMode) this.edit({ departureMode });
  },

  clearArrival() {
    this.edit({ arrivalDate: '', arrivalTime: '' });
  },

  clearDeparture() {
    if (!queryState.readForm().courseLowerBound) this.edit(clearDeparturePatch);
  },

  togglePreference(event) {
    const key = event.currentTarget.dataset.key;
    const { preferences } = queryState.readForm();
    this.edit({
      preferences: preferences.includes(key) ? preferences.filter((item) => item !== key) : [...preferences, key],
      preferenceNotes: [],
    });
  },

  changeLuggage(event) {
    this.edit({ luggage: event.detail.value });
  },

  loadNormal() {
    this.edit(normalForm());
  },

  async checkHealth() {
    if (this.data.checkingHealth) return;
    const operation = {};
    this.healthOperation = operation;
    this.setData({ checkingHealth: true, healthMessage: '' });
    try {
      const data = await queryService().health();
      if (this.healthOperation === operation) {
        this.setData({ healthMessage: data.status === 'ok' ? '/health 响应正常' : '/health 返回异常状态' });
      }
    } catch (error) {
      if (this.healthOperation === operation) this.setData({ healthMessage: error.message });
    } finally {
      if (this.healthOperation === operation) this.setData({ checkingHealth: false });
    }
  },

  enableNatural() {
    this.cancelNatural();
    this.natural = createNaturalFlow(queryState, naturalInput.parseExample);
    this.setData({ naturalEnabled: true, naturalText: '' });
  },

  enableApiNatural() {
    this.cancelNatural();
    this.natural = createNaturalFlow(queryState, parseNatural);
    this.setData({ naturalEnabled: false, naturalText: '' });
  },

  cancelNatural() {
    this.intentOperation = null;
    this.natural?.cancel();
    this.setData({ parsing: false, question: '', answer: '', naturalError: '', timeChoice: null });
  },

  chooseExample(event) {
    this.cancelNatural();
    this.setData({ naturalText: naturalInput.examples[event.currentTarget.dataset.key] });
  },

  changeNaturalText(event) {
    this.cancelNatural();
    this.setData({ naturalText: event.detail.value });
  },

  changeAnswer(event) {
    this.natural?.reviseAnswer();
    this.setData({ answer: event.detail.value, parsing: false, naturalError: '' });
  },

  async sendNatural() {
    if (!this.natural || this.data.parsing || this.data.opening || this.data.timeChoice) return;
    const text = (this.data.question ? this.data.answer : this.data.naturalText).trim();
    if (!text) return;
    this.intentOperation = null;
    this.setData({ parsing: true, naturalError: '' });
    const source = this.data.naturalEnabled ? naturalInput.source : apiNaturalSource;
    const result = await this.natural.send(text);
    if (result.stale || result.duplicate) return;
    this.setData({ parsing: false });
    if (result.error) {
      this.setData({ naturalError: result.error });
      return;
    }
    if (result.courseConflict) {
      this.cancelNatural();
      this.setData({ naturalError: result.courseConflict + ' 可在表单保留原条件并查询。' });
      return;
    }
    if (result.chooseNow) {
      this.requestNow(naturalInput.source);
      return;
    }
    this.clearPreview();
    this.syncForm({ question: result.question?.text || '', answer: '', error: '' });
    if (result.ready) this.openResults(source, result.request);
  },

  loadCourses(event) {
    this.cancelNatural();
    const courses = courseInput.load(event.currentTarget.dataset.sample);
    this.setData({
      courses, courseOptions: [{ label: '请选择' }, ...courses.map((course) => ({ label: courseLabel(course) }))],
      previousIndex: 0, targetIndex: 0,
    });
    this.clearPreview();
  },

  clearPreview() {
    this.courseDraft = null;
    this.setData({ coursePreview: null, courseMissing: [], courseError: '' });
  },

  changeCourse(event) {
    this.setData({ [event.currentTarget.dataset.field]: Number(event.detail.value) });
    this.clearPreview();
  },

  buildCoursePreview() {
    this.clearPreview();
    const { targetIndex, previousIndex, courses } = this.data;
    const previousId = courses[previousIndex - 1]?.course_session_id;
    const targetId = courses[targetIndex - 1]?.course_session_id;
    const { draft, error, missing, queryError } = courseInput.generate(courses, previousId, targetId, queryState.readForm());
    if (!draft) {
      this.setData({
        courseError: error || '',
        courseMissing: (missing || []).map((item) => ({
          ...item, key: item.id + '-' + item.field, label: courseFields[item.field],
        })),
      });
      return;
    }
    this.courseDraft = { form: draft, revision: queryState.readRevision(), queryError };
    this.setData({ courseError: queryError || '', coursePreview: {
      route: (places[draft.originIndex]?.name || '待选起点') + ' → ' + places[draft.destinationIndex].name,
      departure: draft.departureIntent === 'now' ? '现在出发' : [draft.date, draft.time].filter(Boolean).join(' ') || '待补出发时间',
      departureLabel: draft.departureMode === 'earliest' ? '最早可离开' : '出发',
      arrival: draft.arrivalDate + ' ' + draft.arrivalTime,
      preference: preferenceSummary(draft),
      identity: identities[draft.identityIndex].label,
      luggage: draft.luggage,
      previous: previousIndex ? courseLabel(courses[previousIndex - 1]) : '',
      target: courseLabel(courses[targetIndex - 1]),
      canQuery: !queryError,
    } });
  },

  fillCourseField(event) {
    const { id, field } = event.currentTarget.dataset;
    const selectedCampus = field === 'campus_code' ? courseCampuses[Number(event.detail.value)] : null;
    const value = selectedCampus?.code || event.detail.value;
    const courses = this.data.courses.map((course) => course.course_session_id === id ?
      { ...course, [field]: value, manuallySupplemented: true,
        ...(selectedCampus ? { campus: selectedCampus.name } : {}) } : course);
    this.setData({ courses, courseOptions: [{ label: '请选择' }, ...courses.map((course) => ({ label: courseLabel(course) }))] });
    this.buildCoursePreview();
  },

  applyCourse() {
    const draft = this.courseDraft;
    if (!draft || this.data.opening || draft.revision !== queryState.readRevision()) return;
    this.edit(draft.form);
    if (!draft.queryError) this.openResults(courseInput.source);
    else this.setData({ error: draft.queryError });
  },

  submit() {
    if (this.data.timeChoice) return;
    this.cancelNatural();
    this.openResults();
  },

  openResults(inputSource, parsedRequest) {
    if (this.data.opening) return;
    const form = queryState.readForm();
    const source = inputSource || (Object.keys(form.courseSources).length ? courseInput.source : '');
    const { request, error, duplicate } = queryState.start(source, parsedRequest);
    if (duplicate) return;
    if (error) {
      this.setData({ error });
      return;
    }
    this.setData({ error: '', opening: true });
    wx.navigateTo({
      url: '/pages/results/index',
      fail: () => {
        if (queryState.read()?.request !== request) return;
        queryState.cancel(request);
        this.setData({ opening: false, error: '无法打开方案页，请重试。' });
      },
    });
  },
});
