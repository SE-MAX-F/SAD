'use strict';
const h=require('./r4c-browser.cjs');
(async()=>{const b=await h.launch(),r=h.report('R4C initial defect reproduction');try{const p=await h.instrument(b,r);await h.open(p);await h.fixture(p,'u3-now');await h.submit(p);await h.navigate(p,'#u2-workspace a');const feedbackLink=await p.$$eval('#u2-workspace a',ns=>ns.some(n=>n.href.includes('p05-feedback')));await h.check(r,p,'DEF-01','P04提供可见的同次结果反馈入口',feedbackLink,{},['P01载入now素材','查询','查看攻略']);
 await h.navigate(p,'.nav .back');await h.navigate(p,'.nav .back');const s=await p.evaluate(()=>window.JiGoQueryDemo?.snapshot());await h.check(r,p,'DEF-02','P03返回P01保留实际原条件及来源',s?.c.origin==='测试起点O',{},['P04返回P03','P03返回P01']);
 await p.goto(h.base+'/p05-feedback.html?state=unknown&check-result=missing',{waitUntil:'networkidle0'});await p.click('[data-action=check-feedback]');await h.pause(200);await h.check(r,p,'DEF-03','核查未找到保持Unknown且不开放重提',await p.evaluate(()=>document.body.dataset.state!=='failed'&&document.getElementById('feedback-failed-actions').hidden),{lookup:'missing'},['核查提交状态'],'服务§5.2第126行');
 await h.open(p);await p.click('[data-edit=origin]');await h.check(r,p,'DEF-04','编辑对话框将键盘焦点移入表单',await p.evaluate(()=>!!document.activeElement.closest('#dialog-backdrop')),{},['打开起点编辑']);
}finally{await b.close();h.save(r,'pre-fix-defects.json');}})().catch(e=>{console.error(e);process.exitCode=1;});
