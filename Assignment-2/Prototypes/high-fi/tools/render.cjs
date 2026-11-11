'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),src=path.join(root,'src'),out=path.join(root,'final');
const base=process.env.JIGO_A2_HIFI_URL||'http://127.0.0.1:5173';
const playwrightPath=process.env.JIGO_PLAYWRIGHT_PATH;
const cache=path.join(os.homedir(),'AppData/Local/npm-cache/_npx');
const pup=!playwrightPath&&fs.existsSync(cache)?fs.readdirSync(cache).map(n=>path.join(cache,n,'node_modules/puppeteer/lib/puppeteer/puppeteer.js')).find(fs.existsSync):null;
const chrome=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
if((!playwrightPath&&!pup)||!chrome)throw Error('Chrome/Edge and Puppeteer or JIGO_PLAYWRIGHT_PATH required');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const sources=['p01-query.html','p02-ai-confirm.html','p03-comparison.html','p04-guide.html','p05-feedback.html','p06-maintainer-dashboard.html','p07-maintainer-review.html','assets/hifi.js','assets/hifi.css','assets/icons.svg','assets/demo-data.json'];
const jobs=[
 ['mobile/P01_query_home.png','p01-query.html'],
 ['mobile/P02_ai_confirm.png','p02-ai-confirm.html'],
 ['mobile/P03_scheme_comparison.png','p03-comparison.html?source=ai'],
 ['mobile/P04_travel_guide.png','p04-guide.html'],
 ['mobile/P05_feedback.png','p05-feedback.html'],
 ['admin/P06_maintainer_dashboard.png','p06-maintainer-dashboard.html'],
 ['admin/P07_maintainer_review.png','p07-maintainer-review.html'],
 ['mobile/P01_location_failed.png','p01-query.html?location-result=failed','locate-failed'],
 ['mobile/P03_no_applicable.png','p03-comparison.html?state=none'],
 ['mobile/P03_data_insufficient.png','p03-comparison.html?state=mixed'],
 ['mobile/P03_query_failed.png','p03-comparison.html?state=failed'],
 ['mobile/P03_explanation_failed.png','p03-comparison.html?source=ai&explain=unavailable'],
 ['mobile/P04_map_failed.png','p04-guide.html?state=map-failed'],
 ['mobile/P05_feedback_submitted.png','p05-feedback.html?state=submitted'],
 ['mobile/P05_feedback_failed.png','p05-feedback.html?state=failed'],
 ['mobile/P05_feedback_unknown.png','p05-feedback.html?state=unknown'],
 ['admin/P06_empty.png','p06-maintainer-dashboard.html?state=empty'],
 ['admin/P06_permission_failure.png','p06-maintainer-dashboard.html?state=access-denied'],
 ['admin/P07_check_invalidated.png','p07-maintainer-review.html?state=check-invalidated'],
 ['admin/P07_publish_failed.png','p07-maintainer-review.html?state=publish-failed'],
 ['admin/P07_publish_unknown.png','p07-maintainer-review.html?state=publish-unknown'],
 ['admin/P07_feedback_record_failed.png','p07-maintainer-review.html?state=feedback-record-failed']
];
(async()=>{
 const launchOptions={executablePath:chrome,headless:true,args:['--disable-background-networking','--no-first-run']};
 const browser=playwrightPath
  ?await require(playwrightPath).chromium.launch(launchOptions)
  :await (await import(pathToFileURL(pup).href)).default.launch(launchOptions);
 const report={schemaVersion:1,stage:'Assignment 2 High-Fi prototype',scope:'Synthetic local Web rendering only; no real AI, query, map, location, storage, publish, WeChat DevTools or phone verification.',runTimestamp:new Date().toISOString(),browser:await browser.version(),sourceHashes:Object.fromEntries(sources.map(name=>[name,sha(fs.readFileSync(path.join(src,name),'utf8').replace(/\r\n/g,'\n'))])),images:[],errors:[],remoteRequests:[]};
 const localRequest=url=>{const parsed=new URL(url);return ['127.0.0.1','localhost','[::1]'].includes(parsed.hostname)||parsed.protocol==='data:';};
 const createPage=async viewport=>{
  const page=playwrightPath
   ?await browser.newPage({viewport:{width:viewport.width,height:viewport.height},deviceScaleFactor:viewport.deviceScaleFactor})
   :await browser.newPage();
  if(!playwrightPath)await page.setViewport(viewport);
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)report.errors.push(`${r.status()} ${r.url()}`);});
  if(playwrightPath){
   await page.route('**/*',route=>{const url=route.request().url();if(localRequest(url))return route.continue();report.remoteRequests.push(url);return route.abort();});
  }else{
   await page.setRequestInterception(true);
   page.on('request',r=>{if(localRequest(r.url()))r.continue();else{report.remoteRequests.push(r.url());r.abort();}});
  }
  return page;
 };
 try{
  for(const [file,url,action] of jobs){
   const admin=file.startsWith('admin/'),viewport={width:admin?1440:390,height:admin?900:844,deviceScaleFactor:admin?2:3};
   const page=await createPage(viewport);
   try{
   await page.goto(base+'/'+url,{waitUntil:playwrightPath?'networkidle':'networkidle0'});await page.evaluate(()=>document.fonts.ready);
   if(action==='locate-failed'){
    await page.click('[data-action="locate"]');await page.click('#editor-submit');
    await page.waitForFunction(()=>document.getElementById('location-label').textContent.includes('未完成'));
   }
   if(!admin)await page.evaluate(()=>document.body.classList.add('full-capture'));
   const target=path.join(out,file);fs.mkdirSync(path.dirname(target),{recursive:true});
   await page.screenshot({path:target,fullPage:true});
   const bytes=fs.readFileSync(target),inspection=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth,scrollHeight:document.documentElement.scrollHeight,bodyTextLength:document.body.innerText.length}));
   report.images.push({file,url,action:action||null,viewport,fullPage:true,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),bytes:bytes.length,sha256:sha(bytes),inspection,visual:{status:'PENDING'}});
   console.log(file);
   }finally{await page.close();}
  }
  const names=['P01_query_home','P02_ai_confirm','P03_scheme_comparison','P04_travel_guide','P05_feedback'];
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1050"><rect width="1800" height="1050" fill="#fff"/><text x="40" y="65" font-size="30" font-family="Microsoft YaHei" fill="#3157d5">JiGo · Assignment 2 · 合成数据交互原型</text>';
  names.forEach((name,i)=>{svg+=`<image x="${35+i*350}" y="130" width="320" height="820" preserveAspectRatio="xMidYMin meet" href="data:image/png;base64,${fs.readFileSync(path.join(out,'mobile',name+'.png')).toString('base64')}"/>`;});
  svg+='</svg>';
  const showcase=path.join(out,'showcase');fs.mkdirSync(showcase,{recursive:true});fs.writeFileSync(path.join(showcase,'traveller_showcase.svg'),svg);
  const page=await createPage({width:1800,height:1050,deviceScaleFactor:2});
  try{
  await page.setContent(svg);await page.evaluate(()=>Promise.all([...document.images].map(x=>x.decode())));
  const composite=path.join(showcase,'traveller_showcase.png');await page.screenshot({path:composite});
  report.images.push({file:'showcase/traveller_showcase.png',width:3600,height:2100,bytes:fs.statSync(composite).size,sha256:sha(fs.readFileSync(composite)),visual:{status:'PENDING'}});
  }finally{await page.close();}
  fs.writeFileSync(path.join(out,'render-manifest.json'),JSON.stringify(report,null,2)+'\n');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
