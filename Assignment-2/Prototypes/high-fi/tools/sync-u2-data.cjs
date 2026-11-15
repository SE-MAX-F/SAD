'use strict';
// Derive only synthetic presentation fixtures; leave formal exchange data untouched.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),file=path.join(root,'src/assets/demo-data.json'),data=JSON.parse(fs.readFileSync(file,'utf8')),d=data.resultDemo,clone=x=>JSON.parse(JSON.stringify(x));
d.reference_now='2026-11-02T17:00:00+08:00';
d.reference_note='合成试算时钟；不代表设备或服务器当前时间。所有日期均为离线素材。';
for(const [id,base]of [['old_trial','deadline_blocked'],['past_adjustment','deadline_blocked']]){d.fixtures[id]=clone(d.fixtures[base]);d.fixtures[id].id=id;}
d.fixtures.partial_insufficient=clone(d.fixtures.partial_map_failed);d.fixtures.partial_insufficient.id='partial_insufficient';const blocked=d.fixtures.partial_insufficient.response.candidate_outcomes.find(x=>x.state==='service_failed');blocked.state='data_insufficient';blocked.reasons=['U2 合成资料缺项：另一候选缺少必要运行资料，无法判定'];d.fixtures.partial_insufficient.source='U2 固定状态派生：partial_map_failed 的受阻候选改为资料不足；非实际交通事实';
for(const [id,f]of Object.entries(d.fixtures)){
 if(id==='crossday'){const normalised=JSON.parse(JSON.stringify(f).replaceAll('.000+08:00','+08:00'));Object.assign(f,normalised);}
 f.reference_now=id==='past_adjustment'?'2026-11-02T18:00:00+08:00':d.reference_now;
 f.response.conditions=clone(f.input);f.version=d.version;f.mock=true;
 f.input_context=clone(f.input);f.expected_state=f.expected;f.source_version='a29d8ce / U2-v1';
 if(id==='crossday')f.source='U2 合成平移：normal 全步骤统一移至 2026-11-15T23:30:00+08:00；沿用版本证据标识，无真实运营含义';
}
fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
for(const name of ['p03-comparison.html','p04-guide.html']){const p=path.join(root,'src',name),s=fs.readFileSync(p,'utf8');fs.writeFileSync(p,s.replace(/(<script type="application\/json" id="demo-data">)[^<]+(<\/script>)/,'$1'+JSON.stringify(data)+'$2'));}
console.log('U2 fixture JSON and P03/P04 embedded data synchronised');
