import { fork } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { channel, checkPort, command, listen } from './control.mjs';
import { data, detectPhone, pythonPath, server, servicesEnvironment } from './environment.mjs';
import { currentRound, newRound, restorePhone } from './storage.mjs';

function launch(db, phone, env) {
  const log = join(data, `demo-${Date.now()}.log`);
  console.log('运行日志  ' + log);
  const fd = openSync(log, 'ax');
  let host;
  try {
    host = fork(new URL('./host.mjs', import.meta.url), [JSON.stringify(phone)], {
      cwd: server, detached: true, windowsHide: true, stdio: ['ignore', fd, fd, 'ipc'],
      env: {
        ...env, PORT: '3000', JIGO_MAINTENANCE_PORT: '3001', JIGO_MAINTENANCE_DB: db,
        JIGO_FEEDBACK_DB: db, JISHICHUFA_PLAN_DATA: db,
      },
    });
  } finally { closeSync(fd); }
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      if (host.connected) host.disconnect();
      reject(new Error('启动超时，请查看日志。'));
    }, 45000);
    host.once('error', reject);
    host.once('exit', () => reject(new Error('演示进程已退出，请查看日志。')));
    host.once('message', answer => {
      if (host.connected) host.disconnect();
      host.unref();
      resolve(answer);
    });
    host.once('disconnect', () => clearTimeout(timeout));
  });
}

function report(info) {
  if (info.error) throw new Error(info.error);
  console.log('\n[正常] 查询服务  ' + info.api + '/health');
  console.log('[正常] 维护后台  ' + info.admin + '/maintenance/');
  console.log('[正常] 公开定班车  广楼南侧 ' + info.time);
  console.log('当前彩排库  ' + info.db);
  if (info.mobile) {
    console.log('[已监听] 手机网关  ' + info.mobile + '/health  仅允许 ' + info.phone);
    console.log('手机浏览器检查上面的地址。首次或电脑地址变化时，在微信开发者工具重新编译并预览。');
    console.log('手机点「我的 → 展开开发测试 → 检查服务连接」，应显示 /health 响应正常。');
  } else console.log('仅电脑演示，微信开发者工具模拟器可直接使用。');
  console.log('可关闭此窗口。结束请双击「停止演示环境」。手机或密钥变化时先停止再启动。');
}

async function reset() {
  const previous = currentRound();
  if (previous) console.log('本轮会原样保留在 ' + previous);
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await prompt.question('新建一轮 16:30 彩排，输入 RESET 并回车确认，直接回车取消  ');
    if (answer.trim() !== 'RESET') return console.log('已取消，当前彩排库未切换。');
  } finally { prompt.close(); }
  console.log('已核对 16:30 定班车，新库在 ' + newRound(pythonPath()));
  console.log('请双击「启动演示环境」，再刷新时刻表。');
}

async function main(action) {
  if (process.platform !== 'win32') throw new Error('请在 Windows 上运行。');
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw new Error('请使用项目版本 Node.js 22.23.5。');
  if (action === 'stop') {
    const answer = await command('stop');
    if (answer?.error) throw new Error(answer.error);
    if (!answer) restorePhone();
    return console.log(answer ? '演示服务已停止，彩排进度已保留。' : '本仓库的演示环境未运行。其他服务未受影响。');
  }
  if (!['start', 'reset'].includes(action)) throw new Error('请从三个 .bat 入口启动。');
  const running = await command('status');
  if (running) {
    if (action === 'reset') throw new Error('请先双击「停止演示环境」再重置，当前数据未改动。');
    console.log('当前演示环境已在运行。');
    return report(running);
  }
  if (action === 'reset') return reset();
  await checkPort('127.0.0.1', 3000);
  await checkPort('127.0.0.1', 3001);
  const python = pythonPath();
  console.log(`Node.js ${process.versions.node}  ·  Python 3.13  ${python}`);
  const env = servicesEnvironment(python);
  const phone = detectPhone();
  if (phone) await checkPort(phone.host, 3000);
  mkdirSync(data, { recursive: true });
  restorePhone();
  const db = currentRound() ?? newRound(python);
  report(await launch(db, phone, env));
}

// 防止连续双击产生两个后台或在切库期间启动服务。进程退出会自动释放管道。
const lock = createServer(socket => socket.destroy());
try {
  await listen(lock, channel + '-command');
  await main(process.argv[2]);
} catch (error) {
  console.error('[济时出发] ' + (error.code === 'EADDRINUSE' ? '另一个演示脚本正在运行，请稍后再试。' : error.message));
  process.exitCode = 1;
} finally {
  if (lock.listening) lock.close();
}
