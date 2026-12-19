const config = require('../../config/runtime');
const {
  places, placeFields, identities, preferenceLabels, initialForm, normalForm, scheduledTime, nowConflict, nowPatch, clearDeparturePatch, prepareConditions, selectedPlace, activeLocation,
} = require('../../domain/conditions');
const { naturalInput, courseInput, parseJourneyNatural, apiNaturalSource } = require('../../services/inputs');
const { validCoordinates, nearestPlace } = require('../../domain/coordinates');
const { courseLabel, reserveCampusTime } = require('../../domain/timetable');
const { createNaturalFlow } = require('../../state/natural');
const { createVoiceInput } = require('../../services/speech');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');
const timetableService = require('../../services/timetables');
const { destinations, navigationMetrics, formLabels, homeActions } = require('./home');
const { leads, importClock, calendar, windowLabel, hasRepair, courseActions } = require('./course');
const { initialSchedule, scheduleActions } = require('./schedule');
const { initialShuttle, shuttleActions } = require('../shuttle-timetable/timetable');
const { clockActions } = require('./clock');
const { initialPlaceSearch, placeSearchActions } = require('./places');
const hasCredential = (text) => /\b(?:sk-[a-z0-9_-]{20,}|bearer\s+[a-z0-9._-]{24,})\b/i.test(text);

const demoSentence = '明天上午 9:40 从同济大学嘉定校区去上海虹桥火车站。';
// 仅用于就近匹配收录地点。超出范围时不把远处的校区设为出发地。
const nearbyMeters = 1500;

function canShowDemo(form, usingLocation = false) {
  const compatibleOrigin = (!selectedPlace(form, 'origin') && form.originIndex < 0) ||
    (usingLocation && places[form.originIndex]?.place_id === 'CAMPUS-JD');
  return compatibleOrigin && !selectedPlace(form, 'destination') && form.destinationIndex < 0 &&
    !form.date && !form.time && !form.arrivalDate && !form.arrivalTime &&
    form.departureIntent === 'now' && form.departureMode === 'fixed' &&
    !form.departureCleared && form.departureOrigin === 'default' &&
    !form.courseLowerBound && !Object.keys(form.courseSources).length;
}

const courseFields = { date: '上课日期', start_time: '上课时间', end_time: '下课时间', campus_code: '校区' };
const courseCampuses = courseInput.campuses;
const courseImportFields = { ...courseFields, campus: '校区', room: '教室', course_name: '课程名称' };
function courseImportIssue(issue) {
  const position = timetableService.courseIssueIndex(issue);
  return position ? `第 ${position.index + 1} 条 · ${courseImportFields[position.field]} · ${issue.message}` : issue.message;
}
const allPlaces = [{ name: '请选择', index: -1 }, ...places.map(({ name }, index) => ({ name, index }))];
const travelPlaces = allPlaces.filter(item => item.index < 0 || !['O', 'D'].includes(places[item.index].place_id));
function publicForm(form) {
  const { locationFix, ...display } = form;
  return display;
}
function placePicker(form, withExamples) {
  const hasExample = [form.originIndex, form.destinationIndex].some(index => ['O', 'D'].includes(places[index]?.place_id));
  const choices = withExamples || hasExample ? allPlaces : travelPlaces;
  const selected = index => Math.max(0, choices.findIndex(item => item.index === index));
  return { placeOptions: choices, originPicker: selected(form.originIndex), destinationPicker: selected(form.destinationIndex),
    originName: selectedPlace(form, 'origin')?.name || '', destinationName: selectedPlace(form, 'destination')?.name || '' };
}
const preferenceSummary = (form) =>
  (form.preferences.length ? form.preferences.map((key) => preferenceLabels[key]).join(' → ') :
    form.preferenceNotes.map((key) => preferenceLabels[key]).join('、')) || '按预计到达时间';

function replyFields(protocol) {
  if (!protocol) return [];
  return (protocol.items || [protocol]).map(item => ({
    field: item.field, label: item.question, value: '',
    time: ['departure_time', 'latest_arrival_time'].includes(item.field),
    options: Array.isArray(item.options) ? item.options.filter(option =>
      typeof option === 'string' && option.trim() && option.length <= 30 && !hasCredential(option))
      .map(value => ({ value, title: value.replace(/^同济大学/, '') })) : [],
  }));
}

function tripSummary(form) {
  const place = field => selectedPlace(form, field)?.name.replace(/^同济大学/, '') || '待补充';
  const clock = form.time ? form.time + (form.departureMode === 'earliest' ? ' 最早可离开' : ' 出发') : '出发时间待补充';
  const departure = form.departureIntent === 'now' ? '现在出发' : [form.date, clock].filter(Boolean).join(' ');
  const limit = form.arrivalTime ? [form.arrivalDate !== form.date && form.arrivalDate, form.arrivalTime, '前到达']
    .filter(Boolean).join(' ') : '';
  return { route: place('origin') + ' → ' + place('destination'),
    time: [departure, limit].filter(Boolean).join('，') };
}

Page({
  ...homeActions,
  ...courseActions,
  ...scheduleActions,
  ...shuttleActions,
  ...clockActions,
  ...placeSearchActions,
  data: {
    ...initialPlaceSearch,
    reviewPlaceFields: [],
    reviewPlaces: {},
    reviewPlacesPending: false,
    reviewField: '',
    canLocateReply: false,
    clock: null,
    ...initialSchedule,
    ...initialShuttle,
    shuttleRefreshing: false,
    homeView: config.MODE === 'MOCK' ? 'manual' : 'home',
    sheet: '',
    typing: false,
    menuTop: 26,
    menuHeight: 32,
    destinations,
    mode: config.MODE,
    ...placePicker(queryState.readForm(), config.MODE === 'MOCK'),
    showTools: config.MODE === 'MOCK',
    identities,
    defaultIdentity: 0,
    identityError: '',
    ...formLabels(queryState.readForm()),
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
    sentenceHint: '',
    devtools: false,
    allowDemo: false,
    demoText: '',
    naturalText: '',
    answer: '',
    question: '',
    followups: [],
    replyGroups: [],
    replyDate: '',
    replyTime: false,
    parsing: false,
    naturalError: '',
    voiceAvailable: false,
    voiceState: 'idle',
    timeChoice: null,
    courseChoice: null,
    courseReleased: false,
    courses: [],
    courseBusy: false,
    courseMode: '',
    courseJson: '',
    courseImportSource: '',
    importIssues: [],
    importStatus: 'idle',
    importMessage: '',
    activeCourseImport: null,
    officialCourseMissing: [],
    courseRepairPending: false,
    ...calendar([]),
    repairLabels: courseImportFields,
    courseSlots: [{ title: '上一门课', field: 'previousIndex' }, { title: '要去的课', field: 'targetIndex' }],
    leads,
    leadIndex: 0,
    showDeadline: false,
    previousIndex: 0,
    targetIndex: 0,
    coursePreview: null,
    courseMissing: [],
    courseError: '',
    form: publicForm(queryState.readForm()),
    locating: false,
    locationStatus: '',
    locationMessage: '',
    usingLocation: false,
    originSource: 'manual',
    error: '',
    healthMessage: '',
    checkingHealth: false,
    opening: false,
  },

  onLoad() {
    const { devtools, preview } = config.previewEnvironment(wx);
    const allowDemo = config.MODE === 'API' && preview;
    this.setData({ ...navigationMetrics(), defaultIdentity: queryState.readDefaultIdentity(), devtools, allowDemo });
    if (config.MODE === 'API') this.natural = createNaturalFlow(queryState, parseJourneyNatural);
    if (config.MODE === 'API' && typeof wx.getRecorderManager === 'function') {
      this.voice = createVoiceInput({
        client: wx,
        onState: voiceState => this.setData({ voiceState }),
        onText: text => this.applyVoiceText(text),
        onError: naturalError => this.setData({ naturalError }),
      });
      this.setData({ voiceAvailable: true });
    }
    if (!queryState.readRevision() && !queryState.read() && !this.data.naturalText) {
      this.setData({ demoText: allowDemo ? demoSentence : '' });
    }
  },

  onShow() {
    if (this.data.homeView === 'shuttle') this.updateShuttleDay();
    const editing = queryState.consumeEditor();
    const returned = this.data.opening && queryState.read()?.status === 'complete';
    if (editing || returned) this.reviseNatural();
    this.syncForm({ opening: false, ...(editing || returned ? { naturalText: '', demoText: '' } : {}) });
    if (editing) {
      this.setData({ showDeadline: !!(this.data.form.arrivalDate || this.data.form.arrivalTime), fromSchedule: false });
      this.showView('manual');
    }
    this.expireCourseIfDue();
  },

  onHide() {
    this.voice?.cancel();
    this.locationCheck = null;
    if (this.data.reviewPlacesPending) {
      this.placeReviewOperations = {};
      const field = this.data.reviewField;
      const review = this.data.reviewPlaces[field];
      if (review?.searching) this.updatePlaceReview(field, { ...review, searching: false, editing: true });
    }
    if (this.data.parsing) this.reviseNatural();
    if (this.locationRequest) {
      this.locationRequest = null;
      this.setData({ locating: false, locationStatus: '', locationMessage: '' });
    }
  },

  onUnload() {
    this.locationCheck = null;
    this.locationRequest = null;
    this.placeReviewOperations = {};
    this.placeSearchOperation = null;
    this.voice?.cancel();
    this.scanTask = null;
    this.natural?.cancel();
    this.healthOperation = null;
    this.intentOperation = null;
    this.timetableOperation = null;
    this.courseConversion = null;
  },

  confirmNewQuery() {
    if (!this.data.currentTrip && !this.data.naturalText && !this.data.question) return this.newQuery();
    const revision = queryState.readRevision();
    wx.showModal({
      title: '新建查询？',
      content: '清空路线、时间、偏好和课表限制。保留已导入的课表和有效的「我的位置」，乘车身份恢复为本机默认值。',
      confirmText: '新建查询',
      success: ({ confirm }) => {
        if (confirm && revision === queryState.readRevision()) this.newQuery();
      },
    });
  },

  releaseCourse() {
    const form = queryState.readForm();
    if (!this.data.courseActive || this.data.opening || this.data.parsing) return;
    const source = form.courseSources;
    wx.showModal({
      title: '解除本次课表限制？',
      content: '保留起终点和手动填写的条件，移除课表带入的时间限制。已导入的课表仍可使用。',
      confirmText: '解除限制',
      success: ({ confirm }) => {
        if (!confirm || form !== queryState.readForm()) return;
        this.pendingOfficialCourse = false;
        this.edit({
          courseSources: {}, courseLowerBound: '', timetableSource: '',
          ...(source.latest_arrival_at ? { arrivalDate: '', arrivalTime: '' } : {}),
          ...(source.departure_mode ? { departureMode: 'fixed' } : {}),
          ...(source.departure_at ? clearDeparturePatch : {}),
        });
        this.setData({ previousIndex: 0, targetIndex: 0, leadIndex: 0, showDeadline: false,
          courseReleased: Boolean(source.departure_at) });
        if (!source.departure_at) wx.showToast?.({ title: '已解除课表限制', icon: 'none' });
      },
    });
  },

  newQuery() {
    this.resetPlaceReview();
    this.placeSearchOperation = null;
    this.scanTask = null;
    this.cancelNatural();
    this.timetableOperation = null;
    this.pendingOfficialCourse = false;
    this.courseRepairs = null;
    this.clearPreview();
    if (this.data.importStatus === 'loading') {
      this.setData({ importStatus: 'idle', importMessage: '' });
    }
    queryState.reset({ keepLocation: true });
    if (config.MODE === 'API') this.natural = createNaturalFlow(queryState, parseJourneyNatural);
    // 保留已导入课表，取消正在使用的课次和时间限制。
    this.syncForm({
      homeView: config.MODE === 'MOCK' ? 'manual' : 'home', sheet: '', typing: false, clock: null,
      defaultIdentity: queryState.readDefaultIdentity(), identityError: '',
      naturalEnabled: false, naturalText: '', demoText: this.data.allowDemo ? demoSentence : '',
      previousIndex: 0, targetIndex: 0, showTools: config.MODE === 'MOCK',
      courseJson: '', importIssues: [], courseRepairPending: false, error: '', opening: false,
      leadIndex: this.term ? leads.findIndex(item => item.minutes === 10) : 0, showDeadline: false,
      scanMessage: '', review: null, editRow: null, importNote: '', fromSchedule: false,
    });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },

  syncForm(data = {}) {
    const form = queryState.readForm();
    const fix = activeLocation(form);
    if (this.locationFix && !fix) {
      this.clearLocation();
      if (form.locationFix) data = { locationStatus: 'expired', locationMessage: '本次位置已失效，将使用收录地点参考点。', ...data };
    }
    this.locationFix = fix ? { index: fix.index, distance: fix.distance } : null;
    const usingLocation = Boolean(fix);
    const withExamples = config.MODE === 'MOCK' || (data.showTools ?? this.data.showTools) ||
      (data.naturalEnabled ?? this.data.naturalEnabled);
    const courseActive = Boolean(form.courseLowerBound || Object.keys(form.courseSources).length);
    const currentTrip = courseActive || selectedPlace(form, 'origin') || selectedPlace(form, 'destination') ||
      form.date || form.arrivalDate ? tripSummary(form) : null;
    if (!canShowDemo(form, usingLocation) ||
        ('naturalText' in data && !('demoText' in data))) data.demoText = '';
    if (!form.departureCleared || courseActive) data.courseReleased = false;
    const canReuse = !prepareConditions(form).error;
    const sentenceHint = (data.naturalEnabled ?? this.data.naturalEnabled) ? '输入上方样例中的出行需求' :
      canReuse ? '可直接查询，或输入要修改的条件' :
      form.departureCleared ? '输入新的出发时间，如上午 10 点出发' :
      usingLocation ? '输入目的地和出发时间' : '输入出行需求，如明天上午 9:40 从嘉定校区去虹桥火车站';
    this.setData({ form: publicForm(form), currentTrip, courseActive, canReuse, sentenceHint, usingLocation,
      originSource: usingLocation ? 'authorized_location' : 'manual',
      ...placePicker(form, withExamples), ...formLabels(form),
      preferenceSummary: preferenceSummary(form), ...data });
  },

  toggleTools() {
    this.syncForm({ showTools: !this.data.showTools });
  },

  edit(patch) {
    this.cancelNatural();
    queryState.edit(patch);
    this.clearPreview();
    this.syncForm({ error: '' });
  },

  applyReviewSelection(field, point) {
    queryState.edit(placeFields(field, point));
    this.clearPreview();
    this.syncForm({ error: '' });
  },

  changeOption(event) {
    const index = Number(event.currentTarget.dataset.index ?? event.detail.value);
    if (!identities[index] || queryState.readForm().identityIndex === index) return;
    this.edit({ identityIndex: index });
    this.setData({ identityError: '' });
  },

  rememberIdentity(event) {
    const enabled = event.detail.value === true;
    const saved = queryState.rememberIdentity(enabled);
    this.setData({ defaultIdentity: queryState.readDefaultIdentity(),
      identityError: saved ? '' : '未能更新本机默认身份，请重试。本次查询仍可使用当前选择。' });
  },

  changePlace(event) {
    const selected = this.data.placeOptions[Number(event.detail.value)];
    const field = event.currentTarget.dataset.field;
    if (selected && (selected.index !== this.data.form[field] || this.data.form[field.replace('Index', 'Point')] || (field === 'originIndex' && this.data.usingLocation))) {
      this.edit({ [field]: selected.index });
    }
  },

  clearLocation() {
    if (this.locationRequest) this.locationRequest.cancelled = true;
    this.locationFix = null;
    this.setData({ locationStatus: '', locationMessage: '' });
  },

  tryAuthorizedOrigin() {
    if (this.skipAutoLocation || !this.data.canLocateReply || !wx.getSetting || !wx.getLocation) return;
    const check = {};
    this.locationCheck = check;
    try {
      wx.getSetting({ success: ({ authSetting }) => {
        if (check !== this.locationCheck || !authSetting?.['scope.userLocation'] || this.data.answer ||
          this.data.sheet || this.data.voiceState !== 'idle' || !this.data.canLocateReply) return;
        this.locateReply();
      } });
    } catch {
      this.locationCheck = null;
    }
  },

  locateReply() {
    if (this.data.question && this.data.canLocateReply && !this.data.reviewPlacesPending) this.locateOrigin(true);
  },

  locateOrigin(asReply = false) {
    if (this.locationRequest || this.data.opening || this.data.parsing || this.data.courseChoice || this.data.timeChoice) return;
    this.locationCheck = null;
    const reply = asReply === true;
    const form = queryState.readForm();
    if (form.courseSources.origin) {
      this.setData({ locationStatus: 'blocked', locationMessage: '出发地来自上一门课。请先解除课表限制，再使用我的位置。' });
      return;
    }
    const operation = { reply };
    const revision = queryState.readRevision();
    this.locationRequest = operation;
    this.setData({ locating: true, locationStatus: 'loading', locationMessage: '' });
    const finish = (point, denied = false) => {
      if (this.locationRequest !== operation) return;
      this.locationRequest = null;
      if (operation.cancelled || revision !== queryState.readRevision()) {
        this.setData({ locating: false, locationStatus: '', locationMessage: '' });
        return;
      }
      if (!point || !validCoordinates(point.latitude, point.longitude)) {
        if (form.locationFix) queryState.edit({ locationFix: null });
        this.syncForm({ locating: false, locationStatus: denied ? 'denied' : 'failed',
          locationMessage: denied ? '未授权定位，请手动选择出发地。' : '未取得当前位置，请手动选择出发地。' });
        return;
      }
      const nearest = nearestPlace({ latitude: point.latitude, longitude: point.longitude, coordinate_system: 'GCJ-02' },
        travelPlaces.map(item => places[item.index]));
      const index = nearest && places.findIndex(item => item.name === nearest.name);
      const nearby = nearest && index >= 0 && nearest.meters <= nearbyMeters;
      if (!nearby || index === form.destinationIndex) {
        if (form.locationFix) queryState.edit({ locationFix: null });
        this.syncForm({ locating: false, locationStatus: 'unavailable',
          locationMessage: nearby ? '附近地点与目的地相同，请手动选择其他出发地。' :
            '附近没有可匹配的收录地点，请手动选择出发地。' });
        return;
      }
      const distance = nearest.meters < 1000 ? nearest.meters + ' 米' : (nearest.meters / 1000).toFixed(1) + ' 公里';
      const patch = { originIndex: index, locationFix: { index, distance,
        latitude: point.latitude, longitude: point.longitude, receivedAt: Date.now() } };
      this.skipAutoLocation = false;
      this.edit(patch);
      const usingLocation = Boolean(activeLocation(queryState.readForm()));
      const showDemo = this.data.allowDemo && !this.data.naturalEnabled && !this.data.naturalText &&
        canShowDemo(queryState.readForm(), usingLocation);
      this.syncForm({ locating: false, locationStatus: usingLocation ? 'located' : 'reference', sheet: '',
        locationMessage: nearest.name + '附近，距参考点直线约 ' + distance + '。' +
          (usingLocation ? '' : '指定时间行程使用收录地点参考点。'),
        demoText: showDemo ? demoSentence : '' });
      if (reply) this.openResults(apiNaturalSource);
    };
    try {
      wx.getLocation({
        type: 'gcj02',
        success: finish,
        fail: error => finish(null, /denied|deny|auth cancel|permission|privacy/i.test(error?.errMsg ?? '')),
      });
    } catch {
      finish(null);
    }
  },

  changeIntent(event) {
    const intent = event.currentTarget.dataset.intent;
    const form = queryState.readForm();
    if (form.departureIntent === intent && (intent !== 'now' || form.departureOrigin === 'user')) return;
    if (intent === 'now') this.requestNow();
    else this.edit({ departureIntent: 'scheduled', departureOrigin: 'user' });
  },

  requestNow(inputSource, proposal) {
    const form = queryState.readForm();
    this.cancelNatural();
    const conflict = nowConflict(form);
    if (!conflict) {
      if (form.departureIntent !== 'now' || form.departureCleared || form.departureOrigin !== 'user') this.edit(nowPatch);
      if (inputSource) this.openResults(inputSource);
      return;
    }
    this.intentOperation = { inputSource, proposal, revision: queryState.readRevision() };
    this.setData({ timeChoice: {
      conflict, queryAfter: Boolean(inputSource),
      proposed: proposal ? tripSummary(proposal.patch) : null,
      date: form.date, time: form.time, arrival: [form.arrivalDate, form.arrivalTime].filter(Boolean).join(' '),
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
      this.edit(operation.proposal?.patch || nowPatch);
    } else if (action !== 'keep') {
      this.cancelNatural();
      return;
    }
    this.cancelNatural();
    if (operation.inputSource) this.openResults(operation.inputSource, action === 'now' ? operation.proposal?.request : undefined);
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
    this.setData({ showDeadline: false });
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
    this.showView('manual');
  },

  loadHongqiao() {
    const { courseBusy, parsing, opening, courseChoice, timeChoice, previousIndex, targetIndex, courseRepairPending } = this.data;
    if (courseBusy || parsing || opening || courseChoice || timeChoice) return;
    const form = queryState.readForm();
    if (form.courseLowerBound || Object.keys(form.courseSources).length || previousIndex || targetIndex || courseRepairPending) {
      wx.showModal({
        title: '已保留课表条件',
        content: '本次未载入示例。请先保存课表修改，再回首页点「新建查询」解除本次课表限制。',
        showCancel: false,
      });
      return;
    }
    const revision = queryState.readRevision();
    wx.showModal({
      title: '新建虹桥换乘查询？',
      content: '将替换当前查询条件，保留已导入的课表和本机身份设置。请在手动填写页核对后点「查询方案」。',
      confirmText: '新建查询',
      success: ({ confirm }) => {
        if (!confirm || revision !== queryState.readRevision()) return;
        this.newQuery();
        this.edit({
          originIndex: places.findIndex(place => place.place_id === 'CAMPUS-JD'),
          destinationIndex: places.findIndex(place => place.place_id === 'HUB-HQ-RAIL'),
          identityIndex: identities.findIndex(identity => identity.value === 'student'),
          departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-15', time: '09:40',
        });
        this.showView('manual');
      },
    });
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
    this.syncForm({ naturalEnabled: true, naturalText: '', homeView: 'home' });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },

  enableApiNatural() {
    this.cancelNatural();
    this.natural = createNaturalFlow(queryState, parseJourneyNatural);
    this.syncForm({ naturalEnabled: false, naturalText: '' });
  },

  cancelNatural() {
    this.voice?.cancel();
    this.cancelReplyLocation();
    this.intentOperation = null;
    this.natural?.cancel();
    this.setData({ parsing: false, question: '', answer: '', followups: [], replyGroups: [], replyTime: false, replyDate: '', canLocateReply: false,
      naturalError: '', timeChoice: null, courseChoice: null });
  },

  cancelReplyLocation() {
    this.locationCheck = null;
    if (this.locationRequest?.reply) {
      this.locationRequest = null;
      this.setData({ locating: false, locationMessage: '', locationStatus: '' });
    }
  },

  reviseNatural() {
    this.resetPlaceReview();
    this.cancelNatural();
  },

  submitPlaceReview() {
    if (!this.data.reviewPlaceFields.length || this.data.reviewPlacesPending || this.data.question ||
        this.data.parsing || this.data.opening || this.data.courseChoice || this.data.timeChoice) return;
    if (this.data.courseActive && this.expireCourseIfDue()) return;
    this.openResults(apiNaturalSource);
  },

  // 补问和地名确认共用同一个录音器，识别完成后只更新当前待答项。
  toggleVoice() {
    if (!this.voice) return;
    const state = this.voice.state();
    if (state === 'recording') return this.voice.stop();
    const { parsing, opening, sheet, clock, courseChoice, timeChoice, reviewField, reviewPlaces } = this.data;
    if (state !== 'idle' || parsing || opening || sheet || clock || courseChoice || timeChoice ||
        reviewPlaces[reviewField]?.searching) return;
    this.cancelReplyLocation();
    this.setData({ naturalError: '' });
    this.voice.start();
  },

  applyVoiceText(text) {
    const { parsing, opening, question, sheet, clock, courseChoice, timeChoice } = this.data;
    if (parsing || opening || sheet || clock || courseChoice || timeChoice) return;
    if (hasCredential(text)) {
      this.setData({ naturalError: '识别内容包含访问凭据，已清除。请重新说一次。' });
      return;
    }
    if (this.data.reviewPlacesPending) return this.answerReviewByVoice(text);
    if (question && this.data.canLocateReply && /^(?:从)?(?:我的位置|当前位置|我这里|这里)(?:出发)?[。！.]?$/.test(text.trim())) {
      return this.locateReply();
    }
    if (question) this.changeAnswer({ detail: { value: text } });
    else this.updateSentence(text);
    return this.sendNatural();
  },

  chooseExample(event) {
    this.cancelNatural();
    this.setData({ demoText: '', naturalText: naturalInput.examples[event.currentTarget.dataset.key] });
  },

  changeNaturalText(event) {
    const { value, cursor, isComposing, inputType } = event.detail;
    const { naturalText, devtools } = this.data;
    if (this.data.opening) return;
    // 开发者工具的多行框用 input 上报回车。只处理单独插入的一个换行，整段粘贴保留原文。
    if (devtools && !isComposing && inputType !== 'insertFromPaste' &&
        cursor > 0 && value.length === naturalText.length + 1 && value[cursor - 1] === '\n' &&
        value.slice(0, cursor - 1) + value.slice(cursor) === naturalText) {
      // bindinput 不返回异步请求，以免模拟器将返回值写回输入框。
      this.setData({ naturalText });
      this.sendNatural();
      return;
    }
    this.updateSentence(value);
  },

  updateSentence(value) {
    const { allowDemo, naturalEnabled, question, courseChoice, timeChoice } = this.data;
    const restore = value === '' && allowDemo && !naturalEnabled && !question && !courseChoice &&
      !timeChoice && canShowDemo(queryState.readForm());
    this.reviseNatural();
    if (hasCredential(value)) {
      this.setData({ demoText: '', naturalText: '', naturalError: '输入中包含访问凭据，已清除。请填写出行需求。' });
      return;
    }
    this.setData({ demoText: restore ? demoSentence : '', naturalText: value });
  },

  confirmNatural(event) {
    const { parsing, opening, question, sheet, courseChoice, timeChoice, naturalText } = this.data;
    if (parsing || opening || question || sheet || courseChoice || timeChoice) return;
    if (event.detail.isComposing) return;
    const value = event.detail.value;
    if (typeof value === 'string' && value !== naturalText) {
      this.updateSentence(value);
      if (hasCredential(value)) return;
    }
    return this.sendNatural();
  },

  changeAnswer(event) {
    this.cancelReplyLocation();
    this.natural?.reviseAnswer();
    if (this.data.replyGroups.some(group => group.value)) {
      this.setData({ replyGroups: this.data.replyGroups.map(group => ({ ...group, value: '' })) });
    }
    if (hasCredential(event.detail.value)) {
      this.setData({ answer: '', parsing: false, naturalError: '输入中包含访问凭据，已清除。' });
      return;
    }
    this.setData({ answer: event.detail.value, parsing: false, naturalError: '' });
  },

  chooseReply(event) {
    if (this.data.parsing || this.data.opening || !this.data.question || this.data.courseChoice || this.data.timeChoice ||
        this.data.reviewPlacesPending || this.data.voiceState !== 'idle') return;
    const value = event.currentTarget.dataset.option || event.detail?.value;
    if (!value) return;
    if (this.data.replyGroups.length > 1) {
      const field = event.currentTarget.dataset.field;
      const replyGroups = this.data.replyGroups.map(group => group.field === field ? { ...group, value } : group);
      const answer = replyGroups.filter(group => group.value).map(group => {
        const labels = { origin: '从', destination: '去', departure_time: '出发时间', latest_arrival_time: '最晚到达' };
        return (labels[group.field] || '') + group.value;
      }).join('，');
      this.setData({ replyGroups, answer, naturalError: '' });
      if (replyGroups.some(group => !group.value)) return;
      return this.sendNatural();
    }
    this.changeAnswer({ detail: { value } });
    return this.sendNatural();
  },

  async sendNatural() {
    if (!this.natural || this.data.parsing || this.data.opening || this.data.timeChoice || this.data.courseChoice ||
        this.data.reviewPlacesPending || this.data.voiceState !== 'idle') return;
    this.cancelReplyLocation();
    if (this.data.reviewPlaceFields.length && !this.data.question) return;
    if (this.data.courseActive && this.expireCourseIfDue()) return;
    const { question, answer, naturalText, demoText } = this.data;
    const text = (question ? answer : naturalText || demoText).trim();
    if (!text) {
      if (!question && !this.data.naturalEnabled && !prepareConditions(queryState.readForm()).error) {
        return this.submit();
      }
      const prompt = this.data.courseReleased ? '请选择出发时间，或直接输入新的出行需求。' : '请先输入出行需求，或选择下方的手动填写。';
      this.setData({ naturalError: question ? '请先回答上面的问题。' : prompt });
      return;
    }
    if (hasCredential(text)) {
      this.cancelNatural();
      this.setData({ naturalText: '', naturalError: '输入中包含访问凭据，已清除。' });
      return;
    }
    this.intentOperation = null;
    this.setData({ parsing: true, naturalError: '', ...(demoText ? { demoText: '', naturalText: text } : {}) });
    const source = this.data.naturalEnabled ? naturalInput.source : apiNaturalSource;
    const { replyGroups } = this.data;
    const answered = question && replyGroups.length > 1 && replyGroups.every(group => group.value);
    const answers = answered ? Object.fromEntries(replyGroups.map(group => [group.field, group.value])) : undefined;
    const result = await this.natural.send(text, answers);
    if (result.stale || result.duplicate) return;
    this.setData({ parsing: false });
    if (result.error) {
      this.setData({ naturalError: result.error });
      return;
    }
    if (result.courseConflict) {
      this.setData({ courseChoice: {
        original: tripSummary(queryState.readForm()), proposed: tripSummary(result.courseConflict.patch),
        needsInput: Boolean(result.courseConflict.question || result.courseConflict.placeQueries),
      } });
      return;
    }
    if (result.chooseNow) {
      this.requestNow(source, result.proposal);
      return;
    }
    this.continueNatural(result, source);
  },

  resolveCourseChoice(event) {
    if (!this.data.courseChoice || this.data.opening) return;
    const action = event.currentTarget.dataset.action;
    if (action !== 'release') {
      this.cancelNatural();
      if (action === 'keep') {
        this.resetPlaceReview();
        this.submit();
      }
      return;
    }
    const result = this.natural.acceptAlternative();
    if (result.stale) {
      this.cancelNatural();
      return;
    }
    this.pendingOfficialCourse = false;
    this.setData({ courseChoice: null, previousIndex: 0, targetIndex: 0, leadIndex: 0 });
    this.continueNatural(result, apiNaturalSource);
  },

  continueNatural(result, source) {
    this.clearPreview();
    if (result.placeQueries) this.stagePlaceReview(result.placeQueries);
    const question = result.question?.text || '';
    const replyGroups = replyFields(result.question?.protocol);
    const { followups, naturalText, answer } = this.data;
    const next = question ? [...followups, {
      id: 'turn-' + followups.length, input: followups.length ? answer.trim() : naturalText.trim(), question,
    }] : [];
    const form = queryState.readForm();
    const canLocateReply = source === apiNaturalSource && replyGroups.length === 1 &&
      replyGroups[0].field === 'origin' && form.departureIntent === 'now' &&
      !selectedPlace(form, 'origin') && !form.courseSources.origin && !form.courseLowerBound;
    const replyDate = question && form.departureIntent === 'scheduled' ? form.date : '';
    this.syncForm({ question, answer: '', followups: next, replyGroups, replyDate, canLocateReply, error: '',
      replyTime: replyGroups.length === 1 && replyGroups[0].time });
    if (result.ready) this.openResults(source, result.request);
    else this.advanceNatural();
  },

  advanceNatural() {
    if (this.data.reviewPlacesPending) return this.searchReviewPlaces();
    if (this.data.question) return this.tryAuthorizedOrigin();
    this.submitPlaceReview();
  },

  loadCourses(event) {
    this.term = null;
    this.setData({ board: null, fromSchedule: false });
    this.cancelNatural();
    this.showView('course');
    this.timetableOperation = null;
    this.timetable = null;
    this.pendingOfficialCourse = false;
    this.courseRepairs = null;
    this.clearAppliedOfficialCourse();
    const courses = courseInput.load(event.currentTarget.dataset.sample);
    this.syncForm({
      courseMode: 'fixture', courseImportSource: '团队合成课表', importIssues: [],
      importStatus: 'idle', importMessage: '', activeCourseImport: null, courseRepairPending: false,
      courses, ...calendar(courses), previousIndex: 0, targetIndex: 0, leadIndex: 0,
    });
    this.clearPreview();
  },

  clearPreview() {
    this.courseConversion = null;
    this.courseDraft = null;
    this.setData({ coursePreview: null, courseMissing: [], officialCourseMissing: [], courseError: this.courseImportWarning(),
      courseBusy: Boolean(this.timetableOperation) });
  },

  courseImportWarning() {
    return this.data.importStatus === 'failed' ? this.data.importMessage : '';
  },

  changeCourseJson(event) {
    this.setData({ courseJson: event.detail.value, importIssues: [] });
  },

  importOfficialCourses(event) {
    const sample = event.currentTarget.dataset.sample;
    if (sample === 'repair') {
      const rows = courseInput.load('complete');
      rows[1].room = null;
      return this.importCourseData(() => rows, '缺项演示课表');
    }
    return this.importCourseData(
      () => sample ? courseInput.load('complete') : timetableService.parseCourseJson(this.data.courseJson),
      sample ? '团队演示课表' : '手动导入课次',
    );
  },

  importCourseFile() {
    return this.importCourseData(async operation => {
      const text = await timetableService.readCourseFile();
      if (text == null || this.timetableOperation !== operation) return null;
      const courses = timetableService.parseCourseJson(text);
      // 保留白名单字段，供修正和过期重导。
      this.setData({ courseJson: JSON.stringify(courses, null, 2) });
      return courses;
    }, '文件导入课次');
  },

  async importCourseData(readCourses, source, repair = false, term = null) {
    if (this.timetableOperation) return;
    if (!term) this.showView('course');
    this.expireCourseIfDue();
    if (repair && !this.timetable) return;
    const existingRows = repair ? this.timetable.courses : undefined;
    this.cancelNatural();
    const editing = repair ? this.data.officialCourseMissing : [];
    const previousPreview = this.data.coursePreview;
    const previousDraft = this.courseDraft;
    this.clearPreview();
    const operation = {};
    const previousImport = { importStatus: this.data.importStatus, importMessage: this.data.importMessage };
    this.timetableOperation = operation;
    this.setData({ courseBusy: true, courseError: '', importStatus: 'loading', importMessage: '', officialCourseMissing: editing });
    try {
      const courses = await readCourses(operation);
      if (this.timetableOperation !== operation) return;
      if (!courses) {
        if (this.expireCourseIfDue() || this.data.importStatus === 'expired') return;
        this.courseDraft = previousDraft;
        this.setData({ ...previousImport, courseError: previousDraft?.queryError || previousImport.importMessage,
          coursePreview: previousPreview });
        return;
      }
      const timetable = await timetableService.importCourses(courses, existingRows);
      if (this.timetableOperation !== operation) return;
      this.clearAppliedOfficialCourse();
      this.timetable = timetable;
      if (!repair) this.term = term;
      this.courseRepairs = null;
      const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
      const selected = repair ? this.data.targetIndex || this.data.previousIndex :
        term ? timetable.courses.findIndex(row => row.attendance !== 'online' && row.date >= today) + 1 : 0;
      const schedule = calendar(timetable.courses, selected);
      this.syncForm({
        courseMode: 'official', courseImportSource: source, courses: timetable.courses,
        activeCourseImport: { source, importedAt: timetable.imported_at, clock: importClock(timetable.imported_at) },
        ...(repair ? { courseJson: this.term ? '' : JSON.stringify(courses, null, 2) } : {
          previousIndex: 0, targetIndex: 0, leadIndex: term ? leads.findIndex(item => item.minutes === 10) : 0,
          board: null, fromSchedule: false, review: null, importNote: '', ...(term ? { courseJson: '' } : {}),
        }),
        courseRepairPending: false, importStatus: 'succeeded', importMessage: '',
        ...schedule, officialCourseMissing: [],
        ...(repair && this.data.previousIndex && !schedule.dayOptions.some(item => item.index === this.data.previousIndex)
          ? { previousIndex: 0 } : {}),
        importIssues: (timetable.field_issues || []).map(courseImportIssue),
      });
      if (repair) wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
    } catch (error) {
      if (this.timetableOperation !== operation) return;
      this.expireCourseIfDue();
      const recovery = this.timetable ? '当前仍使用上一次成功导入的课表。' :
        this.data.courseMode === 'fixture' ? '当前仍使用团队合成课表。' : '当前没有可用的正式课表，请重新导入。';
      const message = (repair ? '课次补充提交失败，' : '新课表导入失败，') + recovery + ' ' + error.message;
      this.setData({ courseError: message, importStatus: 'failed', importMessage: message,
        importIssues: (error.body?.field_issues || []).map(courseImportIssue) });
    } finally {
      if (this.timetableOperation === operation) {
        this.timetableOperation = null;
        this.setData({ courseBusy: false });
        if (this.data.importStatus === 'succeeded' && (term || !this.data.days.length)) this.openSchedule();
      }
    }
  },

  clearAppliedOfficialCourse() {
    this.pendingOfficialCourse = false;
    const form = queryState.readForm();
    if (form.timetableSource !== timetableService.source || !Object.keys(form.courseSources).length) return;
    const fromCourse = form.courseSources;
    queryState.edit({
      ...(fromCourse.origin ? { originIndex: initialForm.originIndex } : {}),
      ...(fromCourse.destination ? { destinationIndex: initialForm.destinationIndex } : {}),
      ...(fromCourse.latest_arrival_at ? { arrivalDate: '', arrivalTime: '' } : {}),
      ...(fromCourse.departure_at ? { departureIntent: initialForm.departureIntent, departureOrigin: initialForm.departureOrigin,
        departureCleared: initialForm.departureCleared, date: '', time: '' } : {}),
      ...(fromCourse.departure_mode ? { departureMode: initialForm.departureMode } : {}),
      courseSources: {}, courseLowerBound: '', timetableSource: '',
    });
  },

  expireCourseIfDue() {
    if (!this.timetable || Date.parse(this.timetable.timetable_access.expires_at) > Date.now()) return false;
    this.expireCourse();
    return true;
  },

  expireCourse() {
    const { courseActive, homeView } = this.data;
    const notice = '课表已失效，已清除课表带入的条件。请重新导入课表或手动填写。';
    if (courseActive) this.cancelNatural();
    this.timetable = null;
    this.term = null;
    this.courseRepairs = null;
    this.clearAppliedOfficialCourse();
    this.clearPreview();
    const message = '课表访问已失效，请重新导入。';
    this.syncForm({ activeCourseImport: null, courses: [], ...calendar([]), courseMode: '', courseImportSource: '',
      board: null, fromSchedule: homeView === 'manual' && this.data.fromSchedule,
      ...(courseActive && homeView === 'manual' ? { error: notice } : {}),
      ...(courseActive && homeView === 'home' ? { naturalError: notice } : {}),
      previousIndex: 0, targetIndex: 0, courseRepairPending: false, leadIndex: 0, importIssues: [], sheet: '',
      importStatus: 'expired', importMessage: message, courseError: message });
  },

  changeOfficialCourseField(event) {
    if (this.data.courseBusy || this.expireCourseIfDue()) return;
    const { id, field } = event.currentTarget.dataset;
    const row = this.timetable?.courses.find(course => course.entryId === id);
    if (!row?.missingFields.includes(field)) return;
    const value = String(event.detail.value ?? '');
    const change = field === 'campus' ? { campus: value, campus_code: null } : { [field]: value };
    this.courseRepairs ??= {};
    this.courseRepairs[row.inputIndex] = { ...this.courseRepairs[row.inputIndex], ...change };
    const officialCourseMissing = this.data.officialCourseMissing.map(item =>
      item.id === id && item.field === field ? { ...item, value } : item);
    this.setData({ courseRepairPending: hasRepair(officialCourseMissing, this.courseRepairs), officialCourseMissing });
  },

  saveCourseRepairs() {
    if (!this.courseRepairs || !this.timetable || !this.data.courseRepairPending) return;
    const courses = this.timetable.input.map((row, index) => {
      const changes = Object.entries(this.courseRepairs[index] || {}).map(([field, value]) => [field, value?.trim() ?? null]);
      return { ...row, ...Object.fromEntries(changes) };
    });
    const source = this.data.courseImportSource;
    return this.importCourseData(() => courses, source, true);
  },

  changeCourse(event) {
    this.selectCourse(event.currentTarget.dataset.field, Number(event.detail.value));
  },

  selectCourse(field, index) {
    this.pendingOfficialCourse = false;
    this.setData({ [field]: index });
    this.clearPreview();
  },

  buildCoursePreview() {
    if (this.data.courseBusy || this.expireCourseIfDue()) return;
    if (!this.data.courses.length) {
      this.setData({ courseError: '当前没有可选课次，请先导入课表。' });
      return;
    }
    this.clearPreview();
    const { targetIndex, previousIndex, courses } = this.data;
    if (this.data.courseMode === 'official') {
      const previous = this.timetable?.courses[previousIndex - 1];
      const target = this.timetable?.courses[targetIndex - 1];
      if (previous?.missingFields.length || target?.missingFields.length) return this.reviewCourses([previousIndex, targetIndex]);
      if (previous && previous === target) return this.setData({ courseError: '上一门课和要去的课不能相同。' });
      if (this.term && previous && target && previous.campus === target.campus && previous.date === target.date &&
          previous.end_time <= target.start_time) {
        return this.setData({ courseError: '两门课都在' + target.campus + '，从' + previous.room + '到' + target.room +
          '无需跨校区乘车。若从校外出发，请清除上一门课并选择出发地。' });
      }
      return this.convertOfficialCourses(previous, target);
    }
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
    this.showCoursePreview(draft, queryError);
  },

  async convertOfficialCourses(previous, target) {
    const timetable = this.timetable;
    if (!timetable) {
      this.setData({ courseError: '课表访问已失效，请重新导入。' });
      return;
    }
    const revision = queryState.readRevision();
    const operation = {};
    this.courseConversion = operation;
    this.setData({ courseBusy: true });
    try {
      const response = await timetableService.convert(timetable, queryState.readForm(), previous, target, {
        query_id: 'Q-COURSE-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
        request_revision: revision + 1,
      });
      if (this.courseConversion !== operation || queryState.readRevision() !== revision) return;
      this.showCoursePreview(response.draft, response.queryError, response.request, response.source);
    } catch (error) {
      if (this.courseConversion !== operation) return;
      if ([403, 410].includes(error.status)) this.expireCourse();
      else this.setData({ courseError: error.message });
    } finally {
      if (this.courseConversion === operation) {
        this.courseConversion = null;
        this.setData({ courseBusy: false });
      }
    }
  },

  showCoursePreview(draft, queryError, request, source = courseInput.source) {
    const { targetIndex, previousIndex, courses } = this.data;
    const minutes = leads[this.data.leadIndex].minutes;
    if (minutes) {
      const adjusted = reserveCampusTime(draft, request, minutes);
      if (adjusted.error) return this.setData({ courseError: adjusted.error });
      draft = adjusted.draft;
      request = adjusted.request;
      queryError = prepareConditions(draft).error || queryError;
    }
    this.courseDraft = { form: draft, revision: queryState.readRevision(), queryError, request, source };
    this.setData({ courseError: queryError || this.courseImportWarning(), coursePreview: {
      route: tripSummary(draft).route,
      startDay: draft.date, endDay: draft.arrivalDate,
      leave: draft.departureIntent === 'now' ? '现在' : draft.time || '待填写',
      deadline: draft.arrivalTime, window: windowLabel(draft),
      campus: places[draft.destinationIndex]?.name.replace(/^同济大学/, ''),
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
    this.setData({ courses, ...calendar(courses, this.data.targetIndex || this.data.previousIndex) });
    this.buildCoursePreview();
  },

  applyCourse() {
    const draft = this.courseDraft;
    if (!draft || this.data.opening || this.data.courseBusy || this.expireCourseIfDue() ||
        draft.revision !== queryState.readRevision()) return;
    this.edit(draft.form);
    this.pendingOfficialCourse = Boolean(draft.queryError && draft.source === timetableService.source);
    if (!draft.queryError) this.openResults(draft.source, draft.request);
    else {
      this.showView('manual');
      this.setData({ error: draft.queryError });
    }
  },

  submit() {
    if (this.data.courseActive && this.expireCourseIfDue()) return;
    if (this.data.timeChoice || this.data.courseChoice || this.data.opening) return;
    this.cancelNatural();
    const { courseSources } = queryState.readForm();
    if (this.pendingOfficialCourse && courseSources.destination && courseSources.latest_arrival_at && this.data.targetIndex) {
      this.showView('course');
      this.buildCoursePreview();
      return;
    }
    this.openResults();
  },

  openResults(inputSource, parsedRequest) {
    if (this.data.opening) return;
    const form = queryState.readForm();
    if (this.data.usingLocation && !activeLocation(form)) this.syncForm();
    const source = inputSource || (Object.keys(form.courseSources).length ? form.timetableSource || courseInput.source : '');
    const payload = parsedRequest || prepareConditions(form);
    const { origin, destination } = payload.conditions || {};
    const synthetic = [origin, destination].some(point => ['O', 'D'].includes(point?.place_id));
    const allowJourneyFallback = config.MODE === 'API' && !synthetic;
    const { request, error, duplicate } = queryState.start(source, payload, allowJourneyFallback);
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
