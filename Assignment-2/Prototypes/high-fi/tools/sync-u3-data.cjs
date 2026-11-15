'use strict';
const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..'),file=path.join(root,'src/assets/demo-data.json'),data=JSON.parse(fs.readFileSync(file)),clone=x=>JSON.parse(JSON.stringify(x));
const base=data.resultDemo.fixtures.normal;
data.timeRulesDemo={version:'U3-v1',source:'29c3ec7 / 服务接口8.1、8.3及查询2.1',referenceDate:'2026-11-02',clockEvents:['2026-11-02T17:50:00+08:00','2026-11-02T17:51:00+08:00','2026-11-02T17:52:00+08:00'],clockNote:'固定合成服务时钟；与浏览器设备时间分离。刷新页面开始新演示任务，攻略沿用原取时。',material:clone(base.input),formFixtures:{
 'u3-now':{label:'U3 · 现在出发合成行程',values:{origin:'测试起点O',destination:'测试终点D',date:'',time:'',qualification:'student',luggage:'携带行李',preference:'更早到达'},intent:'now',material:'normal'},
 'u3-today':{label:'U3 · 今天缺钟点',values:{date:'2026-11-02',time:''},intent:'now'},
 'u3-future':{label:'U3 · 未来日期缺钟点',values:{date:'2026-11-06',time:''},intent:'scheduled'},
 'u3-period':{label:'U3 · 明天下午',values:{date:'2026-11-03',time:''},intent:'scheduled',hint:'下午'},
 'u3-arrival-now':{label:'U3 · 今天仅到达',values:{mode:'C',date:'',time:'',arrivalDate:'2026-11-02',arrivalTime:'19:30'},intent:'now'},
 'u3-arrival-future':{label:'U3 · 未来仅到达',values:{mode:'C',date:'',time:'',arrivalDate:'2026-11-06',arrivalTime:'10:00'},intent:'scheduled'}
}};
for(let i=0;i<data.timeRulesDemo.clockEvents.length;i++){
 const f=clone(base),offset=i*60;f.id='now_'+i;f.input.departure_at=data.timeRulesDemo.clockEvents[i];f.response.conditions=clone(f.input);const it=f.response.candidate_outcomes[0].itinerary;it.steps[0].start_at=f.input.departure_at;it.steps[0].end_at='2026-11-02T18:'+String(2+i).padStart(2,'0')+':00+08:00';it.steps[1].start_at=it.steps[0].end_at;it.steps[1].duration_s-=offset;it.duration_s-=offset;
 f.version='U3-v1';f.source='U3固定合成取时事件'+i+'：复用normal班次，起点步行保持720秒，候车减少'+offset+'秒；非真实交通事实';f.input_context=clone(f.input);f.source_version='29c3ec7 / U3-v1';f.expected_state='results';f.mock=true;data.resultDemo.fixtures[f.id]=f;
}
fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
for(const name of ['p01-query.html','p02-ai-confirm.html','p03-comparison.html','p04-guide.html']){const p=path.join(root,'src',name),s=fs.readFileSync(p,'utf8');fs.writeFileSync(p,s.replace(/(<script type="application\/json" id="demo-data">)[^<]+(<\/script>)/,'$1'+JSON.stringify(data)+'$2'));}
console.log('U3 fixed clocks, material bindings and embedded data synchronised');
