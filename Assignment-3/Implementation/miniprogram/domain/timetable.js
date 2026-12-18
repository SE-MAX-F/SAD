const { places, scheduledTime, prepareConditions } = require('./conditions');

function courseLabel(course) {
  const time = (course.start_time || '上课时间缺项') + '–' + (course.end_time || '下课时间缺项');
  return [course.course_name, course.date, time, course.campus, course.room || '教室未提供',
    course.manuallySupplemented ? '有手动补充' : ''].filter(Boolean).join(' · ');
}
function missingFields(course, timeField, referencePlace) {
  const fields = [];
  if (!scheduledTime(course.date, '00:00')) fields.push('date');
  if (!scheduledTime('2026-01-01', course[timeField])) fields.push(timeField);
  if (!referencePlace || (course.campus && course.campus !== referencePlace.name &&
      course.campus !== referencePlace.name.replace(/^同济大学/, ''))) fields.push('campus_code');
  return fields;
}

function generateCourseForm(courses, previousId, targetId, form, campusPlaces) {
  const target = courses.find((course) => course.course_session_id === targetId);
  const previous = courses.find((course) => course.course_session_id === previousId);
  if (!target || (previousId && !previous) || target === previous) return { error: '请选择不同的有效课次。' };

  const ends = previous ? [[previous, 'end_time'], [target, 'start_time']] : [[target, 'start_time']];
  const missing = ends.flatMap(([course, field]) => missingFields(course, field, campusPlaces[course.campus_code])
    .map((key) => ({ id: course.course_session_id, course: courseLabel(course), field: key })));
  if (missing.length) return { missing };
  if (previous && (previous.date !== target.date || previous.end_time > target.start_time)) {
    return { error: '请选择同日、按上课顺序排列且时段不重叠的两门课。' };
  }
  if (previous) {
    const sameDay = courses.filter((course) => course.date === target.date);
    // 缺上课钟点时仍按已导入的课次顺序核对相邻关系。
    if (sameDay.every((course) => scheduledTime(course.date, course.start_time))) {
      sameDay.sort((left, right) => left.start_time.localeCompare(right.start_time));
    }
    if (sameDay.indexOf(previous) + 1 !== sameDay.indexOf(target)) {
      return { error: '请选择同日课次列表中相邻的两门课。' };
    }
  }

  const targetLabel = courseLabel(target);
  const courseSources = { ...form.courseSources, destination: targetLabel, latest_arrival_at: targetLabel };
  const draft = {
    ...form, destinationPoint: null, destinationIndex: places.indexOf(campusPlaces[target.campus_code]),
    arrivalDate: target.date, arrivalTime: target.start_time, courseSources,
  };
  if (previous) {
    const previousLabel = courseLabel(previous);
    Object.assign(draft, {
      originPoint: null, originIndex: places.indexOf(campusPlaces[previous.campus_code]), date: previous.date, time: previous.end_time,
      departureIntent: 'scheduled', departureMode: 'earliest', departureOrigin: 'course',
      departureCleared: false, courseLowerBound: scheduledTime(previous.date, previous.end_time),
    });
    Object.assign(courseSources, { origin: previousLabel, departure_at: previousLabel, departure_mode: previousLabel });
  } else if (form.departureIntent === 'now' && form.departureOrigin === 'default') {
    const shanghaiDate = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    if (target.date !== shanghaiDate) {
      draft.departureIntent = 'scheduled';
      draft.date = '';
      draft.time = '';
    }
  }
  return { draft, queryError: prepareConditions(draft).error };
}

// 只收紧本次查询的到校期限。每次从原课次换算，保留课程本身的上课时间。
function reserveCampusTime(draft, request, minutes) {
  if (!minutes) return { draft, request };
  const start = scheduledTime(draft.arrivalDate, draft.arrivalTime);
  if (!start) return { error: '请先补齐目标课的日期和上课时间。' };
  const local = new Date(Date.parse(start) + (480 - minutes) * 60000).toISOString();
  const arrivalDate = local.slice(0, 10);
  const arrivalTime = local.slice(11, 16);
  const deadline = scheduledTime(arrivalDate, arrivalTime);
  if (draft.courseLowerBound && draft.courseLowerBound > deadline) {
    return { error: '预留后，到校期限早于上一门课的下课时间。请减少提前量或更换课次。' };
  }
  const courseSources = { ...draft.courseSources };
  if (courseSources.latest_arrival_at) courseSources.latest_arrival_at += ' · 提前' + minutes + '分钟到校';
  return {
    draft: { ...draft, arrivalDate, arrivalTime, courseSources },
    request: request && { ...request, conditions: { ...request.conditions, latest_arrival_at: deadline } },
  };
}

module.exports = { courseLabel, generateCourseForm, reserveCampusTime };
