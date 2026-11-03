'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),out=path.join(root,'final'),base=process.env.JIGO_A2_HIFI_URL||'http://127.0.0.1:5173';
const cache=path.join(os.homedir(),'AppData/Local/npm-cache/_npx');
const pup=fs.readdirSync(cache).map(n=>path.join(cache,n,'node_modules/puppeteer/lib/puppeteer/puppeteer.js')).find(fs.existsSync);
const chrome=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
if(!pup||!chrome)throw Error('Puppeteer or Chrome/Edge unavailable');
(async()=>{
 const {default:puppeteer}=await import(pathToFileURL(pup).href);
 const browser=await puppeteer.launch({executablePath:chrome,headless:true,args:['--disable-background-networking','--no-first-run']});
 const report={schemaVersion:1,stage:'Assignment 2 High-Fi browser interaction audit',scope:'Local synthetic Web states and navigation only; no real backend, AI, map, location, storage, publish, WeChat DevTools or phone validation.',runTimestamp:new Date().toISOString(),browser:await browser.version(),checks:[],pageErrors:[],remoteRequests:[]};
 const check=(name,pass)=>{report.checks.push({name,pass:!!pass});console.log(`${pass?'PASS':'FAIL'} ${name}`);};
 try{
  const page=await browser.newPage();await page.setViewport({width:390,height:844,deviceScaleFactor:1});
  page.on('pageerror',e=>report.pageErrors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>{const u=new URL(r.url());if(u.hostname==='127.0.0.1'||u.protocol==='data:')r.continue();else{report.remoteRequests.push(r.url());r.abort();}});
  const go=url=>page.goto(base+'/'+url,{waitUntil:'networkidle0'});
  const body=()=>page.evaluate(()=>document.body.innerText);
  const visible=selector=>page.evaluate(s=>{const el=document.querySelector(s);return !!el&&!el.hidden&&!!el.getClientRects().length;},selector);
  const state=()=>page.evaluate(()=>document.body.dataset.state);
  for(const [file,expected] of [['p01-query.html','home'],['p02-ai-confirm.html','ai'],['p03-comparison.html','comparison'],['p04-guide.html','guide'],['p05-feedback.html','feedback'],['p06-maintainer-dashboard.html','dashboard'],['p07-maintainer-review.html','review']]){
   const res=await go(file);check(`${expected} page opens`,res.status()===200&&await page.evaluate(x=>document.body.dataset.page===x,expected));
  }
  await go('p01-query.html?location-result=failed');await page.click('[data-action=locate]');check('P01 location asks for user action',await visible('#dialog-backdrop')&&(await body()).includes('手动选择起点'));
  await page.click('#editor-submit');await page.waitForFunction(()=>document.getElementById('location-label').textContent.includes('未完成'));
  check('P01 failed location retains manual place',await visible('[data-edit=origin]')&&(await body()).includes('无法使用当前位置'));
  await go('p01-query.html?location-result=success&location-delay=500');await page.click('[data-action=locate]');await page.click('#editor-submit');await page.click('[data-edit=origin]');await page.select('#editor-fields [name=origin]','四平路校区 · 示例地点 B');await page.click('#editor-submit');await new Promise(r=>setTimeout(r,550));
  check('P01 manual place wins over delayed location',(await body()).includes('已保留你手动选择的起点')&&await page.$eval('[data-value=origin]',n=>n.textContent)==='四平路校区 · 示例地点 B');
  await go('p01-query.html');await page.click('[data-action=ai-entry]');await page.$eval('[name=raw]',n=>n.value='我是学生，2026-10-23 从嘉定校区示例地点 A 去虹桥火车站，16:00 出发，带行李，希望少走路。');await Promise.all([page.waitForNavigation({waitUntil:'networkidle0'}),page.click('#editor-submit')]);
  check('P02 skipped for complete valid conditions',new URL(page.url()).pathname.endsWith('p03-comparison.html'));
  await go('p02-ai-confirm.html');check('P02 only lists missing fields',await visible('#clarify-fields')&&(await body()).includes('补充本轮'));
  const variants=[['none','无适用方案'],['mixed','关键资料'],['failed','无法完成查询']];
  for(const [kind,phrase] of variants){await go('p03-comparison.html?state='+kind);check(`P03 ${kind} distinct`,(await body()).includes(phrase));}
  await go('p03-comparison.html?state=running');check('P03 loading visible',(await body()).includes('正在查询'));
  await go('p03-comparison.html?source=ai&explain=unavailable');check('P03 explanation failure retains scheme and retry',await visible('[data-guide=A]')&&await visible('[data-action=explain]')&&(await body()).includes('重试解释'));
  await go('p03-comparison.html');await page.click('.summary-title a');check('P03 requery opens condition editing',new URL(page.url()).pathname.endsWith('p01-query.html'));
  await go('p04-guide.html?state=map-failed');check('P04 map failure retains guide, source and version',await visible('#map-status')&&await visible('.timeline')&&await visible('.source-details')&&(await body()).includes('资料版本'));
  await go('p04-guide.html?state=updated');check('P04 changed version prompts requery',await visible('#guide-version-banner')&&(await body()).includes('重新查询'));
  for(const [kind,phrase] of [['submitted','反馈已收到'],['failed','反馈未能保存'],['unknown','核查提交状态']]){await go('p05-feedback.html?state='+kind);check(`P05 ${kind} visible`,(await body()).includes(phrase));}
  await go('p05-feedback.html?state=unknown&check-result=missing');check('P05 unknown has no direct retry',await visible('[data-action=check-feedback]')&&!await visible('[data-action=retry-feedback]'));await page.click('[data-action=check-feedback]');await page.waitForFunction(()=>document.body.dataset.state==='failed');check('P05 retry only after confirmed not saved',await visible('[data-action=retry-feedback]'));
  await page.setViewport({width:1440,height:900,deviceScaleFactor:1});
  for(const [kind,phrase] of [['loading','正在加载'],['ready','待处理事项'],['empty','暂无待处理'],['load-failed','无法加载'],['access-denied','无维护权限'],['session-expired','会话已结束']]){await go('p06-maintainer-dashboard.html?state='+kind);check(`P06 ${kind} visible`,(await body()).includes(phrase));}
  await go('p06-maintainer-dashboard.html?state=access-denied');check('P06 no restricted actions without permission',!await visible('a[href*="p07-maintainer-review.html"]'));
  await go('p07-maintainer-review.html');await page.$$eval('[data-verification]',ns=>ns.forEach(n=>{n.checked=true;n.dispatchEvent(new Event('change',{bubbles:true}));}));await page.click('[data-action=check-edit]');await page.$eval('#maintenance-form input',n=>{n.value='修改后的演示草稿';n.dispatchEvent(new Event('input',{bubbles:true}));});check('P07 edit invalidates prior check',await state()==='check-invalidated'&&(await body()).includes('需要重新检查'));check('P07 invalid check cannot publish',await page.$eval('[data-action=publish]',n=>n.disabled));
  await go('p07-maintainer-review.html');await page.$$eval('[data-verification]',ns=>ns.forEach(n=>n.checked=true));await page.click('[data-action=check-edit]');await page.$eval('[data-verification]',n=>{n.checked=false;n.dispatchEvent(new Event('change',{bubbles:true}));});check('P07 verification change invalidates prior check',await state()==='check-invalidated'&&await page.$eval('[data-action=publish]',n=>n.disabled));
  await go('p07-maintainer-review.html?state=publishing');check('P07 publishing blocks repeated publish',await page.$eval('[data-action=publish]',n=>n.disabled)&&(await body()).includes('正在发布'));
  await go('p07-maintainer-review.html?state=published');check('P07 published version visible',await state()==='published'&&await page.$eval('#current-data-version',n=>n.value)==='示例 v4');
  await go('p07-maintainer-review.html?state=publish-failed');check('P07 publish failure preserves draft',(await body()).includes('新草稿未成为正式版本'));
  await go('p07-maintainer-review.html?state=publish-unknown&operation-result=success');check('P07 publish unknown blocks repeated publish',await visible('[data-action=check-publish]')&&await page.$eval('[data-action=publish]',n=>n.disabled));await page.click('[data-action=check-publish]');check('P07 check result can confirm published',await state()==='published'&&await page.$eval('#current-data-version',n=>n.value)==='示例 v4');
  await go('p07-maintainer-review.html?state=feedback-record-failed');check('P07 feedback recovery does not offer republish',await visible('[data-action=recover-feedback-record]')&&await page.$eval('[data-action=publish]',n=>n.disabled));await page.click('[data-action=recover-feedback-record]');check('P07 feedback record recovery preserves version',await state()==='published'&&await page.$eval('#current-data-version',n=>n.value)==='示例 v4');
  await go('p07-maintainer-review.html?state=withdrawn');check('P07 withdrawn state visible',(await body()).includes('已撤下'));
  await go('p07-maintainer-review.html?state=access-denied');check('P07 restricted workspace hidden',!await visible('#review-workspace'));
  check('no JavaScript page errors',report.pageErrors.length===0);check('no external requests',report.remoteRequests.length===0);
 }finally{await browser.close();}
 report.passed=report.checks.filter(x=>x.pass).length;report.failed=report.checks.filter(x=>!x.pass).length;
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'interaction-checks.json'),JSON.stringify(report,null,2)+'\n');
 console.log(`interaction checks: ${report.passed} PASS, ${report.failed} FAIL`);
 if(report.failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
