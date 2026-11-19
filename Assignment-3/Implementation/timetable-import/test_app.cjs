/* Course rows must distinguish a supplied campus name from a verified match. */
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'static', 'app.js'), 'utf8');
const end = source.indexOf('async function load()');
assert(end > 0, 'Course rendering must be available before page loading.');

function element() {
  return {textContent: '', value: '', children: [],
    replaceChildren() {this.children = [];},
    append(...items) {this.children.push(...items);}};
}

function campusCell(session) {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    createElement: element
  };
  const context = vm.createContext({document});
  vm.runInContext(source.slice(0, end), context);
  const result = {courses: [{name: '合成课程', campus: '四平路校区', room: '',
    sessions: [{kind: 'period', weekday: 1, period_start: 1, period_end: 2, weeks: [1], ...session}]}]};
  vm.runInContext(`result = ${JSON.stringify(result)}; renderCourses();`, context);
  return elements.get('courses').children[0].children[3].textContent;
}

test('verified campus is displayed by its matched name', () => {
  assert.equal(campusCell({campus_code: '3', campus_name: '嘉定校区', campus_state: 'resolved'}), '嘉定校区');
});

test('unknown code with a known name remains visibly pending review', () => {
  const text = campusCell({campus_code: 'UNKNOWN', campus_name: '嘉定校区', campus_state: 'unmapped'});
  assert.match(text, /待核对/);
  assert.match(text, /UNKNOWN/);
  assert.match(text, /嘉定校区/);
});

test('conflicting session campus is not replaced by the course campus', () => {
  const text = campusCell({campus_code: '3', campus_name: '', campus_state: 'conflict'});
  assert.match(text, /待核对/);
  assert.match(text, /编号 3/);
  assert.doesNotMatch(text, /四平路校区/);
});
