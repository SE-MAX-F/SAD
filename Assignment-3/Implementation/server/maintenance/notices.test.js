import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import express from 'express';
import { createNoticeRouter } from './notices.js';
import { createTripRouter, managedTrips, publicCatalog } from './trips.js';

function table() {
  const run = {
    type: 'teacher_shuttle', reverse: false, period: '工作日', weekdays: [1,2,3,4,5],
    start: '17:20', time: '17:20', end: null, issues: [], color: 'black', route: '中环直达',
    stops: [], duration: [45,75], quote: '教师班车 · 嘉定出发 · 工作日 · 17:20 · 黑字',
  };
  return {
    shared: '教职工2元，学生5元',
    groups: [{ type: run.type, points: ['复楼南侧','西南门停车场'], text: '黑色班次中环直达，红色班次走内环线' }],
    rows: [run,
      { ...run, color: 'red', route: '内环线，途经曹杨八村', stops: ['曹杨八村'], duration: [65,95],
        quote: run.quote.replace('黑字','红字') },
      { ...run, reverse: true, time: '08:XX', start: '08:00', end: '08:45', quote: '教师班车 · 四平路返回 · 8:XX' },
      { ...run, issues: ['时刻识别置信度低'] },
      { ...run },
    ],
  };
}

async function fixture(t) {
  const db = new DatabaseSync(':memory:');
  const app = express();
  const common = { database: db, authorizeMaintenance: (req,res,next) => req.get('x-test') ? next() : res.sendStatus(403) };
  app.use('/trips', createTripRouter(common));
  app.use('/notices', createNoticeRouter({ ...common, read: async input => {
    if (input === 'empty') return { error: '没有文字' };
    if (input === 'plain') return { text: '公告原文', table: null };
    if (input === 'offline') throw new Error('offline');
    return { text: '时刻表', table: table() };
  } }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); db.close(); });
  async function post(action, body, allowed = true) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/notices/' + action, {
      method: 'POST', headers: { 'Content-Type':'application/json', ...(allowed ? { 'x-test':'admin' } : {}) },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: res.status === 403 ? null : await res.json() };
  }
  const read = async () => (await post('recognize', { image_base64: 'table' })).data;
  const save = (token, selection, extra = {}) => post('drafts', { token, selection, verified:true, source:'演示资料', ...extra });
  return { db, read, save, post, trips: () => managedTrips(db, publicCatalog(db)) };
}

test('公告识别需要维护权限，纯文字和提取依据不创建表格导入凭据', async t => {
  const { post } = await fixture(t);
  assert.equal((await post('recognize', {}, false)).status, 403);
  assert.equal((await post('drafts', {}, false)).status, 403);
  for (const [image_base64, expected] of [['',400], ['empty',422], ['offline',503]]) {
    assert.equal((await post('recognize', {image_base64})).status, expected);
  }
  assert.equal((await post('recognize', {image_base64:'plain'})).data.text, '公告原文');
  assert.deepEqual((await post('recognize', {image_base64:'table',text_only:true})).data, {text:'时刻表'});
});

test('同刻不同走向和返程坐满发车分别保存，未核对、重复或越界选择均不写库', async t => {
  const { db, read, save, trips } = await fixture(t);
  const before = publicCatalog(db);
  const { token, choices } = await read();
  assert.equal(choices[0].id, 'JD-SP-JS-1720');
  assert.equal(choices[1].id, undefined);
  assert.match(choices[3].blocked, /置信度/);
  for (const indexes of [[], [0,0], [3], [5], [0,4], ['1']]) {
    assert.equal((await save(token, indexes)).status, 422);
  }
  assert.equal((await save(token,[0],{verified:false})).status,422);
  assert.equal((await save(token,[0],{source:' '})).status,422);
  const saved = await save(token, [0,1,2], { data:{departure_start:'00:01'} });
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  const [black,red,back] = saved.data.ids.map(id => trips().find(x => x.id === id));
  assert.equal(black.revision, 2);
  assert.equal(black.departure_start, '17:20');
  assert.equal(red.duration_max, 95);
  assert.deepEqual(red.stops,['曹杨八村']);
  assert.match(red.announcement.text,/红字/);
  assert.deepEqual([back.departure_kind,back.departure_start,back.departure_end],['when_full','08:00','08:45']);
  assert.match(back.origin,/四平/);
  assert.equal(back.boarding_stop,'西南门停车场');
  assert.deepEqual(publicCatalog(db), before);
  assert.equal((await save(token,[0])).status,409);
  const next = await read();
  for (const choice of next.choices.slice(0,3)) assert.match(choice.blocked,/草稿/);
});

test('核对期间有其他人改稿则整批回滚，改时的原班次不会被误报为新增', async t => {
  const { db,read, save, trips } = await fixture(t);
  const initial = trips();
  const draft = await read();
  const id = draft.choices[0].id;
  db.prepare("UPDATE maintenance_trips SET details_json=json_set(details_json,'$.departure_start','17:25'), revision=revision+1 WHERE id=?").run(id);
  assert.equal((await save(draft.token,[2,0])).status,409);
  assert.equal(trips().length, initial.length);
  assert.equal(trips().find(x => x.id===id).departure_start,'17:25');
  assert.match((await read()).choices[0].blocked, /改时/);
});
