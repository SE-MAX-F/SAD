'use strict';
const path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=path.join(root,'final/r4b2-u1');
const jobs=[['build.cjs',{JIGO_BUILD_OUT:out}],['verify.cjs',{JIGO_VERIFY_OUT:path.join(out,'regression-legacy')}],['verify-r4b1.cjs',{JIGO_R4B1_OUT:path.join(out,'regression-maintainer')}],['verify-u1.cjs',{}]];
for(const [file,env]of jobs){const result=cp.spawnSync(process.execPath,[path.join(__dirname,file)],{stdio:'inherit',env:{...process.env,...env}});if(result.status!==0)process.exit(result.status||1);}
