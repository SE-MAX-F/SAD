const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const read = (path) => JSON.parse(readFileSync(join(__dirname, '..', '..', path), 'utf8'));

function save(name, fixture) {
  const source = name === 'normal' ? 'normal' : '跨校区课次与查询';
  const output = '// 由 tools/sync-fixture.cjs 从团队 ' + source + ' 样例生成。\nmodule.exports = ' +
    JSON.stringify(fixture, null, 2) + ';\n';
  writeFileSync(join(__dirname, '../fixtures', name + '.js'), output);
}

save('normal', {
  request: read('query-design/samples/normal/query-request.json'),
  response: read('query-design/samples/normal/expected-response.json'),
});

const courseSample = read('timetable-mapping/samples/cross-campus/courses.json');
const querySample = read('query-design/data/expected/01-timetable-cross-campus.json');
const { origin, destination } = querySample.query_request_by_duration.conditions;
save('courses-v1', {
  version: 'courses-v1',
  courses: courseSample.imported_courses,
  campusPlaces: { '3': origin, '1': destination },
});
