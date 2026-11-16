// Execute the prior RF-01/02/03 assertions with controlled automatic-query delivery.
const fs=require('fs'),path=require('path'),Module=require('module'),filename=path.join(__dirname,'verify-r5.cjs');
let source=fs.readFileSync(filename,'utf8').replace("final/r5-review-fix'","final/r5-review-fix-02/previous-findings'");
const dir=path.resolve(__dirname,'../final/r5-review-fix-02/previous-findings');fs.mkdirSync(dir,{recursive:true});
source=source.replace("const s=()=>h.snapshot(p)","let holdNatural=false;const s=()=>h.snapshot(p)");
source=source.replace("natural=async text=>{await p.click", "natural=async text=>{if(holdNatural){await h.demo(p);await p.select('#u1-delivery','manual');}await p.click");
source=source.replace("await p.click('#editor-submit');},pair=", "await p.click('#editor-submit');if(holdNatural){const j=(await s()).jobs.filter(j=>j.kind==='parse'&&!j.done).at(-1);if(j)await p.click(`[data-u1-release=\"${j.id}\"]`);}},pair=");
source=source.replace('let states=[];','holdNatural=true;let states=[];');
source=source.replace("if(via==='button')await h.intent(p,'now');else await natural('现在出发');await p.click('#u3-edit-now');", "if(via==='natural'){await pair();await act('tt-apply');}if(via==='button')await h.intent(p,'now');else await natural('现在出发');await p.click('#u3-edit-now');");
const mod=new Module(filename,module);mod.filename=filename;mod.paths=module.paths;mod._compile(source,filename);
