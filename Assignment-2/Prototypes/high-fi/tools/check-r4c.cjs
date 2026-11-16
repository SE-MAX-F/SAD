'use strict';
const h=require('./r4c-browser.cjs'),cp=require('node:child_process');
const jobs=[
 ['build','build.cjs',{JIGO_BUILD_OUT:h.out},'build-manifest.json'],
 ['legacy-original','verify.cjs',{JIGO_VERIFY_OUT:h.path.join(h.out,'legacy-original')},null],
 ['legacy-migrated','verify-r4c-legacy.cjs',{},'legacy-migrated/interaction-checks.json'],
 ['maintainer','verify-r4b1.cjs',{JIGO_R4B1_OUT:h.path.join(h.out,'maintainer')},'maintainer/interaction-checks.json'],
 ['u1-compatibility','verify-u1.cjs',{JIGO_U1_COMPAT:'1',JIGO_U1_OUT:h.path.join(h.out,'u1-compatibility')},'u1-compatibility/interaction-checks.json'],
 ['u2-compatibility','verify-u2.cjs',{JIGO_U1_COMPAT:'1',JIGO_U2_OUT:h.path.join(h.out,'u2-compatibility')},'u2-compatibility/interaction-checks.json'],
 ['u3','verify-u3.cjs',{JIGO_U3_OUT:h.path.join(h.out,'u3')},'u3/interaction-checks.json'],
 ['default-u1','verify-r4c-u1.cjs',{},'default-u1/interaction-checks.json'],
 ['default-u2','verify-r4c-u2.cjs',{},'default-u2/interaction-checks.json'],
 ['journeys','verify-r4c-journeys.cjs',{},'journey-checks.json'],
 ['feedback','verify-r4c-feedback.cjs',{},'feedback-checks.json'],
 ['visual','audit-r4c-visual.cjs',{JIGO_R4C_SHOTS:'1'},'visual-checks.json']
];
(async()=>{const report={stage:'R4C complete execution',timestamp:new Date().toISOString(),sourceVersion:h.head,sourceHashes:h.hashes(),runs:[]};h.fs.mkdirSync(h.out,{recursive:true});
 // Independent suites use two browser processes; each suite keeps its own page state.
 for(let i=0;i<jobs.length;i+=2)await Promise.allSettled(jobs.slice(i,i+2).map(async([name,script,extra,file])=>{const start=new Date().toISOString();const result=await new Promise(resolve=>cp.execFile(process.execPath,[h.path.join(__dirname,script)],{cwd:h.root,env:{...process.env,JIGO_U1_COMPAT:'',JIGO_R4C_SHOTS:'',...extra},encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024},(error,stdout,stderr)=>resolve({error,stdout,stderr,status:error?.code||0})));h.fs.writeFileSync(h.path.join(h.out,name+'.log'),result.stdout+result.stderr);let evidence;try{if(file)evidence=JSON.parse(h.fs.readFileSync(h.path.join(h.out,file)));}catch{}let accepted=result.status===0&&evidence?.failed===0;
 if(name==='legacy-original'){const checks=[...result.stdout.matchAll(/^(PASS|FAIL) (.+)$/gm)].map(x=>({name:x[2],pass:x[1]==='PASS'}));evidence={stage:'Unmodified Legacy post-fix abort',timestamp:start,sourceVersion:h.head,sourceHashes:h.hashes(),checks,passed:checks.filter(x=>x.pass).length,failed:checks.filter(x=>!x.pass).length,aborted:result.status!==0,error:result.stderr,reason:'原脚本期待missing直接变failed，与服务§5.2冲突；等待failed超时，后续未执行。原68项以明确失败证明素材另测。'};file='legacy-original/aborted-checks.json';h.fs.mkdirSync(h.path.dirname(h.path.join(h.out,file)),{recursive:true});h.fs.writeFileSync(h.path.join(h.out,file),JSON.stringify(evidence,null,2)+'\n');accepted=evidence.aborted&&result.stderr.includes('Waiting failed')&&checks.at(-1)?.name==='P05 unknown has no direct retry';}
 const row={name,script,startedAt:start,finishedAt:new Date().toISOString(),exitCode:result.status,evidence:file,passed:evidence?.passed,failed:evidence?.failed,accepted,historicalConflict:name==='legacy-original'};report.runs.push(row);console.log(JSON.stringify(row));}));
 report.passed=report.runs.every(x=>x.accepted)&&report.runs.length===jobs.length;h.fs.writeFileSync(h.path.join(h.out,'run-summary.json'),JSON.stringify(report,null,2)+'\n');if(!report.passed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
