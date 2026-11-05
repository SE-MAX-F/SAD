const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../../../..');
const files = [
  'Assignment-2/交互与界面设计.md',
  'Assignment-2/Models/README.md',
  'Assignment-2/docs/references/交互与微信平台_参考资料评注.md',
  'Assignment-2/Prototypes/README.md',
  'Assignment-2/Prototypes/high-fi/README.md',
  'Assignment-2/Prototypes/high-fi/design-notes.md',
];
let checked = 0;
const failures = [];
for (const relative of files) {
  const file = path.join(root, relative);
  const content = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  for (const match of content.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const link = match[1].split('#')[0];
    if (!link || /^[a-z][a-z\d+.-]*:/i.test(link)) continue;
    checked++;
    const target = path.resolve(path.dirname(file), decodeURIComponent(link));
    if (!fs.existsSync(target)) failures.push(`${relative}: ${link}`);
  }
}
for (const failure of failures) console.error(failure);
console.log(`Markdown local links: ${checked - failures.length} PASS, ${failures.length} FAIL`);
if (failures.length) process.exitCode = 1;
