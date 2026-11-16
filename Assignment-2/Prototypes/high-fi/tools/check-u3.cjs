'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=path.join(root,'final/r4b2-u3');
fs.mkdirSync(out,{recursive:true});
const jobs=[
 ['build','build.cjs',{JIGO_BUILD_OUT:out},'build-manifest.json'],
 ['legacy','verify.cjs',{JIGO_VERIFY_OUT:path.join(out,'regression-legacy')},'regression-legacy/interaction-checks.json'],
 ['maintainer','verify-r4b1.cjs',{JIGO_R4B1_OUT:path.join(out,'regression-maintainer')},'regression-maintainer/interaction-checks.json'],
 ['historical-u1-default','verify-u1.cjs',{JIGO_U1_OUT:path.join(out,'historical-u1-default')},'historical-u1-default/interaction-checks.json',true],
 ['historical-u2-default','verify-u2.cjs',{JIGO_U2_OUT:path.join(out,'historical-u2-default')},'historical-u2-default/interaction-checks.json',true],
 ['u1-scheduled-compatibility','verify-u1.cjs',{JIGO_U1_COMPAT:'1',JIGO_U1_OUT:path.join(out,'regression-u1')},'regression-u1/interaction-checks.json'],
 ['u2-scheduled-compatibility','verify-u2.cjs',{JIGO_U1_COMPAT:'1',JIGO_U2_OUT:path.join(out,'regression-u2')},'regression-u2/interaction-checks.json'],
 ['u3','verify-u3.cjs',{},'interaction-checks.json']
];
const report={stage:'U3 complete regression and historical migration',timestamp:new Date().toISOString(),runs:[]};
for(const [name,script,extra,file,historical=false] of jobs){
 const env={...process.env,JIGO_U1_COMPAT:'',...extra};
 const result=cp.spawnSync(process.execPath,[path.join(__dirname,script)],{cwd:root,env,encoding:'utf8',timeout:240000});
 fs.writeFileSync(path.join(out,name+'.log'),(result.stdout||'')+(result.stderr||''));
 let evidence;try{evidence=JSON.parse(fs.readFileSync(path.join(out,file),'utf8'));}catch{}
 const failure=evidence?.fatal||'';
 const migrated=historical&&result.status===1&&evidence?.failed===1&&failure.includes('#u1-handoff');
 const pass=historical?migrated:result.status===0&&evidence?.failed===0;
 report.runs.push({name,script,historical,exitCode:result.status,passed:evidence?.passed,failed:evidence?.failed,evidence:file,assessment:historical?(migrated?'HISTORICAL SPEC FAIL RECORDED':'UNEXPECTED FAILURE'):(pass?'PASS':'FAIL'),accepted:pass,error:result.error?.message});
 console.log(`${name}: ${evidence?.passed} PASS / ${evidence?.failed} FAIL / ${report.runs.at(-1).assessment}`);
}
report.currentSpecificationPassed=report.runs.filter(x=>!x.historical).every(x=>x.accepted);
report.historicalFailuresRecorded=report.runs.filter(x=>x.historical).every(x=>x.accepted);
fs.writeFileSync(path.join(out,'regression-summary.json'),JSON.stringify(report,null,2)+'\n');
if(!report.currentSpecificationPassed||!report.historicalFailuresRecorded)process.exitCode=1;
