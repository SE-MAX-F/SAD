import { createHash } from 'node:crypto';
import { createConnection, createServer } from 'node:net';
import { root } from './environment.mjs';

// 每份检出的仓库独占一个本机控制管道。停止命令不靠端口或历史 PID 寻找进程。
export const channel = '\\\\.\\pipe\\jigo-demo-' +
  createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 24);

export function listen(server, target) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(target, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}

export async function checkPort(host, port) {
  try {
    const probe = await listen(createServer(socket => socket.destroy()), { host, port, exclusive: true });
    await new Promise(resolve => probe.close(resolve));
  } catch {
    throw new Error(`无法监听 ${host}:${port}。请先关闭占用端口的旧服务。脚本不会停止其他程序。`);
  }
}

export function command(action) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(channel);
    let answer = '';
    socket.setEncoding('utf8');
    socket.setTimeout(12000, () => socket.destroy(new Error('演示环境没有响应，请检查启动日志。')));
    socket.on('connect', () => socket.write(action));
    socket.on('data', part => { answer += part; });
    socket.on('end', () => {
      try { resolve(JSON.parse(answer)); } catch { reject(new Error('无法读取演示环境状态。')); }
    });
    socket.on('error', error => {
      if (error.code === 'ENOENT' || error.code === 'ECONNREFUSED') resolve(null);
      else reject(error);
    });
  });
}
