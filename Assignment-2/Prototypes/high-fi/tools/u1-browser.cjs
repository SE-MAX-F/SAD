'use strict';
const h=require('./r4b1-browser.cjs');
const out=process.env.JIGO_U1_OUT||h.path.join(h.root,'final/r4b2-u1');
const snapshot=p=>p.evaluate(()=>window.JiGoQueryDemo.snapshot());
async function open(p,file='p01-query.html',query=''){if(process.env.JIGO_U1_COMPAT==='1')query+=(query?'&':'?')+'u1-compat=1';await p.goto(h.base+'/'+file+query,{waitUntil:'networkidle0'});}
async function set(p,selector,value){await p.$eval(selector,(n,v)=>{n.value=v;n.dispatchEvent(new Event(n.tagName==='SELECT'?'change':'input',{bubbles:true}));},value);}
const action=(p,name)=>p.click(`[data-u1-action="${name}"]`);
async function demo(p){await p.$eval('.u1-demo',n=>n.open=true);}
async function fixture(p,value){await demo(p);await p.select('#u1-fixture',value);}
async function mode(p,value,reuse=true){await p.click(`[data-mode="${value}"]`);if(await p.$eval('#u1-mode-confirm',n=>n.open))await action(p,reuse&&!await p.$eval('[data-u1-action=reuse-mode]',n=>n.hidden)?'reuse-mode':'confirm-mode');}
async function importCourses(p,variant='standard',result='success'){await action(p,'timetable');await p.$eval('#u1-timetable details',n=>n.open=true);await p.select('#tt-fixture',variant);await p.select('#tt-result',result);await action(p,'tt-grant');await p.waitForFunction(()=>window.JiGoQueryDemo.snapshot().ttState!=='Loading');}
async function pair(p,after='101019',before='200301'){await p.select('#tt-before',before);await p.select('#tt-after',after);await action(p,'tt-convert');await p.waitForFunction(()=>window.JiGoQueryDemo.snapshot().ttState==='Conversion Ready'||window.JiGoQueryDemo.snapshot().ttState==='Failed');}
async function submit(p){await Promise.all([p.waitForNavigation({waitUntil:'networkidle0'}),p.click('[data-action=query]')]);}
const payload=p=>p.evaluate(()=>JSON.parse(new URL(location.href).searchParams.get('u1ctx')));
function hashes(){const names=['src/p01-query.html','src/p02-ai-confirm.html','src/p03-comparison.html','src/p04-guide.html','src/p05-feedback.html','src/p06-maintainer-dashboard.html','src/p07-maintainer-review.html','src/assets/hifi.js','src/assets/hifi.css','src/assets/demo-data.json','tools/u1-browser.cjs','tools/verify-u1.cjs','tools/render-u1.cjs'];return Object.fromEntries(names.map(n=>[n,h.sha(h.path.join(h.root,n))]));}
module.exports={...h,out,snapshot,open,set,action,demo,fixture,mode,importCourses,pair,submit,payload,hashes};
