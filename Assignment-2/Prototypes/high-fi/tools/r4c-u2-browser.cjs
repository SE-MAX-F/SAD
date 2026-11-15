'use strict';
const h=require('./u2-browser.cjs'),q=require('./u1-browser.cjs'),r=require('./r4c-browser.cjs');
async function open(p,id='normal',extra='',file='p03-comparison.html'){
 // Each fixture starts through P01 and the real query button. Only manual delivery
 // and malformed-payload guard cases use their explicit test URL inputs.
 await q.open(p);await q.fixture(p,'u3-now');await q.submit(p);
 if(file==='p04-guide.html'||extra.includes('u1ctx=')||extra.includes('u2state=')){const u=new URL(r.base+'/'+file+'?u2=1&u3=1&fixture='+id+extra);await p.goto(u.href,{waitUntil:'networkidle0'});}
 else {await p.$eval('#u2-fixture',n=>n.closest('details').open=true);await p.select('#u2-fixture',id);await h.action(p,'load');await p.waitForFunction(()=>window.JiGoResultDemo.snapshot().state!=='Loading');if(extra.includes('delivery=manual')){const u=new URL(p.url());u.searchParams.set('u2','1');u.searchParams.set('u3','1');u.searchParams.delete('u1ctx');u.searchParams.set('fixture',id);u.searchParams.set('delivery','manual');await p.goto(u.href,{waitUntil:'networkidle0'});}}
 if(!extra.includes('delivery=manual'))await p.waitForFunction(()=>window.JiGoResultDemo.snapshot().state!=='Loading');
}
module.exports={...h,open,out:r.path.join(r.out,'default-u2')};
