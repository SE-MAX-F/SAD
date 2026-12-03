const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const base = join(__dirname, '../../query-design/samples/normal');
const read = (name) => JSON.parse(readFileSync(join(base, name), 'utf8'));
const fixture = { request: read('query-request.json'), response: read('expected-response.json') };
const output = '// 由 tools/sync-fixture.cjs 从团队 normal 样例生成。\nmodule.exports = ' +
  JSON.stringify(fixture, null, 2) + ';\n';
writeFileSync(join(__dirname, '../fixtures/normal.js'), output);
