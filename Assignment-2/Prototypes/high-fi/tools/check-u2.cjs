'use strict';
const path=require('node:path'),cp=require('node:child_process'),root=path.resolve(__dirname,'..'),out=path.join(root,'final/r4b2-u2');
for(const [file,env]of [['build.cjs',{JIGO_BUILD_OUT:out}],['verify.cjs',{JIGO_VERIFY_OUT:path.join(out,'regression-legacy')}],['verify-r4b1.cjs',{JIGO_R4B1_OUT:path.join(out,'regression-maintainer')}],['verify-u1.cjs',{JIGO_U1_OUT:path.join(out,'regression-u1')}],['verify-u2.cjs',{}]]){
 const r=cp.spawnSync(process.execPath,[path.join(__dirname,file)],{env:{...process.env,...env},stdio:'inherit'});if(r.status!==0)process.exit(r.status||1);
}
