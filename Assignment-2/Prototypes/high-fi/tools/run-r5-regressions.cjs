const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),reviewDir=process.env.JIGO_REVIEW_DIR||'final/r5-review-fix',out=path.join(root,reviewDir,process.env.JIGO_R5_RUN||'regression');
if(process.argv[2]==='--one'){
 const suite=process.argv[3],dir=path.join(out,suite);fs.mkdirSync(dir,{recursive:true});process.env.JIGO_R4C_OUT=dir;
 for(const name of ['r4b1','u1','u2','u3','r4c'])require('./'+name+'-browser.cjs').out=dir;
 require('./r4c-u2-browser.cjs').out=dir;
 const filename=path.join(__dirname,suite+'.cjs'),mod=new Module(filename,module);mod.filename=filename;mod.paths=module.paths;
 // Redirect output only; original assertions and actions are executed unchanged.
 let code=fs.readFileSync(filename,'utf8').replace(/final\/r4c-a\/default-u1/g,reviewDir+'/'+(process.env.JIGO_R5_RUN||'regression')+'/'+suite).replace(/final\/r4c-a\/legacy-migrated/g,reviewDir+'/'+(process.env.JIGO_R5_RUN||'regression')+'/'+suite);
 mod._compile(code,filename);
}else{
 fs.mkdirSync(out,{recursive:true});const results=[],suites=[['build',false],['verify-r4c-legacy',false],['verify-u1',true],['verify-u2',true],['verify-u3',false],['verify-r4c-u1',false],['verify-r4c-u2',false],['verify-r4c-journeys',false],['verify-r4c-feedback',false],['verify-r4b1',false]];
 async function worker(){while(suites.length){const [suite,compat]=suites.shift(),start=Date.now();await new Promise(resolve=>{const child=cp.spawn(process.execPath,[__filename,'--one',suite],{env:{...process.env,JIGO_BUILD_OUT:path.join(out,suite),JIGO_U1_COMPAT:compat?'1':'0'}});let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);child.on('close',(exit,signal)=>{fs.writeFileSync(path.join(out,suite+'.log'),output);results.push({suite,compat,exit,signal,elapsedMs:Date.now()-start});fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));console.log(suite+': '+exit+' '+output.trim().split('\n').at(-1));resolve();});});}}
 Promise.all([worker(),worker(),worker()]);
}
