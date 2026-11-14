/* Assignment 2: synthetic interaction prototype. No external services or traffic facts are fetched. */
(() => {
 'use strict';
 const page=document.body.dataset.page,params=new URLSearchParams(location.search);
 if(page==='review'&&document.body.hasAttribute('data-r4'))return;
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
  const u=new URL(file,location.href),base={...c,raw,scheme,cv,qv,dv,safe:[...safe].join(','),queryFault:queryFault?'1':'0',stale:stale?'1':'0',role:params.get('role')||'',feeUnknown:params.get('feeUnknown')||'',contextNow:programContext.currentDateTime};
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
 function draftKey(){return JSON.stringify({scheme,cv,qv,dv,...c});}
 function saveFeedback(){try{sessionStorage.setItem('jigo-current-feedback-draft',JSON.stringify({context:draftKey(),type:document.querySelector('[data-type].selected')?.dataset.type||'其他',description:document.querySelector('.feedback-box').value}));}catch{}}
 function feedbackResult(next){
  feedbackState=next;document.body.dataset.state=next;$('feedback-normal').hidden=next!=='normal';$('feedback-result').hidden=next==='normal';if(next==='normal')return;
  const unknown=['unknown','still-unknown'].includes(next),failed=next==='failed',waiting=['submitting','checking'].includes(next);
  $('result-orbit').classList.toggle('warning',unknown||failed);$('result-orbit').querySelector('use').setAttribute('href','assets/icons.svg#'+(unknown||failed?'warning':waiting?'clock':'check'));
  $('feedback-success-actions').hidden=next!=='submitted';$('feedback-unknown-actions').hidden=!unknown;$('feedback-failed-actions').hidden=!failed;$('feedback-wait-actions').hidden=!waiting;
  const messages={submitted:['反馈已收到','本次反馈已保存，交由维护者核实。\n交通资料不会因此自动更新。'],unknown:['暂时无法确认\n是否提交成功','尚不能确定是否已保存。\n请先核查提交状态，避免重复提交。'],checking:['正在核查提交状态','等待本次核查结果，不重复提交。'],'still-unknown':['提交状态仍未确认','保留本次输入，可继续核查。\n尚不开放再次提交。'],failed:['反馈未能保存','本次反馈明确未保存。\n已保留问题类型与描述，可修改后重试。'],submitting:['正在提交反馈','等待本次提交结果，避免重复操作。']};
  const m=messages[next]||messages.unknown;$('feedback-result-title').textContent=m[0];$('feedback-result-copy').textContent=m[1];$('feedback-result-title').style.whiteSpace='pre-line';$('feedback-result-copy').style.whiteSpace='pre-line';
 }
 function initFeedback(){
  try{const old=JSON.parse(sessionStorage.getItem('jigo-current-feedback-draft'));if(old?.context===draftKey()){document.querySelector('.feedback-box').value=old.description;all('[data-type]').forEach(n=>n.classList.toggle('selected',n.dataset.type===old.type));}}catch{}
  document.querySelector('.feedback-box').addEventListener('input',saveFeedback);
  $('feedback-form').addEventListener('submit',e=>{e.preventDefault();if(feedbackState!=='normal')return;const description=document.querySelector('.feedback-box');if(!description.value.trim()){description.setAttribute('aria-invalid','true');toast('请填写问题描述，不能只输入空格。');description.focus();return;}description.removeAttribute('aria-invalid');saveFeedback();feedbackResult('submitting');setTimeout(()=>feedbackResult(['unknown','failed'].includes(params.get('demo-result'))?params.get('demo-result'):'submitted'),100);});
  feedbackResult(state==='normal'?'normal':state);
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
   case 'check-feedback':if(['unknown','still-unknown'].includes(feedbackState)){feedbackResult('checking');setTimeout(()=>feedbackResult(({saved:'submitted',missing:'failed'})[params.get('check-result')]||'still-unknown'),100);}break;
   case 'retry-feedback':if(feedbackState==='failed')feedbackResult('normal');break;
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
