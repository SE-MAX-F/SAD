import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { cpus, freemem, release, tmpdir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const implementation = fileURLToPath(new URL('../../../Implementation/', import.meta.url));
const dataFile = join(implementation, 'query-design/data/demo-route.json');
const fixtureFile = join(implementation, 'query-design/data/expected/01-timetable-cross-campus.json');
const [outputArgument, portArgument = '3100'] = process.argv.slice(2);
const port = Number(portArgument);
if (!outputArgument || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('用法：node query-concurrency.mjs <新输出目录> [空闲端口]');
}
const output = resolve(outputArgument);
const base = 'http://127.0.0.1:' + port;
const timeoutMs = 15_000;
const intervalMs = 100;
const runId = randomUUID();
const data = await readFile(dataFile, 'utf8');
const fixtureJson = await readFile(fixtureFile, 'utf8');
const fixture = JSON.parse(fixtureJson);
const expected = fixture.expected_output;
const expectedRanking = expected.ranking_by_duration.ranked;
const expectedPlans = Object.keys(expected.candidates).sort();
const sha256 = value => createHash('sha256').update(value).digest('hex');
const round = value => Math.round(value * 1000) / 1000;

async function query(suffix, batch) {
  const request = { ...fixture.query_request_by_duration, query_id: 'Q-' + runId + '-' + suffix };
  const started_at = new Date().toISOString();
  const start = performance.now();
  let status = null;
  let body = null;
  let transport = null;
  try {
    const response = await fetch(base + '/api/v1/queries', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    });
    status = response.status;
    body = await response.json();
  } catch (error) {
    transport = error.name;
  }
  const elapsed_ms = round(performance.now() - start);
  const ended_at = new Date().toISOString();
  const applicable = (body?.candidate_outcomes ?? [])
    .filter(candidate => candidate.state === 'applicable')
    .map(({ plan_id, itinerary }) => ({
      plan_id, itinerary_id: itinerary.itinerary_id, arrive_at: itinerary.arrive_at,
    }));
  const ranking = body?.ranking?.ranked ?? [];
  const mismatch = [];
  if (body?.query_id !== request.query_id || body?.request_revision !== request.request_revision) mismatch.push('request');
  if (body?.coverage_complete !== expected.coverage_complete) mismatch.push('coverage');
  if (!isDeepStrictEqual(ranking, expectedRanking) || !isDeepStrictEqual(body?.ranking?.unranked, [])) mismatch.push('ranking');
  if (!isDeepStrictEqual(applicable.map(row => row.plan_id).sort(), expectedPlans)
      || !applicable.every(row => row.arrive_at === expected.candidates[row.plan_id]?.arrive_at)
      || !isDeepStrictEqual(applicable.map(row => row.itinerary_id).sort(), [...expectedRanking].sort())) mismatch.push('applicable');
  let outcome;
  if (transport === 'TimeoutError' || transport === 'AbortError') outcome = 'timeout';
  else if (transport || status !== 200 || body?.overall_state === 'service_failed') outcome = 'failure';
  else if (body?.overall_state === 'no_match') outcome = 'no_match';
  else outcome = body?.overall_state === expected.overall_state && mismatch.length === 0 ? 'correct' : 'incorrect';
  return {
    batch, query_id: request.query_id, started_at, ended_at, elapsed_ms, http_status: status,
    state: body?.overall_state ?? null, response_query_id: body?.query_id ?? null,
    response_revision: body?.request_revision ?? null, result_id: body?.result_id ?? null,
    coverage_complete: body?.coverage_complete ?? null, outcome, ranking, applicable, mismatch, transport,
  };
}

function cpuTotals() {
  let idle = 0;
  let total = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

async function runGroup(concurrency) {
  const records = [];
  const resources = [];
  let previous = cpuTotals();
  const start = performance.now();
  const sample = () => {
    const current = cpuTotals();
    const delta = current.total - previous.total;
    resources.push({
      elapsed_ms: round(performance.now() - start),
      cpu_percent: delta > 0 ? round(100 * (1 - (current.idle - previous.idle) / delta)) : null,
      memory_used_bytes: totalmem() - freemem(),
    });
    previous = current;
  };
  const timer = setInterval(sample, intervalMs);
  let wallMs;
  try {
    for (let batch = 1; batch <= 100 / concurrency; batch++) {
      const requests = Array.from({ length: concurrency }, (_, index) =>
        query(concurrency + '-' + batch + '-' + (index + 1), batch));
      records.push(...await Promise.all(requests));
    }
    wallMs = round(performance.now() - start);
    sample();
  } finally {
    clearInterval(timer);
  }
  const counts = Object.fromEntries(['correct', 'incorrect', 'no_match', 'failure', 'timeout'].map(
    outcome => [outcome, records.filter(record => record.outcome === outcome).length],
  ));
  const times = records.filter(record => record.outcome === 'correct').map(record => record.elapsed_ms).sort((a, b) => a - b);
  const cpuSamples = resources.map(row => row.cpu_percent).filter(value => value !== null);
  const statistics = {
    concurrency, rounds: 100 / concurrency, requests: records.length, wall_ms: wallMs, counts,
    mean_ms: times.length ? round(times.reduce((sum, value) => sum + value, 0) / times.length) : null,
    p95_ms: times.length ? times[Math.ceil(times.length * 0.95) - 1] : null,
    correct_percent: round(100 * counts.correct / records.length),
    correct_within_3000_ms_percent: round(100 * times.filter(value => value <= 3000).length / records.length),
    effective_requests_per_second: round(1000 * counts.correct / wallMs),
    cpu_peak_percent: cpuSamples.length ? Math.max(...cpuSamples) : null,
    memory_peak_mib: round(Math.max(...resources.map(row => row.memory_used_bytes)) / 1024 ** 2),
    resource_samples: resources.length,
  };
  await writeJson('group-' + concurrency + '.json', { statistics, records, resources });
  return statistics;
}

async function writeJson(file, value) {
  await writeFile(join(output, file), JSON.stringify(value, null, 2) + '\n');
}

const portCheck = createServer();
portCheck.listen(port, '127.0.0.1');
await once(portCheck, 'listening');
portCheck.close();
await once(portCheck, 'close');

const metadata = {
  git_revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: implementation, encoding: 'utf8' }).trim(),
  environment: {
    platform: process.platform, version: release(), cpu_model: cpus()[0].model,
    logical_cpu_count: cpus().length, memory_total_bytes: totalmem(), node: process.version,
    python: execFileSync('python', ['--version'], { encoding: 'utf8' }).trim(),
  },
  port, timeout_ms: timeoutMs, resource_interval_ms: intervalMs,
  plan_count: JSON.parse(data).plans.length, plan_sha256: sha256(data), fixture_sha256: sha256(fixtureJson),
  request: fixture.query_request_by_duration, run_id: runId, started_at: new Date().toISOString(),
};

await mkdir(output);
const scratch = await mkdtemp(join(tmpdir(), 'jigo-query-bench-'));
const database = join(scratch, 'bench.sqlite');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(JISHICHUFA_|JIGO_|AMAP_|DEEPSEEK_|VOLC_|ARK_|NODE_OPTIONS$|PYTHONPATH$)/i.test(key)));
const child = spawn(process.execPath, ['server.js'], {
  cwd: join(implementation, 'server'),
  env: { ...env, PORT: String(port), JISHICHUFA_PLAN_DATA: dataFile, JIGO_FEEDBACK_DB: database, JIGO_MAINTENANCE_DB: database },
  stdio: ['ignore', 'pipe', 'inherit'],
  windowsHide: true,
});
const exited = once(child, 'close');
try {
  let output = '';
  const listening = new Promise(resolve => child.stdout.on('data', buffer => {
    output += buffer.toString();
    if (output.includes(base)) resolve(true);
  }));
  const ready = await Promise.race([listening, exited.then(() => false), delay(5000, false, { ref: false })]);
  if (!ready) throw new Error('实验实例未在指定端口启动。');
  const health = await fetch(base + '/health', { signal: AbortSignal.timeout(3000) });
  if (!health.ok || (await health.json()).status !== 'ok') throw new Error('实验实例健康检查失败。');
  const preflight = await query('preflight', 0);
  await writeJson('preflight.json', preflight);
  if (preflight.outcome !== 'correct') throw new Error('单条预检与基准不符，详见 preflight.json。');
  const groups = [];
  for (const concurrency of [1, 5, 10, 20]) {
    const result = await runGroup(concurrency);
    groups.push(result);
    console.log(JSON.stringify(result));
  }
  await writeJson('summary.json', { ...metadata, finished_at: new Date().toISOString(), groups });
} finally {
  child.kill();
  await exited;
  await rm(scratch, { recursive: true, force: true });
}
