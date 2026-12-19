import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { data, impl, phoneConfig } from './environment.mjs';

function replace(file, bytes) {
  const temp = file + '.' + randomUUID() + '.tmp';
  writeFileSync(temp, bytes, { flag: 'wx', flush: true });
  renameSync(temp, file);
}

export function currentRound(directory = data) {
  const pointer = join(directory, 'current.txt');
  if (!existsSync(pointer)) return null;
  const name = readFileSync(pointer, 'utf8').trim();
  const file = join(directory, name);
  if (!/^round-\d{14}-[a-f0-9]{8}\.sqlite$/.test(name) ||
      !existsSync(file) || !lstatSync(file).isFile() || lstatSync(file).nlink !== 1) {
    throw new Error('当前彩排库记录无效。请检查 ' + pointer + '，原数据已保留。');
  }
  return file;
}

function publish(python, file, body) {
  const proc = spawnSync(python, ['-B', join(impl, 'query-design', 'run_publish.py'), '--db', file], {
    windowsHide: true, input: JSON.stringify(body), encoding: 'utf8', timeout: 20000,
    env: { ...process.env, PYTHONUTF8: '1' },
  });
  if (proc.status !== 0) throw new Error('彩排库初始化或读取失败，请检查 Python 和库文件。' + file);
  return JSON.parse(proc.stdout);
}

// 每次重置创建新库，旧库及其 SQLite 附属文件始终留在原位。
export function newRound(python, directory = data) {
  mkdirSync(directory, { recursive: true });
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const name = `round-${stamp}-${randomUUID().slice(0, 8)}.sqlite`;
  const file = join(directory, name);
  writeFileSync(file, '', { flag: 'wx' });
  publish(python, file, { action: 'init' });
  const check = publish(python, file, { action: 'read', plan_id: 'P-JD-SP-SHUTTLE', trip_id: 'JD-SP-DB-1630' });
  if (check.trips?.[0]?.departure_time !== '16:30') throw new Error('基准定班车不是 16:30，未切换彩排库。');
  replace(join(directory, 'current.txt'), name + '\n');
  return file;
}

function savedBytes(file) {
  return existsSync(file) ? readFileSync(file).toString('base64') : null;
}

// 仅在地址确有变化时临时切换，停机或异常退出后的下次运行恢复原文件。
export function usePhone(host, file = phoneConfig, directory = data) {
  const previous = savedBytes(file);
  const content = Buffer.from(`module.exports = '${host}';\n`);
  const generated = content.toString('base64');
  if (previous === generated) return;
  writeFileSync(join(directory, 'phone-backup.json'), JSON.stringify({ previous, generated }),
    { flag: 'wx', flush: true });
  replace(file, content);
}

export function restorePhone(file = phoneConfig, directory = data) {
  const backup = join(directory, 'phone-backup.json');
  if (!existsSync(backup)) return;
  const { previous, generated } = JSON.parse(readFileSync(backup, 'utf8'));
  const current = savedBytes(file);
  if (current === generated) {
    if (previous === null) unlinkSync(file);
    else replace(file, Buffer.from(previous, 'base64'));
  } else if (current !== previous) {
    const retained = join(directory, 'phone-backup-' + randomUUID() + '.json');
    renameSync(backup, retained);
    console.warn('检测到手动修改，保留现有手机配置。旧配置备份在 ' + retained);
    return;
  }
  unlinkSync(backup);
}
