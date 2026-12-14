const config = require('../../config/runtime');
const {
  places, identities, preferenceLabels, initialForm, normalForm, scheduledTime, nowConflict, nowPatch, clearDeparturePatch,
} = require('../../domain/conditions');
const { naturalInput, courseInput, parseNatural, apiNaturalSource } = require('../../services/inputs');
const { validCoordinates } = require('../../domain/coordinates');
const { courseLabel } = require('../../domain/timetable');
const { createNaturalFlow } = require('../../state/natural');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');
const timetableService = require('../../services/timetables');
const hasCredential = (text) => /\b(?:sk-[a-z0-9_-]{20,}|bearer\s+[a-z0-9._-]{24,})\b/i.test(text);

const preferenceOptions = Object.entries(preferenceLabels).map(([key, label]) => ({ key, label }));
const courseFields = { date: '上课日期', start_time: '上课时间', end_time: '下课时间', campus_code: '校区' };
const courseCampuses = courseInput.campuses;
const courseImportFields = { ...courseFields, campus: '校区', room: '教室', course_name: '课程名称' };
function courseImportIssue(issue) {
  const position = timetableService.courseIssueIndex(issue);
  return position ? `第 ${position.index + 1} 条 · ${courseImportFields[position.field]} · ${issue.message}` : issue.message;
}
const allPlaces = [{ name: '请选择', index: -1 }, ...places.map(({ name }, index) => ({ name, index }))];
const travelPlaces = allPlaces.filter(item => item.index < 0 || !['O', 'D'].includes(places[item.index].place_id));
function placePicker(form, withExamples) {
  const hasExample = [form.originIndex, form.destinationIndex].some(index => ['O', 'D'].includes(places[index]?.place_id));
  const choices = withExamples || hasExample ? allPlaces : travelPlaces;
  const selected = index => Math.max(0, choices.findIndex(item => item.index === index));
  return { placeOptions: choices, originPicker: selected(form.originIndex), destinationPicker: selected(form.destinationIndex),
    originName: places[form.originIndex]?.name || '请选择', destinationName: places[form.destinationIndex]?.name || '请选择' };
}
const preferenceSummary = (form) =>
  (form.preferences.length ? form.preferences.map((key) => preferenceLabels[key]).join(' → ') :
    form.preferenceNotes.map((key) => preferenceLabels[key]).join('、')) || '按耗时';

function tripSummary(form) {
  const place = index => places[index]?.name.replace(/^同济大学/, '') || '待补充';
  const departure = form.departureIntent === 'now' ? '现在出发' :
    [form.date, form.time || '时间待补充', form.departureMode === 'earliest' ? '最早可离开' : '出发'].filter(Boolean).join(' ');
  const limit = form.arrivalTime ? [form.arrivalDate !== form.date && form.arrivalDate, form.arrivalTime, '前到达']
    .filter(Boolean).join(' ') : '';
  return { route: place(form.originIndex) + ' → ' + place(form.destinationIndex),
    time: [departure, limit].filter(Boolean).join('，') };
}

Page({
  data: {
    mode: config.MODE,
    ...placePicker(queryState.readForm(), config.MODE === 'MOCK'),
    showTools: config.MODE === 'MOCK',
    identities,
    defaultIdentity: 0,
    identityError: '',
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
    courseChoice: null,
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
    courseOptions: [],
    previousIndex: 0,
    targetIndex: 0,
    coursePreview: null,
    courseMissing: [],
    courseError: '',
    form: queryState.readForm(),
    locating: false,
    locationStatus: '',
    locationMessage: '',
    error: '',
    healthMessage: '',
    checkingHealth: false,
    opening: false,
  },

  onLoad() {
    this.setData({ defaultIdentity: queryState.readDefaultIdentity() });
    if (config.MODE === 'API') this.natural = createNaturalFlow(queryState, parseNatural);
  },

  onShow() {
    this.expireCourseIfDue();
    this.syncForm({ opening: false });
  },

  onUnload() {
    this.natural?.cancel();
    this.locationRequest = null;
    this.locationFix = null;
    this.healthOperation = null;
    this.intentOperation = null;
    this.timetableOperation = null;
    this.courseConversion = null;
  },

  newQuery() {
    this.locationFix = null;
    this.cancelNatural();
    this.timetableOperation = null;
    this.pendingOfficialCourse = false;
    this.courseRepairs = null;
    this.clearPreview();
    if (this.data.importStatus === 'loading') {
      this.setData({ importStatus: 'idle', importMessage: '' });
    }
    queryState.reset();
    if (config.MODE === 'API') this.natural = createNaturalFlow(queryState, parseNatural);
    // 保留已导入课表，取消正在使用的课次和时间限制。
    this.syncForm({
      defaultIdentity: queryState.readDefaultIdentity(), identityError: '',
      naturalEnabled: false, naturalText: '', previousIndex: 0, targetIndex: 0, showTools: config.MODE === 'MOCK',
      courseJson: '', importIssues: [], courseRepairPending: false, error: '', opening: false, locationStatus: '', locationMessage: '',
    });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },

  syncForm(data = {}) {
    const form = queryState.readForm();
    const withExamples = config.MODE === 'MOCK' || (data.showTools ?? this.data.showTools) ||
      (data.naturalEnabled ?? this.data.naturalEnabled);
    this.setData({ form, ...placePicker(form, withExamples), preferenceSummary: preferenceSummary(form), ...data });
  },

  toggleTools() {
    this.syncForm({ showTools: !this.data.showTools });
  },

  edit(patch) {
    if (Object.prototype.hasOwnProperty.call(patch, 'originIndex')) this.clearLocation();
    this.cancelNatural();
    queryState.edit(patch);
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
    if (selected) this.edit({ [event.currentTarget.dataset.field]: selected.index });
  },

  clearLocation() {
    this.locationFix = null;
    this.setData({ locationStatus: '', locationMessage: '' });
  },

  locateOrigin() {
    if (this.locationRequest || this.data.opening || this.data.courseChoice || this.data.timeChoice) return;
    const operation = {};
    const revision = queryState.readRevision();
    this.locationRequest = operation;
    this.locationFix = null;
    this.setData({ locating: true, locationStatus: 'loading', locationMessage: '' });
    const finish = (point, denied = false) => {
      if (this.locationRequest !== operation) return;
      this.locationRequest = null;
      if (revision !== queryState.readRevision()) {
        this.setData({ locating: false, locationStatus: '', locationMessage: '' });
        return;
      }
      if (!point || !validCoordinates(point.latitude, point.longitude)) {
        this.setData({ locating: false, locationStatus: denied ? 'denied' : 'failed',
          locationMessage: denied ? '未授权定位，请手动选择出发地。' : '未取得当前位置，请手动选择出发地。' });
        return;
      }
      // 查询只接受收录地点。真实坐标仅留在当前页面内存中。
      this.locationFix = { latitude: point.latitude, longitude: point.longitude, coordinate_system: 'GCJ-02' };
      this.setData({ locating: false, locationStatus: 'located',
        locationMessage: '已取得当前位置。当前线路按收录地点查询，请手动选择出发地。' });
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
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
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
    this.syncForm({ naturalEnabled: true, naturalText: '' });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },

  enableApiNatural() {
    this.cancelNatural();
    this.natural = createNaturalFlow(queryState, parseNatural);
    this.syncForm({ naturalEnabled: false, naturalText: '' });
  },

  cancelNatural() {
    this.intentOperation = null;
    this.natural?.cancel();
    this.setData({ parsing: false, question: '', answer: '', naturalError: '', timeChoice: null, courseChoice: null });
  },

  chooseExample(event) {
    this.cancelNatural();
    this.setData({ naturalText: naturalInput.examples[event.currentTarget.dataset.key] });
  },

  changeNaturalText(event) {
    this.cancelNatural();
    if (hasCredential(event.detail.value)) {
      this.setData({ naturalText: '', naturalError: '输入中包含访问凭据，已清除。请填写出行需求。' });
      return;
    }
    this.setData({ naturalText: event.detail.value });
  },

  changeAnswer(event) {
    this.natural?.reviseAnswer();
    if (hasCredential(event.detail.value)) {
      this.setData({ answer: '', parsing: false, naturalError: '输入中包含访问凭据，已清除。' });
      return;
    }
    this.setData({ answer: event.detail.value, parsing: false, naturalError: '' });
  },

  async sendNatural() {
    if (!this.natural || this.data.parsing || this.data.opening || this.data.timeChoice || this.data.courseChoice) return;
    const text = (this.data.question ? this.data.answer : this.data.naturalText).trim();
    if (!text) return;
    if (hasCredential(text)) {
      this.cancelNatural();
      this.setData({ naturalText: '', naturalError: '输入中包含访问凭据，已清除。' });
      return;
    }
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
      this.setData({ courseChoice: {
        original: tripSummary(queryState.readForm()), proposed: tripSummary(result.courseConflict.patch),
        needsInput: Boolean(result.courseConflict.question),
      } });
      return;
    }
    if (result.chooseNow) {
      this.requestNow(naturalInput.source);
      return;
    }
    this.continueNatural(result, source);
  },

  resolveCourseChoice(event) {
    if (!this.data.courseChoice || this.data.opening) return;
    const action = event.currentTarget.dataset.action;
    if (action !== 'release') {
      this.cancelNatural();
      if (action === 'keep') this.submit();
      return;
    }
    const result = this.natural.acceptAlternative();
    if (result.stale) {
      this.cancelNatural();
      return;
    }
    this.pendingOfficialCourse = false;
    this.setData({ courseChoice: null, previousIndex: 0, targetIndex: 0 });
    this.continueNatural(result, apiNaturalSource);
  },

  continueNatural(result, source) {
    this.clearPreview();
    this.syncForm({ question: result.question?.text || '', answer: '', error: '' });
    if (result.ready) this.openResults(source, result.request);
  },

  loadCourses(event) {
    this.cancelNatural();
    this.timetableOperation = null;
    this.timetable = null;
    this.pendingOfficialCourse = false;
    this.courseRepairs = null;
    this.clearAppliedOfficialCourse();
    const courses = courseInput.load(event.currentTarget.dataset.sample);
    this.syncForm({
      courseMode: 'fixture', courseImportSource: '团队合成课表', importIssues: [],
      importStatus: 'idle', importMessage: '', activeCourseImport: null, courseRepairPending: false,
      courses, courseOptions: [{ label: '请选择' }, ...courses.map((course) => ({ label: courseLabel(course) }))],
      previousIndex: 0, targetIndex: 0,
    });
    this.clearPreview();
    wx.pageScrollTo?.({ selector: '#course-entry', duration: 0 });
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
    const demo = Boolean(event.currentTarget.dataset.sample);
    return this.importCourseData(
      () => demo ? courseInput.load('complete') : timetableService.parseCourseJson(this.data.courseJson),
      demo ? '团队演示课表' : '手动导入课次',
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

  async importCourseData(readCourses, source, repair = false) {
    if (this.timetableOperation) return;
    this.expireCourseIfDue();
    if (repair && !this.timetable) return;
    const existingRows = repair ? this.timetable.courses : undefined;
    this.cancelNatural();
    this.clearPreview();
    const operation = {};
    const previousImport = { importStatus: this.data.importStatus, importMessage: this.data.importMessage };
    this.timetableOperation = operation;
    this.setData({ courseBusy: true, courseError: '', importStatus: 'loading', importMessage: '' });
    try {
      const courses = await readCourses(operation);
      if (this.timetableOperation !== operation) return;
      if (!courses) {
        this.setData({ ...previousImport, courseError: previousImport.importMessage });
        return;
      }
      const timetable = await timetableService.importCourses(courses, existingRows);
      if (this.timetableOperation !== operation) return;
      this.clearAppliedOfficialCourse();
      this.timetable = timetable;
      this.courseRepairs = null;
      this.syncForm({
        courseMode: 'official', courseImportSource: source, courses: timetable.courses,
        activeCourseImport: { source, importedAt: timetable.imported_at },
        ...(repair ? { courseJson: JSON.stringify(courses, null, 2) } : { previousIndex: 0, targetIndex: 0 }),
        courseRepairPending: false, importStatus: 'succeeded', importMessage: '',
        courseOptions: [{ label: '请选择' }, ...timetable.courses.map(course => ({
          label: (course.missingFields.length ? '待补充 · ' : '') + courseLabel(course),
        }))],
        importIssues: (timetable.field_issues || []).map(courseImportIssue),
      });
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
    this.timetable = null;
    this.courseRepairs = null;
    this.clearAppliedOfficialCourse();
    this.clearPreview();
    const message = '课表访问已失效，请重新导入。';
    this.syncForm({ activeCourseImport: null, courses: [], courseOptions: [], courseMode: '', courseImportSource: '',
      previousIndex: 0, targetIndex: 0, courseRepairPending: false,
      ...(this.timetableOperation ? {} : { importStatus: 'expired', importMessage: message }), courseError: message });
  },

  changeOfficialCourseField(event) {
    if (this.data.courseBusy || this.expireCourseIfDue()) return;
    const { id, field } = event.currentTarget.dataset;
    const row = this.timetable?.courses.find(course => course.entryId === id);
    if (!row?.missingFields.includes(field)) return;
    const value = String(event.detail.value ?? '').trim();
    const change = field === 'campus' ? { campus: value, campus_code: null } : { [field]: value };
    this.courseRepairs ??= {};
    this.courseRepairs[row.inputIndex] = { ...this.courseRepairs[row.inputIndex], ...change };
    this.setData({ courseRepairPending: true });
  },

  saveCourseRepairs() {
    if (!this.courseRepairs || !this.timetable) return;
    const courses = this.timetable.input.map((row, index) => ({ ...row, ...this.courseRepairs[index] }));
    const source = this.data.courseImportSource;
    return this.importCourseData(() => courses, source, true);
  },

  changeCourse(event) {
    this.setData({ [event.currentTarget.dataset.field]: Number(event.detail.value) });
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
      const missing = [previous, target].filter(Boolean).flatMap(course => course.missingFields.map(field => ({
        id: course.entryId, key: course.entryId + '-' + field, field, label: courseImportFields[field],
        course: courseLabel(course), value: course[field] ?? '',
      })));
      if (missing.length) {
        const labels = [...new Set(missing.map(item => item.label))].join('、');
        this.setData({ officialCourseMissing: missing, courseError: '所选课次需补充' + labels + '，补齐后再生成条件。' });
        return;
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
    this.courseDraft = { form: draft, revision: queryState.readRevision(), queryError, request, source };
    this.setData({ courseError: queryError || this.courseImportWarning(), coursePreview: {
      route: tripSummary(draft).route,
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
    if (!draft || this.data.opening || this.data.courseBusy || this.expireCourseIfDue() ||
        draft.revision !== queryState.readRevision()) return;
    this.edit(draft.form);
    this.pendingOfficialCourse = Boolean(draft.queryError && draft.source === timetableService.source);
    if (!draft.queryError) this.openResults(draft.source, draft.request);
    else this.setData({ error: draft.queryError });
  },

  submit() {
    if (this.expireCourseIfDue()) return;
    if (this.data.timeChoice || this.data.courseChoice || this.data.opening) return;
    this.cancelNatural();
    if (this.pendingOfficialCourse && queryState.readForm().courseSources.destination && this.data.targetIndex) {
      this.buildCoursePreview();
      return;
    }
    this.openResults();
  },

  openResults(inputSource, parsedRequest) {
    if (this.data.opening) return;
    const form = queryState.readForm();
    const source = inputSource || (Object.keys(form.courseSources).length ? form.timetableSource || courseInput.source : '');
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
