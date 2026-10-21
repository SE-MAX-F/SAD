'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process'),crypto=require('crypto');
const root=path.resolve(__dirname,'../../..'),cache=path.join(os.homedir(),'AppData/Local/npm-cache/_npx');
const cli=fs.readdirSync(cache).map(n=>path.join(cache,n,'node_modules/@mermaid-js/mermaid-cli/src/cli.js')).find(p=>fs.existsSync(p));
const chrome=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>fs.existsSync(p));
if(!cli||!chrome)throw Error('Existing Mermaid CLI and browser required.');
const config=path.join(os.tmpdir(),'jigo-step10-puppeteer.json');fs.writeFileSync(config,JSON.stringify({executablePath:chrome,args:['--disable-background-networking','--no-first-run']}));
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const evidencePath=value=>String(value).replaceAll('\\','/').replaceAll(os.tmpdir().replaceAll('\\','/'),'<temp>').replaceAll(root.replaceAll('\\','/'),'<assignment>').replaceAll(os.homedir().replaceAll('\\','/'),'<user-home>');
const run=(exe,args)=>{const r=cp.spawnSync(exe,args,{cwd:root,encoding:'utf8',windowsHide:true});if(r.error)throw r.error;return {command:[exe,...args].map(evidencePath),exitCode:r.status,stdout:evidencePath(r.stdout.trim()),stderr:evidencePath(r.stderr.trim())};};
const selectedArg=process.argv.find(a=>a.startsWith('--models=')),selected=selectedArg?selectedArg.slice(9).split(','):null;
if(selected&&selected.some(id=>!['B01','B02','B03','B04'].includes(id)))throw Error('Use --models=B01,B04 or omit for all models.');
const reportPath=path.join(root,'Prototypes/high-fi/rendered/srs-model-render-checks.json');
const previous=selected?JSON.parse(fs.readFileSync(reportPath,'utf8')):null;
const report={runTimestamp:new Date().toISOString(),baseline:'044a0407ec292b08c5ee84f590ef0005b1faf4da',scope:'Model parser/render only; visual inspection recorded separately.',mermaid:[],u01:previous?.u01||{}};
for(const n of ['B01_user_query_guide_flow','B02_ai_query_fallback_flow','B03_feedback_submission_flow','B04_maintainer_data_flow']){
 if(selected&&!selected.includes(n.slice(0,3))){const item=previous.mermaid.find(m=>m.model===n);if(!item||hash(path.join(root,item.source))!==item.sourceSha256||item.outputs.some(o=>hash(path.join(root,o.file))!==o.sha256))throw Error('Unchanged model hashes differ: '+n);report.mermaid.push({...item,reusedEvidence:{checkedAt:report.runTimestamp,previousRunTimestamp:previous.runTimestamp,reason:'Source and SVG/PNG unchanged; hashes rechecked, no new render.'}});continue;}
 const source='Models/business-flows/source/'+n+'.mmd',item={model:n,source,sourceSha256:hash(path.join(root,source)),outputs:[]};
 for(const ext of ['svg','png']){const file='Models/business-flows/rendered/'+n+'.'+ext,result=run(process.execPath,[cli,'-i',source,'-o',file,'-p',config,'-b','white','-s','1.5']);item.outputs.push({file,...result,sha256:result.exitCode===0?hash(path.join(root,file)):null});if(result.exitCode!==0)throw Error(n+' '+result.stderr);}
 item.parse={method:'Mermaid CLI parses the input before producing each SVG/PNG',exitCode:0};report.mermaid.push(item);console.log(n+' Parse/Render PASS');
}
if(selected){const u=JSON.parse(fs.readFileSync(path.join(root,'Models/use-cases/rendered/U01_render-checks.json'),'utf8'));if(u.files.some(f=>hash(path.join(root,f.file))!==f.sha256))throw Error('U01 hashes differ');report.u01={...report.u01,reusedEvidence:{checkedAt:report.runTimestamp,previousRunTimestamp:u.runTimestamp,reason:'U01 source and previews unchanged; hashes rechecked.'}};fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');console.log('Unchanged model evidence hashes PASS');process.exit(0);}
const java=process.env.JIGO_JAVA||path.join(os.homedir(),'.jdks/openjdk-26.0.1/bin/java.exe'),jar=path.join(os.tmpdir(),'jigo-plantuml/plantuml.jar');
const source='Models/use-cases/source/U01_jigo_use_case_diagram.puml',out=path.join(root,'Models/use-cases/rendered');fs.mkdirSync(out,{recursive:true});
const parser=run(java,['-Djava.awt.headless=true','-jar',jar,'--check-syntax','-charset','UTF-8',source]);
const u={schemaVersion:2,runTimestamp:new Date().toISOString(),scope:'Step 10 U01 parser/render; no service validation',environment:{java:run(java,['--version']),plantuml:run(java,['-jar',jar,'-version']),jarLocation:'TEMP only; not delivered',jarSha256:hash(jar)},parser,render:{},files:[]};
if(parser.exitCode!==0)throw Error(parser.stderr);
for(const ext of ['svg','png']){const r=run(java,['-Djava.awt.headless=true','-jar',jar,'--format',ext,'--output-dir',out,'-charset','UTF-8',...(ext==='png'?['-Sdpi=192']:[]),source]);u.render[ext]=r;if(r.exitCode!==0)throw Error(r.stderr);}
for(const file of [source,'Models/use-cases/rendered/U01_jigo_use_case_diagram.svg','Models/use-cases/rendered/U01_jigo_use_case_diagram.png'])u.files.push({file,bytes:fs.statSync(path.join(root,file)).size,sha256:hash(path.join(root,file))});
u.visual={status:'PENDING',inspected:[]};fs.writeFileSync(path.join(out,'U01_render-checks.json'),JSON.stringify(u,null,2)+'\n');report.u01={parserExitCode:parser.exitCode,svg:u.render.svg.exitCode,png:u.render.png.exitCode};
fs.writeFileSync(path.join(root,'Prototypes/high-fi/rendered/srs-model-render-checks.json'),JSON.stringify(report,null,2)+'\n');console.log('U01 Parser/SVG/PNG PASS');
