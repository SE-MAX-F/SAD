'use strict';
const h=require('./r4b1-browser.cjs');
const out=process.env.JIGO_U2_OUT||h.path.join(h.root,'final/r4b2-u2');
const snapshot=p=>p.evaluate(()=>window.JiGoResultDemo.snapshot());
async function open(p,id='normal',extra='',file='p03-comparison.html'){await p.goto(h.base+'/'+file+'?u2=1&fixture='+id+extra,{waitUntil:'networkidle0'});}
async function action(p,a){const sel=`[data-u2-action="${a}"]`;await p.$eval(sel,n=>{for(let d=n.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;});await p.click(sel);}
async function releaseId(p,id){const sel=`[data-u2-action=release][data-job="${id}"]`;await p.$eval(sel,n=>{for(let d=n.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;});await p.click(sel);}
async function release(p,kind){const job=(await snapshot(p)).jobs.filter(x=>x.kind===kind&&!x.done).at(-1);if(!job)throw Error('No pending '+kind);await releaseId(p,job.id);return job.id;}
async function wait(p,state){await p.waitForFunction(s=>window.JiGoResultDemo.snapshot().state===s,{},state);}
async function trial(p){await action(p,'propose');await action(p,'trial');await p.waitForFunction(()=>window.JiGoResultDemo.snapshot().trial==='Verified');}
const names=['src/p03-comparison.html','src/p04-guide.html','src/assets/hifi.js','src/assets/hifi.css','src/assets/demo-data.json','tools/u2-browser.cjs','tools/verify-u2.cjs','tools/render-u2.cjs','tools/sync-u2-data.cjs'];
const hashes=()=>Object.fromEntries(names.filter(n=>h.fs.existsSync(h.path.join(h.root,n))).map(n=>[n,h.sha(h.path.join(h.root,n))]));
module.exports={...h,out,snapshot,open,action,release,releaseId,wait,trial,hashes};
