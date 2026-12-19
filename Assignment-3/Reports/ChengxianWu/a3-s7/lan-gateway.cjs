const http = require('node:http');
const { isIPv4 } = require('node:net');
const { writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const [computerIp, phoneIp] = process.argv.slice(2);
if (![computerIp, phoneIp].every(ip => isIPv4(ip) && !ip.startsWith('127.') && !ip.startsWith('0.')) ||
    computerIp === phoneIp) {
  throw new Error('请提供相同局域网内电脑与授权手机的两个不同 IPv4 地址。');
}

const routes = {
  GET: [
    /^\/health$/,
    /^\/api\/v1\/journey-places$/,
    /^\/api\/v1\/shuttle-timetable$/,
    /^\/api\/v1\/results\/[A-Za-z0-9_-]+\/guides$/,
    /^\/api\/v1\/plans\/[A-Za-z0-9_-]+\/versions\/[A-Za-z0-9_-]+\/status$/,
    /^\/api\/v1\/feedback-submissions\/[A-Za-z0-9_-]+$/,
  ],
  POST: [
    /^\/api\/v1\/(queries|journey-comparison|boarding-walk|timetables\/imports|timetables\/ocr|feedback|feedback-submissions)$/,
    /^\/api\/v1\/ai\/(parse|transcribe)$/,
    /^\/api\/v1\/timetables\/[A-Za-z0-9_-]+\/conditions$/,
    /^\/api\/v1\/results\/[A-Za-z0-9_-]+\/(explanations|guide-answers)$/,
  ],
};

const listener = http.createServer((request, response) => {
  if (request.socket.remoteAddress !== phoneIp) {
    response.writeHead(403).end();
    return;
  }
  const path = request.url.split('?')[0];
  if (!routes[request.method]?.some(pattern => pattern.test(path))) {
    response.writeHead(404).end();
    return;
  }
  // 联调仅记录无用户标识的接口名和状态，省略请求内容、路径参数及凭据。
  response.on('finish', () => {
    const action = path.startsWith('/api/v1/feedback-submissions/') ? 'feedback-status' : path.split('/').pop();
    console.log(new Date().toISOString(), request.method, action, response.statusCode);
  });

  const headers = {};
  for (const name of ['authorization', 'content-type', 'content-length']) {
    if (request.headers[name] !== undefined) headers[name] = request.headers[name];
  }
  const backend = http.request({
    hostname: '127.0.0.1', port: 3000, method: request.method, path: request.url, headers,
    timeout: path === '/api/v1/timetables/ocr' ? 65_000 : 20_000,
  }, upstream => {
    if (upstream.headers['cache-control'] === 'no-store') response.setHeader('Cache-Control', 'no-store');
    response.writeHead(upstream.statusCode, { 'Content-Type': upstream.headers['content-type'] ?? 'application/json' });
    upstream.on('error', () => response.destroy());
    upstream.pipe(response);
  });
  backend.on('timeout', () => backend.destroy());
  backend.on('error', () => {
    if (!response.headersSent) response.writeHead(502).end();
    else response.destroy();
  });
  response.on('close', () => backend.destroy());
  request.pipe(backend);
});

listener.listen(3000, computerIp, () => {
  if (process.argv.includes('--configure')) {
    // 地址仅在本机生成，仓库忽略此文件。模拟器仍用回环地址。
    const file = resolve(__dirname, '../../../Implementation/miniprogram/config/phone.local.js');
    writeFileSync(file, `module.exports = '${computerIp}';\n`);
  }
  console.log(`JiGo 真机调试监听 http://${computerIp}:3000`);
});
