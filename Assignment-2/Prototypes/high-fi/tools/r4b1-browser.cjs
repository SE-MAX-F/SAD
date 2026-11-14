'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),out=path.join(root,'final/r4b1'),base=process.env.JIGO_A2_HIFI_URL||'http://127.0.0.1:5173';
const cache=path.join(os.homedir(),'AppData/Local/npm-cache/_npx');
const modulePath=process.env.JIGO_PUPPETEER_PATH||(fs.existsSync(cache)?fs.readdirSync(cache):[]).map(n=>path.join(cache,n,'node_modules/puppeteer')).find(n=>fs.existsSync(path.join(n,'package.json')));
const chrome=process.env.JIGO_CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const snapshot=page=>page.evaluate(()=>window.JiGoMaintainerDemo.snapshot());
const click=(page,a)=>page.click(`[data-action="${a}"]`);
async function set(page,selector,value){await page.$eval(selector,(n,v)=>{n.value=v;n.dispatchEvent(new Event(n.tagName==='SELECT'?'change':'input',{bubbles:true}));},value);}
async function open(page,query=''){await page.goto(base+'/p07-maintainer-review.html'+query,{waitUntil:'networkidle0'});}
async function extract(page){await click(page,'announcement');await click(page,'extract');await page.waitForFunction(()=>window.JiGoMaintainerDemo.snapshot().extraction!=='Extracting');}
async function adoptReview(page){for(const key of Object.keys((await snapshot(page)).fields)){const sel=`[data-action="adopt"][data-key="${key}"]`;if(!await page.$eval(sel,n=>n.disabled))await page.click(sel);await page.click(`[data-verification="${key}"]`);}}
async function saveCheck(page){await click(page,'save');await page.waitForFunction(()=>['saved','failed','unknown'].includes(window.JiGoMaintainerDemo.snapshot().saveState));await click(page,'check-edit');await page.waitForFunction(()=>!!window.JiGoMaintainerDemo.snapshot().check);}
async function ready(page,id='normal',query=''){await open(page,query);if(id!=='normal')await page.select('#fixture',id);await extract(page);await adoptReview(page);await saveCheck(page);}
async function controls(page){await page.$eval('.r4-controls',n=>n.open=true);}
async function launch(){if(!modulePath||!chrome)throw Error('Install cached Puppeteer + Chrome, or set JIGO_PUPPETEER_PATH/JIGO_CHROME_PATH');return require(modulePath).launch({executablePath:chrome,headless:true,args:['--disable-background-networking','--no-first-run']});}
async function instrument(browser,report){const page=await browser.newPage();await page.setViewport({width:1440,height:1000,deviceScaleFactor:1});page.on('pageerror',e=>report.pageErrors.push(e.message));page.on('response',r=>{if(r.status()>=400)report.pageErrors.push(`${r.status()} ${r.url()}`);});await page.setRequestInterception(true);page.on('request',r=>{const u=new URL(r.url());if(u.hostname==='127.0.0.1'||u.protocol==='data:')r.continue();else{report.remoteRequests.push(r.url());r.abort();}});return page;}
function hashes(){return Object.fromEntries(['src/p06-maintainer-dashboard.html','src/p07-maintainer-review.html','src/assets/hifi.js','src/assets/hifi.css','src/assets/demo-data.json','tools/r4b1-browser.cjs','tools/verify-r4b1.cjs','tools/render-r4b1.cjs'].map(n=>[n,sha(path.join(root,n))]));}
module.exports={fs,path,root,out,base,pause,sha,snapshot,click,set,open,extract,adoptReview,saveCheck,ready,controls,launch,instrument,hashes};
