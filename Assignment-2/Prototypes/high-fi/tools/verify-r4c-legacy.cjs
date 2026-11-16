'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),out=path.join(root,'final/r4c-a/legacy-migrated'),base=process.env.JIGO_A2_HIFI_URL||'http://127.0.0.1:5173';
const playwrightPath=process.env.JIGO_PLAYWRIGHT_PATH;
const cache=path.join(os.homedir(),'AppData/Local/npm-cache/_npx');
const pup=playwrightPath?null:(fs.existsSync(cache)?fs.readdirSync(cache):[]).map(n=>path.join(cache,n,'node_modules/puppeteer/lib/puppeteer/puppeteer.js')).find(fs.existsSync);
const chrome=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
if((!playwrightPath&&!pup)||!chrome)throw Error('Set JIGO_PLAYWRIGHT_PATH or provide cached Puppeteer, and install Chrome/Edge.');
(async()=>{
 const launcher=playwrightPath?require(playwrightPath).chromium:(await import(pathToFileURL(pup).href)).default;
 const browser=await launcher.launch({executablePath:chrome,headless:true,args:['--disable-background-networking','--no-first-run']});
 const report={schemaVersion:1,stage:'R4C legacy with explicit-failure proof fixture',scope:'Local synthetic Web states and navigation only; no real backend, AI, map, location, storage, publish, WeChat DevTools or phone validation.',runTimestamp:new Date().toISOString(),automation:playwrightPath?'Playwright':'Puppeteer',browser:await browser.version(),checks:[],pageErrors:[],remoteRequests:[]};
 let auditPage;
 const check=async(name,pass)=>{const actual=auditPage?await auditPage.evaluate(()=>({url:location.href,state:document.body.dataset.state,feedback:window.JiGoFeedbackDemo?.snapshot(),query:window.JiGoQueryDemo?.snapshot(),result:window.JiGoResultDemo?.snapshot(),maintainer:window.JiGoMaintainerDemo?.snapshot()})):null;report.checks.push({id:'R4C-L-'+String(report.checks.length+1).padStart(3,'0'),name,input:{url:actual?.url},actions:[name],expected:name,actual,pass:!!pass,validation:pass?'PASS':'FAIL',rule:'原Legacy需求；P05恢复按服务§5.2明确失败终态',sourceVersion:require('./r4c-browser.cjs').head,executedAt:new Date().toISOString(),simulation:'MOCK'});console.log((pass?'PASS':'FAIL')+' '+name);};
 try{
  const page=await browser.newPage(playwrightPath?{viewport:{width:390,height:844},deviceScaleFactor:1}:undefined);
  auditPage=page;
  const viewport=size=>playwrightPath?page.setViewportSize({width:size.width,height:size.height}):page.setViewport(size);
  const select=(selector,value)=>playwrightPath?page.selectOption(selector,value):page.select(selector,value);
  const idle=playwrightPath?'networkidle':'networkidle0';
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  await viewport({width:390,height:844,deviceScaleFactor:1});
  page.on('pageerror',e=>report.pageErrors.push(e.message));
  const localRequest=url=>{const u=new URL(url);return u.hostname==='127.0.0.1'||u.protocol==='data:';};
  if(playwrightPath)await page.route('**/*',route=>{const url=route.request().url();if(localRequest(url))return route.continue();report.remoteRequests.push(url);return route.abort();});
  else{
   await page.setRequestInterception(true);
   page.on('request',r=>{if(localRequest(r.url()))r.continue();else{report.remoteRequests.push(r.url());r.abort();}});
  }
  const go=url=>page.goto(base+'/'+url,{waitUntil:idle});
  const body=()=>page.evaluate(()=>document.body.innerText);
  // R4B1: exercise the required adopt/review/save/check steps before legacy invalidation assertions.
  const prepareMaintenance=async()=>{
   await page.click('[data-action=announcement]');await page.click('[data-action=extract]');
   await page.waitForFunction(()=>window.JiGoMaintainerDemo.snapshot().extraction!=='Extracting');
   await page.evaluate(()=>{for(const n of document.querySelectorAll('[data-action=adopt]'))n.click();for(const n of document.querySelectorAll('[data-verification]'))n.click();});
   await page.click('[data-action=save]');await page.waitForFunction(()=>window.JiGoMaintainerDemo.snapshot().saveState==='saved');
   await page.click('[data-action=check-edit]');await page.waitForFunction(()=>!!window.JiGoMaintainerDemo.snapshot().check);
  };
  const visible=selector=>page.evaluate(s=>{const el=document.querySelector(s);return !!el&&!el.hidden&&!!el.getClientRects().length;},selector);
  const state=()=>page.evaluate(()=>document.body.dataset.state);
  for(const [file,expected] of [['p01-query.html','home'],['p02-ai-confirm.html','ai'],['p03-comparison.html','comparison'],['p04-guide.html','guide'],['p05-feedback.html','feedback'],['p06-maintainer-dashboard.html','dashboard'],['p07-maintainer-review.html','review']]){
   const res=await go(file);await check(`${expected} page opens`,res.status()===200&&await page.evaluate(x=>document.body.dataset.page===x,expected));
  }
  await go('p01-query.html?location-result=failed');await page.click('[data-action=locate]');await check('P01 location asks for user action',await visible('#dialog-backdrop')&&(await body()).includes('手动选择起点'));
  await page.click('#editor-submit');await page.waitForFunction(()=>document.getElementById('location-label').textContent.includes('未完成'));
  await check('P01 failed location retains manual place',await visible('[data-edit=origin]')&&(await body()).includes('无法使用当前位置'));
  await go('p01-query.html?location-result=success&location-delay=500');await page.click('[data-action=locate]');await page.click('#editor-submit');await page.click('[data-edit=origin]');await select('#editor-fields [name=origin]','四平路校区 · 示例地点 B');await page.click('#editor-submit');await pause(550);
  await check('P01 manual place wins over delayed location',(await body()).includes('已保留你手动选择的起点')&&await page.$eval('[data-value=origin]',n=>n.textContent)==='四平路校区 · 示例地点 B');
  await go('p01-query.html');await page.click('[data-action=ai-entry]');await page.$eval('[name=raw]',n=>n.value='我是学生，2026-10-23 从嘉定校区示例地点 A 去虹桥火车站，16:00 出发，带行李，希望少走路。');await Promise.all([page.waitForNavigation({waitUntil:idle}),page.click('#editor-submit')]);
  await check('P02 skipped for complete valid conditions',new URL(page.url()).pathname.endsWith('p03-comparison.html'));
  await go('p02-ai-confirm.html');await check('P02 only lists missing fields',await visible('#clarify-fields')&&(await body()).includes('补充本轮'));
  const variants=[['none','无适用方案'],['mixed','关键资料'],['failed','无法完成查询']];
  for(const [kind,phrase] of variants){await go('p03-comparison.html?state='+kind);await check(`P03 ${kind} distinct`,(await body()).includes(phrase));}
  await go('p03-comparison.html?state=running');await check('P03 loading visible',(await body()).includes('正在查询'));
  await go('p03-comparison.html?source=ai&explain=unavailable');await check('P03 explanation failure retains scheme and retry',await visible('[data-guide=A]')&&await visible('[data-action=explain]')&&(await body()).includes('重试解释'));
  await go('p03-comparison.html');await page.click('.summary-title a');await check('P03 requery opens condition editing',new URL(page.url()).pathname.endsWith('p01-query.html'));
  await go('p04-guide.html?state=map-failed');await check('P04 map failure retains guide, source and version',await visible('#map-status')&&await visible('.timeline')&&await visible('.source-details')&&(await body()).includes('资料版本'));
  await go('p04-guide.html?state=updated');await check('P04 changed version prompts requery',await visible('#guide-version-banner')&&(await body()).includes('重新查询'));
  for(const [kind,phrase] of [['submitted','反馈已收到'],['failed','反馈未能保存'],['unknown','核查提交状态']]){await go('p05-feedback.html?state='+kind);await check(`P05 ${kind} visible`,(await body()).includes(phrase));}
  await go('p05-feedback.html?state=unknown&check-result=failed');await check('P05 unknown has no direct retry',await visible('[data-action=check-feedback]')&&!await visible('[data-action=retry-feedback]'));await page.click('[data-action=check-feedback]');await page.waitForFunction(()=>document.body.dataset.state==='failed');await check('P05 retry only after confirmed not saved',await visible('[data-action=retry-feedback]'));
  await viewport({width:1440,height:900,deviceScaleFactor:1});
  for(const [kind,phrase] of [['loading','正在加载'],['ready','待处理事项'],['empty','暂无待处理'],['load-failed','无法加载'],['access-denied','无维护权限'],['session-expired','会话已结束']]){await go('p06-maintainer-dashboard.html?state='+kind);await check(`P06 ${kind} visible`,(await body()).includes(phrase));}
  await go('p06-maintainer-dashboard.html?state=access-denied');await check('P06 no restricted actions without permission',!await visible('a[href*="p07-maintainer-review.html"]'));
  await go('p07-maintainer-review.html');await prepareMaintenance();await page.$eval('#maintenance-form input',n=>{n.value='修改后的演示草稿';n.dispatchEvent(new Event('input',{bubbles:true}));});await check('P07 edit invalidates prior check',await state()==='check-invalidated'&&(await body()).includes('需要重新检查'));await check('P07 invalid check cannot publish',await page.$eval('[data-action=publish]',n=>n.disabled));
  await go('p07-maintainer-review.html');await prepareMaintenance();await page.$eval('[data-verification]',n=>{n.checked=false;n.dispatchEvent(new Event('change',{bubbles:true}));});await check('P07 verification change invalidates prior check',await state()==='check-invalidated'&&await page.$eval('[data-action=publish]',n=>n.disabled));
  await go('p07-maintainer-review.html?state=publishing');await check('P07 publishing blocks repeated publish',await page.$eval('[data-action=publish]',n=>n.disabled)&&(await body()).includes('正在发布'));
  await go('p07-maintainer-review.html?state=published');await check('P07 published version visible',await state()==='published'&&await page.$eval('#current-data-version',n=>n.value)==='示例 v4');
  await go('p07-maintainer-review.html?state=publish-failed');await check('P07 publish failure preserves draft',(await body()).includes('新草稿未成为正式版本'));
  await go('p07-maintainer-review.html?state=publish-unknown&operation-result=success');await check('P07 publish unknown blocks repeated publish',await visible('[data-action=check-publish]')&&await page.$eval('[data-action=publish]',n=>n.disabled));await page.click('[data-action=check-publish]');await page.waitForFunction(()=>document.body.dataset.state==='published');await check('P07 check result can confirm published',await state()==='published'&&await page.$eval('#current-data-version',n=>n.value)==='示例 v4');
  await go('p07-maintainer-review.html?state=feedback-record-failed');await check('P07 feedback recovery does not offer republish',await visible('[data-action=recover-feedback-record]')&&await page.$eval('[data-action=publish]',n=>n.disabled));await page.click('[data-action=recover-feedback-record]');await page.waitForFunction(()=>document.body.dataset.state==='published');await check('P07 feedback record recovery preserves version',await state()==='published'&&await page.$eval('#current-data-version',n=>n.value)==='示例 v4');
  await go('p07-maintainer-review.html?state=withdrawn');await check('P07 withdrawn state visible',(await body()).includes('已撤下'));
  await go('p07-maintainer-review.html?state=access-denied');await check('P07 restricted workspace hidden',!await visible('#review-workspace'));
  // Regression cases exercise combinations that standalone URL-state checks do not cover.
  for(const result of ['failed','denied','timeout']){
   await go('p01-query.html?location-result='+result+'&location-delay=1200');
   await page.click('[data-action=locate]');await page.click('#editor-submit');await page.click('[data-edit=origin]');
   await select('#editor-fields [name=origin]','四平路校区 · 示例地点 B');await page.click('#editor-submit');await pause(1250);
   const current=await page.evaluate(()=>({origin:document.querySelector('[data-value=origin]').textContent,message:document.getElementById('home-status').textContent}));
   await check(`P01 manual place ignores delayed ${result}`,current.origin==='四平路校区 · 示例地点 B'&&!current.message.includes('无法使用当前位置')&&!current.message.includes('请手动选择起点'));
  }
  for(const kind of ['single','mixed']){
   await go('p03-comparison.html?state='+kind);await page.click('[data-action=explain]');
   const text=await page.$eval('#explanation-status',n=>n.textContent);
   await check(`P03 ${kind} explanation excludes absent candidate`,text.includes('A')&&!text.includes('B'));
  }
  await go('p03-comparison.html?feeUnknown=1');await page.click('[data-action=explain]');
  await check('P03 unknown fare has no unsupported price ranking',await page.$eval('#explanation-status',n=>n.textContent.includes('总费用信息不完整')&&n.textContent.includes('暂不比较总价')&&!/费用较低|总费用更低|更便宜/.test(n.textContent)));
  await go('p03-comparison.html');await page.click('[data-action=explain]');
  await check('P03 explanation still describes both applicable schemes',await page.$eval('#explanation-status',n=>n.textContent.includes('A')&&n.textContent.includes('B')));
  await go('p05-feedback.html');
  await page.$eval('.feedback-box',n=>n.value='   ');await page.$eval('#feedback-form',n=>n.requestSubmit());await pause(200);
  await check('P05 whitespace description is rejected and retained',await state()==='normal'&&await page.$eval('.feedback-box',n=>n.value==='   ')&&await visible('#toast')&&await page.$eval('#toast',n=>n.textContent.includes('描述')));
  await page.$eval('.feedback-box',n=>n.value='乘车点说明需要核对');await page.$eval('#feedback-form',n=>n.requestSubmit());await page.waitForFunction(()=>document.body.dataset.state==='submitted');
  await check('P05 valid description can submit after correction',await state()==='submitted');
  for(const kind of ['publishing','publish-checking','publish-unknown','feedback-record-failed']){
   await go('p07-maintainer-review.html?state='+kind);
   const before=await page.$eval('#current-data-version',n=>n.value);
   const locked=await page.evaluate(()=>[...document.querySelectorAll('#maintenance-form input,[data-verification],[data-action=check-edit]')].every(n=>n.disabled));
   await check(`P07 ${kind} locks edit and check controls`,locked);
   await page.$eval('#maintenance-form input',n=>{n.value='不能替代未完成核查的编辑';n.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.$$eval('[data-verification]',ns=>ns.forEach(n=>{n.checked=true;n.dispatchEvent(new Event('change',{bubbles:true}));}));
   await page.$eval('[data-action=check-edit]',n=>n.dispatchEvent(new MouseEvent('click',{bubbles:true})));
   await check(`P07 ${kind} rejects edit/check state bypass`,await state()===kind&&await page.$eval('[data-action=publish]',n=>n.disabled)&&await page.$eval('#current-data-version',n=>n.value)===before);
   await page.evaluate(()=>{for(const action of ['continue-review','needs-review','withdraw'])document.querySelector('[data-action="'+action+'"]')?.dispatchEvent(new MouseEvent('click',{bubbles:true}));});
   await check(`P07 ${kind} preserves pending state across other actions`,await state()===kind&&await page.$eval('[data-action=publish]',n=>n.disabled)&&await page.$eval('#current-data-version',n=>n.value)===before);
  }
  await go('p07-maintainer-review.html?state=published');await prepareMaintenance();
  await page.$eval('#maintenance-form input',n=>{n.value='下一份合法修订草稿';n.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.$$eval('[data-verification]',ns=>ns.forEach(n=>{if(!n.checked)n.click();}));
  await page.click('[data-action=save]');await page.waitForFunction(()=>window.JiGoMaintainerDemo.snapshot().saveState==='saved');
  await page.click('[data-action=check-edit]');await page.waitForFunction(()=>!!window.JiGoMaintainerDemo.snapshot().check);
  await check('P07 new draft check retains the actual published version',await page.$eval('#current-data-version',n=>n.value)==='示例 v4');
  await check('no JavaScript page errors',report.pageErrors.length===0);await check('no external requests',report.remoteRequests.length===0);
 }finally{await browser.close();}
 report.sourceHashes=Object.fromEntries(['src/p01-query.html','src/p02-ai-confirm.html','src/p03-comparison.html','src/p04-guide.html','src/p05-feedback.html','src/p06-maintainer-dashboard.html','src/p07-maintainer-review.html','src/assets/hifi.js','src/assets/hifi.css','src/assets/demo-data.json','tools/verify.cjs'].map(n=>[n,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,n))).digest('hex')]));
 report.passed=report.checks.filter(x=>x.pass).length;report.failed=report.checks.filter(x=>!x.pass).length;
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'interaction-checks.json'),JSON.stringify(report,null,2)+'\n');
 console.log(`interaction checks: ${report.passed} PASS, ${report.failed} FAIL`);
 if(report.failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
