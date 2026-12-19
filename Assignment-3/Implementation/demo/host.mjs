import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import { server, gateway } from './environment.mjs';
import { channel, listen } from './control.mjs';
import { usePhone, restorePhone } from './storage.mjs';

const phone = JSON.parse(process.argv[2]);
const db = process.env.JIGO_MAINTENANCE_DB;
const api = 'http://127.0.0.1:3000';
const admin = 'http://127.0.0.1:3001';
const mobile = phone && `http://${phone.host}:3000`;
const workers = [];
let stopping;
let ready = false;

async function probe(url, expected = 200) {
  const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
  if (res.status !== expected) throw new Error(`${url} 返回 HTTP ${res.status}`);
  return expected === 200 ? res.json() : res.body?.cancel();
}

async function health() {
  const [check, table, release] = await Promise.all([
    probe(api + '/health'), probe(api + '/api/v1/shuttle-timetable'),
    probe(admin + '/api/v1/admin/release'),
    // 网关只放行指定的手机。电脑探测应被拒绝，真机仍须自行检查。
    ...(mobile ? [probe(mobile + '/health', 403)] : []),
  ]);
  const departure = list => list.find(t => t.id === 'JD-SP-DB-1630')?.departure_start;
  const time = departure(table.trips);
  if (check.status !== 'ok' || !time || time !== departure(release.current.trips)) {
    throw new Error('查询与后台的公开班次不一致。');
  }
  return { api, admin, mobile, phone: phone?.phone, db, time };
}

function shutdown() {
  if (!stopping) {
    if (control.listening) control.close();
    stopping = Promise.all(workers.map(w => w.terminate())).then(() => restorePhone());
  }
  return stopping;
}

async function fail(error) {
  if (stopping) return;
  console.error(error);
  process.exitCode = 1;
  try { await shutdown(); } catch (e) { console.error(e); }
  if (process.connected) process.send({ error: '演示启动失败，请查看日志。' });
}

function service(file, argv = []) {
  const worker = new Worker(file, { argv });
  workers.push(worker);
  worker.once('error', fail);
  worker.once('exit', code => {
    if (!stopping) void fail(new Error(`${file} 意外退出，退出码 ${code}`));
  });
}

const control = createServer(socket => {
  socket.setEncoding('utf8').setTimeout(8000, () => socket.destroy());
  socket.on('error', () => socket.destroy());
  socket.once('data', async action => {
    try {
      if (action === 'stop') {
        await shutdown();
        socket.end(JSON.stringify({ stopped: true }));
      } else {
        socket.end(JSON.stringify(await health()));
      }
    } catch (error) {
      socket.end(JSON.stringify({ error: error.message }));
    }
  });
});

async function start(file, url, expected, argv) {
  service(file, argv);
  for (let i = 0; i < 60 && !stopping; i++) {
    try {
      await probe(url, expected);
      return;
    } catch {
      await delay(180);
    }
  }
  throw new Error('启动超时 ' + url);
}

// 三个服务由同一个后台进程持有，退出时一起释放。先让维护后台建好公开表。
process.once('disconnect', () => { if (!ready) void shutdown(); });
try {
  await start(join(server, 'maintenance', 'preview.js'), admin + '/api/v1/admin/release', 200);
  await start(join(server, 'server.js'), api + '/health', 200);
  if (mobile) await start(gateway, mobile + '/health', 403, [phone.host, phone.phone]);
  const report = await health();
  await listen(control, channel);
  if (mobile) usePhone(phone.host);
  ready = true;
  process.send(report);
} catch (error) {
  await fail(error);
}
