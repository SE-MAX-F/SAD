(function () {
  'use strict';
  try {
    const data = window.TongjiCourseExtractor.extract(window);
    document.getElementById('jt-timetable-export')?.remove();
    const host = document.createElement('div'); host.id = 'jt-timetable-export';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#172e3955;display:grid;place-items:center';
    const shadow = host.attachShadow({mode: 'open'});
    const style = document.createElement('style');
    style.textContent = 'section{font:14px/1.7 "Microsoft YaHei",sans-serif;color:#203a35;background:white;border-radius:14px;padding:26px;width:min(610px,85vw);max-height:82vh;overflow:auto;box-shadow:0 20px 80px #0003}h2{margin:0 0 8px;font-size:23px}p{margin:8px 0;color:#526c63}.counts{font-size:20px;color:#237564;font-weight:bold}.note{background:#f1f6f3;padding:12px;border-radius:8px}ul{max-height:180px;overflow:auto;padding-left:23px}button{font:inherit;border:0;border-radius:7px;padding:10px 18px;cursor:pointer;background:#247567;color:white;margin:12px 9px 0 0}.close{background:#edf2f0;color:#38534b}.warning{color:#99612b}small{color:#6e817a}';
    shadow.append(style);
    const section = document.createElement('section'); section.setAttribute('role', 'dialog'); section.setAttribute('aria-label', '课表提取结果'); shadow.append(section);
    function line(tag, text, className) {const element = document.createElement(tag); element.textContent = text; if (className) element.className = className; section.append(element); return element;}
    line('h2', '课表已提取'); line('p', data.calendar.name);
    line('p', data.inspection.course_count + ' 门课程 · ' + data.inspection.structured_session_count + ' 个结构化课次', 'counts');
    const coreMissing = data.inspection.missing_course_names + data.inspection.missing_weekday + data.inspection.missing_period_start + data.inspection.missing_period_end + data.inspection.missing_weeks;
    line('p', coreMissing ? '有 ' + coreMissing + ' 项课程名称或课次字段缺失，导入本地页面后查看具体提示。' : '课程名称、课次星期、起止节次和教学周字段齐全。', coreMissing ? 'warning' : 'note');
    if (data.inspection.courses_without_structured_sessions) line('p', data.inspection.courses_without_structured_sessions + ' 门课程没有结构化课次，已保留其时间文本。', 'warning');
    if (data.inspection.sessions_without_readable_room) line('p', data.inspection.sessions_without_readable_room + ' 个课次未提供可读教室名称。', 'warning');
    if (data.inspection.courses_without_campus) line('p', data.inspection.courses_without_campus + ' 门课程未提供校区。', 'warning');
    if (!data.inspection.semester_start_available) line('p', '页面未提供学期起始日，本次保留教学周和节次，具体日期由后续校历补齐。');
    const list = document.createElement('ul');
    data.courses.forEach((course, index) => {const item = document.createElement('li'); item.textContent = (index + 1) + '. ' + (course.courseName || '课程名称缺失'); list.append(item);}); section.append(list);
    line('p', '核对课程数量和名称后下载，再回到本地页面选择该文件导入。');
    const download = line('button', '下载课表 JSON'); download.type = 'button';
    download.onclick = function () {
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
      const link = document.createElement('a'); link.href = url; link.download = 'tongji-timetable-' + new Date().toISOString().slice(0, 10) + '.json';
      shadow.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 15000);
    };
    const close = line('button', '关闭', 'close'); close.type = 'button'; close.onclick = () => host.remove();
    line('p', '只读取本页课程，不发送网络请求；文件不含校园密码、登录令牌、姓名或学号。');
    document.body.append(host);
  } catch (error) {window.alert('课表提取：' + error.message);}
})();
