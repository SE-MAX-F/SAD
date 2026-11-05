'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),src=path.join(root,'src'),out=path.join(root,'final');
const pages=['p01-query.html','p02-ai-confirm.html','p03-comparison.html','p04-guide.html','p05-feedback.html','p06-maintainer-dashboard.html','p07-maintainer-review.html'];
const checks=[];
const check=(name,pass,detail='')=>checks.push({name,pass:!!pass,detail});
for(const page of pages){
 const text=fs.readFileSync(path.join(src,page),'utf8');
 check(`${page} HTML entry`,text.includes('<!doctype html>')&&text.includes('</html>'));
 const data=text.match(/<script type="application\/json" id="demo-data">([^<]+)<\/script>/);
 try{JSON.parse(data?.[1]||'');check(`${page} demo JSON`,true);}catch(e){check(`${page} demo JSON`,false,e.message);}
 for(const item of [...text.matchAll(/(?:href|src)="([^"]+)"/g)]){
  const target=item[1];if(target.startsWith('#')||target.startsWith('data:'))continue;
  if(/^https?:/i.test(target)){check(`${page} no remote asset`,false,target);continue;}
  const file=target.split(/[?#]/)[0],resolved=path.resolve(src,file);
  check(`${page} local link ${file}`,resolved.startsWith(src+path.sep)&&fs.existsSync(resolved));
 }
}
try{new vm.Script(fs.readFileSync(path.join(src,'assets/hifi.js'),'utf8'));check('JavaScript parses',true);}catch(e){check('JavaScript parses',false,e.message);}
check('CSS nonempty',fs.statSync(path.join(src,'assets/hifi.css')).size>1000);
check('P02 inherited source unchanged',crypto.createHash('sha256').update(fs.readFileSync(path.join(src,'p02-ai-confirm.html'))).digest('hex')===crypto.createHash('sha256').update(fs.readFileSync(path.resolve(root,'../../../Assignment-1/Prototypes/high-fi/src/p02-ai-confirm.html'))).digest('hex'));
fs.mkdirSync(out,{recursive:true});
const report={schemaVersion:1,stage:'Assignment 2 High-Fi source build',scope:'Static HTML/CSS/JS and local links only; no services or WeChat validation.',runTimestamp:new Date().toISOString(),checks,passed:checks.filter(x=>x.pass).length,failed:checks.filter(x=>!x.pass).length};
fs.writeFileSync(path.join(out,'build-manifest.json'),JSON.stringify(report,null,2)+'\n');
console.log(`build checks: ${report.passed} PASS, ${report.failed} FAIL`);
for(const row of checks.filter(x=>!x.pass))console.error(row.name,row.detail);
if(report.failed)process.exitCode=1;
