'use strict';
const h=require('./u1-browser.cjs');
(async()=>{const browser=await h.launch(),report={stage:'R4B2-U1 P01/P02 render',runTimestamp:new Date().toISOString(),scope:'合成 Web MOCK；真实课表授权 NOT VERIFIED；TC/SCH 任务 PLANNED',browser:await browser.version(),sourceHashes:h.hashes(),images:[],pageErrors:[],remoteRequests:[]};try{const p=await h.instrument(browser,report);await p.setViewport({width:390,height:844,deviceScaleFactor:2});h.fs.mkdirSync(h.out,{recursive:true});
 const shot=async(name,detail,main)=>{await p.evaluate(()=>{window.scrollTo(0,0);document.querySelector('.u1-demo').open=false;});await h.pause(60);const file=h.path.join(h.out,name+'.png');await p.screenshot({path:file,fullPage:true});const metrics=await p.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight},documentWidth:document.documentElement.scrollWidth,horizontalOverflow:document.documentElement.scrollWidth>innerWidth}));if(main)h.fs.copyFileSync(file,h.path.join(h.root,'final/mobile',main));report.images.push({file:name+'.png',detail,url:p.url(),main:main||null,...metrics,sha256:h.sha(file)});};
 await h.open(p);await shot('01-p01-manual','首次手填不默认日期、时刻或学生身份','P01_query_home.png');
 for(const [id,value]of [['02-mode-a','A'],['03-mode-b','B'],['04-mode-c','C'],['05-mode-d','D']]){await h.open(p);await h.fixture(p,'normal');await h.mode(p,value);if(['C','D'].includes(value)){await h.set(p,'[data-u1-field=arrivalDate]','2026-10-23');await h.set(p,'[data-u1-field=arrivalTime]','18:00');}await shot(id,'实际切换模式与当前生效约束 '+value);}
 for(const [fixture,name]of [['zero','06-zero-window'],['crossday','07-cross-midnight']]){await h.open(p);await h.fixture(p,fixture);await shot(name,'完整两端日期；只判断输入，不宣称存在可行交通');}
 await h.open(p);await h.importCourses(p);await h.pair(p);await shot('08-course-selection','正式课程原文、校区精度、选择与转换差异；尚未应用');
 await h.open(p);await h.importCourses(p,'multi');await h.pair(p);await shot('09-multi-session','周三与周五展开，选取同日课间组合');
 await h.open(p);await h.fixture(p,'normal');await h.importCourses(p,'standard','denied');await h.action(p,'manual');await shot('10-denied-manual','拒绝授权后继续手动路径，保留已填时间');
 await h.open(p);await h.fixture(p,'missing-time');await h.submit(p);await shot('11-p02-time-missing','只补尚未提供的出发时刻','P02_ai_confirm.png');
 await h.open(p);await h.importCourses(p,'missing-place');await h.pair(p);await h.action(p,'tt-apply');await h.submit(p);await shot('12-p02-course-place','课程时间已保留，只补缺少的具体目的地');
 await h.open(p);await h.fixture(p,'arrival-only');await h.submit(p);await shot('13-p02-arrival-only','仅到达模式按当前规则补出发模式与时刻');
 await p.setViewport({width:320,height:800,deviceScaleFactor:1});await h.open(p);await h.fixture(p,'crossday');await shot('14-narrow-crossday','320px 窄屏两端日期可读');
 }finally{await browser.close();}report.passed=report.images.every(x=>!x.horizontalOverflow)&&!report.pageErrors.length&&!report.remoteRequests.length;h.fs.writeFileSync(h.path.join(h.out,'render-manifest.json'),JSON.stringify(report,null,2)+'\n');console.log(`${report.images.length} screenshots / ${report.passed?'PASS':'FAIL'}`);if(!report.passed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
