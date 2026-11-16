'use strict';
const h=require('./u3-browser.cjs'),cp=require('node:child_process');
const out=process.env.JIGO_R4C_OUT||h.path.join(h.root,'final/r4c-a'),repo=h.path.resolve(h.root,'../../..');
const head=cp.execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
const files=['src/p01-query.html','src/p02-ai-confirm.html','src/p03-comparison.html','src/p04-guide.html','src/p05-feedback.html','src/p06-maintainer-dashboard.html','src/p07-maintainer-review.html','src/assets/hifi.js','src/assets/hifi.css','src/assets/demo-data.json',...h.fs.readdirSync(h.path.join(h.root,'tools')).filter(x=>/r4c/.test(x)).map(x=>'tools/'+x)];
const hashes=()=>Object.fromEntries(files.map(f=>[f,h.sha(h.path.join(h.root,f))]));
async function snapshot(p){return p.evaluate(()=>({url:location.href,page:document.body.dataset.page,state:document.body.dataset.state,query:window.JiGoQueryDemo?.snapshot(),result:window.JiGoResultDemo?.snapshot(),feedback:window.JiGoFeedbackDemo?.snapshot(),maintainer:window.JiGoMaintainerDemo?.snapshot()}));}
function report(stage){return{stage,timestamp:new Date().toISOString(),sourceVersion:head,sourceHashes:hashes(),simulation:'INTERACTIVE SYNTHETIC WEB PROTOTYPE / MOCK',checks:[],pageErrors:[],remoteRequests:[]};}
async function check(r,p,id,expected,pass,input={},actions=[],rule='服务约定§3/4/5/8；交互§16—18'){
 r.checks.push({id,input,actions,expected,actual:await snapshot(p),pass:!!pass,validation:pass?'PASS':'FAIL',rule,sourceVersion:head,executedAt:new Date().toISOString(),simulation:'MOCK'});console.log(`${pass?'PASS':'FAIL'} ${id} ${expected}`);
}
function save(r,name){r.passed=r.checks.filter(x=>x.pass).length;r.failed=r.checks.length-r.passed;h.fs.mkdirSync(out,{recursive:true});h.fs.writeFileSync(h.path.join(out,name),JSON.stringify(r,null,2)+'\n');console.log(`${r.stage}: ${r.passed} PASS / ${r.failed} FAIL`);if(r.failed)process.exitCode=1;}
async function navigate(p,selector){await Promise.all([p.waitForNavigation({waitUntil:'networkidle0'}),p.click(selector)]);}
module.exports={...h,out,repo,head,hashes,snapshot,report,check,save,navigate};
