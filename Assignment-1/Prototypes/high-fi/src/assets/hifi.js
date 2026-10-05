/* Step 7 static prototype. Every service result below is a synthetic demonstration. */
(() => {
 'use strict';
 const page=document.body.dataset.page, params=new URLSearchParams(location.search);
 const $=id=>document.getElementById(id);
 const demo=JSON.parse($('demo-data').textContent);
 const keys=['origin','destination','date','time','qualification','luggage','walking'];
 const defaults={origin:'嘉定校区',destination:'虹桥枢纽',date:'',time:'',qualification:'',luggage:'携带行李',walking:'少步行'};
 const conditions=Object.fromEntries(keys.map(k=>[k,params.has(k)?params.get(k):defaults[k]]));
 const labels={origin:'起点',destination:'目的地',date:'日期',time:'时间条件',qualification:'资格信息',luggage:'行李条件',walking:'步行需求／偏好',raw:'出行需求'};
 const scheme=params.get('scheme')==='B'?'B':'A';
 let raw=params.get('raw')||'我想从嘉定去虹桥，带行李，希望少走路。';
 let aiState=params.get('state')||'clarify', confirmed=false, editorKeys=[],confirmationMode=false;
 let feedbackState=params.get('state')||'normal',maintenanceState=params.get('state')||'editing';
 let homeState=params.get('state')||'normal',checked=false,publishLocked=false,toastTimer;
 const linkTargets=Array.from(document.querySelectorAll('a[href$=".html"],a[href*=".html?"]')).map(a=>({a,target:new URL(a.getAttribute('href'),location.href)}));
 if(page==='ai'&&aiState==='ready'){
  // Only this explicit ready-state demo supplies synthetic input, never real dates or rules.
  for(const [k,v] of Object.entries({date:'示例日期',time:'示例时间条件',qualification:'示例资格条件'}))if(!params.has(k))conditions[k]=v;
 }
 function demoNeedsClarification(){return !conditions.date.trim()||!conditions.time.trim();}
 function url(file,extra={}){const u=new URL(file,location.href);Object.entries({...conditions,raw,scheme,...extra}).forEach(([k,v])=>u.searchParams.set(k,v));return u.href;}
 function syncLinks(){for(const {a,target}of linkTargets){a.href=url(target.pathname.split('/').pop(),Object.fromEntries(target.searchParams));if(target.hash)a.hash=target.hash;}}
 function sync(){
  document.querySelectorAll('[data-value]').forEach(n=>{
   const k=n.dataset.value;
   n.textContent=conditions[k]||({origin:'填写起点',destination:'填写目的地',date:page==='home'?'选择日期':'待补充',time:page==='home'?'填写时间条件':'待确认',qualification:'待补充'}[k]||'补充条件');
   if(page==='ai'&&['date','time','qualification'].includes(k))n.classList.toggle('empty-chip',!conditions[k]);
  });
  document.querySelectorAll('[data-raw]').forEach(n=>n.textContent=raw);
  document.querySelectorAll('[data-scheme]').forEach(n=>n.textContent='方案 '+scheme);
  document.querySelectorAll('[data-summary-chip]').forEach(n=>{
   const k=n.dataset.summaryChip;n.hidden=['luggage','walking'].includes(k)&&!conditions[k];
   n.querySelector('span').textContent=conditions[k]||(k==='date'?'演示日期':k==='time'?'时间条件':labels[k]);
  });
  document.querySelectorAll('[data-action="luggage"],[data-action="walking"]').forEach(n=>n.classList.toggle('selected',Boolean(conditions[n.dataset.action])));
  const d=demo.schemes[scheme];
  document.querySelectorAll('[data-metric]').forEach(n=>n.textContent=d[n.dataset.metric]);
  document.querySelectorAll('[data-demo-field]').forEach(n=>{const k=n.dataset.demoField;if(k)n.value=k==='minutes'?d.minutes+' min · Demo':k==='cost'?'¥'+d.cost+' · Demo':k==='walking'?d.walking.toFixed(1)+' km · Demo':d.transfers+' 次 · Demo';});
  if(page==='ai'){
   const regular=!['unavailable','timeout','parse-failed','parsing'].includes(aiState),ready=regular&&!demoNeedsClarification();
   $('ai-regular').hidden=!regular;$('ai-error').hidden=regular;
   document.querySelectorAll('[data-action="fallback"]').forEach(n=>n.hidden=Boolean(n.closest('#ai-error'))?regular:!regular);
   $('clarification-card').hidden=!regular||ready;
   const button=document.querySelector('[data-action="confirm-ai"]');button.disabled=!ready;button.classList.toggle('outline',!ready);button.setAttribute('aria-disabled',String(!ready));
   if(regular)aiState=ready?'ready':'clarify';
  }
  syncLinks();
 }
 function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;$('toast').style.pointerEvents='none';toastTimer=setTimeout(()=>$('toast').hidden=true,4000);}
 function commonQuery(source){if(source==='ai'&&(!confirmed||demoNeedsClarification()))return;location.href=url('p03-comparison.html',{source,state:'results'});}
 function closeEditor(){$('dialog-backdrop').hidden=true;}
 function openEditor(fields,confirm=false){
  editorKeys=fields;confirmationMode=confirm;
  $('dialog-title').textContent=confirm?'确认出行条件':fields.length===1?'补充'+labels[fields[0]]:'修改出行条件';
  $('dialog-copy').textContent=confirm?'请检查当前条件，确认后再查询已收录方案。':'请填写本次出行需求，再检查当前条件。';
  $('editor-fields').replaceChildren();
  for(const k of fields){const label=document.createElement('label');label.textContent=labels[k];const input=document.createElement('input');input.name=k;input.value=k==='raw'?raw:conditions[k];input.placeholder=k==='date'?'填写日期条件':k==='time'?'填写时间条件':'补充'+labels[k];label.append(input);$('editor-fields').append(label);}
  $('confirmation-control').hidden=!confirm;$('confirmation-check').checked=false;$('editor-submit').textContent=confirm?'确认并查询':'保存条件';$('dialog-backdrop').hidden=false;$('editor-fields').querySelector('input')?.focus();
 }
 $('editor-form').addEventListener('submit',event=>{
  event.preventDefault();if(confirmationMode&&!$('confirmation-check').checked){toast('请先检查并确认当前条件。');return;}
  for(const k of editorKeys){const value=$('editor-fields').querySelector(`[name="${k}"]`).value;if(k==='raw'){raw=value;aiState='clarify';conditions.date='';conditions.time='';}else conditions[k]=value;}
  confirmed=false;sync();
  if(confirmationMode&&demoNeedsClarification()){closeEditor();toast('当前示例仍有待补充条件，请先完成补问。');return;}
  if(page==='home'){$('home-status').hidden=true;homeState='normal';}
  closeEditor();if(confirmationMode){confirmed=true;commonQuery('ai');}
 });
 function initAI(){
  const errors={unavailable:['AI 助手暂时不可用','你仍可以手动填写出行条件。'],timeout:['整理条件暂时没有完成','你可以重新表达，或改用普通查询。'], 'parse-failed':['暂时未能理解你的需求','试着重新表达，或改用普通查询。'],parsing:['正在整理你的出行条件','解析完成后，请检查并确认条件。']};
  if(errors[aiState]){$('ai-regular').hidden=true;$('ai-error').hidden=false;$('ai-error-title').textContent=errors[aiState][0];$('ai-error-copy').textContent=errors[aiState][1];document.querySelector('#ai-error [data-action="retry-ai"]').hidden=aiState==='parsing';}
 }
 function initQuery(){
  const state=params.get('state')||'results';
  if(state==='mixed'||state==='uncertain'){$('uncertain-card').hidden=false;document.querySelector('.page').classList.add('compact');}
  if(state==='uncertain'){$('scheme-list').hidden=true;document.querySelector('.heading-row h1').textContent='部分资料正在核实';document.querySelector('.explain-link').hidden=true;}
  if(['none','failed','running'].includes(state)){
   $('result-area').hidden=true;$('query-state').hidden=false;
   const messages={failed:['暂时无法完成查询','当前查询未正常完成。切换输入方式后，仍需等待查询恢复。'],none:['当前条件下暂无适用方案','已收录数据中没有符合当前条件的适用方案。你可以自行调整条件。'],running:['正在查询已收录方案','请等待本次查询结果。']};
   $('query-state-title').textContent=messages[state][0];$('query-state-copy').textContent=messages[state][1];
   const b=document.querySelector('#query-state [data-action="retry-query"]');b.textContent=state==='none'?'调整查询条件':state==='running'?'正在查询…':'重试查询';b.disabled=state==='running';
  }
 }
 function feedbackResult(state){
  feedbackState=state;document.body.dataset.state=state;
  $('feedback-normal').hidden=state!=='normal';$('feedback-result').hidden=state==='normal';if(state==='normal')return;
  const unknown=['unknown','still-unknown'].includes(state),failed=state==='failed',waiting=['submitting','checking'].includes(state);
  $('result-orbit').classList.toggle('warning',unknown||failed);
  $('result-orbit').querySelector('use').setAttribute('href','assets/icons.svg#'+(unknown||failed?'warning':waiting?'clock':'check'));
  $('feedback-success-actions').hidden=state!=='submitted';$('feedback-unknown-actions').hidden=!unknown;$('feedback-failed-actions').hidden=!failed;$('feedback-wait-actions').hidden=!waiting;
  const messages={submitted:['已收到反馈','我们会交由维护者核实。\n感谢你帮助完善出行资料。'],unknown:['暂时无法确认\n是否提交成功','可能已经保存，请先核查状态，\n避免重复提交。'],checking:['正在核查提交状态','请等待核查结果，\n不要重复提交。'],'still-unknown':['提交状态仍未确认','请稍后继续核查，\n当前不需要再次提交。'],failed:['反馈未能保存','已确认未保存，你可以修改内容后重试。'],submitting:['正在提交反馈','请等待当前提交结果，\n避免重复操作。']};
  const m=messages[state]||messages.unknown;$('feedback-result-title').textContent=m[0];$('feedback-result-title').style.whiteSpace='pre-line';$('feedback-result-copy').textContent=m[1];$('feedback-result-copy').style.whiteSpace='pre-line';
 }
 // The delay and explicit URL result are local demonstration controls, not measured service latency.
 $('feedback-form')?.addEventListener('submit',event=>{event.preventDefault();if(feedbackState!=='normal'&&feedbackState!=='failed')return;feedbackResult('submitting');setTimeout(()=>feedbackResult(['unknown','failed'].includes(params.get('demo-result'))?params.get('demo-result'):'submitted'),180);});
 function maintenanceMessage(message){$('maintenance-message').textContent=message;}
 function setMaintenanceState(state){
  maintenanceState=state;document.body.dataset.state=state;
  const messages={editing:'AI 不补未知事实。资料经人工核实和检查后，才按审定规则发布。',review:'资料仍待核实，继续寻找原始依据。是否暂停已有展示需依据审定政策。',waiting:'等待进一步依据，当前不修改正式交通资料。','check-failed':'检查未通过，请返回编辑或重新核实。','no-change':'反馈缺少支持修改的证据时，记录复核判断，不修改正式资料。','publish-checking':'正在核查保存与发布结果，请勿重复发布。','publish-unknown':'暂时无法确认保存与发布结果，请先核查当前状态。','publish-failed':'已确认保存／发布未成功；恢复与重试方式需先确认。',published:'已确认发布结果 · 原型演示；正式方案数据仍未实际修改。'};
  const lock=['publish-checking','publish-unknown','publish-failed','published'].includes(state);publishLocked=lock;
  document.querySelector('[data-action="publish"]').disabled=lock;
  document.querySelector('[data-action="check-publish"]').hidden=!['publish-checking','publish-unknown','publish-failed'].includes(state);
  $('maintenance-badge').textContent=state==='published'?'已发布 · 演示':lock?'结果核查':state==='editing'?'核实／编辑中':'待核实';
  maintenanceMessage(messages[state]||messages.editing);
 }
 if(page==='review'){
  const mode=params.get('mode')||'review';$('maintenance-context').textContent=({new:'新资料录入 · 演示',feedback:'用户反馈复核 · 演示',changed:'变化／到期线索 · 演示',existing:'方案 '+scheme+' · 已有资料更新 · 演示'})[mode]||'方案 '+scheme+' · 适用条件复核';
  $('maintenance-form').addEventListener('input',()=>{checked=false;});document.querySelectorAll('[data-verification]').forEach(n=>n.addEventListener('change',()=>{checked=false;}));
  setMaintenanceState(maintenanceState);
 }
 if(page==='ai')initAI();if(page==='comparison')initQuery();if(page==='feedback')feedbackResult(feedbackState);
 if(page==='home'&&['missing','ambiguous','out-of-scope'].includes(homeState)){
  $('home-status').hidden=false;$('home-status').textContent=({missing:'请检查并补充本次查询条件。',ambiguous:'日期或地点表达还需确认，请修改相关条件。','out-of-scope':'请核对查询地点与当前已收录场景。'})[homeState];
 }
 sync();
 document.addEventListener('click',event=>{
  const edit=event.target.closest('[data-edit]');if(edit){confirmed=false;openEditor([edit.dataset.edit]);return;}
  const type=event.target.closest('[data-type]');if(type){document.querySelectorAll('[data-type]').forEach(n=>n.classList.toggle('selected',n===type));return;}
  const action=event.target.closest('[data-action]')?.dataset.action;if(!action)return;
  switch(action){
   case 'close-dialog':closeEditor();break;
   case 'swap':[conditions.origin,conditions.destination]=[conditions.destination,conditions.origin];confirmed=false;sync();break;
   case 'luggage':case 'walking':conditions[action]=conditions[action]?'':action==='luggage'?'携带行李':'少步行';confirmed=false;sync();break;
   case 'query':if(['missing','ambiguous','out-of-scope'].includes(homeState))openEditor(keys);else commonQuery('form');break;
   case 'answer':confirmed=false;openEditor(['date','time']);break;
   case 'edit-ai':confirmed=false;openEditor(keys);break;
   case 'confirm-ai':if(aiState==='ready'&&!demoNeedsClarification())openEditor(keys,true);break;
   case 'fallback':location.href=url('p01-query.html',{...confirmed?conditions:Object.fromEntries(keys.map(k=>[k,''])),raw,state:'fallback'});break;
   case 'retry-ai':openEditor(['raw']);break;
   case 'retry-query':if(params.get('state')==='none')location.href=url('p01-query.html');else location.href=url('p03-comparison.html',{state:'running'});break;
   case 'explain':toast(params.get('explain')==='unavailable'?'暂时无法解释方案差异，已查询方案仍可查看。':'方案 A 的演示步行量较少；方案 B 的演示费用较低。仅解释已展示数据。');break;
   case 'map':toast(({ 'target-unclear':'地图目标尚不明确，请查看已有乘车点说明。攻略仍保留。','map-failed':'暂时未能打开地图。攻略仍保留，可稍后重试。','map-unknown':'暂时无法确认地图交接结果。攻略仍保留。',handoff:'正在尝试地图交接。攻略与已有文字仍保留。'})[params.get('state')]||'地图交接演示。攻略仍保留，未打开真实地图。');break;
   case 'check-feedback':if(['unknown','still-unknown'].includes(feedbackState)){feedbackResult('checking');setTimeout(()=>feedbackResult(({saved:'submitted',missing:'failed'})[params.get('check-result')]||'still-unknown'),180);}break;
   case 'retry-feedback':if(feedbackState==='failed')feedbackResult('normal');break;
   case 'continue-review':setMaintenanceState('waiting');break;
   case 'needs-review':setMaintenanceState('review');break;
   case 'record-review':maintenanceMessage($('review-judgment').value.trim()?'当前页面已保留复核判断示意，未修改正式交通资料。':'请记录核实依据与判断；当前未修改正式资料。');break;
   case 'check-edit':if(publishLocked){maintenanceMessage('请先核查当前操作结果；恢复与重试方式需先确认。');break;}checked=Array.from(document.querySelectorAll('[data-verification]')).every(n=>n.checked);setMaintenanceState(checked?'editing':'check-failed');if(checked)maintenanceMessage('人工检查通过 · 原型演示；正式发布标准仍须审定。');break;
   case 'publish':if(!publishLocked){if(checked)setMaintenanceState('publish-checking');else maintenanceMessage('请先完成人工核实并检查资料。');}break;
   case 'check-publish':setMaintenanceState(({success:'published',failed:'publish-failed'})[params.get('operation-result')]||'publish-unknown');break;
  }
 });
 if(page==='home'&&homeState==='fallback')toast('已转为普通查询。请检查并补充可保留的条件。');
})();
