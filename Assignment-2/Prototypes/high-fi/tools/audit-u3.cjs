'use strict';
const h=require('./u3-browser.cjs'),cp=require('node:child_process'),vm=require('node:vm');
const repo=h.path.resolve(h.root,'../../..'),prefix='Assignment-2/Prototypes/high-fi/',models='Assignment-2/Models/interaction/';
const git=(...a)=>cp.execFileSync('git',a,{cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim(),norm=s=>s.replace(/\r\n/g,'\n').trim(),read=p=>JSON.parse(h.fs.readFileSync(h.path.join(h.out,p),'utf8'));
const report={stage:'U3 authorized file and current evidence audit',timestamp:new Date().toISOString(),checks:[],files:[]};
const check=(name,pass,detail)=>report.checks.push({name,pass:!!pass,...(detail===undefined?{}:{detail})});
const changed=[...new Set([...git('-c','core.quotepath=false','diff','--name-only','HEAD').split('\n'),...git('-c','core.quotepath=false','ls-files','--others','--exclude-standard').split('\n')])].filter(Boolean).sort();
const allowed=p=>p==='Assignment-2/交互与界面设计.md'||p==='Assignment-2/Models/README.md'||[...['I01_query_requery_sequence','I02_ai_query_clarification_sequence'].flatMap(n=>['source/'+n+'.mmd','rendered/'+n+'.svg','rendered/'+n+'.png']),'rendered/U3_model_audit.json'].some(n=>p===models+n)||p.startsWith(prefix+'tools/')||p.startsWith(prefix+'final/r4b2-u3/')||['README.md','design-notes.md','src/p01-query.html','src/p02-ai-confirm.html','src/p03-comparison.html','src/p04-guide.html','src/assets/hifi.js','src/assets/hifi.css','src/assets/demo-data.json','final/mobile/P01_query_home.png','final/mobile/P02_ai_confirm.png'].some(n=>p===prefix+n);
check('all changed paths authorized',changed.every(allowed),changed.filter(p=>!allowed(p)));
check('expected branch and Git refs unchanged',git('branch','--show-current')==='codex/a2-r2-interaction-supplement'&&git('rev-parse','HEAD')==='f0a9ed61ee4d1ccd0cdb353ac032c3247720c8b3'&&git('rev-parse','origin/main')==='29c3ec727226122dd191827f6d403795203105ba'&&git('rev-parse','main')==='6ec23b0acc3b0e27c692f38582a5dd05dc233979');
check('no staged files or unresolved conflicts',!git('diff','--cached','--name-only')&&!git('ls-files','-u'));
for(const [name,paths]of [
 ['Assignment-1 unchanged',['Assignment-1']],
 ['formal team sources unchanged',['Assignment-2/Interfaces','Assignment-2/Feedback.md','Assignment-2/任务分工与交付.md','Assignment-2/济时出发_系统设计.md','Assignment-2/数据与查询设计.md','Assignment-2/架构与服务设计.md','Assignment-2/课表适配设计.md','Assignment-2/反馈与发布设计.md','Assignment-2/查询接口与输出校验设计.md']],
 ['I03 I04 unchanged',[models+'source/I03_feedback_maintenance_sequence.mmd',models+'source/I04_announcement_evidence_review_sequence.mmd']],
 ['P05 P06 P07 unchanged',['p05-feedback.html','p06-maintainer-dashboard.html','p07-maintainer-review.html'].map(n=>prefix+'src/'+n)],
 ['historical evidence and other main images unchanged',['final/r4b1','final/r4b2-u1','final/r4b2-u2','final/admin','final/build-manifest.json','final/interaction-checks.json','final/render-manifest.json','final/mobile/P03_scheme_comparison.png','final/mobile/P04_travel_guide.png'].map(n=>prefix+n)]
 ])check(name,!git('diff','--name-only','HEAD','--',...paths));
const js=h.fs.readFileSync(h.path.join(h.root,'src/assets/hifi.js'),'utf8'),old=git('show','HEAD:'+prefix+'src/assets/hifi.js');
const maint=s=>norm(s.slice(s.indexOf('/* R4B1 maintainer adapter:'),s.indexOf('/* U2 isolated')));
check('maintainer business adapter text preserved',maint(js)===maint(old));
const data=JSON.parse(h.fs.readFileSync(h.path.join(h.root,'src/assets/demo-data.json'))),oldData=JSON.parse(git('show','HEAD:'+prefix+'src/assets/demo-data.json'));
for(const key of ['queryInput','maintainer'])check(key+' canonical fixtures preserved',JSON.stringify(data[key])===JSON.stringify(oldData[key]));
check('all original U2 fixture bodies preserved',Object.entries(oldData.resultDemo.fixtures).every(([k,v])=>JSON.stringify(v)===JSON.stringify(data.resultDemo.fixtures[k])));
check('only three explicit synthetic now result fixtures added',Object.keys(data.resultDemo.fixtures).filter(k=>!oldData.resultDemo.fixtures[k]).sort().join(',')==='now_0,now_1,now_2');
for(const page of ['p01-query.html','p02-ai-confirm.html','p03-comparison.html','p04-guide.html']){
 const current=h.fs.readFileSync(h.path.join(h.root,'src',page),'utf8'),json=/<script type="application\/json" id="demo-data">([^<]+)<\/script>/;
 check(page+' embedded JSON matches canonical data',JSON.stringify(JSON.parse(current.match(json)[1]))===JSON.stringify(data));
 if(page.startsWith('p03')||page.startsWith('p04'))check(page+' markup unchanged outside embedded data',norm(current.replace(json,'DEMO_JSON'))===norm(git('show','HEAD:'+prefix+'src/'+page).replace(json,'DEMO_JSON')));
}
for(const file of ['verify.cjs','verify-r4b1.cjs','verify-u1.cjs','verify-u2.cjs'])check(file+' original assertions unchanged',norm(h.fs.readFileSync(h.path.join(h.root,'tools',file),'utf8'))===norm(git('show','HEAD:'+prefix+'tools/'+file)));
for(const [file,count,previous]of [['regression-legacy/interaction-checks.json',68,'final/interaction-checks.json'],['regression-maintainer/interaction-checks.json',92,'final/r4b1/interaction-checks.json'],['regression-u1/interaction-checks.json',69,'final/r4b2-u1/interaction-checks.json']]){
 const r=read(file),b=JSON.parse(git('show','HEAD:'+prefix+previous));check(file+' original named checks pass',r.checks.length===count&&r.failed===0&&JSON.stringify(r.checks.map(x=>x.name))===JSON.stringify(b.checks.map(x=>x.name)));
 if(r.sourceHashes)check(file+' current source hashes',Object.entries(r.sourceHashes).every(([f,v])=>h.sha(h.path.join(h.root,f))===v));
}
const u2=read('regression-u2/interaction-checks.json'),oldU2=JSON.parse(git('show','HEAD:'+prefix+'final/r4b2-u2/interaction-checks.json'));
check('U2 retains 83 original named checks plus 3 now fixture checks',u2.passed===86&&u2.failed===0&&JSON.stringify(u2.checks.filter(x=>!/^now_[012] deterministic/.test(x.name)).map(x=>x.name))===JSON.stringify(oldU2.checks.map(x=>x.name)));
for(const file of ['historical-u1-default/interaction-checks.json','historical-u2-default/interaction-checks.json']){const r=read(file);check(file+' migration failure explicitly retained',r.failed===1&&r.fatal.includes('#u1-handoff'));}
const runs=read('regression-summary.json');check('six current suites pass and two historical failures recorded',runs.currentSpecificationPassed&&runs.historicalFailuresRecorded&&runs.runs.length===8);
check('build 102 pass',read('build-manifest.json').passed===102&&read('build-manifest.json').failed===0);
const interaction=read('interaction-checks.json'),render=read('render-manifest.json'),visual=read('visual-audit.json');
check('U3 50 pass no JavaScript HTTP or external errors',interaction.passed===50&&interaction.failed===0&&!interaction.pageErrors.length&&!interaction.remoteRequests.length);
for(const [name,r]of [['U1 compatible',read('regression-u1/interaction-checks.json')],['U2 compatible',u2],['U3 browser',interaction],['U3 render',render],['historical U1',read('historical-u1-default/interaction-checks.json')],['historical U2',read('historical-u2-default/interaction-checks.json')]])check(name+' source and tool hashes match current files',Object.entries(r.sourceHashes).every(([f,v])=>h.sha(h.path.join(h.root,f))===v));
check('15 screenshot hashes main copies and no overflow',render.passed&&render.images.length===15&&render.images.every(x=>!x.horizontalOverflow&&h.sha(h.path.join(h.out,x.file))===x.sha256&&(!x.main||h.sha(h.path.join(h.root,'final/mobile',x.main))===x.sha256)));
check('all 15 screenshots visually reviewed at current hashes',visual.images.length===15&&visual.images.every(x=>x.result==='PASS'&&x.observations&&render.images.some(y=>x.file===y.file&&x.sha256===y.sha256)));
const model=read('model-render-audit.json');check('I01 I02 current parse and render hashes',model.passed&&model.models.length===2&&model.models.every(x=>x.parse==='PASS'&&!x.textViewportViolations.length&&h.sha(h.path.join(repo,x.source))===x.sourceSha256&&x.outputs.every(o=>h.sha(h.path.join(repo,o.file))===o.sha256)));
check('both model PNGs visually reviewed',visual.models.length===2&&visual.models.every(x=>x.result==='PASS'&&model.models.some(m=>m.id===x.id&&m.outputs.some(o=>o.sha256===x.sha256))));
check('model canonical and U3 audit copies identical',h.sha(h.path.join(h.out,'model-render-audit.json'))===h.sha(h.path.join(repo,models+'rendered/U3_model_audit.json')));
for(const file of ['src/assets/hifi.js',...h.fs.readdirSync(h.path.join(h.root,'tools')).filter(n=>n.endsWith('.cjs')).map(n=>'tools/'+n)]){try{new vm.Script(h.fs.readFileSync(h.path.join(h.root,file),'utf8'));check(file+' parses',true);}catch(e){check(file+' parses',false,e.message);}}
check('new query layers add no network persistence or credentials APIs',!/(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage)\s*[.(]/.test(js.slice(js.indexOf('/* R4B2-U1:'))));
const modernRun=js.split('\n').find(s=>s.startsWith('function run(){if(!u3)'))||'';
check('U3 query service clock has no device Date access',modernRun.includes('timeRules.clockEvents[clockIndex]')&&!/(?:Date\s*\(|Date\.now)/.test(modernRun));
const docs=['README.md','design-notes.md','final/r4b2-u3/implementation-report.md','final/r4b2-u3/test-migration.md'].map(p=>h.path.join(h.root,p)).concat([h.path.join(repo,'Assignment-2/交互与界面设计.md'),h.path.join(repo,'Assignment-2/Models/README.md')]);
for(const file of docs){const broken=[...h.fs.readFileSync(file,'utf8').matchAll(/\]\(([^)]+)\)/g)].map(x=>x[1]).filter(x=>!/^https?:|^#/.test(x)).map(x=>decodeURIComponent(x.split(/[?#]/)[0])).filter(x=>x&&!h.fs.existsSync(h.path.resolve(h.path.dirname(file),x)));check(h.path.relative(repo,file)+' local links resolve',!broken.length,broken);}
try{git('diff','--check');check('git diff --check',true);}catch(e){check('git diff --check',false,e.message);}
report.git={branch:git('branch','--show-current'),head:git('rev-parse','HEAD'),originMain:git('rev-parse','origin/main'),localMain:git('rev-parse','main'),aheadBehind:git('rev-list','--left-right','--count','HEAD...origin/main'),status:git('-c','core.quotepath=false','status','--short'),diffNames:git('-c','core.quotepath=false','diff','--name-status'),diffStat:git('diff','--stat')};
for(const file of changed.filter(p=>p!==prefix+'final/r4b2-u3/static-audit.json'))report.files.push({path:file,sha256:h.sha(h.path.join(repo,file))});
report.passed=report.checks.filter(x=>x.pass).length;report.failed=report.checks.length-report.passed;h.fs.writeFileSync(h.path.join(h.out,'static-audit.json'),JSON.stringify(report,null,2)+'\n');console.log(`${report.passed} audit PASS / ${report.failed} FAIL`);for(const x of report.checks.filter(x=>!x.pass))console.log(x.name,JSON.stringify(x.detail));if(report.failed)process.exitCode=1;
