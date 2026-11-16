/* Assignment 2: synthetic interaction prototype. No external services or traffic facts are fetched. */
(() => {
 'use strict';
 const page=document.body.dataset.page,params=new URLSearchParams(location.search);
 if(page==='feedback'&&location.hash.startsWith('#r4cctx='))params.set('r4cctx',decodeURIComponent(location.hash.slice(8)));
 if(page==='review'&&document.body.hasAttribute('data-r4'))return;
 if(document.body.hasAttribute('data-u1'))return;
 if(new URLSearchParams(location.search).get('u2')==='1')return;
 const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)];
 const demo=JSON.parse($('demo-data').textContent),keys=['origin','destination','date','time','qualification','luggage','preference'];
 const defaults={origin:'嘉定校区 · 示例地点 A',destination:'虹桥火车站',date:'2026-10-23',time:'16:00',qualification:'学生',luggage:'携带行李',preference:'少走路'};
 const c=Object.fromEntries(keys.map(k=>[k,params.has(k)?params.get(k):defaults[k]]));
 const labels={origin:'具体起点',destination:'具体目的地',date:'出行日期',time:'指定时间',qualification:'身份条件',luggage:'行李',preference:'本次主要软偏好',};
 const options={origin:['嘉定校区 · 示例地点 A','四平路校区 · 示例地点 B','虹桥火车站','虹桥机场 T1','虹桥机场 T2'],destination:['虹桥火车站','虹桥机场 T1','虹桥机场 T2','四平路校区 · 示例地点 B','嘉定校区 · 示例地点 A'],qualification:['学生','教职工'],luggage:['携带行李','不携带行李'],preference:['少走路','少换乘','少花钱','更早到达']};
 const safe=new Set((params.get('safe')||'').split(',').filter(k=>keys.includes(k)));
 let cv=Number(params.get('cv'))||1,qv=Number(params.get('qv'))||1,dv=params.get('dv')||'3';
 if(page==='home'&&params.get('empty')==='1')for(const k of keys)c[k]='';
 if(page==='home')keys.filter(k=>c[k]).forEach(k=>safe.add(k));
 const programContext={currentDateTime:params.get('contextNow')||'2026-10-20T12:00:00+08:00',timeZone:'Asia/Shanghai',source:'程序提供的固定演示时钟，非真实服务调用'};
 let scheme=params.get('scheme')==='B'?'B':'A',raw=params.get('raw')||'周五去虹桥，带箱子，想少走路。';
 let state=params.get('state')||(page==='ai'?'clarify':page==='review'?'draft':'normal');
 let queryFault=params.get('queryFault')==='1'||(page==='comparison'&&state==='failed'),stale=params.get('stale')==='1'||state==='updated';
 let editorFields=[],editorKind='',checked=false,maintenanceState=state,feedbackState=state,toastTimer,manualRevision=0,locationPending=0,currentDataVersion=dv;
 let activeSchemeIds=[];
 const pendingMaintenance=()=>['publishing','publish-checking','publish-unknown','feedback-record-failed'].includes(maintenanceState);
 const restrictedMaintenance=()=>['access-denied','session-expired'].includes(maintenanceState);
 const guardedMaintenanceActions=new Set(['continue-review','needs-review','record-review','check-edit','publish','withdraw','republish']);
 const originalLinks=all('a[href*=".html"]').map(a=>({a,target:new URL(a.getAttribute('href'),location.href)}));
 if(page==='ai'&&keys.some(k=>params.has(k)))for(const k of keys)if(!params.has(k))c[k]='';
 if(page==='ai'&&!keys.some(k=>params.has(k))){
  for(const k of keys)c[k]='';
  if(!['timeout','unavailable','parse-failed','parsing'].includes(state)){
   Object.assign(c,{origin:defaults.origin,date:'2026-10-23',qualification:'学生',luggage:'携带行李',preference:'少走路'});
   Object.keys(c).filter(k=>c[k]).forEach(k=>safe.add(k));
  }
 }
 if(page==='ai'&&state==='correction'&&!params.has('destination'))Object.assign(c,defaults,{destination:''});
 const versions=()=>'示例 v'+dv;
 const icon=n=>'<svg class="ico" aria-hidden="true"><use href="assets/icons.svg#'+n+'"></use></svg>';
 function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
 function url(file,extra={}){
  const u=new URL(file,location.href),base={...c,raw,scheme,cv,qv,dv,safe:[...safe].join(','),queryFault:queryFault?'1':'0',stale:stale?'1':'0',...(params.has('u1ctx')?{u1ctx:params.get('u1ctx')}:{}),role:params.get('role')||'',feeUnknown:params.get('feeUnknown')||'',contextNow:programContext.currentDateTime};
  for(const[k,v]of Object.entries({...base,...extra}))u.searchParams.set(k,v==null?'':String(v));
  return u.href;
 }
 function syncLinks(){for(const {a,target}of originalLinks){
  if(page==='dashboard'&&target.pathname.endsWith('p07-maintainer-review.html')){a.href=target.href;continue;}
  a.href=url(target.pathname.split('/').pop(),Object.fromEntries(target.searchParams));if(target.hash)a.hash=target.hash;}}
 function missing(){return ['origin','destination','date','time','qualification'].filter(k=>!c[k]||(['origin','destination'].includes(k)&&['嘉定','虹桥','嘉定校区','虹桥枢纽'].includes(c[k])));}
 function conditionProblem(){
  if(missing().length)return '请补充或明确：'+missing().map(k=>labels[k]).join('、')+'。';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(c.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)||Number.isNaN(Date.parse(c.date+'T00:00:00Z'))||new Date(c.date+'T00:00:00Z').toISOString().slice(0,10)!==c.date)return '请填写明确且有效的日期和时间。';
  if(c.origin===c.destination)return '起点与终点不能相同，请修改具体地点。';
  return '';
 }
 function invalidate(){cv++;checked=false;}
 function accept(values){let changed=false;for(const[k,v]of Object.entries(values)){if(c[k]!==v)changed=true;c[k]=v;safe.add(k);if(k==='origin'){manualRevision++;if(page==='home'&&locationPending){$('home-status').hidden=false;$('home-status').textContent='已保留你手动选择的起点。';$('location-label').textContent='手动起点已保留';}}}if(changed)invalidate();return changed;}
 function fillFields(host,fields){
  host.replaceChildren();
  for(const k of fields){
   const label=document.createElement('label');label.textContent=labels[k];
   let input;
   if(options[k]){input=document.createElement('select');input.append(new Option(k==='preference'?'无额外偏好':'请选择', ''));const pairs=options[k].map(v=>Array.isArray(v)?v:[v,v]);if(c[k]&&!pairs.some(v=>v[0]===c[k]))pairs.unshift([c[k],c[k]]);for(const[v,t]of pairs)input.append(new Option(t,v));}
   else {input=document.createElement('input');input.type=k==='date'?'date':k==='time'?'time':'text';}
   input.name=k;input.value=c[k]||'';input.required=['origin','destination','date','time','qualification'].includes(k);label.append(input);host.append(label);
  }
 }
 function readFields(host,fields){return Object.fromEntries(fields.map(k=>[k,host.querySelector('[name="'+k+'"]').value.trim()]));}
 function openEditor(fields,kind='conditions'){
  editorFields=fields;editorKind=kind;$('dialog-title').textContent=kind==='ai'?'用自然语言表达需求':'修改出行条件';
  $('dialog-copy').textContent=kind==='ai'?'复用当前页面已有条件，只需表达补充或修改内容。本页演示不调用真实 AI。':'保留其他正确条件。影响查询或排序的修改使旧结果失效，重新查询后查看。';
  if(kind==='location'){
   $('dialog-title').textContent='使用当前位置';$('dialog-copy').textContent='使用当前位置需要获得你的授权；也可以手动选择起点。';$('editor-fields').innerHTML='<p>本页只演示定位状态，不读取手机位置。</p>';$('editor-submit').textContent='继续 · 状态演示';
  } else if(kind==='ai'){
   $('editor-fields').innerHTML='<label>出行需求<textarea name="raw" class="raw-input"></textarea></label><div class="demo-scenarios"><button type="button" data-action="complete-example">填入完整示例</button><button type="button" data-action="ambiguous-example">填入含糊示例</button><button type="button" data-action="ai-failure-example">演示 AI 故障</button></div>';
   $('editor-fields').querySelector('textarea').value=raw;$('editor-submit').textContent='发送需求 · 演示';
  } else {fillFields($('editor-fields'),fields);$('editor-submit').textContent=params.get('edit')==='1'||page==='comparison'?'保存并重新查询':'保存条件';}
  $('dialog-backdrop').hidden=false;
 }
 function closeEditor(){$('dialog-backdrop').hidden=true;}
 function commonQuery(source,extra={}){
  const problem=conditionProblem();if(problem){if(page==='home'){$('home-status').textContent=problem;$('home-status').hidden=false;}else toast(problem);if(missing().length&&page==='home')openEditor(missing());return;}
  keys.forEach(k=>safe.add(k));qv++;
  // Only selects synthetic fixtures, not a backend implementation.
  let result=extra.state||params.get('demo-query-result')||'results';if(queryFault)result='failed';
  location.href=url('p03-comparison.html',{source,state:result,role:'',stale:'0',...extra});
 }
 function sync(){
  all('[data-value]').forEach(n=>{const k=n.dataset.value;n.textContent=c[k]||({origin:'请选择具体起点',destination:'请选择具体节点',date:'请补充日期',time:'请填写时间',qualification:'选择身份'}[k]||'未设置');});
  all('[data-raw]').forEach(n=>n.textContent=raw);
  all('[data-scheme]').forEach(n=>n.textContent='方案 '+scheme);
  all('[data-version]').forEach(n=>n.textContent=versions());
  all('[data-condition-version]').forEach(n=>n.textContent='按当前出行条件');
  all('[data-result-version]').forEach(n=>n.textContent='本次查询 · 演示');
  all('[data-preference]').forEach(n=>n.classList.toggle('selected',c.preference===n.dataset.preference));
  all('[data-action="luggage"]').forEach(n=>n.classList.toggle('selected',c.luggage==='携带行李'));
  const selected=demo.schemes[scheme];
  all('[data-metric]').forEach(n=>n.textContent=selected[n.dataset.metric]);
  const feeUnknown=params.get('feeUnknown')==='1'||state==='fee-unknown';
  all('[data-selected-cost]').forEach(n=>n.textContent=feeUnknown&&scheme==='A'?'暂无完整信息':'¥'+selected.cost);
  all('[data-role-selected]').forEach(n=>n.textContent=params.get('role')||'系统方案');
  all('[data-selected-times]').forEach(n=>n.textContent=times(scheme));
  syncLinks();
 }
 function times(id){const t={A:['16:00','17:08'],B:['16:00','17:22']};return '示例从起点出发 '+t[id][0]+' · 预计到达 '+t[id][1];}
 function initAI(){
  const errors={timeout:['整理条件超时','保留原文和安全用户值，可改用普通查询。'],unavailable:['AI 助手暂时不可用','你仍可以手动填写条件；普通查询入口保留。'],'parse-failed':['暂时未能形成有效条件','无效结构不进入查询，可重新表达或转普通表单。'],parsing:['正在整理出行条件','此处只演示等待状态，未调用真实 AI。']};
  if(errors[state]){$('ai-regular').hidden=true;$('ai-error').hidden=false;$('ai-error-title').textContent=errors[state][0];$('ai-error-copy').textContent=errors[state][1];return;}
  if(state==='ready'&&!conditionProblem()){commonQuery('ai');return;}
  const fields=state==='correction'?['destination']:missing();
  const known=$('ai-known-conditions');for(const k of ['origin','destination','time','qualification'].filter(k=>c[k]&&!fields.includes(k))){const row=document.createElement('div');row.className='condition-row';const a=document.createElement('span'),b=document.createElement('strong');a.className='name';a.textContent=labels[k];b.textContent=c[k];row.append(a,b);known.append(row);}
  if(!fields.length&&!conditionProblem()){commonQuery('ai');return;}
  $('ai-retained').textContent=[c.luggage,c.preference].filter(Boolean).join(' · ')||'已有明确条件保留';
  $('relative-date').hidden=!/今天|明天|周五|星期五|现在/.test(raw)||!c.date;
  $('relative-date').textContent='相对日期 → '+(c.date||'请补充具体日期')+' · 上海时区，参照 '+programContext.currentDateTime.slice(0,10)+'（演示）';
  $('clarification-title').textContent=state==='correction'?'请修正本项条件':'请补充本轮 '+fields.length+' 项必要信息';
  fillFields($('clarify-fields'),fields.length?fields:keys);
  $('clarify-form').addEventListener('submit',e=>{e.preventDefault();accept(readFields($('clarify-fields'),fields.length?fields:keys));const problem=conditionProblem();if(problem){toast(problem);return;}commonQuery('ai');});
 }
 function fixtureIds(){const min=Number(c.time.slice(0,2))*60+Number(c.time.slice(3));return ['A','B'].filter(id=>({A:970,B:965})[id]>=min);}
 function explainCurrentResults(){
  if(!activeSchemeIds.length)return '当前没有可解释的适用方案，请先重新查询。';
  const fareKnown=id=>!(id==='A'&&(params.get('feeUnknown')==='1'||state==='fee-unknown'));
  const details=activeSchemeIds.map(id=>{const item=demo.schemes[id];return '方案 '+id+'：预计 '+item.minutes+' 分钟，步行 '+item.walking+' km，'+(fareKnown(id)?'总费用 ¥'+item.cost:'总费用信息不完整');});
  const comparisons=[];
  if(activeSchemeIds.length>1){
   const walking=activeSchemeIds.map(id=>({id,value:demo.schemes[id].walking})).sort((a,b)=>a.value-b.value);
   if(walking[0].value<walking[1].value)comparisons.push('方案 '+walking[0].id+' 的已知步行距离更短');
   if(activeSchemeIds.every(fareKnown)){
    const fares=activeSchemeIds.map(id=>({id,value:demo.schemes[id].cost})).sort((a,b)=>a.value-b.value);
    if(fares[0].value<fares[1].value)comparisons.push('方案 '+fares[0].id+' 的已知总费用更低');
   }else comparisons.push('部分方案总费用信息不完整，暂不比较总价');
  }
  return '依据本次系统返回：'+details.join('；')+'。'+(comparisons.length?comparisons.join('；')+'。':'')+'查看攻略可获得乘车步骤，解释不改变当前排序。';
 }
 function initComparison(){
  const normal=['normal','results','single','fee-unknown','mixed'].includes(state);
  if(normal&&(c.date!==defaults.date||c.origin!==defaults.origin||c.destination!==defaults.destination||c.time!==defaults.time))state='uncertain';
  else if(normal&&!fixtureIds().length)state='none';
  document.body.dataset.state=state;$('actual-conditions').replaceChildren();
  const rows=[['出发日期',c.date],['出发时间',c.time],['身份 / 行李',c.qualification+' · '+(c.luggage||'未提供')],['偏好',c.preference||'无额外偏好']];
  for(const[label,value]of rows){const r=document.createElement('div'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=label;b.textContent=value;r.append(a,b);$('actual-conditions').append(r);}
  const messages={none:['当前条件下无适用方案','查询已完成，资料足够；收录方案没有满足当前条件的结果。不自动放宽条件或改查次日。'],failed:['暂时无法完成查询','本次查询没有正常完成；已保留条件，请重试。'],running:['正在查询 · 状态演示','正在等待本次结果，已保留出行条件。'],invalidated:['条件已修改，需要重新查询','保留有效条件，旧结果已失效。']};
  if(messages[state]){$('result-area').hidden=true;$('query-state').hidden=false;$('query-state-title').textContent=messages[state][0];$('query-state-copy').textContent=messages[state][1];document.querySelector('[data-action="retry-query"]').disabled=state==='running';}
  let ids=(c.preference==='少花钱'?['B','A']:['A','B']).filter(id=>fixtureIds().includes(id));
  if(state==='single')ids=ids.slice(0,1);
  if(state==='mixed')ids=ids.filter(id=>id==='A');
  if(state==='uncertain'){ids=[];$('uncertain-card').hidden=false;$('comparison-title').textContent='完整方案暂无法确认';$('uncertain-copy').textContent='关键资料不足，当前没有可确认的完整结果；本地样例仅覆盖示例日期与地点。';}
  if(state==='mixed'){$('uncertain-card').hidden=false;$('uncertain-copy').textContent='方案 B 的关键资料正在核实，不提供攻略；方案 A 仍可比较。';}
  activeSchemeIds=messages[state]||stale?[]:[...ids];
  all('[data-scheme-card]').forEach(card=>card.hidden=!ids.includes(card.dataset.schemeCard));
  ids.forEach(id=>$('scheme-list').append(document.querySelector('[data-scheme-card="'+id+'"]')));
  for(const id of ids){document.querySelector('[data-role="'+id+'"]').textContent='系统方案';document.querySelector('[data-times="'+id+'"]').textContent=times(id)+' · Demo';
   document.querySelector('[data-reason="'+id+'"]').textContent=c.preference==='少走路'?'系统排序依据：比较本轮已知步行指标。':c.preference==='少花钱'?'系统排序依据：比较已知费用；未知费用不按零参与。':'系统按既定规则返回顺序；指标为本页合成数据。';
   const a=document.querySelector('[data-guide="'+id+'"]');a.href=url('p04-guide.html',{scheme:id,role:'系统方案',state:'normal'});
   if(stale){a.setAttribute('aria-disabled','true');a.tabIndex=-1;a.addEventListener('click',e=>e.preventDefault());}
  }
  if(state==='fee-unknown'||params.get('feeUnknown')==='1'){document.querySelector('[data-cost="A"]').textContent='暂无完整信息';document.querySelector('[data-cost="A"]').classList.add('unknown');}
  $('no-alternative').hidden=ids.length!==1;
  if(state==='uncertain'||!ids.length)document.querySelector('[data-action="explain"]').hidden=true;
  if(params.get('source')==='ai'&&ids.length&&!messages[state]){$('explanation-status').hidden=false;$('explanation-status').textContent=params.get('explain')==='unavailable'?'解释暂不可用；系统方案与攻略仍可查看。可重试解释。':explainCurrentResults();if(params.get('explain')==='unavailable')document.querySelector('[data-action="explain"]').textContent='重试解释';}
  if(stale){$('result-version-banner').hidden=false;$('comparison-title').textContent='旧结果 · 仅供识别';}
 }
 function initGuide(){
  const totals=scheme==='A'?[6,5,18,8,24,0,7]:[8,7,15,8,14,8,12,0,10];
  const steps=scheme==='A'?[['起点步行','从具体起点前往示例乘车点 A；示例入口旁（课程构造）'],['候车','在示例乘车点 A 等候'],['乘车','示例校园交通段'],['换乘','示例换乘点 B；包含换乘步行与候车'],['乘车','示例轨道交通段'],['下车','在示例终到位置下车'],['末段步行','从示例下车点前往具体终点']]:[['起点步行','前往示例公共交通乘车点'],['候车','核对示例乘车点说明'],['乘车','示例公共交通段'],['第一次换乘','示例换乘位置 B'],['乘车','示例轨道交通段一'],['第二次换乘','示例换乘位置 C'],['乘车','示例轨道交通段二'],['下车','在示例终到位置下车'],['末段步行','前往具体终点']];
  const start=960;let offset=0;
  for(let i=0;i<steps.length;i++){const m=start+offset,clock=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');offset+=totals[i];const row=document.createElement('div');row.className='journey-step';const dot=document.createElement('span');dot.className='journey-dot';const body=document.createElement('div'),h=document.createElement('h3'),p=document.createElement('p');h.textContent=clock+' · '+steps[i][0];p.textContent=steps[i][1]+' · Demo';const detail=document.createElement('div');detail.className='step-detail';detail.textContent=totals[i]?'示例 '+totals[i]+' 分钟 · 依据为本页合成行程':'下车动作 · 不重复计入耗时';body.append(h,p,detail);row.append(dot,body);$('journey-steps').append(row);}
  if(stale){$('guide-version-banner').hidden=false;document.querySelector('[data-action="map"]').disabled=true;}
  if(state==='map-failed'){$('map-status').hidden=false;$('map-status').textContent='地图暂时打不开。下方文字乘车点、步骤和来源仍可查看。';}
 }
 // R4C: current-page MOCK operation association. No real credentials or persistence.
 let feedbackContext=null,feedbackAttempt=null,feedbackAttempts=[],feedbackSeq=0,feedbackActive=0,feedbackJobs=[],feedbackLog=[],feedbackWrites=0,feedbackInvalid=false;
 function saveFeedback(){}
 function feedbackControls(){const box=$('feedback-jobs');if(!box)return;box.replaceChildren();for(const j of feedbackJobs.filter(j=>!j.done)){const n=document.createElement('button');n.type='button';n.className='btn outline small';n.dataset.feedbackRelease=j.id;n.textContent='释放 #'+j.id+' '+j.kind+' / '+j.outcome;box.append(n);}}
 function feedbackQueue(kind,outcome,fn){const job={id:++feedbackSeq,attempt:feedbackAttempt?.id,kind,outcome,done:false};feedbackActive=job.id;feedbackJobs.push(job);job.run=()=>{if(job.done){feedbackLog.push('忽略已处理回调 #'+job.id);return;}job.done=true;if(feedbackActive!==job.id||feedbackAttempt?.id!==job.attempt){feedbackLog.push('拒绝旧回调 #'+job.id+' '+kind);feedbackControls();return;}feedbackActive=0;fn(outcome);feedbackLog.push('接纳 #'+job.id+' '+kind);feedbackControls();};feedbackControls();if($('feedback-delivery').value!=='manual')setTimeout(job.run,100);}
 function feedbackResult(next){
  feedbackState=next;document.body.dataset.state=next;$('feedback-normal').hidden=next!=='normal';$('feedback-result').hidden=next==='normal';if(next==='normal')return;
  const unknown=['unknown','still-unknown','not-found'].includes(next),failed=next==='failed',waiting=['submitting','checking','context-pending'].includes(next);
  $('result-orbit').classList.toggle('warning',unknown||failed);$('result-orbit').querySelector('use').setAttribute('href','assets/icons.svg#'+(unknown||failed?'warning':waiting?'clock':'check'));
  $('feedback-success-actions').hidden=next!=='submitted';$('feedback-unknown-actions').hidden=!unknown;$('feedback-failed-actions').hidden=!failed;$('feedback-wait-actions').hidden=!waiting;
  const messages={submitted:['反馈已收到','本次模拟操作已保存，交由维护者核实。交通资料不会因此自动更新。'],unknown:['暂时无法确认是否提交成功','保留原模拟提交关联，请先核查状态，避免重复提交。'],checking:['正在核查提交状态','沿用原模拟提交关联，等待本次结果，不重复提交。'],'context-pending':['正在建立模拟提交上下文','正文尚未发送，保留本次输入。'],'still-unknown':['提交状态仍未确认','沿用原模拟操作继续核查，尚不开放再次提交。'],'not-found':['核查未找到记录，仍无法确认','未找到不能证明未保存。保留原模拟提交关联，可继续核查，不开放独立重提。'],failed:['反馈未能保存','本次模拟操作已确认明确失败。保留内容；修改并重试将建立关联前次失败的新尝试。'],submitting:['正在提交反馈','等待本次模拟提交结果，避免重复操作。']};
  const m=messages[next]||messages.unknown;$('feedback-result-title').textContent=m[0];$('feedback-result-copy').textContent=m[1];$('feedback-result-title').style.whiteSpace='pre-line';$('feedback-result-copy').style.whiteSpace='pre-line';
 }
 function feedbackLookup(){if(!['unknown','still-unknown','not-found'].includes(feedbackState)||!feedbackAttempt)return;feedbackResult('checking');feedbackQueue('lookup',$('feedback-lookup-result').value,r=>{const next=r==='saved'?'submitted':r==='failed'?'failed':r==='missing'?'not-found':'still-unknown';feedbackAttempt.state=next;if(next==='submitted')feedbackWrites=Math.max(1,feedbackWrites);feedbackResult(next);});}
 function feedbackRetry(){if(feedbackState!=='failed'||feedbackAttempt?.state!=='failed')return;feedbackActive=0;feedbackResult('normal');document.querySelector('.feedback-box').focus();}
 function initFeedback(){
  feedbackContext={plan_id:'DEMO-A',viewed_version_id:'示例 v'+dv,simulation:'MOCK'};
  if(params.has('r4cctx'))try{const data=JSON.parse(params.get('r4cctx')),r=data.result,x=r?.candidate_outcomes?.find(x=>x.plan_id===data.plan_id&&x.version_id===data.viewed_version_id&&x.itinerary);if(!x||r.query_id!==data.query_id||r.result_id!==data.result_id||r.request_revision!==data.request_revision||JSON.stringify(r.conditions)!==JSON.stringify(data.conditions)||!r.version_refs.some(v=>v.plan_id===x.plan_id&&v.version_id===x.version_id)||x.itinerary.query_id!==r.query_id)throw Error('context');feedbackContext=data;const back=new URL('p04-guide.html',location.href);back.searchParams.set('u2','1');back.searchParams.set('u3',data.u3?'1':'0');back.searchParams.set('fixture',data.saved.id);back.searchParams.set('u2state',JSON.stringify(data.saved));back.searchParams.set('selected-plan',data.plan_id);for(const n of all('[data-scheme]'))n.textContent=data.plan_id;for(const n of all('[data-version]'))n.textContent=data.viewed_version_id;for(const n of all('[data-value=origin]'))n.textContent=data.conditions.origin.name;for(const n of all('[data-value=destination]'))n.textContent=data.conditions.destination.name;for(const n of all('a[href*="p04-guide"]'))n.href=back.href;
  }catch{feedbackInvalid=true;document.querySelector('#feedback-form button').disabled=true;toast('反馈上下文不匹配；请从原结果攻略重新进入。');}
  const details=document.createElement('details');details.className='r4c-feedback-controls';details.innerHTML='<summary>反馈模拟控制 · MOCK</summary><label>回调交付<select id="feedback-delivery"><option value="auto">自动100ms</option><option value="manual">手动释放</option></select></label><label>提交结果<select id="feedback-submit-result"><option value="submitted">已保存</option><option value="unknown">结果不明</option><option value="failed">明确失败</option></select></label><label>核查结果<select id="feedback-lookup-result"><option value="unknown">仍无法确认</option><option value="missing">未找到记录</option><option value="pending">仍在处理</option><option value="saved">已保存</option><option value="failed">明确失败终态</option></select></label><div id="feedback-jobs"></div>';document.querySelector('main').append(details);
  $('feedback-submit-result').value=['unknown','failed'].includes(params.get('demo-result'))?params.get('demo-result'):'submitted';$('feedback-lookup-result').value=['missing','saved','failed','pending'].includes(params.get('check-result'))?params.get('check-result'):'unknown';$('feedback-result').setAttribute('role','status');$('feedback-result').setAttribute('aria-live','polite');
  $('feedback-form').addEventListener('submit',e=>{e.preventDefault();if(feedbackState!=='normal'||feedbackInvalid)return;const description=document.querySelector('.feedback-box');if(!description.value.trim()){description.setAttribute('aria-invalid','true');toast('请填写问题描述，不能只输入空格。');description.focus();return;}description.removeAttribute('aria-invalid');const previous=feedbackAttempt?.state==='failed'?feedbackAttempt.id:null;feedbackAttempt={id:'MOCK-FEEDBACK-'+(feedbackAttempts.length+1),previous_failed_attempt:previous,context:{plan_id:feedbackContext.plan_id,viewed_version_id:feedbackContext.viewed_version_id},body:{issue_type:document.querySelector('[data-type].selected')?.dataset.type||'其他',description:description.value},state:'context-pending'};feedbackAttempts.push(feedbackAttempt);feedbackResult('context-pending');feedbackQueue('context','ready',()=>{feedbackAttempt.state='submitting';feedbackResult('submitting');feedbackQueue('save',$('feedback-submit-result').value,r=>{feedbackAttempt.state=r;if(r==='submitted')feedbackWrites++;feedbackResult(r);});});});
  if(['unknown','failed','submitted'].includes(state)){feedbackAttempt={id:'MOCK-SEEDED-1',context:{plan_id:feedbackContext.plan_id,viewed_version_id:feedbackContext.viewed_version_id},state,body:null};feedbackAttempts.push(feedbackAttempt);}feedbackResult(state==='normal'?'normal':state);
  document.addEventListener('click',e=>{const n=e.target.closest('[data-feedback-release]');if(n)feedbackJobs.find(j=>j.id===+n.dataset.feedbackRelease)?.run();});window.JiGoFeedbackDemo={release:id=>feedbackJobs.find(j=>j.id===id)?.run(),snapshot:()=>JSON.parse(JSON.stringify({state:feedbackState,context:feedbackContext,attempt:feedbackAttempt,attempts:feedbackAttempts,writes:feedbackWrites,active:feedbackActive,invalid:feedbackInvalid,jobs:feedbackJobs.map(({run,...j})=>j),log:feedbackLog,description:document.querySelector('.feedback-box').value}))};
 }
 function setMaintenance(next){
  if(['published','feedback-record-failed'].includes(next))currentDataVersion='4';
  maintenanceState=next;document.body.dataset.state=next;
  const messages={draft:'草稿未公开。核实来源、有效期和关键事实后，检查并演示发布。','needs-review':'待核实：记录缺失或冲突，未核验草稿不公开；受影响失效资料不作当前可用。',waiting:'继续寻找原始依据；当前不修改正式交通资料。','check-failed':'检查未通过，请补齐关键事实或解决来源冲突。','check-invalidated':'内容已修改，需要重新检查；上次检查不再有效。',checked:'人工检查通过 · 本地演示。编辑后检查失效，发布仍只演示状态。',publishing:'正在发布，请等待本次操作结果，不要重复提交。',published:'已发布状态演示：示例 v4 成为新的当前版本；记录版本与变更。未连接真实发布服务。','feedback-record-failed':'示例 v4 已发布；反馈处理记录未保存。只恢复反馈记录，不重新发布资料。','publish-failed':params.get('previous')==='invalid'?'发布失败演示：新草稿未成为正式版本；上一版已失效，不继续推荐。':'发布失败演示：新草稿未成为正式版本；只保护仍有效的上一版。后续按维护恢复规则处理。','publish-checking':'正在演示核查发布结果；不得重复发布。','publish-unknown':'操作结果仍未确认，不虚报发布成功。保留草稿与操作上下文。',withdrawn:'撤下状态演示：记录状态与版本，不再供新查询作为当前可用内容。','no-change':'记录复核结论与依据；无须修订时不修改正式交通资料。','access-denied':'无维护权限，受限操作不可用；此处只演示拒绝状态。','session-expired':'维护会话已结束，请重新进入授权后台；受限操作不可用。'};
  const badge={draft:'草稿 · 未公开','check-invalidated':'待重新检查','needs-review':'待核实 · 未公开',checked:'检查通过 · 演示',publishing:'发布中 · 演示',published:'已发布 · 示例 v4','feedback-record-failed':'已发布 · 反馈记录待恢复','publish-failed':'发布失败 · 演示','publish-unknown':'操作结果未确认',withdrawn:'已撤下 · 演示','access-denied':'无权限 · 演示','session-expired':'会话已结束'};
  $('maintenance-badge').textContent=badge[next]||'核实处理中';$('maintenance-message').textContent=messages[next]||messages.draft;
  $('access-denied').hidden=!['access-denied','session-expired'].includes(next);$('access-denied').querySelector('h2').textContent=next==='session-expired'?'维护会话已结束':'无维护权限';$('review-workspace').hidden=['access-denied','session-expired'].includes(next);
  const locked=['publishing','published','feedback-record-failed','publish-failed','publish-unknown','publish-checking','withdrawn','access-denied','session-expired'].includes(next);
  const controlsLocked=pendingMaintenance()||restrictedMaintenance();
  if(controlsLocked)checked=false;
  all('#maintenance-form input, #maintenance-form textarea, [data-verification], #review-judgment').forEach(n=>n.disabled=controlsLocked);
  for(const action of ['continue-review','needs-review','record-review','check-edit'])document.querySelector('[data-action="'+action+'"]').disabled=controlsLocked;
  document.querySelector('[data-action="publish"]').disabled=locked||!checked;
  document.querySelector('[data-action="check-publish"]').hidden=!['publish-checking','publish-unknown'].includes(next);
  document.querySelector('[data-action="republish"]').disabled=next!=='withdrawn';
  document.querySelector('[data-action="withdraw"]').disabled=controlsLocked||next==='withdrawn';
  document.querySelector('[data-action="recover-feedback-record"]').hidden=next!=='feedback-record-failed';
  $('current-data-version').value='示例 v'+currentDataVersion;
 }
 function initMaintenance(){
  $('maintainer-cost').value='¥'+demo.schemes[scheme].cost+' · Demo';
  $('maintenance-context').textContent='方案 '+scheme+' · '+(({new:'新资料录入',feedback:'用户反馈复核',changed:'变化 / 到期资料复核',existing:'已有资料修订'})[params.get('mode')]||'资料核实与编辑');
  $('maintenance-form').addEventListener('input',()=>{if(pendingMaintenance()||restrictedMaintenance())return;const wasChecked=checked;checked=false;setMaintenance(wasChecked?'check-invalidated':'draft');});
  all('[data-verification]').forEach(n=>n.addEventListener('change',()=>{if(pendingMaintenance()||restrictedMaintenance())return;if(checked){checked=false;setMaintenance('check-invalidated');}}));
  setMaintenance(({normal:'draft',editing:'draft',review:'needs-review'})[state]||state);
 }
 function initDashboard(){
  const current=state==='normal'?'ready':state;
  const messages={loading:['正在加载维护事项','请等待当前列表。'],empty:['暂无待处理事项','当前没有需要维护者处理的事项。'], 'load-failed':['事项暂时无法加载','请稍后重试；列表未正常返回。'], 'access-denied':['无维护权限','当前无法查看或操作受限资料。'], 'session-expired':['维护会话已结束','请重新进入授权后台后再查看事项。']};
  document.body.dataset.state=current;
  if(messages[current]){const panel=$('dashboard-state');panel.hidden=false;panel.querySelector('h2').textContent=messages[current][0];panel.querySelector('p').textContent=messages[current][1];all('.stats,.list-card').forEach(n=>n.hidden=true);}
  if(['access-denied','session-expired'].includes(current)){
   all('a[href*="p07-maintainer-review.html"]').forEach(n=>n.hidden=true);
   document.addEventListener('click',e=>{if(e.target.closest('a[href*="p07-maintainer-review.html"]')){e.preventDefault();e.stopImmediatePropagation();}},true);
  }
 }
 $('editor-form')?.addEventListener('submit',e=>{
  e.preventDefault();
  if(editorKind==='location'){closeEditor();completeLocation();return;}
  if(editorKind==='ai'){
   raw=$('editor-fields').querySelector('[name="raw"]').value.trim();if(!raw){toast('请先输入需求。');return;}
   closeEditor();applyNaturalInput(raw);return;
  }
  const changed=accept(readFields($('editor-fields'),editorFields));sync();closeEditor();
  if(changed&&(params.get('edit')==='1'||page==='comparison')){if(page==='home'){$('home-status').hidden=false;$('home-status').textContent='旧结果已失效，正在按新条件演示重新查询。';}commonQuery('form');}
 });
 function applyNaturalInput(text){
  // Deterministic, documented prototype cases; no external model or new route generation.
  const patch={};
  if(/嘉定校区(?: · )?示例地点 A/.test(text))patch.origin=defaults.origin;
  if(/四平路校区(?: · )?示例地点 B/.test(text))patch.origin='四平路校区 · 示例地点 B';
  if(/虹桥火车站/.test(text))patch.destination='虹桥火车站';
  else if(/虹桥机场\s*T[12]/i.test(text))patch.destination=text.match(/虹桥机场\s*T[12]/i)[0].replace(/\s*T/i,' T');
  else if(/去虹桥/.test(text))patch.destination='';
  const explicit=text.match(/20\d{2}-\d{2}-\d{2}/);
  const anchor=new Date(programContext.currentDateTime);
  const shanghai=new Date(anchor.getTime()+8*60*60*1000);
  const dateAt=days=>new Date(Date.UTC(shanghai.getUTCFullYear(),shanghai.getUTCMonth(),shanghai.getUTCDate()+days)).toISOString().slice(0,10);
  if(explicit)patch.date=explicit[0];
  else if(/明天/.test(text))patch.date=dateAt(1);
  else if(/今天|现在/.test(text))patch.date=dateAt(0);
  else if(/周五|星期五/.test(text))patch.date=dateAt((5-shanghai.getUTCDay()+7)%7);
  if(/周末/.test(text))patch.date='';
  const hm=text.match(/(\d{1,2}):(\d{2})/);
  if(hm)patch.time=hm[1].padStart(2,'0')+':'+hm[2];
  else if(/下午四点/.test(text))patch.time='16:00';
  else if(/现在/.test(text))patch.time=String(shanghai.getUTCHours()).padStart(2,'0')+':'+String(shanghai.getUTCMinutes()).padStart(2,'0');
  if(/我是学生/.test(text))patch.qualification='学生';
  if(/我是教职工/.test(text))patch.qualification='教职工';
  if(/不带行李/.test(text))patch.luggage='不携带行李';
  else if(/箱子|带行李/.test(text))patch.luggage='携带行李';
  for(const p of options.preference)if(text.includes(p))patch.preference=p;
  accept(patch);
  if(!conditionProblem())commonQuery('ai');
  else location.href=url('p02-ai-confirm.html',{state:'clarify'});
 }
 function completeLocation(){
  const stamp=manualRevision,request=++locationPending,result=params.get('location-result')||'success';$('location-label').textContent='定位中 · 演示';$('home-status').hidden=false;$('home-status').textContent='正在取得本次起点；你也可以手动选择。';
  setTimeout(()=>{if(request!==locationPending||stamp!==manualRevision)return;if(['denied','failed','timeout'].includes(result)){$('location-label').textContent=result==='denied'?'定位已拒绝，手动可改':result==='timeout'?'定位超时，手动可改':'定位未完成，手动可改';$('home-status').textContent='无法使用当前位置，请手动选择起点。';return;}c.origin=defaults.origin;safe.add('origin');invalidate();sync();$('location-label').textContent='演示位置已填入';$('home-status').textContent='示例位置已填入，起点可继续修改。';},Math.min(2000,Math.max(100,Number(params.get('location-delay'))||100)));
 }
 const ambiguousExample='明天下午从嘉定去虹桥，带行李，希望少走路。';
 const completeExample='我是学生，2026-10-23 从嘉定校区示例地点 A 去虹桥火车站，16:00 出发，带行李，希望少走路。';
 document.addEventListener('click',e=>{
  const editable=e.target.closest('[data-edit]');if(editable){openEditor([editable.dataset.edit]);return;}
  const preference=e.target.closest('[data-preference]');if(preference){accept({preference:c.preference===preference.dataset.preference?'':preference.dataset.preference});sync();return;}
  const type=e.target.closest('[data-type]');if(type){all('[data-type]').forEach(n=>n.classList.toggle('selected',n===type));saveFeedback();return;}
  const action=e.target.closest('[data-action]')?.dataset.action;if(!action)return;
  if(page==='review'&&guardedMaintenanceActions.has(action)&&(pendingMaintenance()||restrictedMaintenance())){toast(restrictedMaintenance()?'请先恢复维护权限。':maintenanceState==='feedback-record-failed'?'请先恢复反馈处理记录。':'请先核查当前资料操作结果。');return;}
  switch(action){
   case 'close-dialog':if(editorKind==='location'){$('location-label').textContent='未使用定位，手动可改';$('home-status').hidden=false;$('home-status').textContent='你可以手动选择起点。';}closeEditor();break;
   case 'swap':accept({origin:c.destination,destination:c.origin});sync();break;
   case 'luggage':accept({luggage:c.luggage==='携带行李'?'不携带行李':'携带行李'});sync();break;
   case 'locate':openEditor([],'location');break;
   case 'query':commonQuery('form');break;
   case 'ai-entry':case 'retry-ai':openEditor([],'ai');break;
   case 'complete-example':$('editor-fields').querySelector('textarea').value=completeExample;break;
   case 'ambiguous-example':$('editor-fields').querySelector('textarea').value='明天下午从嘉定去虹桥，带行李，希望少走路。';break;
   case 'ai-failure-example':raw=$('editor-fields').querySelector('textarea').value;location.href=url('p02-ai-confirm.html',{state:'timeout',safe:[...safe].join(',')});break;
   case 'fallback':{const retained=Object.fromEntries(keys.map(k=>[k,safe.has(k)?c[k]:'']));location.href=url('p01-query.html',{...retained,state:'fallback'});break;}
   case 'retry-query':commonQuery(params.get('source')||'form');break;
   case 'refresh':dv='4';qv++;stale=false;location.href=url('p03-comparison.html',{state:queryFault?'failed':'results',scheme:'A',role:'',stale:'0'});break;
   case 'explain':$('explanation-status').hidden=false;$('explanation-status').textContent=params.get('explain')==='unavailable'?'解释暂不可用；原条件、排序、方案和攻略保持可用。':explainCurrentResults();break;
   case 'map':{const message=({'map-failed':'地图暂时打不开。下方文字乘车点、步骤和来源仍可查看。','map-unknown':'地图暂时打不开，文字攻略仍可使用。','target-unclear':'目标地点信息不足，文字攻略仍可查看。'})[state]||'此处演示打开地图；当前未连接地图服务。';$('map-status').hidden=false;$('map-status').textContent=message;break;}
   case 'check-feedback':feedbackLookup();break;
   case 'retry-feedback':feedbackRetry();break;
   case 'continue-review':checked=false;setMaintenance('waiting');break;
   case 'needs-review':checked=false;setMaintenance('needs-review');break;
   case 'record-review':$('maintenance-message').textContent=$('review-judgment').value.trim()?'本地已记录复核判断示意；未修改正式资料。':'请填写核验依据与结论。';break;
   case 'check-edit':checked=all('[data-verification]').every(n=>n.checked);setMaintenance(checked?'checked':'check-failed');break;
   case 'publish':if(!checked){$('maintenance-message').textContent='请先完成人工核实并检查资料。';break;}setMaintenance('publishing');setTimeout(()=>setMaintenance(({success:'published',failed:'publish-failed'})[params.get('demo-publish-result')]||'publish-unknown'),150);break;
   case 'check-publish':if(['publish-checking','publish-unknown'].includes(maintenanceState))setMaintenance(({success:'published',failed:'publish-failed','record-failed':'feedback-record-failed'})[params.get('operation-result')]||'publish-unknown');break;
   case 'recover-feedback-record':if(maintenanceState==='feedback-record-failed')setMaintenance('published');break;
   case 'withdraw':checked=false;setMaintenance('withdrawn');break;
   case 'republish':checked=false;all('[data-verification]').forEach(n=>n.checked=false);setMaintenance('needs-review');$('maintenance-message').textContent='重新核验来源、有效期与当前规则后，再检查和发布；不是一键恢复旧版。';break;
  }
 });
 sync();
 if(page==='ai')initAI();
 if(page==='comparison')initComparison();
 if(page==='guide')initGuide();
 if(page==='feedback')initFeedback();
 if(page==='review')initMaintenance();
 if(page==='dashboard')initDashboard();
 if(page==='home'){
  if(state==='fallback'){$('home-status').hidden=false;$('home-status').textContent='已转为普通查询：原文供参照，安全用户值已保留，其余请补齐。';}
  if(params.get('edit')==='1'){$('home-status').hidden=false;$('home-status').textContent='修改后旧结果失效，按新条件重新查询；其他正确字段保留。';}
  if(['missing','ambiguous','out-of-scope'].includes(state)){$('home-status').hidden=false;$('home-status').textContent=state==='out-of-scope'?'当前地点不在演示服务范围内，请更换地点；这不是无适用方案。':'请集中补充或修正必要条件后查询。';}
 }
})();

/* R4B2-U1: query input / timetable in-memory MOCK. No authorization or transport service. */
(() => {
 'use strict';
 const page=document.body.dataset.page,$=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)],params=new URLSearchParams(location.search),copy=x=>JSON.parse(JSON.stringify(x));
 let incoming=null;try{incoming=JSON.parse(params.get('u1ctx')||'null');}catch{}
 // Compatibility projection only: U2 owns route results, diagnosis, trial and guide implementation.
 if(new URLSearchParams(location.search).get('u2')==='1')return;
 if(!document.body.hasAttribute('data-u1')){
  if(incoming&&['comparison','guide'].includes(page)){
   const c=incoming.conditions||{},main=document.querySelector('main'),notice=document.createElement('section');notice.className='version-banner';notice.id='u1-handoff';
   notice.textContent=`R4B2-U1 条件交接 · 输入已保留，尚未执行交通计算。P03/P04 新版结果、诊断与试算属于 R4B2-U2。\n${c.origin?.name||''} → ${c.destination?.name||''}\n出发模式：${c.departure_mode||'缺失'}；出发：${c.departure_at||'缺失'}；最晚到达：${c.latest_arrival_at||'未设置'}；Asia/Shanghai。`;
   main.prepend(notice);const enter=document.createElement('a');enter.className='btn';enter.textContent='进入U2结果模拟（保留当前条件）';const next=new URL(location.href);next.searchParams.set('u2','1');enter.href=next.href;notice.append(enter);if(page==='comparison'){all('[data-action=ai-entry]').forEach(n=>n.disabled=true);$('result-area').hidden=true;$('query-state').hidden=false;$('query-state-title').textContent='条件已交接，行程尚未计算';$('query-state-copy').textContent='时间语义有效不等于存在可行交通行程；本页保留本次条件，不使用旧示例行程冒充结果。';document.querySelector('[data-action=retry-query]').disabled=true;}
   else all('.journey-summary,.timeline,.attention,.guide-actions').forEach(n=>n.hidden=true);
   all('a[href*=".html"]').forEach(a=>{const u=new URL(a.href);u.searchParams.set('u1ctx',JSON.stringify(incoming));a.href=u.href;});
  }return;
 }
 const bundle=JSON.parse($('demo-data').textContent),rules=bundle.timeRulesDemo,legacy=params.get('u1-compat')==='1'||incoming?.compatibility==='U1-scheduled',config=bundle.queryInput,modeLabels={A:'固定出发',B:'最早可离开',C:'最晚须到达',D:'最早离开＋最晚到达'};
 const names={origin:'具体起点',destination:'具体目的地 / 课程地点',date:'出发日期',time:'出发时间',arrivalDate:'最晚到达日期',arrivalTime:'最晚到达时间',departureKind:'补充出发模式',qualification:'资格匹配所需身份',preference:'软偏好',luggage:'行李'};
 const choices={origin:['嘉定校区 · 示例地点 A','四平路校区 · 示例地点 B','虹桥火车站','虹桥机场 T1','虹桥机场 T2'],destination:['虹桥火车站','虹桥机场 T1','虹桥机场 T2','四平路校区 · 示例地点 B','嘉定校区 · 示例地点 A'],qualification:['学生','教职工'],departureKind:[['fixed','固定出发'],['earliest','最早可离开']]};
 let c={mode:'A',origin:'嘉定校区 · 示例地点 A',destination:'虹桥火车站',date:'',time:'',arrivalDate:'',arrivalTime:'',departureKind:'',extraArrival:false,qualification:'',luggage:'',preference:'',identityRequired:false,precision:{origin:'manual',destination:'manual'}};
 let revision=Number(incoming?.request_revision)||0,entry='manual',phase='Editing',sourceRevision=0,selectionRevision=0,authEpoch=0,authorized=false,ttState='Timetable Idle',preview=null,courses=[],windows={},mappingIssues=[],selection={kind:'pair',before:'',after:'',beforeSession:'',afterSession:''};
 let clockDrafts={fixed:null,earliest:null},pendingMode=null,seq=0,queries=0,ops={},jobs=[],log=[],lastHandoff=null,editorFields=[],editorKind='',raw=params.get('raw')||'周五去虹桥，带箱子，想少走路。',sourceNote='',lastIssues=[];
 let autoQuery=null,autoSequence=0,continuingQuery=false,submissionCommitted=false;
 let intent=legacy?'scheduled':'now',intentExplicit=legacy,origins={origin:'default',destination:'default'},cleared=new Set(),timeHint='',material='',scheduledDraft=null;
 const hasArrival=()=>['C','D'].includes(c.mode)||c.extraArrival;
 const departureKind=()=>intent==='now'?'fixed':c.mode==='A'?'fixed':['B','D'].includes(c.mode)?'earliest':c.departureKind;
 const hasDeparture=()=>!!departureKind();
 const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
 const validTime=v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
 const stamp=(d,t)=>d+'T'+t+':00+08:00';
 const ctx=()=>({revision,entry,sourceRevision,selectionRevision,authEpoch,mode:c.mode,intent,cleared:[...cleared].join(','),origins:JSON.stringify(origins),timeHint});
 const matches=x=>Object.entries(ctx()).every(([k,v])=>x[k]===v);
 function message(text){const n=$('home-status')||$('u1-validity');n.hidden=false;n.textContent=text;}
 function appendLog(s){log.push(s);$('u1-log').textContent=log.slice(-16).join('\n');}
 function invalidate(text){if(!continuingQuery)autoQuery=null;submissionCommitted=false;revision++;ops={};preview=null;lastHandoff=null;phase='Editing';if(ttState==='Loading')ttState='Selection Pending';if(text)message(text);}
 function queue(kind,result,action,delay=120){const job={id:++seq,kind,result,context:ctx(),done:false};ops[kind]=job.id;jobs.push(job);job.run=()=>{if(job.done)return;job.done=true;if(ops[kind]!==job.id||!matches(job.context)){appendLog(`#${job.id} ${kind}：拒绝旧${result}回调`);renderJobs();return;}delete ops[kind];action(result);appendLog(`#${job.id} ${kind}：接纳 ${result}`);render();};renderJobs();if($('u1-delivery').value==='auto')setTimeout(job.run,delay);return job;}
 function renderJobs(){$('u1-jobs').replaceChildren();for(const j of jobs.filter(j=>!j.done)){const b=document.createElement('button');b.className='btn outline small';b.textContent=`释放 #${j.id} ${j.kind} / ${j.result}`;b.dataset.u1Release=j.id;$('u1-jobs').append(b);}}

 function activeOrigins(){const o=copy(origins);delete o.departure_at;if(intent==='now')o.departure_at='default';else if(o.date&&o.date===o.time)o.departure_at=o.date;if(o.arrivalDate&&o.arrivalDate===o.arrivalTime)o.latest_arrival_at=o.arrivalDate;return o;}
 function normaliseIntent(){if(legacy)return;const hasClock=validDate(c.date)&&validTime(c.time),blocked=cleared.has('date')||cleared.has('time')||!!timeHint||['B','D'].includes(c.mode)||c.departureKind==='earliest'||(c.date&&c.date!==rules.referenceDate)||(c.mode==='C'&&c.arrivalDate>rules.referenceDate&&!intentExplicit);if(hasClock&&intent!=='now')return;if(intent==='now'&&blocked){intent='scheduled';if(c.mode==='C'&&!hasClock)c.departureKind='';}else if(!intentExplicit&&!blocked&&!hasClock)intent='now';if(hasClock&&intent==='scheduled'&&c.mode==='C'&&!c.departureKind)c.departureKind='fixed';}
 function chooseIntent(value,confirmed=false){if(value==='scheduled'){intent='scheduled';intentExplicit=true;if(scheduledDraft){c.date=scheduledDraft.date;c.time=scheduledDraft.time;timeHint=scheduledDraft.hint;Object.assign(origins,scheduledDraft.origins);}invalidate('已选择指定时间，其他条件保留。');renderTime();if(page==='ai')renderClarification();render();return;}if(['B','D'].includes(c.mode)||c.departureKind==='earliest'){$('u3-now-copy').textContent='现在意图与现有最早离开限制冲突：'+c.date+' '+c.time+'；最晚到达 '+(c.arrivalDate+' '+c.arrivalTime)+'。课程日期、地点、来源及修订保持。保留限制或取消不建立新有效条件；修改条件后再选择现在出发。';$('u3-confirm-now').hidden=true;$('u3-keep-now').hidden=false;$('u3-edit-now').hidden=false;$('u3-now-confirm').showModal();return;}if(!confirmed&&(c.date&&c.date!==rules.referenceDate||c.time||timeHint)){$('u3-now-copy').textContent='指定出发日期、钟点和时段将保存在草稿；确认后采用模拟服务时间，地点及到达截止保持。';$('u3-confirm-now').hidden=false;$('u3-keep-now').hidden=true;$('u3-edit-now').hidden=true;$('u3-now-confirm').showModal();return;}scheduledDraft={date:c.date,time:c.time,hint:timeHint,origins:{date:origins.date,time:origins.time}};delete origins.date;delete origins.time;c.date='';c.time='';timeHint='';cleared.delete('date');cleared.delete('time');cleared.delete('departureKind');intent='now';intentExplicit=true;origins.departure_at='default';invalidate('已明确选择现在出发；查询执行时由模拟服务取时，其他条件保持。');renderTime();if(page==='ai')renderClarification();render();}
 function loadTimeFixture(id){const f=rules.formFixtures[id];Object.assign(c,{mode:'A',date:'',time:'',arrivalDate:'',arrivalTime:'',departureKind:'',extraArrival:false},copy(f.values));intent=f.intent;intentExplicit=false;timeHint=f.hint||'';material=f.material||'';origins={};for(const k of Object.keys(f.values))if(c[k])origins[k]='user';cleared.clear();scheduledDraft=null;sourceNote='U3固定合成素材 '+id+'；非实际出行数据';invalidate();renderTime();if(page==='ai')renderClarification();render();}
 function installTimeUI(){const d=document.createElement('dialog');d.id='u3-now-confirm';d.innerHTML='<h2>切换为现在出发？</h2><p id="u3-now-copy"></p><button class="btn outline" id="u3-keep-now" hidden>保留课程限制</button><button class="btn outline" id="u3-edit-now" hidden>修改条件</button><button class="btn" id="u3-confirm-now">确认切换为现在</button><button class="btn outline" id="u3-cancel-now">保留指定时间</button>';document.body.append(d);const parseLabel=document.createElement('label');parseLabel.textContent='模拟解析结果';const parseSelect=document.createElement('select');parseSelect.id='u1-parse-result';parseSelect.append(new Option('成功','success'),new Option('失败','failed'));parseLabel.append(parseSelect);document.querySelector('.u1-demo').append(parseLabel);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&autoQuery?.stage==='editing')cancelAutoQuery();});$('u3-confirm-now').onclick=()=>{d.close();continueQuery(()=>chooseIntent('now',true));resumeNaturalQuery();};$('u3-cancel-now').textContent='取消本次切换';$('u3-cancel-now').onclick=()=>{cancelAutoQuery();d.close();};d.addEventListener('cancel',cancelAutoQuery);$('u3-keep-now').onclick=()=>{d.close();message('已保留课程限制，未切换时间意图。');resumeNaturalQuery();};$('u3-edit-now').onclick=()=>{d.close();message('请明确修改出发限制；保存后建立新修订。');if(autoQuery)autoQuery.stage='editing';openEditor(['date','time']);};if(!legacy)for(const[id,f]of Object.entries(rules.formFixtures))$('u1-fixture').append(new Option(f.label,id));const label=document.createElement('p');label.className='u3-reference';label.textContent='固定模拟服务参照：'+rules.clockEvents[0]+'；非设备时间、非真实服务。';document.querySelector('.u1-time').append(label);}

 function issues(){normaliseIntent();const list=[],add=(field,code,text)=>list.push({field,code,message:text});
  for(const k of ['origin','destination'])if(!c[k]||['嘉定','虹桥','嘉定校区','虹桥枢纽'].includes(c[k]))add(k,'needs_input',names[k]+'缺失或地点不明确，请选择具体点');
  if(c.origin&&c.origin===c.destination)add('destination','invalid_input','起终点相同，请修正具体目的地');
  if(intent!=='now'&&c.mode==='C'&&!c.departureKind)add('departureKind','needs_input','当前服务不支持仅到达反推，请补固定出发或最早可离开');
  const required=[...(intent==='scheduled'?['date','time']:[]),...(hasArrival()?['arrivalDate','arrivalTime']:[])];
  for(const k of required){if(!c[k])add(k,'needs_input',names[k]+'未填写'+(k==='arrivalDate'?'；跨午夜请填写到达当天完整日期':''));else if((k==='date'||k==='arrivalDate')?!validDate(c[k]):!validTime(c[k]))add(k,'invalid_input',names[k]+'无效，请填写'+(k.includes('Date')||k==='date'?'YYYY-MM-DD':'HH:mm'));}
  if(intent==='scheduled'&&hasArrival()&&hasDeparture()&&validDate(c.date)&&validDate(c.arrivalDate)&&validTime(c.time)&&validTime(c.arrivalTime)&&stamp(c.arrivalDate,c.arrivalTime)<stamp(c.date,c.time))add('arrivalTime','invalid_input','最晚到达完整时刻早于出发，请修正其中一端；不会自动改成次日');
  if(c.identityRequired&&!c.qualification)add('qualification','needs_input','本 DEMO 资格匹配需要身份类别；不读取姓名、学号或证件');return list;
 }
 const preferenceMetrics={'少走路':'walk_distance_m','少换乘':'transfer_count','少花钱':'total_fare_fen','更早到达':'duration_s'};
 function preferenceSet(){return c.preferenceSet||Object.keys(preferenceMetrics).filter(p=>(c.preference||'').includes(p));}
 function handoff(){return{compatibility:legacy?'U1-scheduled':null,schema:legacy?'R4B2-U1 scheduled compatibility handoff':'R4B2-U3 synthetic form handoff (not a complete HTTP request)',interaction_context:{condition_origins:activeOrigins(),departure_intent:intent,place_precision:copy(c.precision),preference_set:preferenceSet().map(p=>preferenceMetrics[p]),preference_priority:(c.preferencePriority||[]).map(p=>preferenceMetrics[p])},time_state:{intent_explicit:intentExplicit,cleared_fields:[...cleared],time_hint:timeHint,scheduled_draft:copy(scheduledDraft)},mock_material:material,inputSource:entry,query_id:`DEMO-U1-${revision}-${queries+1}`,request_revision:revision,ui:copy(c),timetable_context:{selection:copy(selection),source_revision:sourceRevision,selection_revision:selectionRevision,source:sourceNote},conditions:{origin:material==='normal'&&c.origin===rules.material.origin.name?copy(rules.material.origin):{name:c.origin,precision:c.precision.origin,selection_source:'manual'},destination:material==='normal'&&c.destination===rules.material.destination.name?copy(rules.material.destination):{name:c.destination,precision:c.precision.destination,selection_source:'manual'},departure_mode:departureKind(),departure_at:intent==='scheduled'&&hasDeparture()&&validDate(c.date)&&validTime(c.time)?stamp(c.date,c.time):null,...(hasArrival()?{latest_arrival_at:stamp(c.arrivalDate,c.arrivalTime)}:{}),timezone:'Asia/Shanghai',identity_category:c.qualification||null,luggage:c.luggage||null,preferences:(preferenceSet().length===1?preferenceSet():(c.preferencePriority||[])).map(p=>preferenceMetrics[p])},source:sourceNote,feasibility:'NOT CALCULATED',timetableAuthorization:'NOT VERIFIED'};}
 function go(file,extra={}){const u=new URL(file,location.href);if(legacy)u.searchParams.set('u1-compat','1');if(file==='p03-comparison.html'&&!legacy){u.searchParams.set('u2','1');u.searchParams.set('u3','1');}u.searchParams.set('u1ctx',JSON.stringify(file==='p03-comparison.html'&&lastHandoff?lastHandoff:handoff()));u.searchParams.set('raw',raw);for(const [k,v]of Object.entries({...c,...extra})){if(typeof v!=='object')u.searchParams.set(k,String(v));}location.href=u.href;}
 function submit(){if(submissionCommitted||ops.validation)return;if(!continuingQuery){autoQuery=null;delete ops.parse;}if(autoQuery)autoQuery.stage='validation';phase='Validating';const found=issues();lastIssues=found;queue('validation',$('u1-validation-result').value,r=>{if(r==='failed'){autoQuery=null;phase='Editing';message('模拟校验失败，保留当前条件，可重新提交。');return;}if(found.length){phase='Clarification Needed';if(page==='home')go('p02-ai-confirm.html');else{renderClarification();message('只补当前未解决的必要项。');}return;}phase='Ready to Query';submissionCommitted=true;lastHandoff=handoff();queries++;go('p03-comparison.html',{source:'u1',state:'u1-pending'});});render();}
 function fill(host,keys,values=c){host.replaceChildren();for(const k of keys){const label=document.createElement('label');label.textContent=names[k];let input;if(choices[k]){input=document.createElement('select');input.append(new Option('请选择',''));for(const item of choices[k]){const [v,t]=Array.isArray(item)?item:[item,item];input.append(new Option(t,v));}if(values[k]&&![...input.options].some(x=>x.value===values[k]))input.append(new Option(values[k],values[k]));}else{input=document.createElement('input');input.type='text';input.placeholder=k==='date'||k==='arrivalDate'?'YYYY-MM-DD':'HH:mm';input.autocomplete='off';}input.name=k;input.value=values[k]||'';label.append(input);host.append(label);}}
 function renderTime(){normaliseIntent();const needed=[...(intent==='scheduled'?['date','time']:[]),...(intent==='scheduled'&&c.mode==='C'?['departureKind']:[]),...(hasArrival()?['arrivalDate','arrivalTime']:[])];fill($('u1-time-fields'),page==='ai'?[]:needed);$('u1-time-fields').hidden=page==='ai';all('#u1-time-fields [name]').forEach(n=>{n.dataset.u1Field=n.name;});document.querySelectorAll('[data-u3-intent]').forEach(n=>{n.classList.toggle('selected',n.dataset.u3Intent===intent);n.setAttribute('aria-pressed',String(n.dataset.u3Intent===intent));});$('u3-intent-help').textContent=legacy?'历史U1兼容场景：明确scheduled，保留旧交接边界。':intent==='now'?'现在出发：查询执行时由模拟服务确定实际时刻；不采用设备时间。':'指定时间：保留明确日期、钟点和课程限制；缺项只补必要项。';$('u1-mode-help').textContent=({A:'指定从起点开始移动的时刻。',B:'将该时刻用作最早离开下界；尚未计算实际出发时间。',C:legacy?'先保留到达要求；当前服务仍需补出发模式及完整时刻。':intent==='now'?'保留到达截止；查询执行时由模拟服务确定出发时刻。':'先整理已有出发条件；只补剩余必要项。',D:'同时保留离开下界与到达上界；两端都填写完整日期。'})[c.mode];$('u1-extra-wrap').hidden=c.mode!=='A';$('include-arrival').checked=c.extraArrival;}
 function renderClarification(){lastIssues=issues();const keys=[...new Set(lastIssues.map(x=>x.field))];$('ai-regular').hidden=false;$('ai-error').hidden=true;$('clarification-title').textContent=keys.length?`请补充本轮 ${keys.length} 项必要信息`:'条件已完整，可直接查询';$('relative-date').hidden=true;$('ai-known-conditions').replaceChildren();$('ai-retained').textContent='其他有效条件已保留';fill($('clarify-fields'),keys);all('#clarify-fields [name]').forEach(n=>n.dataset.u1Field=n.name);$('clarification-card').querySelector('p').textContent=lastIssues.length?lastIssues.map(x=>x.message).join('；'):'其他有效条件已保留，点击下方按钮查询。';}
 function summary(){const rows=[['时间意图',intent==='now'?'现在出发 · 本次模拟服务取时':'指定时间'],['模式',modeLabels[c.mode]],['起点 → 终点',c.origin+' → '+c.destination],['出发含义',departureKind()==='fixed'?'固定时刻':departureKind()==='earliest'?'最早下界':'当前服务需补充'],['从起点出发',intent==='now'?'查询时由模拟服务确定':hasDeparture()?(c.date||'日期缺失')+' '+(c.time||'时间缺失'):'未提供出发条件'],['最晚到达',hasArrival()?(c.arrivalDate||'日期缺失')+' '+(c.arrivalTime||'时间缺失'):'未设置此约束'],['身份 / 软偏好',(c.qualification||'未提供；按资格需要补问')+' / '+(c.preference||'不指定')]];rows.push(['来源',sourceNote||'手动输入 · DEMO']);if(c.precision.origin==='campus'||c.precision.destination==='campus')rows.push(['地点精度','校区指定点；未取得教室级定位']);const host=$('u1-summary');host.replaceChildren();for(const [a,b]of rows){const p=document.createElement('p'),n=document.createElement('span'),v=document.createElement('strong');n.textContent=a;v.textContent=b;p.append(n,v);host.append(p);}}
 function render(){if(phase==='Editing'&&!issues().length)phase='Ready to Query';document.body.dataset.state=phase;document.body.dataset.entry=entry;document.body.dataset.timeReady=String(ttState==='Ready');all('[data-mode]').forEach(n=>{n.classList.toggle('selected',n.dataset.mode===c.mode);n.setAttribute('aria-pressed',String(n.dataset.mode===c.mode));});all('[data-value]').forEach(n=>n.textContent=c[n.dataset.value]||'未填写');all('[data-raw]').forEach(n=>n.textContent=raw);all('[data-preference]').forEach(n=>n.classList.toggle('selected',preferenceSet().includes(n.dataset.preference)));summary();
  const found=issues();$('u1-validity').textContent=found.length?found.map(x=>x.message).join('；'):(hasArrival()&&stamp(c.date,c.time)===stamp(c.arrivalDate,c.arrivalTime)?'零时间窗口输入合法；尚未计算交通可行性。':'输入语义完整；尚未执行路线计算。');
  if(page==='home'){$('u1-timetable').hidden=entry!=='timetable';all('.u1-source-tabs button').forEach(n=>n.classList.toggle('selected',n.dataset.u1Action===entry));$('tt-state').textContent=ttState+' · MOCK';$('tt-provenance').textContent=sourceNote||`合成课表参照日 ${config.referenceDate}；来源更新时间未提供，读取仅为本页模拟。`;$('tt-selection').hidden=!courses.length||!authorized||ttState==='Expired'||ttState==='Outdated';$('tt-before-wrap').hidden=selection.kind==='single';$('tt-before-session-wrap').hidden=selection.kind==='single';$('tt-preview').hidden=!preview;$('tt-preview').textContent=preview?`转换预览，尚未应用\n${Object.entries(preview.values).map(([k,v])=>`${k==='mode'?'时间模式':names[k]||k}：${k==='mode'?modeLabels[c[k]]:c[k]||'未设置'} → ${k==='mode'?modeLabels[v]:v||'待补充'}`).join('\n')}\n精度：校区指定点；原始教室代码不代表已定位到教室。\n${preview.note}`:'';const apply=document.querySelector('[data-u1-action=tt-apply]');apply.hidden=!preview;apply.disabled=!preview||!authorized||ttState!=='Conversion Ready';}
  renderJobs();}
 function archiveClock(){const k=departureKind();if(k)clockDrafts[k]={date:c.date,time:c.time};}
 function commitMode(mode,extra,reuse){const oldKind=departureKind(),old={date:c.date,time:c.time};archiveClock();intent='scheduled';intentExplicit=true;c.mode=mode;c.extraArrival=extra;if(mode==='C')c.departureKind=!legacy&&validDate(c.date)&&validTime(c.time)?oldKind:'';const next=departureKind();if(next!==oldKind&&next){const values=reuse?old:clockDrafts[next]||{date:'',time:''};Object.assign(c,values);}invalidate('模式已切换；有效约束已更新，旧结果失效。');pendingMode=null;$('u1-mode-confirm').close();renderTime();if(page==='ai')renderClarification();render();}
 function requestMode(mode,extra=false){if(mode===c.mode&&extra===c.extraArrival){if(intent==='now'){intent='scheduled';intentExplicit=true;invalidate('已选择指定时间；请填写必要日期与钟点。');renderTime();render();}return;}const old=departureKind(),next=mode==='A'?'fixed':['B','D'].includes(mode)?'earliest':'';const remove=hasArrival()&&!(['C','D'].includes(mode)||extra),change=old&&next&&old!==next;
  if(remove||change){pendingMode={mode,extra};$('u1-mode-copy').textContent=`切换为${modeLabels[mode]}。${change?'当前 '+c.date+' '+c.time+' 的含义将从'+(old==='fixed'?'固定出发':'最早下界')+'变为'+(next==='fixed'?'固定出发':'最早下界')+'；请明确选择采用或留作原模式草稿。':''}${remove?'最晚到达约束将从生效请求移除，原值保留在模式草稿。':''}`;document.querySelector('[data-u1-action=confirm-mode]').textContent=remove?'移除该约束并切换':change?'切换，保留目标模式草稿':'确认切换';document.querySelector('[data-u1-action=reuse-mode]').hidden=!change;$('u1-mode-confirm').showModal();}else commitMode(mode,extra,false);}
 function setField(k,v){if(k==='preference'){const current=preferenceSet();c.preferenceSet=v?(current.includes(v)?current.filter(p=>p!==v):[...current,v]):[];c.preferencePriority=[];v=c.preferenceSet.join('、');}const timeField=['date','time','departureKind'].includes(k);if(timeField){intent='scheduled';intentExplicit=true;if(v==='')cleared.add(k);else cleared.delete(k);if(k==='time'&&v)timeHint='';}origins[k]='user';if(c[k]===v){if(timeField){invalidate();renderTime();render();}return;}c[k]=v;if(k==='departureKind')Object.assign(c,clockDrafts[v]||{date:'',time:''});if(['origin','destination'].includes(k))c.precision[k]='manual';invalidate('已编辑本次条件；其他有效字段保留，旧结果失效。');if(sourceNote)sourceNote=sourceNote.replace(/ · 已手动修改/g,'')+' · 已手动修改';if(k==='origin'&&jobs.some(j=>j.kind==='location'&&!j.done)){$('location-label').textContent='手动起点已保留';message('已保留你手动选择的起点。');}if(k==='departureKind')renderTime();render();}
 function openEditor(keys,kind='fields'){editorFields=keys;editorKind=kind;$('dialog-title').textContent=kind==='location'?'使用当前位置':kind==='ai'?'用自然语言表达需求':'修改出行条件';$('dialog-copy').textContent=kind==='location'?'需要你的主动授权；也可以手动选择起点。本页仅模拟，不读取位置。':'保留其他有效条件；本页为确定性 MOCK。';
  if(kind==='location'){$('editor-fields').textContent='手动选择起点始终可用。';$('editor-submit').textContent='继续 · 状态演示';}
  else if(kind==='ai'){$('editor-fields').innerHTML='<label>出行需求<textarea name="raw" class="raw-input"></textarea></label><div class="demo-scenarios"><button type="button" data-action="complete-example">完整示例</button><button type="button" data-action="ambiguous-example">缺项示例</button><button type="button" data-action="ai-failure-example">模拟 AI 故障</button></div>';$('editor-fields').querySelector('textarea').value=raw;$('editor-submit').textContent='发送需求 · MOCK';}
  else{fill($('editor-fields'),keys);$('editor-submit').textContent='保存条件';}$('dialog-backdrop').hidden=false;}
 // One accepted send owns parsing, confirmation and validation until navigation or cancellation.
 function continueQuery(action){const previous=continuingQuery;continuingQuery=true;try{return action();}finally{continuingQuery=previous;}}
 function cancelAutoQuery(){autoQuery=null;delete ops.parse;delete ops.validation;}
 function resumeNaturalQuery(){if(autoQuery)continueQuery(()=>submit());}
 function finishNaturalQuery(wantsNow){if(wantsNow){chooseIntent('now');if($('u3-now-confirm').open){if(autoQuery)autoQuery.stage='choice';return;}}submit();}
 function sendNatural(text){text=text.trim();if(!text){message('请先输入需求。');return;}if(submissionCommitted||autoQuery?.text===text)return;delete ops.validation;raw=text;autoQuery={id:++autoSequence,text,stage:'parsing'};phase='Parsing';message('正在整理本次需求 · MOCK');queue('parse',$('u1-parse-result').value,result=>{if(result!=='success'){autoQuery=null;phase='Editing';message('模拟解析失败，原文与有效条件保留；可重新发送或使用普通表单。');return;}continueQuery(()=>parseNatural(text));});}
 function parseNatural(text){if(!legacy&&/^现在出发[。！!\s]*$/.test(text.trim())){raw=text;finishNaturalQuery(true);return;}const previous=copy(c);raw=text;entry='ai';const dates=text.match(/\d{4}-\d{2}-\d{2}/g)||[],times=text.match(/\b\d{2}:\d{2}\b/g)||[],arrival=/最晚|须到|前到|截止|到达/.test(text),departure=/出发|离开/.test(text),earliest=/最早|不早于/.test(text);
  if(arrival){archiveClock();c.mode=departure?'D':'C';c.departureKind='';c.arrivalDate=dates.length>1?dates[1]:/次日|跨午夜/.test(text)?'':dates[0]||'';c.arrivalTime=times.at(-1)||'';if(departure){c.date=dates[0]||'';c.time=times.length>1?times[0]:'';if(!earliest){c.mode='A';c.extraArrival=true;}}}
  else{if(earliest){archiveClock();c.mode='B';if(!times.length)Object.assign(c,clockDrafts.earliest||{date:'',time:''});}if(dates[0])c.date=dates[0];else if(/今天|明天|周|星期/.test(text))c.date='';if(times[0])c.time=times[0];}
  if(/嘉定/.test(text))c.origin=choices.origin[0];if(/虹桥火车站/.test(text))c.destination='虹桥火车站';else if(/虹桥/.test(text))c.destination='虹桥枢纽';if(/学生/.test(text))c.qualification='学生';if(/带行李/.test(text))c.luggage='携带行李';const mentioned=Object.keys(preferenceMetrics).filter(p=>text.includes(p));if(mentioned.length){const prior=/只/.test(text)?[]:preferenceSet();c.preferenceSet=[...new Set([...prior,...mentioned])];c.preferencePriority=[];const first=mentioned.find(p=>text.includes(p+'优先'));if(first)c.preferencePriority=[first,...mentioned.filter(p=>p!==first)];c.preference=c.preferenceSet.join('、');}if(!legacy){const ref=rules.referenceDate;const day=Number(new Date(ref+'T00:00:00Z').getUTCDay())||7;if(!dates.length){if(/明天/.test(text))c.date=new Date(Date.parse(ref+'T00:00:00Z')+86400000).toISOString().slice(0,10);else if(/今天/.test(text))c.date=ref;else{const w=text.match(/(?:周|星期)([一二三四五六日天])/);if(w){const target=w[1]==='天'?7:'一二三四五六日'.indexOf(w[1])+1;c.date=new Date(Date.parse(ref+'T00:00:00Z')+((target-day+7)%7)*86400000).toISOString().slice(0,10);}}}timeHint=/下午|上午|晚上|下课后/.test(text)&&!times.length&&!validTime(c.time)?text.match(/下午|上午|晚上|下课后/)[0]:'';for(const k of Object.keys(c))if(JSON.stringify(c[k])!==JSON.stringify(previous[k]))origins[k]='user';if(times.length||earliest||dates.length||timeHint){intent='scheduled';intentExplicit=false;}}invalidate();finishNaturalQuery(!legacy&&/现在出发/.test(text)&&!earliest);}

 function parseSessions(course){const split=raw=>{if(typeof raw!=='string'||!raw.trim())throw Error('classTime 缺失或不是文本');const parts=raw.split(/[,，;；]/).map(x=>x.trim());if(parts.some(x=>!x))throw Error('classTime 含空课次');return parts.map(x=>{const m=x.match(/^星期([一二三四五六日天])\s*(\d+)(?:-(\d+))?节\s*\[(\d+)(?:-(\d+))?\]$/);if(!m)throw Error(/^\d{4}-/.test(x)?'区间制不生成节次条件':'MappingError：排课格式无效');const a=+m[2],b=+(m[3]||m[2]),wa=+m[4],wb=+(m[5]||m[4]);if(a<1||b<a||wa<1||wb<wa||wb>60)throw Error('MappingError：节次或教学周非法');return{day:m[1]==='天'?7:'一二三四五六日'.indexOf(m[1])+1,start:a,end:b,weeks:Array.from({length:wb-wa+1},(_,i)=>wa+i),campus:course.campus};});};const texts=split(course.classTime);if(!course.timeTableList)return texts;
  const table=course.timeTableList.map(x=>{if(!Number.isInteger(x.dayOfWeek)||x.dayOfWeek<1||x.dayOfWeek>7||!Number.isInteger(x.timeStart)||x.timeStart<1||!Number.isInteger(x.timeEnd)||x.timeEnd<x.timeStart||!Array.isArray(x.weeks)||!x.weeks.length||x.weeks.some(w=>!Number.isInteger(w)||w<1))throw Error('MappingError：timeTableList 非法');return{day:x.dayOfWeek,start:x.timeStart,end:x.timeEnd,weeks:[...new Set(x.weeks)].sort((a,b)=>a-b),campus:x.campus||course.campus};});const sig=x=>JSON.stringify([x.day,x.start,x.end,x.weeks]);if(texts.map(sig).sort().join('|')!==table.map(sig).sort().join('|'))throw Error('MappingError：classTime 与 timeTableList 不一致');return table;
 }
 function getWindows(course,variant){if(variant==='calendar-missing')throw Error('资料不足：校历缺失，不套默认日期');const data=config.timetable,clock=copy(data.campus_period_clock);if(variant==='zero')clock.find(x=>x.campus_code==='1'&&x.period===3).start_time='09:40';if(variant==='overlap')clock.find(x=>x.campus_code==='1'&&x.period===3).start_time='09:30';
  return parseSessions(course).map((s,i)=>{const date=s.weeks.map(w=>new Date(Date.parse(data.academic_calendar.week1_monday+'T00:00:00Z')+((w-1)*7+s.day-1)*86400000).toISOString().slice(0,10)).find(d=>d>=config.referenceDate);if(!date)return null;const start=clock.find(x=>x.campus_code===s.campus&&x.period===s.start),end=clock.find(x=>x.campus_code===s.campus&&x.period===s.end);if(!start||!end)throw Error('资料不足：缺少该校区节次时刻，不套标准课时');return{id:course.courseCode+'-'+i+'-'+date,course:course.courseCode,date,start:stamp(date,start.start_time),end:stamp(date,end.end_time),campus:s.campus,place:variant==='missing-place'&&course.courseCode==='101019'?'':config.campusPlaces[s.campus]||'',raw:course.classTime,room:course.classRoom||'来源未提供'};}).filter(Boolean).sort((a,b)=>a.start.localeCompare(b.start));}
 function renderCourses(){const box=$('tt-courses');box.replaceChildren();for(const course of courses){const card=document.createElement('article');card.className='u1-course';const h=document.createElement('strong');h.textContent=course.courseName+' · '+course.courseCode;card.append(h);const raw=document.createElement('p');raw.textContent=course.classTime||'classTime 缺失';card.append(raw);for(const w of windows[course.courseCode]||[]){const p=document.createElement('p');p.textContent=`${w.date} ${w.start.slice(11,16)}—${w.end.slice(11,16)} · ${w.place||'课程地点待补充'} · 教室原码 ${w.room}（未取得教室定位）`;card.append(p);}const error=mappingIssues.find(x=>x.course===course.courseCode);if(error){const p=document.createElement('p');p.className='u1-issue';p.textContent=error.message;card.append(p);}box.append(card);}
  for(const k of ['before','after']){const n=$('tt-'+k);n.replaceChildren(new Option('请选择课程',''));for(const course of courses)n.append(new Option(course.courseName+' · '+course.courseCode,course.courseCode));n.value=selection[k];}renderSessionOptions();}
 function renderSessionOptions(){for(const k of ['before','after']){const n=$('tt-'+k+'-session');n.replaceChildren(new Option('按最近同日可衔接课次匹配',''));for(const w of windows[selection[k]]||[])n.append(new Option(w.date+' '+w.start.slice(11,16)+'—'+w.end.slice(11,16),w.id));n.value=selection[k+'Session'];}}
 function readTimetable(){entry='timetable';authorized=true;authEpoch++;invalidate();ttState='Loading';const result=$('tt-result').value,variant=$('tt-fixture').value;queue('timetable-read',result,r=>{if(r!=='success'){ttState=({denied:'Denied',expired:'Expired',failed:'Failed',outdated:'Outdated',empty:'Ready：没有可用课程'})[r];authorized=!['denied','expired'].includes(r);courses=[];windows={};preview=null;renderCourses();sourceNote='MOCK '+ttState+'；保留手动条件，不使用历史课表生成新条件。';return;}
   sourceRevision++;courses=copy(config.timetable.courses);if(variant==='multi'||variant==='mismatch')courses[0]=copy(config.timetable.multi_session_courses[0]);if(variant==='mismatch')courses[0].classTime=courses[0].classTime.replace('星期三','星期一');windows={};mappingIssues=[];for(const course of courses){try{windows[course.courseCode]=getWindows(course,variant);}catch(e){mappingIssues.push({course:course.courseCode,message:e.message});windows[course.courseCode]=[];}}
   selection={kind:'pair',before:'',after:'',beforeSession:'',afterSession:''};ttState='Selection Pending';sourceNote=`MOCK 读取 #${sourceRevision}；读取于固定演示参照日 ${config.referenceDate}，来源更新时间未提供；校区级地点。`;renderCourses();});render();}
 function convert(){if(!authorized||!courses.length||entry!=='timetable'||ttState==='Outdated')return;selectionRevision++;preview=null;ttState='Selection Pending';let values=null,note='';try{const selected=(k)=>(windows[selection[k]]||[]).filter(w=>!selection[k+'Session']||w.id===selection[k+'Session']);const after=selected('after');if(!after.length)throw Error(mappingIssues.find(x=>x.course===selection.after)?.message||'请选择可转换的目标课程');
   if(selection.kind==='single'){const w=after[0];values={mode:'C',destination:w.place,arrivalDate:w.date,arrivalTime:w.start.slice(11,16),departureKind:''};note='单课生成到达要求；先复用已有出发条件，再判断现在模式或必要补问。';}
   else{const before=selected('before');if(!before.length)throw Error(mappingIssues.find(x=>x.course===selection.before)?.message||'请选择可转换的前课');const pairs=before.flatMap(a=>after.filter(b=>a.date===b.date&&a.end<=b.start).map(b=>[a,b])).sort((x,y)=>x[0].start.localeCompare(y[0].start));if(!pairs.length)throw Error('MappingError：两课不同日、倒序或重叠；重新选课或手动填写');const[a,b]=pairs[0];values={mode:'D',origin:a.place,destination:b.place,date:a.date,time:a.end.slice(11,16),arrivalDate:b.date,arrivalTime:b.start.slice(11,16)};note=a.end===b.start?'零窗口仅是合法条件，不代表交通可行。':'同日前后课已转换，只生成输入草稿，不计算交通可行性。';}
  }catch(e){note=e.message;}queue('conversion',values?'success':'failed',()=>{if(!values){ttState='Failed';sourceNote=note;message(note+'；现有手动条件保留。');return;}preview={values,note,context:ctx()};ttState='Conversion Ready';});render();}
 function applyCourse(){if(!preview||!authorized||ttState!=='Conversion Ready'||!matches(preview.context)||entry!=='timetable')return;const values=copy(preview.values),keptKind=departureKind();archiveClock();Object.assign(c,values);if(!legacy){for(const k of Object.keys(values))origins[k]='course';if(values.mode==='D'){intent='scheduled';intentExplicit=false;}else if(validDate(c.date)&&validTime(c.time)){intent='scheduled';c.departureKind=keptKind;}else{intent='now';intentExplicit=false;}for(const k of Object.keys(values))cleared.delete(k);}c.extraArrival=false;if(c.mode==='D')c.departureKind='earliest';c.precision={origin:values.origin!==undefined?'campus':c.precision.origin,destination:'campus'};invalidate('课程差异已应用，尚未执行查询；请检查后主动查询。');sourceNote+=' · 已应用当前课程转换，校区级地点';ttState='Ready';renderTime();render();}
 $('editor-form').noValidate=true;$('editor-form').addEventListener('submit',e=>{e.preventDefault();$('dialog-backdrop').hidden=true;if(editorKind==='location'){const result=params.get('location-result')||'success';queue('location',result,r=>{if(r==='success'){setField('origin','嘉定校区 · 示例地点 A');$('location-label').textContent='演示定位点';}else{$('location-label').textContent='定位未完成';message('无法使用当前位置；可继续手动选择起点。');}},Number(params.get('location-delay'))||120);return;}
  if(editorKind==='ai'){sendNatural($('editor-fields').querySelector('[name=raw]').value);return;}const resumes=autoQuery?.stage==='editing';const save=()=>{for(const k of editorFields)setField(k,$('editor-fields').querySelector(`[name="${k}"]`).value);renderTime();if(page==='ai')renderClarification();};if(resumes){continueQuery(save);resumeNaturalQuery();}else save();});
 $('clarify-form')?.addEventListener('submit',e=>{e.preventDefault();for(const n of all('#clarify-fields [name]'))setField(n.name,n.value);submit();});
 document.addEventListener('input',e=>{const n=e.target;if(n.dataset.u1Field)setField(n.dataset.u1Field,n.value);});
 document.addEventListener('change',e=>{const n=e.target;if(n.dataset.u1Field){setField(n.dataset.u1Field,n.value);return;}if(n.id==='include-arrival'){requestMode('A',n.checked);return;}
  if(n.id==='u1-fixture'){const f=n.value;if(!legacy&&rules.formFixtures[f]){loadTimeFixture(f);return;}intent='scheduled';intentExplicit=true;origins={};cleared.clear();timeHint='';material='';invalidate();c={...c,mode:f==='crossday'||f==='zero'?'D':f==='arrival-only'?'C':'A',date:f==='blank'?'':'2026-11-15',time:f==='blank'||f==='missing-time'?'':f==='crossday'?'23:30':'16:00',arrivalDate:f==='crossday'?'2026-11-16':['zero','arrival-only'].includes(f)?'2026-11-15':'',arrivalTime:f==='zero'?'16:00':f==='crossday'?'01:30':f==='arrival-only'?'18:00':'',departureKind:'',extraArrival:false,identityRequired:f==='identity',qualification:''};if(f==='normal'){c.date='2026-10-23';c.time='16:00';}if(f==='arrival-only'){c.date='';c.time='';}clockDrafts={fixed:null,earliest:null};for(const k of ['origin','destination','date','time','arrivalDate','arrivalTime','qualification','luggage','preference'])if(c[k])origins[k]='user';renderTime();if(page==='ai')renderClarification();render();return;}
  if(['tt-kind','tt-before','tt-after','tt-before-session','tt-after-session'].includes(n.id)){selectionRevision++;delete ops.conversion;preview=null;ttState='Selection Pending';const key=({'tt-kind':'kind','tt-before':'before','tt-after':'after','tt-before-session':'beforeSession','tt-after-session':'afterSession'})[n.id];selection[key]=n.value;if(['before','after'].includes(key)){selection[key+'Session']='';renderSessionOptions();}render();}
  if(n.id==='tt-fixture'||n.id==='tt-result'){delete ops['timetable-read'];delete ops.conversion;preview=null;ttState='Permission Pending';courses=[];windows={};renderCourses();render();}
 });
 document.addEventListener('click',e=>{const intentButton=e.target.closest('[data-u3-intent]');if(intentButton){chooseIntent(intentButton.dataset.u3Intent);return;}const release=e.target.closest('[data-u1-release]');if(release){jobs.find(j=>j.id===+release.dataset.u1Release)?.run();return;}const mode=e.target.closest('[data-mode]');if(mode){requestMode(mode.dataset.mode);return;}const edit=e.target.closest('[data-edit]');if(edit){openEditor([edit.dataset.edit]);return;}const preference=e.target.closest('[data-preference]');if(preference){setField('preference',c.preference===preference.dataset.preference?'':preference.dataset.preference);return;}const b=e.target.closest('[data-action],[data-u1-action]');if(!b)return;const a=b.dataset.u1Action||b.dataset.action;
  switch(a){case 'manual':entry='manual';invalidate('已回到手动输入，原有效条件保留。');ttState='Timetable Idle';break;
   case 'timetable':entry='timetable';invalidate();ttState='Permission Pending';break;
   case 'tt-grant':readTimetable();return;
   case 'tt-deny':authorized=false;authEpoch++;invalidate();ttState='Denied';courses=[];windows={};renderCourses();sourceNote='模拟授权已拒绝 / 撤销，手动输入继续可用。';break;
   case 'tt-cancel':invalidate('本页停止接纳旧课表返回；可手动填写。');ttState='Timetable Idle';break;
   case 'tt-convert':convert();return;case 'tt-apply':applyCourse();return;
   case 'cancel-mode':pendingMode=null;$('u1-mode-confirm').close();renderTime();return;
   case 'confirm-mode':case 'reuse-mode':if(pendingMode)commitMode(pendingMode.mode,pendingMode.extra,a==='reuse-mode');return;
   case 'close-dialog':cancelAutoQuery();$('dialog-backdrop').hidden=true;return;
   case 'query':submit();return;case 'ai-entry':case 'retry-ai':openEditor([],'ai');return;
   case 'complete-example':$('editor-fields').querySelector('textarea').value='我是学生，2026-10-23 从嘉定校区示例地点 A 去虹桥火车站，16:00 出发，带行李，希望少走路。';return;
   case 'ambiguous-example':$('editor-fields').querySelector('textarea').value='从嘉定去虹桥，带行李。';return;
   case 'ai-failure-example':raw=$('editor-fields').querySelector('textarea').value;go('p02-ai-confirm.html',{state:'timeout'});return;
   case 'fallback':go('p01-query.html',{state:'fallback'});return;
   case 'locate':openEditor([],'location');return;
   case 'swap':{const origin=c.origin;c.origin=c.destination;c.destination=origin;invalidate('起终点已交换；其他条件保留。');break;}
   case 'luggage':setField('luggage',c.luggage==='携带行李'?'不携带行李':'携带行李');return;
  }render();
 });
 if(incoming?.ui){c={...c,...incoming.ui};intent=incoming.interaction_context?.departure_intent||'scheduled';intentExplicit=incoming.time_state?.intent_explicit??true;origins=copy(incoming.interaction_context?.condition_origins||{});cleared=new Set(incoming.time_state?.cleared_fields||[]);timeHint=incoming.time_state?.time_hint||'';scheduledDraft=incoming.time_state?.scheduled_draft||null;material=incoming.mock_material||'';if(incoming.timetable_context){selection=copy(incoming.timetable_context.selection);sourceRevision=incoming.timetable_context.source_revision;selectionRevision=incoming.timetable_context.selection_revision;}sourceNote=incoming.source||'';if(page==='ai'&&incoming.inputSource!=='ai')document.querySelector('.bubble').hidden=true;revision++;}else{
  for(const k of Object.keys(c))if(params.has(k)&&typeof c[k]!=='object')c[k]=['extraArrival','identityRequired'].includes(k)?params.get(k)==='true':params.get(k);
  if(params.get('empty')==='1')for(const k of ['origin','destination','date','time','qualification','luggage','preference'])c[k]='';
  if(page==='ai'&&!['origin','destination','date','time'].some(k=>params.has(k))){Object.assign(c,{origin:choices.origin[0],destination:'',date:'2026-10-23',time:'',luggage:'携带行李',preference:'少走路'});raw='合成补问素材：2026-10-23 从嘉定校区示例地点 A 出发，带行李，希望少走路；目的地与时刻未提供。';sourceNote='U1-P02-DEFAULT：日期来自明确写出的合成输入，不是默认日期';}
 }
 if(!modeLabels[c.mode])c.mode='A';if(!incoming&&!legacy&&(c.date||c.time||['B','D'].includes(c.mode))){intent='scheduled';intentExplicit=true;}installTimeUI();renderTime();if(page==='ai'){renderClarification();if(['timeout','unavailable','parse-failed','parsing'].includes(params.get('state'))){$('ai-regular').hidden=true;$('ai-error').hidden=false;$('ai-error-title').textContent='模拟条件整理未完成';$('ai-error-copy').textContent='保留原文与可信值，可改用普通查询。';}else if(!issues().length)submit();}
 if(params.get('state')==='fallback')message('已转为普通查询；原文和可信值保留，继续手动填写。');
 window.JiGoQueryDemo={snapshot:()=>copy({fixtureVersion:config.version,intent,intentExplicit,origins,cleared:[...cleared],timeHint,material,c,revision,entry,phase,ttState,sourceRevision,selectionRevision,authorized,authEpoch,preview,courses,windows,mappingIssues,selection,queries,lastHandoff,autoQuery,submissionCommitted,sourceNote,issues:issues(),clockDrafts,jobs:jobs.map(({id,kind,result,context,done})=>({id,kind,result,context,done})),log})};
 window.addEventListener('pagehide',()=>{revision++;ops={};});render();
})();

/* R4B1 maintainer adapter: deterministic, in-memory MOCK; no service/storage calls. */
(() => {
 'use strict';
 if(!document.body.hasAttribute('data-r4')||document.body.dataset.page!=='review')return;
 const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)],q=new URLSearchParams(location.search);
 const config=JSON.parse($('demo-data').textContent).maintainer,clone=x=>JSON.parse(JSON.stringify(x));
 const meta=['publisher','title','entry','publishedAt','retrievedAt','scope','original'];
 let fixture=config.fixtures.normal,source={},history=[],sourceRev=0,edit=0,savedEdit=-1,savedRev=0,serverRev=0;
 let fields={},candidates={},check=null,phase='unsaved',extraction='未提取',saveState='unsaved',active={},seq=0;
 let permission=true,version=q.get('mode')==='new'?'无':'3',baseVersion=version,stale=false,publication=null,confirmContext=null,announcement=false;
 let baselineFields={},savedDraft=null;
 const jobs=[],log=[],writes={publish:0,withdraw:0,relation:0},savedOperations=[];
 const context={item:q.get('item')||'DEMO-NEW',draft:q.get('draft')||'DEMO-DRAFT',feedback:q.get('feedback')||'',viewed:q.get('viewed')||'3',mode:q.get('mode')||'review',scheme:q.get('scheme')||'A'};
 const pending=()=>publication&&['pending','unknown','checking','relation-failed','relation-saving'].includes(publication.status);
 const writable=()=>permission&&!pending();
 const ctx=()=>({item:context.item,draft:context.draft,sourceRev,edit,savedRev,version});
 const same=a=>a.item===context.item&&a.draft===context.draft&&a.sourceRev===sourceRev&&a.edit===edit&&a.savedRev===savedRev&&a.version===version;
 const say=s=>{$('maintenance-message').textContent=s;};
 const eventLog=s=>{log.push(s);$('operation-log').textContent=log.slice(-16).join('\n');};
 function queue(kind,result,fn,opts={}){
  const job={id:++seq,kind,result,context:ctx(),publication:publication?.id,done:false};
  if(kind==='save')job.payload=clone({source,fields,summary:$('summary').value});active[kind]=job.id;jobs.push(job);
  job.run=()=>{if(job.done)return;job.done=true;const current=active[kind]===job.id&&permission&&(opts.operation?publication?.id===job.publication:same(job.context));
   if(kind==='save')savedOperations.push({id:job.id,result,submitted:job.context,payload:job.payload});
   if(!current){eventLog(`#${job.id} ${kind}: 忽略旧${result}回调；写操作结果仅留原关联`);renderQueue();return;}
   delete active[kind];fn(result,job);eventLog(`#${job.id} ${kind}: ${result}`);render();};
  eventLog(`#${job.id} ${kind}: 排队 / ${result}`);renderQueue();
  if($('delivery').value==='auto')setTimeout(job.run,120);return job;
 }
 function renderQueue(){const box=$('callback-queue');box.replaceChildren();jobs.filter(j=>!j.done).forEach(j=>{const b=document.createElement('button');b.type='button';b.className='btn outline small';b.textContent=`释放 #${j.id} ${j.kind} / ${j.result}`;b.dataset.release=j.id;box.append(b);});}
 function invalidate(label){edit++;check=null;confirmContext=null;$('publish-confirm').close();delete active.extract;delete active.check;
  if(extraction==='Extracting')extraction='操作已失效，可继续人工录入';
  if(saveState!=='unknown')saveState='unsaved';phase='check-invalidated';say(label+'；未保存，需要重新检查。');}
 function loadFixture(id){fixture=config.fixtures[id];source=Object.fromEntries(meta.map(k=>[k,fixture[k]]));sourceRev++;history.push({revision:sourceRev,...clone(source)});
  candidates={};fields=Object.fromEntries(fixture.fields.map(f=>[f.key,{value:'',status:'Pending Verification',verified:false,evidence:[],sourceRev,supplement:{source:'',quote:'',reason:''}}]));
  baselineFields=Object.fromEntries(fixture.fields.map(f=>[f.key,'']));savedDraft=null;
  invalidate('已载入'+fixture.label);extraction='未提取';savedEdit=-1;savedRev=0;stale=false;
  renderFields();render();}
 function validEvidence(f){return f.sourceRev===sourceRev&&f.evidence.length>0&&f.evidence.every(e=>source.original.slice(e.start,e.end)===e.quote);}
 function support(key,f){if(f.supplement.source.trim()&&f.supplement.quote.trim()&&f.supplement.quote.includes(f.value)&&f.value.trim())return true;
  const fixed=fixture.fields.find(x=>x.key===key);return f.value===fixed.value&&validEvidence(f)&&!fixed.conflict&&!!f.value;}
 function conflictResolved(key,f){return !fixture.fields.find(x=>x.key===key).conflict||!!(f.supplement.source.trim()&&f.supplement.quote.includes(f.value)&&f.value.trim()&&f.supplement.reason.trim());}
 function issues(){const blockers=[],warnings=[];
  if(!source.publisher.trim()||!source.title.trim()||!source.entry.trim()||!source.original.trim()||!source.retrievedAt.trim())blockers.push('原文或来源不可识别：补齐发布方、标题、入口、原文及获取时间');
  if(!source.publishedAt.trim())warnings.push('公告发布时间未注明；与获取时间分别记录');
  for(const def of fixture.fields){const f=fields[def.key],general=['fare','reservation','luggage'].includes(def.key);
   if(!f.value.trim()){(general?warnings:blockers).push(def.key==='eligibility'?'缺少乘车资格依据':def.label+'缺失'+(def.key==='fare'?'：费用资料未明确，未知不计零':''));
    if(general&&!f.verified)blockers.push(def.label+'的未知状态尚未人工核对');
   }else if(!f.verified||!support(def.key,f))blockers.push(def.label+'尚未核验或缺少支持当前值的依据');
   if(!conflictResolved(def.key,f))blockers.push('资格依据冲突：保留双方原句，补充依据与处理理由');
  }
  if(fields.origin.value===fields.destination.value&&fields.origin.value)blockers.push('方向节点相同，路段不连通');
  const date=fields.dates.value.match(/(\d{4}) 年 (\d+) 月 (\d+) 日至 (\d+) 日/);
  if(!date||+date[3]>+date[4]||+date[2]<1||+date[2]>12||+date[4]>31)blockers.push('适用日期区间无法解析或矛盾');
  else if(`${date[1]}-${date[2].padStart(2,'0')}-${date[4].padStart(2,'0')}`<'2026-11-14')blockers.push('资料已过期（DEMO 基准日 2026-11-14）');
  const time=v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?+v.slice(0,2)*60+ +v.slice(3):NaN;
  if(!Number.isFinite(time(fields.depart.value))||!Number.isFinite(time(fields.arrive.value))||time(fields.arrive.value)<time(fields.depart.value))blockers.push('关键时间无效或到达早于发车');
  const fare=fields.fare.value;if(fare&&!/^\d+(\.\d{1,2})? 元$/.test(fare))blockers.push('费用金额 / 单位格式错误');
  if(fare&&parseFloat(fare)===0&&!support('fare',fields.fare))blockers.push('未知费用不得填零，免费须有依据');
  if(!fields.reservation.value&&/预约|凭预约/.test(fields.eligibility.value))blockers.push('预约缺项影响必要乘车资格判断');
  if(!fields.luggage.value&&/禁止|不得携带|限重/.test(source.original))blockers.push('遗漏原文明确的行李限制');
  if(!$('summary').value.trim())blockers.push('缺少变更摘要');if(stale||baseVersion!==version)blockers.push('公开版本已过时：读取差异、重新核对再保存检查');
  return {blockers:[...new Set(blockers)],warnings:[...new Set(warnings)]};
 }
 const canCheck=()=>writable()&&savedEdit===edit&&savedRev>0&&!active.save&&saveState==='saved'&&extraction!=='Extracting';
 const canPublish=()=>canCheck()&&check&&same(check.context)&&check.revision===savedRev&&!check.blockers.length&&!stale&&baseVersion===version&&publication?.status!=='success';
 function renderFields(){const box=$('maintenance-form');box.replaceChildren();for(const def of fixture.fields){const key=def.key,f=fields[key],card=document.createElement('article');card.className='r4-field';card.dataset.field=key;
   const head=document.createElement('div');head.className='r4-field-head';const label=document.createElement('label');label.htmlFor='field-'+key;label.textContent=def.label;const status=document.createElement('span');status.dataset.fieldStatus=key;head.append(label,status);card.append(head);
   const diff=document.createElement('p');diff.className='r4-diff';diff.dataset.diff=key;card.append(diff);
   const input=document.createElement('input');input.id='field-'+key;input.dataset.key=key;input.value=f.value;if(key==='fare')input.setAttribute('aria-label','费用，未知留空');card.append(input);
   const evidence=document.createElement('div');evidence.dataset.evidence=key;card.append(evidence);
   const actions=document.createElement('div');actions.className='r4-field-actions';for(const [action,text] of [['adopt','采用候选'],['pending','标待核实']]){const b=document.createElement('button');b.type='button';b.className='text-link';b.dataset.action=action;b.dataset.key=key;b.textContent=text;actions.append(b);}
   const verify=document.createElement('label');verify.className='verify-line';const cb=document.createElement('input');cb.type='checkbox';cb.dataset.verification=key;verify.append(cb,document.createTextNode('已核对当前值与依据 / 未知状态'));actions.append(verify);card.append(actions);
   const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent='人工补充来源、原句及处理理由';details.append(summary);
   for(const [name,text] of [['source','补充来源 / 文件'],['quote','补充原句（须支持当前值）'],['reason','冲突处理理由 / 修订原因']]){const l=document.createElement('label');l.textContent=text;const n=document.createElement('textarea');n.rows=2;n.dataset.supplement=name;n.dataset.key=key;l.append(n);details.append(l);}card.append(details);box.append(card);
  }}
 function showEvidence(key,index=0){const f=candidates[key]||fields[key],e=f.evidence[index],reader=$('source-reader');reader.replaceChildren();
  if(!e||f.sourceRev!==sourceRev||source.original.slice(e.start,e.end)!==e.quote){reader.textContent=source.original;$('evidence-location').textContent='依据定位失败 / 缺少依据；未生成高亮。';return;}
  reader.append(document.createTextNode(source.original.slice(0,e.start)));const mark=document.createElement('mark');mark.textContent=e.quote;reader.append(mark,document.createTextNode(source.original.slice(e.end)));
  const related=fixture.fields.filter(x=>x.evidence.some(y=>Math.max(y.start,e.start)<Math.min(y.end,e.end))).map(x=>x.label);
  $('evidence-location').textContent=`来源 s${sourceRev} · 字符 ${e.start}–${e.end} · 支持：${related.join('、')}`;reader.focus({preventScroll:true});mark.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function render(){
  document.body.dataset.state=phase;$('review-workspace').hidden=!permission;$('access-denied').hidden=permission;
  $('maintenance-context').textContent=`${context.mode==='new'?'新增资料':`事项 ${context.item}`} · 方案 ${context.scheme} · 草稿 ${context.draft} · ${baseVersion==='无'?'无原公开版本（新增）':'基于示例 v'+baseVersion}`;
  $('feedback-context').textContent=context.feedback?`${context.feedback}：乘车点说明需要复核；原查看 v${context.viewed}。关联实际资料操作另行记录。`:'无原反馈关联；不创建用户查看版本。';
  $('maintenance-badge').textContent=({unsaved:'未保存',saving:'Draft Saving',saved:'草稿已保存',failed:'保存失败',unknown:'保存结果不明'})[saveState]+' · '+phase;
  $('revision-status').textContent=`来源 s${sourceRev} / 编辑 e${edit} / 已保存 r${savedRev}${savedEdit!==edit?'（当前编辑未保存）':''}`;
  $('extraction-status').textContent=extraction+' · MOCK / DEMO';$('source-revision').textContent=`来源 s${sourceRev}`;$('source-reader').textContent=source.original;
  $('source-history').replaceChildren();history.forEach(h=>{const d=document.createElement('details'),s=document.createElement('summary'),p=document.createElement('p');s.textContent=`s${h.revision} · ${h.title}`;p.textContent=h.original;d.append(s,p);$('source-history').append(d);});
  meta.forEach(k=>{$(k).value=source[k];$(k).disabled=!writable();});$('announcement-input').hidden=!announcement;
  $('current-data-version').value=version==='无'?'无（新增资料）':'示例 v'+version;
  for(const def of fixture.fields){const key=def.key,f=fields[key],c=candidates[key],card=document.querySelector(`[data-field="${key}"]`);$('field-'+key).value=f.value;
   card.querySelector('[data-field-status]').textContent=f.status;card.querySelector('[data-diff]').textContent=`原值：${baselineFields[key]||'空值 / 新增'} · 当前：${f.value||'空值 / 未知'}\n`+(c?`AI 候选：${c.conflict?'冲突，不选边':c.value||'原文未提及'} · ${c.value===f.value?'值一致':'存在差异，需主动采用'}`:'无候选；可人工补充');
   const ebox=card.querySelector('[data-evidence]');ebox.replaceChildren();const shown=c||f;shown.evidence.forEach((e,i)=>{const b=document.createElement('button');b.type='button';b.className='r4-quote';b.dataset.action='locate';b.dataset.key=key;b.dataset.index=i;b.textContent='↗ '+e.quote;ebox.append(b);});
   if(!shown.evidence.length)ebox.textContent='原文未提及 / 缺少依据';
   card.querySelector('[data-verification]').checked=f.verified;
   card.querySelectorAll('input,textarea,button').forEach(n=>n.disabled=!writable());
   card.querySelectorAll('[data-supplement]').forEach(n=>n.value=f.supplement[n.dataset.supplement]);
   card.querySelector('[data-action=adopt]').disabled=!writable()||!c||c.sourceRev!==sourceRev||c.conflict;
  }
  all('[data-action]').filter(n=>!n.closest('#maintenance-form')).forEach(n=>{n.disabled=!writable();});
  $('summary').disabled=!writable();$('fixture').disabled=!writable()||saveState==='unknown';$('review-judgment').disabled=!writable();
  const button=a=>document.querySelector(`[data-action="${a}"]`);
  button('extract').disabled=!writable()||!source.original.trim()||extraction==='Extracting';button('cancel-extract').disabled=!writable()||extraction!=='Extracting';
  button('check-edit').disabled=!canCheck();button('publish').disabled=!canPublish();button('save').disabled=!writable()||saveState==='unknown'||jobs.some(j=>j.id===active.save&&j.context.edit===edit);
  button('withdraw').disabled=!writable()||version==='无';
  for(const a of ['check-publish','recover-feedback-record','check-save'])button(a).hidden=true;
  if(publication&&['unknown','checking'].includes(publication.status)){button('check-publish').hidden=false;button('check-publish').disabled=!permission;}
  if(publication?.status==='relation-failed'){button('recover-feedback-record').hidden=false;button('recover-feedback-record').disabled=!permission;}
  if(saveState==='unknown'){button('check-save').hidden=false;button('check-save').disabled=!writable();}
  button('expire').disabled=!permission;
  const box=$('check-results');box.replaceChildren();if(check){const h=document.createElement('strong');h.textContent=check.blockers.length?'Blocking Issue':'Passed · 当前修订检查通过';box.append(h);for(const [kind,rows] of [['blocking',check.blockers],['warning',check.warnings]])for(const text of rows){const p=document.createElement('p');p.className='r4-'+kind;p.textContent=(kind==='warning'?'General Warning：':'Blocking Issue：')+text;box.append(p);}}else box.textContent='Check Required：先保存当前修订，再完整检查。';renderQueue();
 }
 function adopt(key){const c=candidates[key];if(!c||c.sourceRev!==sourceRev||c.conflict)return;invalidate('已采用候选，尚未事实核验');fields[key]={...fields[key],value:c.value,evidence:clone(c.evidence),sourceRev,status:'AI Suggested',verified:false};}
 function extract(){if(!writable()||!source.original.trim()||extraction==='Extracting')return;extraction='Extracting';phase='extracting';check=null;const result=$('extract-result').value;
  queue('extract',result,(r)=>{if(r==='expired'){expire();return;}if(['timeout','failed'].includes(r)){extraction=r==='timeout'?'提取超时':'提取明确失败';phase='extraction-failed';say(extraction+'；原文、人工内容及已保存草稿保留，可重试或人工录入。');return;}
   const match=Object.values(config.fixtures).find(x=>x.original===source.original);if(!match){extraction='固定样例未匹配；未生成候选';phase='extraction-failed';say('当前正文不属于固定 DEMO 素材，请继续人工录入并补充依据。');return;}
   let response=clone(match.fields.filter((f,i)=>r!=='partial'||i<7));
   if(r==='empty')response=[];if(r==='invalid')response={fields:'invalid'};
   if(r==='bad-evidence')response[0].evidence[0].quote='不存在于原文中的错误摘录';
   let problem='';
   if(!Array.isArray(response)||response.some(f=>!fields[f.key]||typeof f.value!=='string'||!Array.isArray(f.evidence)))problem='候选结构或字段类型无效';
   else if(!response.length)problem='返回为空';
   else if(response.some(f=>f.evidence.some(e=>typeof e.quote!=='string'||!Number.isInteger(e.start)||!Number.isInteger(e.end)||e.start<0||source.original.slice(e.start,e.end)!==e.quote)))problem='依据定位失败：原句不存在或位置不符';
   if(problem){extraction=problem;phase='extraction-failed';say(problem+'；新候选未采用，原文和可信人工草稿保留，可重试或人工录入。');return;}
   candidates=Object.fromEntries(response.map(f=>[f.key,{...f,sourceRev}]));extraction=r==='partial'?'Partial Extraction：其余字段缺失':'候选已取得，尚未写入草稿';phase='reviewing';say('逐项查看依据及差异后采用，人工修改内容保持原值。');});render();}
 function save(){if(!writable()||saveState==='unknown'||jobs.some(j=>j.id===active.save&&j.context.edit===edit))return;const sentEdit=edit;saveState='saving';phase='draft-saving';check=null;
  queue('save',$('save-result').value,(r,j)=>{if(r==='success'){savedRev=++serverRev;savedEdit=sentEdit;savedDraft=clone(j.payload);saveState='saved';phase='draft-saved';say(`MOCK：修订 r${savedRev} 已保存；尚未检查和发布。`);}else if(r==='unknown'){saveState='unknown';phase='save-unknown';active.saveUnknown={...j,sentEdit};say(`保存结果不明，保留操作 #${j.id}；先核查保存结果。`);}else{saveState='failed';phase='save-failed';say('草稿明确未保存，当前输入保留。');}});render();}
 function checkDraft(){if(!canCheck())return;const result=issues();phase='checking';queue('check','complete',()=>{check={...result,context:ctx(),revision:savedRev};phase=result.blockers.length?'check-failed':'checked';say(result.blockers.length?'存在阻断项；草稿可继续补充，禁止发布。':'当前修订检查通过；查看变更并明确确认后才发布。');});render();}
 function publicationResult(r){if(r==='record-failed'&&!context.feedback)r='success';check=null;if(r==='stale'){publication.status='failed';stale=true;version=String(+version+1);phase='version-stale';say('模拟服务返回版本过时。保留草稿，读取版本差异并重新核对。');return;}
  if(r==='unknown'){publication.status='unknown';phase=publication.kind==='withdraw'?'withdraw-unknown':'publish-unknown';say('操作结果不明；同稿暂停编辑、保存、提取和检查，沿原操作核查。');return;}
  if(r==='failed'){publication.status='failed';phase=publication.kind==='withdraw'?'withdraw-failed':'publish-failed';say('操作明确未生效；新草稿未成为正式版本。保留草稿，重新检查后再尝试。');return;}
  if(publication.kind==='publish'){version=publication.actualVersion;phase='published';}else phase='withdrawn';publication.status=r==='record-failed'?'relation-failed':'success';
  if(r==='record-failed'){phase='feedback-record-failed';say(`MOCK：资料${publication.kind==='publish'?'已发布 v'+version:'已撤下'}，反馈关联失败；仅恢复反馈处理记录，禁止重复资料操作。`);}else say(`MOCK：${phase==='published'?'实际已发布 v'+version:'当前版本已撤下'}；操作 #${publication.id}。`);
 }
 function startPublication(kind){if(!writable()||kind==='publish'&&!canPublish()||kind==='withdraw'&&version==='无')return;const id=++seq;publication={id,kind,status:'pending',target:version,actualVersion:version==='无'?'1':String(+version+1)};writes[kind]++;phase=kind==='publish'?'publishing':'withdrawing';say(kind==='publish'?'正在发布 · MOCK，禁止重复操作。':'正在撤下 · MOCK，尚未确认成功。');queue('publication',$('publish-result').value,publicationResult,{operation:true});render();}
 function expire(){permission=false;phase='session-expired';extraction='会话失效：提取已停止接纳';active={};confirmContext=null;$('publish-confirm').close();say('会话已结束；停止受限操作，恢复授权后重新读取。');render();}
 document.addEventListener('input',e=>{const n=e.target;if(!n.matches('[data-source],[data-key],#summary,#review-judgment'))return;if(!writable()){render();return;}
  if(n.id==='review-judgment')return;
  if(n.hasAttribute('data-source')){source[n.id]=n.value;sourceRev++;history.push({revision:sourceRev,...clone(source)});for(const f of Object.values(fields)){f.verified=false;f.status='Pending Verification';}invalidate('来源已保存新副本，旧依据保留在历史中');}
  else if(n.dataset.key){const f=fields[n.dataset.key];if(n.dataset.supplement)f.supplement[n.dataset.supplement]=n.value;else f.value=n.value;f.verified=false;f.status='Human Edited';invalidate('人工编辑后须核对受影响字段');}
  else invalidate('变更摘要已修改');render();
 });
 document.addEventListener('change',e=>{const n=e.target;if(n.id==='fixture'){if(writable()&&saveState!=='unknown')loadFixture(n.value);else{$('fixture').value=fixture.id;render();}return;}
  if(n.hasAttribute('data-verification')){if(!writable()){render();return;}const f=fields[n.dataset.verification];invalidate('人工核验记录已变更');f.verified=n.checked;f.status=n.checked?'Human Verified':'Pending Verification';render();}
 });
 document.addEventListener('click',e=>{const release=e.target.closest('[data-release]');if(release){jobs.find(j=>j.id===+release.dataset.release)?.run();return;}
  const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action,key=b.dataset.key;
  if(a==='close-confirm'){$('publish-confirm').close();confirmContext=null;return;}
  if(!permission){render();return;}
  if(a==='check-publish'){if(!publication||!['unknown','checking'].includes(publication.status))return;publication.status='checking';phase=publication.kind==='withdraw'?'withdraw-checking':'publish-checking';queue('result-check',$('operation-result').value,publicationResult,{operation:true});render();return;}
  if(a==='recover-feedback-record'){if(publication?.status!=='relation-failed')return;publication.status='relation-saving';writes.relation++;queue('relation','success',()=>{publication.status='success';phase=publication.kind==='publish'?'published':'withdrawn';say('MOCK：反馈关联已恢复；保留原资料操作及实际版本，未再次发布。');},{operation:true});render();return;}
  if(a==='expire'){expire();return;}if(!writable()){render();return;}
  switch(a){
   case 'announcement':announcement=true;break;
   case 'manual':delete active.extract;extraction='人工录入；旧提取不回填';phase='reviewing';announcement=false;break;
   case 'cancel-extract':delete active.extract;extraction='已取消；本页停止接纳旧返回';phase='reviewing';break;
   case 'extract':extract();return;
   case 'locate':showEvidence(key,+b.dataset.index);return;
   case 'adopt':adopt(key);break;
   case 'pending':invalidate('字段标待核实');fields[key].verified=false;fields[key].status='Pending Verification';break;
   case 'save':save();return;
   case 'check-save':{const old=active.saveUnknown;if(saveState!=='unknown'||!old)return;queue('save-check',$('save-check-result').value,(r)=>{if(r==='unknown'){say('原保存仍不明；保留关联继续核查。');return;}if(r==='success'){savedRev=++serverRev;savedEdit=old.sentEdit;savedDraft=clone(old.payload);saveState=savedEdit===edit?'saved':'unsaved';phase=savedEdit===edit?'draft-saved':'check-invalidated';say(`MOCK：原操作 #${old.id} 对应 r${savedRev} 已保存${savedEdit===edit?'':'；当前新编辑未保存'}。`);}else{saveState='failed';phase='save-failed';say('核查确认原草稿未保存；允许新尝试。');}delete active.saveUnknown;});render();return;}
   case 'check-edit':checkDraft();return;
   case 'publish':if(canPublish()){confirmContext=ctx();const result=issues();$('confirm-detail').textContent=`方案 ${context.scheme} / ${context.draft} r${savedRev}\n${fields.origin.value} → ${fields.destination.value}\n方向 ${fields.direction.value}；${fields.dates.value}；运行日 / 例外：${fields.calendar.value}\n来源：${source.publisher} / ${source.title} / ${source.entry} / s${sourceRev}\n原版 v${baseVersion} → 新草稿：${$('summary').value}\nPassed：当前修订程序检查通过\n${result.warnings.map(x=>'General Warning：'+x).join('\n')}\n动作：整版模拟发布，新查询使用本版资料。`;$('publish-confirm').showModal();}return;
   case 'confirm-publish':if(confirmContext&&same(confirmContext)&&canPublish()&&$('publish-confirm').open){$('publish-confirm').close();confirmContext=null;startPublication('publish');}return;
   case 'withdraw':if(stale||baseVersion!==version||version==='无')return;startPublication('withdraw');return;
   case 'republish':publication=null;Object.values(fields).forEach(f=>{f.verified=false;f.status='Pending Verification';});baseVersion=version;invalidate('历史资料另建草稿，重新核对后保存检查');break;
   case 'reread':if(stale){baseVersion=version;stale=false;Object.values(fields).forEach(f=>{f.verified=false;f.status='Pending Verification';});invalidate('已读取模拟新版差异：公开版本变化；原草稿保留，必须重新核对全部字段');}break;
   case 'continue-review':case 'needs-review':invalidate(a==='needs-review'?'已记录待补充依据':'继续人工核实');break;
   case 'record-review':$('review-record').textContent=$('review-judgment').value.trim()?'MOCK：复核判断已记录；未修改正式资料。':'请填写核验依据与结论。';break;
  }render();
 });
 loadFixture('normal');
 if(q.has('draft')){
  for(const def of fixture.fields){fields[def.key]={...fields[def.key],value:def.value,evidence:clone(def.evidence),sourceRev,verified:true,status:'Human Verified'};baselineFields[def.key]=def.value;}
  savedRev=serverRev=Number(q.get('revision'))||1;savedEdit=edit;saveState='saved';phase='needs-review';savedDraft=clone({source,fields,summary:$('summary').value});
  say('已读取事项关联的已保存 DEMO 草稿、原依据及核验记录；本次程序检查尚未执行。');
 }
 // Legacy URL states are isolated showcase seeds, never a control for clearing live operations.
 const seed=q.get('state');if(seed){if(seed==='feedback-record-failed')context.feedback='F-DEMO';eventLog('URL 状态为历史场景 DEMO 初始种子，不代表本页已执行操作。');
  if(['access-denied','session-expired'].includes(seed)){permission=false;phase=seed;}
  else if(['publishing','publish-checking','publish-unknown','published','feedback-record-failed','publish-failed','withdrawn'].includes(seed)){
   publication={id:++seq,kind:seed==='withdrawn'?'withdraw':'publish',status:({publishing:'pending','publish-checking':'checking','publish-unknown':'unknown',published:'success','feedback-record-failed':'relation-failed','publish-failed':'failed',withdrawn:'success'})[seed],target:'3',actualVersion:'4'};
   phase=seed;if(['published','feedback-record-failed'].includes(seed))version='4';
   say(({publishing:'正在发布 · 历史场景 MOCK','publish-failed':'新草稿未成为正式版本；保留草稿。',withdrawn:'当前版本已撤下 · MOCK','feedback-record-failed':'MOCK 已发布 v4，反馈关联失败，仅恢复反馈记录。'})[seed]||'结果不明，先核查原操作 · 历史场景 MOCK');
  }else if(seed==='check-invalidated'){phase=seed;say('检查失效，需要重新检查。');}
 }
 if(q.get('operation-result'))$('operation-result').value=q.get('operation-result');
 window.JiGoMaintainerDemo={snapshot:()=>clone({fixture:fixture.id,fixtureVersion:config.fixtureVersion,source,sourceRev,history,edit,savedEdit,savedRev,savedDraft,baselineFields,fields,candidates,check,phase,extraction,saveState,version,baseVersion,stale,permission,publication,writes,context,jobs:jobs.map(({id,kind,result,context,done})=>({id,kind,result,context,done})),log,savedOperations})};
 render();
})();

/* U2 isolated result prototype; fixed fixtures, no services. */
(()=>{'use strict';const q=new URLSearchParams(location.search);if(q.get('u2')!=='1')return;
const $=id=>document.getElementById(id),clone=x=>JSON.parse(JSON.stringify(x)),cfg=JSON.parse($('demo-data').textContent).resultDemo,host=$('u2-workspace'),page=document.body.dataset.page;if(!host)return;const timeRules=JSON.parse($('demo-data').textContent).timeRulesDemo,u3=q.get('u3')==='1';let clockIndex=0,clockReceipt=null;
let inherited=null;try{inherited=JSON.parse(q.get('u1ctx')||'null')}catch{}let id=q.get('fixture')||'normal',fixture=cfg.fixtures[id]||cfg.fixtures.normal,c=clone(inherited?.conditions||fixture.input),revision=inherited?.request_revision||1,query=0,result=null,state='Loading',diagnosis='',proposal=null,trial='Idle',explanation='',stale=false,seq=0,active={},jobs=[],log=[],cancelled=false;
let ui=clone({...inherited?.ui,...(inherited?.timetable_context?{timetable_context:inherited.timetable_context}:{})}),source=inherited?.source||'固定领域合成素材',interaction=clone(inherited?.interaction_context||{condition_origins:inherited?.condition_origins||{},departure_intent:inherited?.departure_intent||'scheduled',place_precision:inherited?.place_precision||inherited?.ui?.precision||{}}),notice='';
let timeState=clone(inherited?.time_state||{}),material=inherited?.mock_material||'';
const context=()=>JSON.stringify([revision,query,result?.result_id||null,result?.version_refs||[],id]);
const text=(tag,value,parent=host)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n};
function button(label,action,parent=host){const b=text('button',label,parent);b.className='btn outline small';b.dataset.u2Action=action;return b}
function enqueue(kind,outcome,fn){const job={id:++seq,kind,outcome,context:context(),done:false};active[kind]=job.id;jobs.push(job);job.run=()=>{if(job.done)return;job.done=true;if(cancelled||active[kind]!==job.id||job.context!==context()){log.push('拒绝旧回调 #'+job.id+' '+kind);render();return}delete active[kind];fn(outcome);log.push('接纳 #'+job.id+' '+kind);render()};if(q.get('delivery')!=='manual')setTimeout(job.run,120);render();}
function matches(f){const a=f.input;return ['origin','destination'].every(k=>['name','place_id','longitude','latitude'].every(v=>c[k]?.[v]===a[k]?.[v]))&&c.timezone===a.timezone&&c.departure_at===a.departure_at&&(c.latest_arrival_at||'')===(a.latest_arrival_at||'')&&(c.departure_mode||'fixed')===(a.departure_mode||'fixed')&&(c.identity_category||'')===(a.identity_category||'')&&JSON.stringify(c.preferences||[])===JSON.stringify(a.preferences||[])&&(c.luggage||'')===(a.luggage||'')}
function run(){if(!u3){legacyRun();return;}const oldStale=stale;cancelled=false;stale=false;explanation='';query++;revision++;active={};result=null;proposal=null;diagnosis='';trial='Idle';state='Loading';let execution=null;if(interaction.departure_intent==='now'){execution={event_id:'U3-CLOCK-'+clockIndex,index:clockIndex,departure_at:timeRules.clockEvents[clockIndex]||null,source:'本次模拟服务处理确定，固定合成时钟'};clockIndex++;c.departure_at=null;clockReceipt=null;}const sent=clone(c);if(execution)sent.departure_at=execution.departure_at;const target=execution?'now_'+execution.index:id;const f=clone(execution?(cfg.fixtures[target]||cfg.fixtures.normal):fixture);if(execution&&cfg.fixtures[target]){id=target;fixture=cfg.fixtures[target];}enqueue('query',f.response.overall_state,()=>{if(execution&&!execution.departure_at){state='service_failed';notice='固定模拟服务时钟事件已耗尽；重新开始演示任务。';return;}c=sent;clockReceipt=execution;if(!c.departure_at){state='needs_input';return;}if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(c.departure_at)||!Number.isFinite(Date.parse(c.departure_at))||(c.latest_arrival_at&&Date.parse(c.latest_arrival_at)<Date.parse(c.departure_at))){state='invalid_input';return;}if(!matches(f)){state='untrusted';return;}result=clone(f.response);result.conditions=clone(sent);result.query_id='U3-Q'+revision+'-'+query;result.result_id='U3-R'+revision+'-'+query+'-'+id;result.request_revision=revision;if(result.explanation)result.explanation.result_id=result.result_id;for(const x of result.candidate_outcomes||[])if(x.itinerary)x.itinerary.query_id=result.query_id;state=result.overall_state;if(oldStale){stale=true;notice='重查固定素材仍返回原版本；旧版提示保留。';}});}
function legacyRun(){const oldStale=stale;cancelled=false;stale=false;explanation='';query++;active={};result=null;proposal=null;diagnosis='';trial='Idle';state='Loading';const f=clone(fixture);enqueue('query',f.response.overall_state,()=>{if(!c.departure_at){state='needs_input';return}if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(c.departure_at)||!Number.isFinite(Date.parse(c.departure_at))||(c.latest_arrival_at&&Date.parse(c.latest_arrival_at)<Date.parse(c.departure_at))){state='invalid_input';return}if(!matches(f)){state='untrusted';return}result=f.response;result.conditions=clone(c);result.query_id='U2-Q'+query;result.result_id='U2-R'+query+'-'+id;result.request_revision=revision;for(const x of result.candidate_outcomes||[])if(x.itinerary)x.itinerary.query_id=result.query_id;state=result.overall_state;if(id==='version_changed'||oldStale){stale=true;notice='更新通知未提供新版素材；重查仍为 V-DEMO-A1，旧版提示保留。';}if(id==='explanation_failed')explanation='解释失败；系统指标、步骤和来源保留，不自动重查。';});}
function conditions(){return (c.departure_mode==='earliest'?'最早离开下界':'固定出发')+'：'+(c.departure_at||'需补充')+'\n最晚到达上界：'+(c.latest_arrival_at||'未设置')+'\n'+c.origin?.name+' → '+c.destination?.name+'\n地点精度：'+(ui.precision?.destination==='campus'?'校区指定点，未取得教室定位':'合成测试点，非实际乘车点')+'\n来源：'+source+'\n身份：'+(c.identity_category||'未指定')+' · 行李：'+(c.luggage||'未指定')+'\n偏好集合：'+JSON.stringify(interaction.preference_set||c.preferences||[])+'；显式优先级：'+JSON.stringify(interaction.preference_priority||[])+'；未排序时按耗时展示'+'\n时区：'+c.timezone+' · 出发意图：'+interaction.departure_intent+'\n字段来源：'+JSON.stringify(interaction.condition_origins)+'\n完整精度：'+JSON.stringify(interaction.place_precision)+'\n课程选择：'+JSON.stringify(inherited?.timetable_context||ui.timetable_context||{})+'\n条件修订 '+revision+' / 查询 '+query;}
function postLayout(){
 const stamp=v=>v?v.replace('T',' ').replace(':00+08:00','（上海）'):'未设置';
 const raw=host.querySelector(':scope > pre');if(raw){const card=document.createElement('section');card.className='card u2-condition-card';const route=text('h2',(c.origin?.name||'起点缺失')+' → '+(c.destination?.name||'终点缺失'),card);route.style.marginTop='0';
 for(const [label,value]of [[c.departure_mode==='earliest'?'最早离开下界':interaction.departure_intent==='now'?'现在出发 · 实际时刻':'固定出发',stamp(c.departure_at)],['最晚到达上界',stamp(c.latest_arrival_at)],['地点精度',ui.precision?.destination==='campus'?'校区指定点 · 未取得教室定位':'合成测试点'],['身份与行李',(c.identity_category||'未指定')+' · '+(c.luggage||'未指定')]]){const row=text('p','',card);text('span',label,row);text('strong',value,row);}const meta=text('details','',card);text('summary','完整条件、来源与关联信息',meta);raw.before(card);meta.append(raw);}
 for(const card of host.querySelectorAll('.u2-card')){const title=card.querySelector('h2');title.textContent=title.textContent.replace('applicable','适用').replace('ineligible','条件不符').replace('data_insufficient','资料不足').replace('service_failed','服务失败');for(const p of card.querySelectorAll(':scope > p')){if(p.textContent.includes(' → ')&&p.textContent.startsWith('2026-'))p.textContent=p.textContent.replace(' → ','\n→ ');if(/^\d+ · (walk|wait|ride)/.test(p.textContent)){p.className='u2-step';p.textContent=p.textContent.replace(' · walk · ',' · 步行（walk）\n').replace(' · wait · ',' · 候车（wait）\n').replace(' · ride · ',' · 乘车（ride）\n').replace(' → ','\n→ ').replace(' / 服务日期 ','\n服务日期 ').replace(' / ','\n');}}}
 for(const p of [...host.querySelectorAll(':scope > p')])if(p.textContent.startsWith('来源：')){const index=[...host.querySelectorAll(':scope > p')].filter(n=>n.textContent.startsWith('来源：')).indexOf(p);const source=result?.sources[index];if(source){const box=document.createElement('section');box.className='card u2-source';text('h2','来源与资料版本',box);text('p',source.title+' · '+source.publisher,box);text('p','核验 '+stamp(source.checked_at)+'\n有效期 '+source.valid_from+' — '+source.valid_to,box);text('p',(result.version_refs||[]).map(v=>v.plan_id+' / '+v.version_id).join('、'),box);const d=text('details','',box);text('summary','查看原始来源引用',d);p.before(box);d.append(p);}}
 for(const pre of [...host.querySelectorAll(':scope > pre')]){if(pre.textContent.startsWith('试算条件：')){const d=document.createElement('details');text('summary','完整试算条件',d);pre.before(d);d.append(pre);}else if(pre.textContent.startsWith('{')){try{const d=JSON.parse(pre.textContent);if(!d.reason)continue;const card=document.createElement('section');card.className='card u2-diagnosis-card';text('h2','本次诊断依据',card);for(const r of d.reason){text('p',r.reason.join('；'),card);if(typeof r.diagnosis==='object'){text('p','截止检查关联环节：'+r.diagnosis.blocked_leg_id+'（不表示唯一故障）',card);text('p','最早完整到达 '+stamp(r.diagnosis.earliest_possible_arrival)+'\n超出截止 '+r.diagnosis.shortfall_s+' 秒',card);}else text('p',r.diagnosis,card);}text('p',d.verification,card);text('p','可继续：编辑条件、补齐资料或重新查询。',card);const detail=text('details','',card);text('summary','完整原因、来源与版本证据',detail);pre.before(card);detail.append(pre);}catch{}}}
 for(const p of host.querySelectorAll(':scope > p'))if(p.textContent.startsWith('1 Proposed'))p.textContent='① 拟议修改 → ② 独立试算 → ③ 试算结果 → ④ 用户决定';
}
function savedState(){return clone({id,c,ui,source,interaction,revision,query,result,stale,clockIndex,clockReceipt,timeState,material});}
function editHref(){const form=clone(ui);form.origin=c.origin.name;form.destination=c.destination.name;form.precision=clone(interaction.place_precision||form.precision||{});form.mode=c.departure_mode==='earliest'?(c.latest_arrival_at?'D':'B'):(form.mode==='C'?'C':'A');form.extraArrival=!!c.latest_arrival_at&&form.mode==='A';form.departureKind=c.departure_mode;form.date=interaction.departure_intent==='now'?'':(c.departure_at||'').slice(0,10);form.time=interaction.departure_intent==='now'?'':(c.departure_at||'').slice(11,16);form.arrivalDate=(c.latest_arrival_at||'').slice(0,10);form.arrivalTime=(c.latest_arrival_at||'').slice(11,16);const u=new URL('p01-query.html',location.href);u.searchParams.set('u1ctx',JSON.stringify({ui:form,conditions:c,request_revision:revision,interaction_context:interaction,time_state:timeState,mock_material:material,timetable_context:ui.timetable_context,source}));return u.href;}
function render(){document.querySelectorAll('main > :not(#u2-workspace)').forEach(n=>n.hidden=true);host.hidden=false;host.replaceChildren();text('h1',page==='guide'?'同版出行攻略':'方案与到达判断');text('p','Synthetic Demo Data · U2-v1 · 无真实服务').className='u2-demo';text('pre',conditions());const editLink=text('a','修改出行条件');editLink.className='btn outline small';editLink.id='r4c-edit-conditions';editLink.href=editHref();editLink.remove();if(page==='comparison'){const nav=document.querySelector('.nav .back');if(nav)nav.href=editLink.href;}const controls=text('details','');text('summary','合成场景 / 回调控制',controls);const select=document.createElement('select');select.id='u2-fixture';Object.keys(cfg.fixtures).forEach(k=>select.append(new Option(k,k)));select.value=id;controls.append(select);button('载入所选素材条件（替换当前演示输入）','load',controls);button('重新查询当前条件','query');button('取消当前任务','cancel');text('h2',({Loading:'正在查询',results:'可用方案',no_match:'收录方案无匹配',data_insufficient:'关键资料不足',service_failed:'查询失败',needs_input:'请补充出发条件',invalid_input:'条件校验未通过',untrusted:'尚无可信模拟结果'})[state]||state);
if(u3&&interaction.departure_intent==='now'){const t=text('p',clockReceipt?'现在出发 · 由本次模拟服务处理确定：'+clockReceipt.departure_at+' · 取时事件 '+clockReceipt.event_id:'现在出发 · 等待本次模拟服务确定实际时刻');t.id='u3-time-receipt';t.className='u2-warning';}if(stale)text('p','旧版本提示：保留原结果与来源；重新查询后核对版本。').className='u2-warning';if(notice)text('p',notice);if(cancelled)text('p','任务已取消：停止接纳迟到返回。');if(state==='untrusted')text('p','当前条件不匹配固定素材；未拼接旧行程。可在素材控制中明确载入示例条件。');if(state==='no_match')text('p','查询正常完成，收录范围内没有匹配方案。');if(state==='data_insufficient')text('p','关键事实缺失或冲突，候选无法判定。');if(state==='service_failed')text('p','本次查询服务未完成；条件保留，可重试。');if(state==='needs_input')text('p','保留到达上界，请返回补充固定出发或最早离开条件。');
const list=result?.candidate_outcomes||[];if(result&&!result.coverage_complete)text('p',(result.candidate_outcomes||[]).some(x=>x.itinerary)?'覆盖范围不完整；保留当前有效候选。':'覆盖范围不完整；当前候选状态见下方。');
for(const x of list){const card=text('section','');card.className='card u2-card';text('h2',x.plan_id+' · '+x.state,card);text('p',x.reasons.join('；'),card);if(x.itinerary){const it=x.itinerary;text('p',it.steps[0].start_at+' → '+it.arrive_at,card);text('p',(it.duration_s/60)+'分钟 / '+(it.total_fare_fen===null?'总费用未知；已知小计 '+it.known_fare_subtotal_fen/100+'元':it.total_fare_fen/100+'元')+' / 步行 '+it.walk_distance_m+'米 / 换乘 '+it.transfer_count+'次',card);text('p','版本 '+it.version_id,card);if(page==='comparison'){const a=text('a','查看同次同版攻略',card);a.className='btn';const u=new URL(location.href);u.searchParams.set('fixture',id);u.searchParams.set('selected-plan',x.plan_id);u.searchParams.delete('u1ctx');u.pathname=u.pathname.replace('p03-comparison','p04-guide');u.searchParams.set('u2state',JSON.stringify({id,c,ui,source,interaction,revision,query,result,stale,clockIndex,clockReceipt,timeState,material}));a.href=u.href;a.setAttribute('aria-disabled',String(stale));if(stale)a.onclick=e=>e.preventDefault();}else{for(const step of it.steps)text('p',step.sequence+' · '+step.type+' · '+step.start_at+' → '+step.end_at+' / 服务日期 '+(step.service_date||'步行或候车')+' / '+(step.from||'原证明未提供节点')+' → '+(step.to||'原证明未提供节点'),card);text('p','资格：样例依据当前身份 '+c.identity_category+' 判定适用，不代表现实资格认证；预约缺项：'+(it.reservation_missing_fields||[]).join('、')+'，未代预约；行李输入：'+c.luggage+'，样例未提供具体限制',card);text('p',c.latest_arrival_at?(it.arrive_at<=c.latest_arrival_at?'本固定样例满足截止；预计到达不是保证':'本固定样例未满足截止'):'未设置截止约束',card);}}
}
for(const s of result?.sources||[])text('p','来源：'+s.title+' / '+s.publisher+' / 核验 '+s.checked_at+' / 有效期 '+s.valid_from+'—'+s.valid_to+' / 引用 '+s.reference+' / '+JSON.stringify(result.version_refs));
host.append(editLink);text('h2','原因与调整');button('查看原因','diagnose').disabled=!result||stale;button('模拟诊断失败','diagnose-fail');if(active.diagnosis)text('p','正在读取当前结果的原因依据。');if(diagnosis)text('pre',diagnosis);
button('提出提前出发调整','propose').disabled=!result||stale||cancelled;if(c.departure_mode==='earliest')button('另建硬约束修改提案','hard').disabled=!result||stale||cancelled;if(proposal){text('h2','拟议修改，尚未生效');text('pre',c.departure_at+' → '+proposal.departure_at+'\n'+proposal.note);button('执行独立试算','trial');button('模拟试算失败','trial-fail');text('p','1 Proposed Adjustment → 2 Trial Calculation → 3 Trial Result → 4 User Decision');text('pre','试算条件：'+JSON.stringify({...c,departure_at:proposal.departure_at}));text('p','Trial Result：'+trial);if(proposal.proof){text('p','合成证明：'+proposal.proof.state+' · '+proposal.proof.version_id+' · 预计到达 '+proposal.proof.itinerary.arrive_at+' · 到达余量 '+proposal.proof.arrival_margin_s+' 秒');const proof=text('details','');text('summary','完整试算证明',proof);text('pre',JSON.stringify(proposal.proof,null,2),proof);}button('查看接受确认','accept').disabled=trial!=='Verified';button('拒绝，保留原条件','reject');}
if(trial==='Rejected')text('p','已拒绝：原条件与原结果保持，未发起新查询。');text('h2','说明与恢复');button('解释当前结果','explain').disabled=!result||stale||cancelled;if(active.explanation)text('p','正在解释当前结果；系统方案保持可用。');button('模拟解释失败','explain-fail');if(explanation)text('p',explanation);button('模拟资料版本变化','stale');if(page==='guide'){const selected=result?.candidate_outcomes.find(x=>x.itinerary&&(!q.get('selected-plan')||x.plan_id===q.get('selected-plan')));if(selected){const feedback=text('a','反馈本方案的信息问题');feedback.id='r4c-feedback';feedback.className='btn outline';const u=new URL('p05-feedback.html',location.href);u.hash='r4cctx='+encodeURIComponent(JSON.stringify({u3,plan_id:selected.plan_id,viewed_version_id:selected.version_id,query_id:result.query_id,result_id:result.result_id,request_revision:revision,conditions:c,interaction,source,clockReceipt,result,saved:savedState()}));feedback.href=u.href;}button('打开地图（失败模拟）','map');const a=text('a','返回同次结果');const back=new URL(location.href.replace('p04-guide','p03-comparison'));back.searchParams.set('fixture',id);back.searchParams.set('u2state',JSON.stringify({id,c,ui,source,interaction,revision,query,result,stale,clockIndex,clockReceipt,timeState,material}));a.href=back.href;const nav=document.querySelector('.nav .back');if(nav)nav.href=back.href;}
for(const j of jobs.filter(j=>!j.done)){const b=button('释放 #'+j.id+' '+j.kind+' / '+j.outcome,'release');b.dataset.job=j.id;}text('pre',log.slice(-8).join('\n'));const edit=text('label','修改本次出发完整时刻（编辑使旧结果失效）');const input=document.createElement('input');input.id='u2-departure';input.value=c.departure_at||'';edit.append(input);button('应用手动编辑','edit');
// Keep failure injection and callback mechanics behind the existing demo disclosure.
for(const action of ['diagnose-fail','trial-fail','explain-fail','stale','release','edit'])host.querySelectorAll('[data-u2-action="'+action+'"]').forEach(n=>controls.append(n));controls.append(edit);controls.append(host.querySelector('[data-u2-action=edit]'));const queueLog=host.querySelectorAll(':scope > pre');if(queueLog.length>1)controls.append(queueLog[queueLog.length-1]);postLayout();
}
function propose(hard){const bound=cfg.fixtures.deadline_blocked.response.candidate_outcomes[0].diagnosis.trial_adjustment;if(!result||stale||cancelled)return;const expected=cfg.fixtures.deadline_blocked.input;if(c.departure_at!==expected.departure_at||c.latest_arrival_at!==expected.latest_arrival_at||!['deadline_blocked','trial_failed','hard_bound','old_trial','past_adjustment'].includes(id)){diagnosis='尚无可靠依据：当前条件没有固定试算素材';render();return}if(Date.parse(bound.suggested_departure_at)<Date.parse(id==='past_adjustment'?'2026-11-02T18:00:00+08:00':cfg.reference_now)){diagnosis='已过滤：建议早于合成时钟参照，不进入可采纳建议。';render();return}if(c.departure_mode==='earliest'&&!hard){diagnosis='已过滤：17:48 早于最早离开下界17:50，不进入可采纳建议。';render();return}delete active.trial;proposal={departure_at:bound.suggested_departure_at,hard,base:context(),note:hard?'主动更改硬约束：17:50下界改为17:48；此提案不属于原约束下的可采纳建议，确认前未应用。':'固定出发时刻改为17:48，原条件保持。'};trial='Proposed Adjustment';render();}
const dialog=document.createElement('dialog');dialog.id='u2-confirm';text('h2','确认改变当前条件并重新查询？',dialog);text('p','将所列原出发时刻／最早下界改为17:48；旧结果失效，重新校验并查询。',dialog);button('确认接受并重查','confirm',dialog);button('取消确认','close',dialog);document.body.append(dialog);
document.addEventListener('click',e=>{const b=e.target.closest('[data-u2-action]');if(!b)return;const a=b.dataset.u2Action;if(a==='load'){id=$('u2-fixture').value;fixture=cfg.fixtures[id];c=clone(fixture.input);ui={precision:{origin:'synthetic',destination:'synthetic'}};source=fixture.source;interaction={condition_origins:{origin:'user',destination:'user',departure_at:'user'},departure_intent:'scheduled',place_precision:ui.precision};revision++;stale=false;notice='已明确载入所选合成素材条件。';run();return}if(a==='release'){jobs.find(j=>j.id===+b.dataset.job)?.run();return}if(a==='query'){run();return}if(a==='cancel'){cancelled=true;active={};proposal=null;trial='Cancelled';render();return}if(a==='edit'){interaction.departure_intent='scheduled';interaction.condition_origins.departure_at='user';clockReceipt=null;c.departure_at=$('u2-departure').value;revision++;active={};proposal=null;result=null;diagnosis='';explanation='';trial='Invalidated';state='Stale Result';render();return}if(a==='stale'){stale=true;active={};proposal=null;render();return}if(a==='map'){explanation='地图入口失败；文字步骤、乘车点、日期和来源保持可读。';render();return}if(a==='close'){dialog.close();return}
if(a==='propose'||a==='hard'){propose(a==='hard');return}if(a==='reject'){delete active.trial;proposal=null;trial='Rejected';render();return}if(a==='accept'){if(proposal&&trial==='Verified'&&proposal.base===context()&&!stale){dialog.querySelector('p').textContent='原条件：'+c.departure_at+' → 建议条件：'+proposal.departure_at+'；'+proposal.note+' 到达上界保持 '+c.latest_arrival_at+'。确认后建立新修订，重新校验和查询。';dialog.showModal();}return}if(a==='confirm'){if(!dialog.open||!proposal||trial!=='Verified'||proposal.base!==context()||stale)return;dialog.close();c.departure_at=proposal.departure_at;interaction.departure_intent='scheduled';clockReceipt=null;revision++;interaction.condition_origins.departure_at='user';notice='已明确接受，新修订已重新校验并发起查询。';const proof=cfg.fixtures.deadline_blocked.response.candidate_outcomes[0].diagnosis.trial_adjustment.verification;fixture={id:'accepted',input:clone(c),response:{...clone(cfg.fixtures.normal.response),candidate_outcomes:[{...clone(cfg.fixtures.normal.response.candidate_outcomes[0]),itinerary:clone(proof.itinerary)}]}};run();return}
if(!result||stale||cancelled)return;
if(a.startsWith('diagnose'))enqueue('diagnosis',a==='diagnose-fail'||id==='diagnosis_failed'?'failed':'success',r=>{diagnosis=r==='failed'?'诊断读取失败；已有可用方案保留。':JSON.stringify({state:result.overall_state,verification:result.candidate_outcomes.some(x=>x.diagnosis?.trial_status==='verified')?'固定合成领域证明已提供；非真实运营核验':'仅候选状态与已有来源；无更细核验依据',next:'编辑条件、补齐资料或重试；调整仅来自固定证明',reason:result.candidate_outcomes.map(x=>({state:x.state,reason:x.reasons,diagnosis:x.diagnosis?{blocked_leg_id:x.diagnosis.blocked_leg_id,reason_code:x.diagnosis.reason_code,earliest_possible_arrival:x.diagnosis.earliest_possible_arrival,shortfall_s:x.diagnosis.shortfall_s}:'尚无可靠依据：未取得更细诊断'})),sources:result.sources,versions:result.version_refs},null,2)});
if(a.startsWith('explain'))enqueue('explanation',a==='explain-fail'||id==='explanation_failed'?'failed':'success',r=>explanation=r==='failed'?'解释失败；系统指标、文字步骤和来源仍可用，不自动重查。':'本次说明仅引用所列固定合成结果及缺项；未知费用不比较为零。');
if(a==='trial'||a==='trial-fail'){if(!proposal||proposal.base!==context())return;trial='Trial Calculation';enqueue('trial',a==='trial-fail'||id==='trial_failed'?'failed':'success',r=>{trial=r==='failed'?'Failed':'Verified';if(r==='success')proposal.proof=clone(cfg.fixtures.deadline_blocked.response.candidate_outcomes[0].diagnosis.trial_adjustment.verification);});}
});
let restoreRejected=false;try{const saved=JSON.parse(q.get('u2state')||'null');if(saved&&saved.c&&saved.result&&saved.id===id&&saved.result.request_revision===saved.revision&&JSON.stringify(saved.result.conditions)===JSON.stringify(saved.c)){c=saved.c;ui=saved.ui;source=saved.source;interaction=saved.interaction||interaction;revision=saved.revision;query=saved.query;result=saved.result;stale=saved.stale;clockIndex=saved.clockIndex||0;clockReceipt=saved.clockReceipt||null;timeState=saved.timeState||{};material=saved.material||'';state=result.overall_state;if(result.candidate_outcomes.some(x=>x.itinerary&&(x.itinerary.query_id!==result.query_id||x.itinerary.version_id!==x.version_id||!result.version_refs.some(v=>v.plan_id===x.plan_id&&v.version_id===x.version_id)))){result=null;restoreRejected=true;}}else if(saved)restoreRejected=true;}catch{restoreRejected=true}
window.JiGoResultDemo={snapshot:()=>clone({id,c,ui,source,interaction,clockIndex,clockReceipt,explanation,notice,revision,query,result,state,diagnosis,proposal,trial,stale,cancelled,jobs:jobs.map(({id,kind,outcome,done})=>({id,kind,outcome,done})),log})};if(restoreRejected){state='untrusted';render();}else if(result)render();else if(page==='guide'){state='untrusted';notice='请先从P03选择同次同版方案；此处未自动查询。';render();}else run();
})();

/* R4C: existing editor keyboard focus, separate from business state. */
(()=>{const box=document.getElementById('dialog-backdrop');if(!box)return;let trigger=null;const items=()=>[...box.querySelectorAll('button,input,select,textarea,a[href]')].filter(n=>!n.disabled&&n.getClientRects().length);new MutationObserver(()=>{if(!box.hidden){trigger=document.activeElement;items()[0]?.focus();}else if(trigger?.isConnected)trigger.focus();}).observe(box,{attributes:true,attributeFilter:['hidden']});document.addEventListener('keydown',e=>{if(box.hidden)return;if(e.key==='Escape'){e.preventDefault();box.hidden=true;}if(e.key==='Tab'){const ns=items(),i=ns.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();ns.at(-1)?.focus();}else if(!e.shiftKey&&(i===ns.length-1||i<0)){e.preventDefault();ns[0]?.focus();}}});})();
