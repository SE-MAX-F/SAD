import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { parseEnv } from 'node:util';

export const impl = resolve(import.meta.dirname, '..');
export const root = resolve(impl, '..', '..');
export const server = join(impl, 'server');
export const data = join(root, 'local-data', 'windows-demo');
export const gateway = join(root, 'Assignment-3', 'Reports', 'ChengxianWu', 'a3-s7', 'lan-gateway.cjs');
export const phoneConfig = join(impl, 'miniprogram', 'config', 'phone.local.js');

function run(exe, args) {
  const result = spawnSync(exe, args, {
    encoding: 'utf8', windowsHide: true, timeout: 12000,
    env: { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' },
  });
  return result.status === 0 ? result.stdout.trim() : '';
}

export function pythonPath() {
  // py 启动器能在系统默认 python 版本较低时选中 3.13。
  const candidates = process.env.JIGO_DEMO_PYTHON ? [[process.env.JIGO_DEMO_PYTHON]]
    : [['py.exe', '-3.13'], ['python.exe'], [join(root, 'tmp', 'jigo-ocr-env', 'Scripts', 'python.exe')]];
  for (const [exe, ...args] of candidates) {
    const path = run(exe, [...args, '-B', '-c',
      'import sys,sqlite3; print(sys.executable if sys.version_info[:2] == (3,13) else "")']);
    if (path && existsSync(path)) return path;
  }
  throw new Error('找不到 Python 3.13。请安装 3.13.x，或把 JIGO_DEMO_PYTHON 指向对应的 python.exe。');
}

function readLocal(name) {
  const file = join(root, name);
  if (!existsSync(file)) return {};
  try { return parseEnv(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch { throw new Error('无法读取 ' + name + '，请检查文件编码和格式。'); }
}

export function apiOptions(ai, amap, env) {
  const value = (file, key) => (env[key] || file[key] || '').trim();
  const has = key => Boolean(value(ai, key));
  return {
    deepseek: has('DEEPSEEK_API_KEY'),
    amap: Boolean(value(amap, 'AMAP_WEB_KEY') || value(amap, 'AMAP_WEB_SERVICE_KEY')),
    speech: has('VOLC_ASR_API_KEY') || (has('VOLC_ASR_APP_KEY') && has('VOLC_ASR_ACCESS_KEY')),
  };
}

export function servicesEnvironment(python) {
  for (const path of [
    'server/server.js', 'server/maintenance/preview.js', 'query-design/run_publish.py',
    'query-design/data/demo-route.json', 'timetable-import/campus_dictionary.json',
  ]) {
    if (!existsSync(join(impl, path))) throw new Error('缺少 ' + path + '。请使用完整仓库启动。');
  }
  const require = createRequire(join(server, 'server.js'));
  try {
    require('express');
    if (require('express/package.json').version !== require('./package.json').dependencies.express) throw new Error();
  } catch {
    throw new Error('Express 缺失或版本不符。请在 Assignment-3\\Implementation\\server 运行 npm.cmd ci。');
  }
  const api = apiOptions(readLocal('.env.ai.local'), readLocal('.env.amap.local'), process.env);
  console.log('服务密钥（仅检查配置，不发起付费请求）');
  for (const [name, key, fallback] of [
    ['DeepSeek', 'deepseek', '手动查询，公告用内置样例'],
    ['高德', 'amap', '使用已收录路线'],
    ['豆包语音', 'speech', '使用文字输入'],
  ]) console.log('  ' + name + '  ' + (api[key] ? '已配置' : '未配置，' + fallback));

  const ocr = process.env.JIGO_OCR_PYTHON || [join(root, 'tmp', 'jigo-ocr-env', 'Scripts', 'python.exe'),
    join(root, '.venv', 'Scripts', 'python.exe')].find(existsSync) || python;
  const check = code => run(ocr, ['-B', '-c', code + '; print("OK")']).endsWith('OK');
  const photos = check('from PIL import Image');
  const images = photos && check('from rapidocr import RapidOCR; import onnxruntime, cv2, numpy');
  console.log('图片组件  ' + (images ? '图片反馈、OCR 可用' : photos ?
    '可提交附图，OCR 缺失，请手工核对' : '未找到 Pillow，请使用文字反馈和手动录入'));
  // 各服务沿用原有的密钥读取方式。只覆盖子进程的解释器路径和演示参数。
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.toUpperCase() === 'PATH') delete env[key];
  return {
    ...env, PATH: dirname(python) + ';' + process.env.PATH, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1',
    JIGO_OCR_PYTHON: ocr, JIGO_MAINTENANCE_EXTRACTION: api.deepseek ? 'live' : 'sample',
  };
}

// 只向 Windows 读取当前移动热点的连接数和 IPv4，不读取热点凭据或扫描同网段设备。
const hotspotQuery = String.raw`
$ErrorActionPreference = 'Stop'
[void][Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]
[void][Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]
$profile = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
if (!$profile) { exit 0 }
$manager = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($profile)
if ($manager.TetheringOperationalState.ToString() -ne 'On') { exit 0 }
$clients = $manager.GetTetheringClients()
if ($clients.Count -gt 1) { Write-Output 'multiple'; exit 0 }
if ($clients.Count -eq 1) {
  $clients[0].HostNames | Where-Object { $_.Type.ToString() -eq 'Ipv4' } | ForEach-Object { $_.CanonicalName }
}`;

function privateIP(ip) {
  if (!isIPv4(ip)) return false;
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127);
}

export function matchPhone(phone, host, addresses) {
  const local = addresses.filter(a => a.family === 'IPv4' && !a.internal && privateIP(a.address));
  if (!privateIP(phone) || local.some(a => a.address === phone)) return null;
  const peer = phone.split('.').map(Number);
  const matches = local.filter(a => (!host || host === a.address) &&
    a.netmask.split('.').every((mask, i) => (peer[i] & mask) === (a.address.split('.')[i] & mask)));
  return matches.length === 1 ? { host: matches[0].address, phone } : null;
}

export function detectPhone() {
  if (process.env.JIGO_DEMO_LOCAL_ONLY === '1') return null;
  const manual = process.env.JIGO_DEMO_PHONE_IP;
  const phone = manual || run(join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', hotspotQuery]);
  const match = matchPhone(phone, process.env.JIGO_DEMO_HOST_IP, Object.values(networkInterfaces()).flat());
  if (match && !existsSync(gateway)) {
    console.log('缺少手机网关 lan-gateway.cjs，请拉取完整仓库。先启动电脑端。');
    return null;
  }
  if (!match) {
    console.log(phone === 'multiple' ? '热点连接了多台设备，未自动选择。' : '未识别到唯一的同网段手机。');
    console.log('先启动电脑端。真机测试请只连接一台手机，或按说明指定手机 IP 后再启动。');
  }
  return match;
}
