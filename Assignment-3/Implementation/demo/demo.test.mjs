import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apiOptions, matchPhone, pythonPath } from './environment.mjs';
import { newRound, currentRound, restorePhone, usePhone } from './storage.mjs';

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), '济时出发 demo-'));
  t.after(() => {
    for (const file of readdirSync(dir)) unlinkSync(join(dir, file));
    rmdirSync(dir);
  });
  return dir;
}

test('未配密钥可离线启动，语音接受新版或旧版完整配置', () => {
  assert.deepEqual(apiOptions({}, {}, {}), { deepseek: false, speech: false, amap: false });
  assert.equal(apiOptions({ VOLC_ASR_APP_KEY: 'sample' }, {}, {}).speech, false);
  assert.equal(apiOptions({ VOLC_ASR_APP_KEY: 'sample', VOLC_ASR_ACCESS_KEY: 'sample' }, {}, {}).speech, true);
  assert.deepEqual(apiOptions({ DEEPSEEK_API_KEY: 'sample' }, { AMAP_WEB_SERVICE_KEY: 'sample' },
    { VOLC_ASR_API_KEY: 'sample' }), { deepseek: true, speech: true, amap: true });
});

test('热点只匹配唯一网卡和指定手机，不选本机、其他网段或多设备', () => {
  const nic = { family: 'IPv4', address: '192.168.137.1', netmask: '255.255.255.0' };
  const peer = '192.168.137.32';
  assert.deepEqual(matchPhone(peer, '', [nic]), { phone: peer, host: nic.address });
  for (const rejected of ['', 'multiple', '127.0.0.1', nic.address, '192.168.138.32', 'invalid']) {
    assert.equal(matchPhone(rejected, '', [nic]), null);
  }
  const cards = [nic, { ...nic, address: '192.168.137.2' }];
  assert.equal(matchPhone(peer, '', cards), null);
  assert.equal(matchPhone(peer, nic.address, cards).host, nic.address);
});

test('手机地址临时写入原样恢复，期间的手动修改优先保留', t => {
  const dir = sandbox(t);
  const file = join(dir, 'phone.local.js');
  const host = '192.168.137.1';
  usePhone(host, file, dir);
  restorePhone(file, dir);
  assert.equal(existsSync(file), false);
  const text = "module.exports = '10.0.0.1';\r\n";
  writeFileSync(file, text);
  usePhone(host, file, dir);
  restorePhone(file, dir);
  assert.equal(readFileSync(file, 'utf8'), text);
  usePhone(host, file, dir);
  writeFileSync(file, 'changed');
  restorePhone(file, dir);
  assert.equal(readFileSync(file, 'utf8'), 'changed');
});

test('拒绝把彩排库指向其他目录及不存在的文件', t => {
  const dir = sandbox(t);
  for (const name of ['../maintenance.sqlite', 'round-20261219000000-1234abcd.sqlite']) {
    writeFileSync(join(dir, 'current.txt'), name);
    assert.throws(() => currentRound(dir), /记录无效/);
  }
});

test('切换前核对 16:30，重置和失败重试均保留旧库', t => {
  const dir = sandbox(t);
  const python = process.platform === 'win32' ? pythonPath() : 'python3';
  assert.equal(currentRound(dir), null);
  const old = newRound(python, dir);
  const snapshot = readFileSync(old);
  assert.throws(() => newRound(join(dir, 'missing-python'), dir));
  assert.equal(currentRound(dir), old);
  const next = newRound(python, dir);
  assert.notEqual(next, old);
  assert.equal(currentRound(dir), next);
  assert.deepEqual(readFileSync(old), snapshot);
});
