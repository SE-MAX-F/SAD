import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus, release, tmpdir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const implementation = fileURLToPath(new URL('../../../Implementation/', import.meta.url));
const evidence = fileURLToPath(new URL('./', import.meta.url));
const working = resolve(process.argv[2] ?? 'tmp/q02-devtools');
const project = join(working, 'miniprogram');
const port = Number(process.argv[3] ?? 3100);
assert(Number.isInteger(port) && port > 0 && port <= 65533);
const sameDirectionClones = Number(process.argv[4] ?? 21);
assert(Number.isInteger(sameDirectionClones) && sameDirectionClones >= 0 && sameDirectionClones <= 93);
const queryPort = port + 1;
const base = 'http://127.0.0.1:' + port;
const alternate = 'http://127.0.0.1:' + (port + 2);
const upstream = 'http://127.0.0.1:' + queryPort;
const source = join(implementation, 'query-design/data');
const data = JSON.parse(await readFile(join(source, 'demo-route.json'), 'utf8'));
const fixture = JSON.parse(await readFile(join(source, 'expected/01-timetable-cross-campus.json'), 'utf8'));
const originals = data.plans.filter(plan => plan.coverage_destination === 'CAMPUS-SP');
const otherDirections = data.plans.filter(plan => plan.coverage_destination !== 'CAMPUS-SP');
assert.equal(originals.length, 4);
for (let number = 1; data.plans.length < 100; number++) {
  const templates = number <= sameDirectionClones ? originals : otherDirections;
  const plan = structuredClone(templates[(number - 1) % templates.length]);
  const suffix = '-Q02-' + String(number).padStart(3, '0');
  for (const key of ['plan_id', 'version_id', 'candidate_id', 'itinerary_id']) plan[key] += suffix;
  plan.name += '（Q02 合成 ' + number + '）';
  data.plans.push(plan);
}
assert.equal(new Set(data.plans.map(it => it.plan_id)).size, 100);
const expectedPlans = data.plans.filter(plan => plan.coverage_destination === 'CAMPUS-SP').map(plan => plan.itinerary_id);
assert.equal(expectedPlans.length, originals.length + sameDirectionClones);

await mkdir(working, { recursive: true });
await mkdir(project);
const dataFile = join(working, 'q02-plans.json');
const encoded = JSON.stringify(data);
await writeFile(dataFile, encoded);
const sourceProject = join(implementation, 'miniprogram');
await cp(sourceProject, project, {
  recursive: true,
  filter: from => !/(?:^|[\\/])(?:project\.private\.config\.json|phone\.local\.js|node_modules|tests|tools)(?:$|[\\/])/.test(from),
});
const bench = join(project, 'pages/q02');
await mkdir(bench);
const render = join(project, 'pages/results');
for (const extension of ['js', 'json', 'wxml']) {
  await cp(join(evidence, 'q02-mini/index.' + extension), join(bench, 'index.' + extension));
}
await cp(join(evidence, 'q02-mini/probe.js'), join(render, 'q02-probe.js'));
await writeFile(join(render, 'q02-probe.json'), '{"component":true,"styleIsolation":"apply-shared"}');
await cp(join(render, 'index.wxml'), join(render, 'q02-probe.wxml'));
await cp(join(render, 'index.wxss'), join(render, 'q02-probe.wxss'));
const app = JSON.parse(await readFile(join(project, 'app.json'), 'utf8'));
app.pages.unshift('pages/q02/index');
await writeFile(join(project, 'app.json'), JSON.stringify(app, null, 2));
const configFile = join(project, 'project.config.json');
const config = JSON.parse(await readFile(configFile, 'utf8'));
config.projectname = 'jigo-q02-local';
config.setting.urlCheck = false;
await writeFile(configFile, JSON.stringify(config, null, 2));
await writeFile(join(bench, 'fixture.js'), 'module.exports = ' + JSON.stringify({
  base, alternate, conditions: fixture.query_request_by_duration.conditions, originals: fixture.expected_output,
  expectedPlans,
}) + ';\n');

const scratch = await mkdtemp(join(tmpdir(), 'jigo-q02-'));
const db = join(scratch, 'q02.sqlite');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(JISHICHUFA_|JIGO_|AMAP_|DEEPSEEK_|VOLC_|ARK_|NODE_OPTIONS$|PYTHONPATH$)/i.test(key)));
const child = spawn(process.execPath, ['server.js'], {
  cwd: join(implementation, 'server'), windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...env, PORT: String(queryPort), JISHICHUFA_PLAN_DATA: dataFile, JIGO_FEEDBACK_DB: db, JIGO_MAINTENANCE_DB: db },
});
const exited = once(child, 'close');
const requests = new Map();
let inFlight = 0;
let maximumInFlight = 0;
async function handle(request, response) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
    if (chunks.length > 256) return response.writeHead(413).end();
  }
  const body = Buffer.concat(chunks);
  if (request.method === 'POST' && request.url === '/api/v1/queries') {
    const { query_id } = JSON.parse(body);
    const record = { query_id, entered_at: Date.now(), entrance_port: request.socket.localPort };
    requests.set(query_id, record);
    maximumInFlight = Math.max(maximumInFlight, ++inFlight);
    try {
      const result = await fetch(upstream + request.url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(15_000),
      });
      const bytes = Buffer.from(await result.arrayBuffer());
      record.http_status = result.status;
      response.writeHead(result.status, { 'content-type': 'application/json' }).end(bytes);
    } finally {
      record.completed_at = Date.now();
      inFlight -= 1;
    }
    return;
  }
  if (request.method === 'POST' && request.url === '/q02/report') {
    const payload = JSON.parse(body);
    assert.equal(payload.preflight.outcome, 'correct');
    assert.equal(payload.records.length, 100);
    assert.equal(new Set(payload.records.map(row => row.query_id)).size, 100);
    const observed = payload.records.map(row => requests.get(row.query_id)).filter(Boolean);
    const concurrent = [];
    for (let batch = 1; batch <= 10; batch++) {
      const ids = new Set(payload.records.filter(row => row.batch === batch).map(row => row.query_id));
      const samples = observed.filter(row => ids.has(row.query_id));
      const events = samples.flatMap(row => [[row.entered_at, 1], [row.completed_at, -1]])
        .sort(([a, aDelta], [b, bDelta]) => a - b || aDelta - bDelta);
      let active = 0;
      concurrent.push(Math.max(0, ...events.map(([, delta]) => active += delta)));
    }
    const correct = payload.records.filter(row => row.outcome === 'correct').map(row => row.elapsed_ms).sort((a, b) => a - b);
    const result = {
      git_revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: implementation, encoding: 'utf8' }).trim(),
      platform: process.platform, os_version: release(), cpu_model: cpus()[0].model, logical_cpus: cpus().length,
      memory_bytes: totalmem(), node: process.version, python: execFileSync('python', ['--version'], { encoding: 'utf8' }).trim(),
      network: 'Windows loopback, 微信开发者工具', plans: data.plans.length, matched_plans: expectedPlans.length,
      dataset_sha256: createHash('sha256').update(encoded).digest('hex'), ingress_ports: [port, port + 2], query_port: queryPort,
      client: payload.client, recorded_at: new Date().toISOString(), preflight: payload.preflight,
      maximum_in_flight: maximumInFlight, peak_in_flight_by_batch: concurrent, observed,
      summary: {
        requests: payload.records.length, correct: correct.length,
        within_3s_correct: correct.filter(time => time <= 3000).length,
        p95_ms: correct.length ? correct[Math.ceil(correct.length * 0.95) - 1] : null,
      },
      records: payload.records,
    };
    await writeFile(join(working, 'q02-run.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify({ ...result.summary, concurrent }));
    return response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result.summary));
  }
  response.writeHead(404).end();
}

const proxies = [port, port + 2].map(entrance => ({ entrance, server: createServer((req, res) => {
  handle(req, res).catch(error => {
    console.error(error.message);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
}) }));
try {
  const ready = new Promise(resolve => child.stdout.on('data', bytes => {
    if (bytes.toString().includes(upstream)) resolve(true);
  }));
  assert(await Promise.race([ready, exited.then(() => false), delay(5000, false, { ref: false })]), '查询服务未启动');
  const health = await fetch(upstream + '/health', { signal: AbortSignal.timeout(3000) });
  assert.equal((await health.json()).status, 'ok');
  await Promise.all(proxies.map(({ entrance, server }) => {
    server.listen(entrance, '127.0.0.1');
    return once(server, 'listening');
  }));
  console.log('在微信开发者工具导入 ' + project + ' 并点击「开始 Q02 测量」。');
  await new Promise((resolve, reject) => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
    child.once('close', () => reject(new Error('查询进程已退出')));
  });
} finally {
  for (const { server } of proxies) server.close();
  child.kill();
  await exited;
  await rm(scratch, { recursive: true, force: true });
}
