'use strict';
const h=require('./u1-browser.cjs'),r=require('./u2-browser.cjs');
const out=process.env.JIGO_U3_OUT||h.path.join(h.root,'final/r4b2-u3');
const files=['src/p01-query.html','src/p02-ai-confirm.html','src/p03-comparison.html','src/p04-guide.html','src/assets/hifi.js','src/assets/hifi.css','src/assets/demo-data.json','tools/u1-browser.cjs','tools/u2-browser.cjs','tools/u3-browser.cjs','tools/verify-u3.cjs','tools/render-u3.cjs','tools/sync-u3-data.cjs'];
const hashes=()=>Object.fromEntries(files.filter(f=>h.fs.existsSync(h.path.join(h.root,f))).map(f=>[f,h.sha(h.path.join(h.root,f))]));
async function intent(p,value,confirm=false){await p.click(`[data-u3-intent="${value}"]`);if(confirm&&await p.$eval('#u3-now-confirm',n=>n.open))await p.click('#u3-confirm-now');}
async function submit(p){await Promise.all([p.waitForNavigation({waitUntil:'networkidle0'}),p.click('[data-action=query]')]);}
module.exports={...h,out,hashes,intent,submit,result:r.snapshot,resultAction:r.action,release:r.release,releaseId:r.releaseId,resultWait:r.wait};
