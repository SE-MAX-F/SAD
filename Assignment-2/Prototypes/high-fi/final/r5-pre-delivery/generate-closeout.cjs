'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const repo=path.resolve(__dirname,'../../../../..'),proto=path.join(repo,'Assignment-2/Prototypes/high-fi'),out=__dirname,manual=path.join(proto,'final/r4c-b');
const facts=JSON.parse(fs.readFileSync(path.join(out,'audit-facts.json'))),read=p=>JSON.parse(fs.readFileSync(path.join(proto,'final',p))),write=(dir,n,s)=>fs.writeFileSync(path.join(dir,n),s.trim()+'\n'),link=(dir,p,label=path.basename(p))=>'['+label+']('+encodeURI(path.relative(dir,path.resolve(repo,p)).replaceAll('\\','/'))+')',L=(p,label)=>link(out,p,label),M=(p,label)=>link(manual,p,label),base='Assignment-2/Prototypes/high-fi/final/';
const plan=fs.readFileSync(path.join(proto,'final/r4c-a/r4c-b-real-task-plan.md'),'utf8');const tasks=plan.split(/\r?\n/).filter(l=>/^\| (TC|SCH|DG|ADJ|AG|EX)-\d{2} \|/.test(l)).map(l=>l.split('|').slice(1,-1).map(x=>x.trim())).filter(x=>x.length===7).map(x=>({id:x[0],goal:x[1],observations:x[2],criterion:x[3],question:x[4],result:'USER_REPORTED_PASS',evidence:'NOT RECORDED',participant:'NOT RECORDED',testTime:'NOT RECORDED',duration:'NOT RECORDED',interactionLog:'NOT RECORDED',verbatimAnswer:'NOT RECORDED',sourceGroup:'UR-ALL-01',evidenceType:'USER REPORT / EVIDENCE NOT RECORDED'}));if(tasks.length!==24)throw Error('Expected 24 original task cards');
const intro='本报告依据本轮用户提供的整体完成情况：用户已实际打开原型并完成相关操作，反馈测试全部通过。此为用户整体自述，不是Codex独立验证的真人操作记录。24项共用同一来源UR-ALL-01，不代表24份独立执行证据。人工截图、参与者、测试时间、耗时、逐字回答和现场操作日志均为NOT RECORDED；EVIDENCE NOT RECORDED。不得升级为EXECUTED_PASS。';
write(manual,'task-results.md','# R4C-B 任务结果\n\n'+intro+'\n\n按原24项计划填写；原计划及其PLANNED记录保持历史状态。\n\n| Task | Result | Evidence | Participant | Test Time | Duration | Interaction Log | Verbatim Answer | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n'+tasks.map(x=>'| '+[x.id,x.result,x.evidence,x.participant,x.testTime,x.duration,x.interactionLog,x.verbatimAnswer,x.sourceGroup+' 整体自述'].join(' | ')+' |').join('\n'));
fs.writeFileSync(path.join(manual,'task-results.json'),JSON.stringify({recordType:'USER-REPORTED MANUAL VALIDATION SUMMARY',sourceGroup:'UR-ALL-01',source:'本轮用户提供的整体测试反馈',evidenceStatus:'EVIDENCE NOT RECORDED',manualTestTime:'NOT RECORDED',independentHumanRecords:0,scopeNotice:intro,tasks},null,2)+'\n');
write(manual,'real-task-report.md',`# R4C-B 人工测试情况报告

结论：**USER_REPORTED_PASS / EVIDENCE NOT RECORDED**。

${intro}

整理步骤：读取原24项任务卡 → 保留原编号、目标和判定 → 按整体自述填写USER_REPORTED_PASS → 将原始记录缺项逐列写明 → 将既有自动化证据单独索引。本轮未执行新的真人操作或浏览器回归。

原计划：${M(base+'r4c-a/r4c-b-real-task-plan.md','24项任务卡及原空白记录表')}。本轮结果：${M(base+'r4c-b/task-results.md','逐项自述结果')}；机器清单：${M(base+'r4c-b/task-results.json','24项结果JSON')}。

| 维度 | 记录 |
| --- | --- |
| 用户反馈来源 | UR-ALL-01，本轮任务说明提供的一次整体自述 |
| 涉及任务 | TC/SCH/DG/ADJ/AG/EX各4项，共24项 |
| Result | 24项均按整体自述登记USER_REPORTED_PASS |
| 独立逐项真人原始记录 | 0份可用于核对本次人工操作的保存记录 |
| 人工截图／录像、参与者、时间、耗时、日志、逐字回答 | NOT RECORDED |
| 独立证据充分的真人验收 | NOT INDEPENDENTLY EVIDENCED |
| 微信开发者工具／真机 | NOT VERIFIED；不从Web原型反馈推定通过 |

不计算真人通过率、平均耗时或理解正确率。用户完成反馈与自动化正确性分别陈述；历史R4C-A的PLANNED状态只代表其当时未开展真人任务，不修改历史报告。

${M(base+'r4c-b/evidence-index.md','证据索引')} · ${M(base+'r4c-b/coverage-summary.md','覆盖摘要')} · ${M(base+'r5-pre-delivery/delivery-audit.md','R5交付判断')}`);
const refs={TC:['default-u1/interaction-checks.json','u3/interaction-checks.json'],SCH:['default-u1/interaction-checks.json','journey-checks.json'],DG:['default-u2/interaction-checks.json'],ADJ:['default-u2/interaction-checks.json','journey-checks.json'],AG:['default-u1/interaction-checks.json','default-u2/interaction-checks.json','u3/interaction-checks.json'],EX:['maintainer/interaction-checks.json','journey-checks.json']};
write(manual,'evidence-index.md',`# R4C-B 证据索引

${intro}

| 证据ID／类别 | 内容 | 证据等级与使用边界 |
| --- | --- | --- |
| UR-ALL-01 | 本轮用户确认相关操作全部通过 | USER REPORT；整体自述，EVIDENCE NOT RECORDED |
| HUMAN-RAW | 本次逐项人工截图、录像、参与者、时间、耗时、日志、回答 | NOT RECORDED；没有可链接的原始文件，不创建占位截图或虚构参与者 |
| AUTO-R4C-A | ${M(base+'r4c-a/run-summary.json','既有自动执行汇总')} | AUTOMATED BROWSER EVIDENCE；不能用来补齐HUMAN-RAW |
| AUTO-SHOTS | ${M(base+'r4c-a/visual-checks.json','21张自动浏览器图')}、${M(base+'r4c-a/feedback-render.json','3张反馈恢复图')} | AUTOMATED BROWSER EVIDENCE；不是本次人工测试截图 |

下列自动化记录仅作同类需求的旁证，与本次自述没有逐次操作关联：

| 任务族 | 自动化旁证 | 人工独立证据 |
| --- | --- | --- |
${Object.entries(refs).map(([k,v])=>'| '+k+'-01—04 | '+v.map(p=>M(base+'r4c-a/'+p,p)).join('；')+' | NOT RECORDED |').join('\n')}

完整图像阶段和哈希见${M(base+'r5-pre-delivery/screenshot-inventory.md','R5截图索引')}。仓库已有自动截图不重命名为人工证据。`);
write(manual,'coverage-summary.md',`# R4C-B 覆盖摘要

${intro}

| 任务族 | 原计划项数 | USER_REPORTED_PASS登记项数 | 独立逐项原始证据 | 实际耗时与回答 |
| --- | ---: | ---: | --- | --- |
${Object.keys(refs).map(k=>'| '+k+' | 4 | 4（共同来源UR-ALL-01） | NOT RECORDED | NOT RECORDED |').join('\n')}

合计24个计划编号、24个整体自述结果登记；独立逐项真人证据为0份。本表是编号覆盖统计，不是真人通过率。自动化覆盖见${M(base+'r5-pre-delivery/test-evidence-summary.md','自动化证据摘要')}，不与本表相加。

后续如补交真实原始文件，按任务ID、原条件、实际动作和观察逐项核对，再另记独立证据等级；保留本次整体自述来源，不追填未记录的时间、参与者或回答。`);

const scopeFor=f=>/default-u1|regression-u1|u1-compatibility|r4b2-u1\/interaction/.test(f)?'P01/P02时间、课表、必要补问及守卫；兼容/默认入口按路径区分':/default-u2|regression-u2|u2-compatibility|r4b2-u2\/interaction/.test(f)?'P03诊断、试算、同次攻略与版本；83与86项按素材版本区分':/journey/.test(f)?'用户20项、维护13项及环境1项，真实页面导航MOCK':/feedback-checks/.test(f)?'P05未知核查、明确失败、新尝试及重放守卫':/visual-checks/.test(f)?'三视口七页21状态及8项焦点/环境检查':/maintainer|r4b1\/interaction/.test(f)?'维护候选、原句、保存、检查、发布及恢复':/legacy-original/.test(f)?'原Legacy：missing旧语义等待超时；后续44项未执行':/legacy/.test(f)?'Legacy 68项；迁移版以明确失败证明替换错误前置素材':/u3\/interaction|r4b2-u3\/interaction/.test(f)?'默认now、清除、执行取时与重查':/build/.test(f)?'静态HTML/JSON/链接/JS构建检查':/static-audit/.test(f)?'文件范围、哈希、阶段和证据检查':'按原JSON所载阶段与固定素材使用';
const runs=read('r4c-a/run-summary.json'),latest=runs.runs.map(x=>facts.evidence.find(y=>y.file===base+'r4c-a/'+x.evidence)).filter(Boolean).concat(facts.evidence.filter(x=>x.file===base+'r4c-a/static-audit.json'));
const table=rows=>'| 检查／JSON | 实际结果 | 原执行时间UTC | 适用源码版本／哈希 | 范围 |\n| --- | --- | --- | --- | --- |\n'+rows.map(x=>{const j=JSON.parse(fs.readFileSync(path.join(repo,x.file))),sv=x.sourceVersion||j.checks?.[0]?.sourceVersion||'JSON未单列Git HEAD';return '| '+L(x.file,x.file.replace(base,''))+' | '+(x.aborted?x.passed+' PASS；ABORTED，exit 1':x.passed+' PASS / '+x.failed+' FAIL')+' | '+(x.time||'NOT RECORDED')+' | '+sv+'；'+(x.currentSourceMatches.length?x.currentSourceMatches.filter(y=>y.match).length+'/'+x.currentSourceMatches.length+'记录哈希匹配当前源码':'无独立sourceHashes字段，沿原轮次汇总关联')+' | '+scopeFor(x.file)+' |';}).join('\n');
const historicRows=facts.evidence.filter(x=>x.checkCount&& !x.file.includes('/r4c-a/')&&typeof x.passed==='number'&&typeof x.failed==='number');
write(out,'test-evidence-summary.md',`# 自动化测试证据摘要

结论：本轮提取既有执行JSON，不重新运行P01—P07、不改写历史结果。以下为AUTOMATED BROWSER EVIDENCE或自动静态检查；不计作本次人工测试。时间采用原JSON的UTC时间，不以审计生成时间或文件修改时间补写执行时间。

最新归档提交为c788df1；运行时基线为9b3bf8c且含当时工作区实现。R4C-A各有效专项记录的源码/工具哈希均与当前c788df1相同。Build本身无独立源码哈希，由同轮${L(base+'r4c-a/run-summary.json','run-summary')}关联；File Audit见${L(base+'r4c-a/static-audit.json','85项文件审计')}。没有Git HEAD字段的原JSON保持原状，不倒填为执行于c788df1。

## 最新质量门执行

${table(latest)}

原Legacy JSON的failed=0不表示套件通过：24项PASS后等待失败终态超时，exit=1，后续44项未执行。${L(base+'r4c-a/legacy-original/aborted-checks.json','原样中止记录')}与${L(base+'r4c-a/legacy-original.log','原日志')}保留。${L(base+'r4c-a/legacy-migrated/interaction-checks.json','迁移版68 PASS')}独立列示。U1/U2兼容69/86不等于默认69/86；后者另有完整记录。

## 各历史阶段记录

${table(historicRows)}

历史源码哈希与当前不同属于版本演进，不能将历史通过数改称当前源码重跑结果。U3默认旧脚本2 PASS/1 FAIL和31 PASS/1 FAIL保留；R4C-A映射155项旧U1/U2断言、另映射68项Legacy，见${L(base+'r4c-a/legacy-test-mapping.md','原断言追踪')}。

## 修复前证据

R4C-A pre-fix-defects为0 PASS/4 FAIL，visual-probe为8 PASS/21 FAIL，pre-fix Legacy为68 PASS/0 FAIL；它们记录缺陷复现，不能混入最终通过合计。${L(base+'r4c-a/defect-log.md','缺陷修复记录')}说明原因与修复。完整原记录、SHA-256及当前匹配状态见${L(base+'r5-pre-delivery/audit-facts.json','审计事实JSON')}。`);

const allScreens=facts.screenshots,main=read('r5-pre-delivery/main-screenshot-audit.json');
write(out,'screenshot-inventory.md',`# 截图阶段与源码索引

结论：所有下列原型图像均标记 **AUTOMATED BROWSER EVIDENCE**。没有本次用户人工操作截图。本轮不重绘任何原型截图。

| 阶段 | 专项图数 | 用途 |
| --- | ---: | --- |
| R4B1 | 15 | 维护公告核对与恢复 |
| R4B2-U1 | 14 | 时间输入、课表与必要补问 |
| R4B2-U2 | 17 | 结果、诊断试算与攻略 |
| R4B2-U3 | 15 | now、scheduled及执行取时 |
| R4C-A | 24 | 当前七页三视口21图及反馈恢复3图 |

85条专项图像记录均存在且匹配各自清单哈希。当前源码截图使用R4C-A的24图，记录源码哈希匹配c788df1；其他阶段保留其当时源码和交互范围。

根目录旧render-manifest列23张主图，其中10张后来被对应阶段授权更新，已不匹配旧全局清单的初始哈希；这10张均能匹配R4B1/U2/U3专项清单。不能用旧全局清单证明当前主图统一版本。${L(base+'r5-pre-delivery/main-screenshot-audit.json','23张主图核对')}已按实际阶段分流，旧清单不改。

## 专项图像逐项索引

| 图像 | 阶段清单 | 哈希核对 | 标记 |
| --- | --- | --- | --- |
${allScreens.map(x=>'| '+L(x.file,path.basename(x.file))+' | '+L(x.manifest,x.manifest.replace(base,''))+' | '+(x.hashMatch?'MATCH':'MISMATCH')+' | AUTOMATED BROWSER EVIDENCE |').join('\n')}

## 主图范围

| 主图 | 旧全局清单哈希 | 实际阶段依据 |
| --- | --- | --- |
${main.rows.map(x=>'| '+L(x.file,path.basename(x.file))+' | '+(x.matchesOriginalManifest?'MATCH（原阶段）':'已由后续阶段更新')+' | '+(x.matchedStage.length?x.matchedStage.map(f=>L(f,f.replace(base,''))).join('；'):'根目录原阶段清单；不标当前源码截图')+' |').join('\n')}`);

write(out,'personal-contributions.md',`# ChengxianWu 个人贡献整理

结论：交互设计、四张时序源图及预览、七页合成Web原型、自动化质量门和证据索引已归档。本轮只补文档审计与用户整体自述记录，不新增产品能力。

| 阶段 | 个人工作与交付 | Git／证据 | 验证性质 |
| --- | --- | --- | --- |
| R2 | 第16章时间约束、课表应用、诊断试算、正交状态、接口追踪和20项计划 | 9ed7ec2；${L('Assignment-2/交互与界面设计.md','交互分稿§16')} | DESIGNED，原阶段不冒称实现 |
| R3 | 第17章公告候选、证据、人工纠错、保存检查和EX计划 | 9ed7ec2；交互分稿§17 | DESIGNED |
| R4A | 对齐正式规则；同步I01—I04；分离I03主生命周期与I04候选子流程 | 503fd5b；${L('Assignment-2/Models/interaction/rendered/R4A_model_audit.json','R4A模型审计')} | 设计模型解析／渲染；I01/I02当前版以U3为准 |
| R4B1 | P06/P07公告核对MOCK、人工采用、保存检查、确认发布、未知核查和关联恢复 | d8ef9d7；${L(base+'r4b1/maintainer-report.md','维护报告')} | 92项专项及15图，非真实维护服务 |
| R4B2-U1 | P01/P02四种计算条件、课表多课次、预览应用、必要补问和旧回调 | a44c131；${L(base+'r4b2-u1/query-input-report.md','U1报告')} | 69项专项及14图 |
| R4B2-U2 | P03/P04固定结果、诊断、独立试算、明确接受／拒绝和同版攻略 | e38a283；${L(base+'r4b2-u2/result-guide-report.md','U2报告')} | 原83项专项及17图 |
| R4B2-U3 | 默认now、scheduled、清除来源、模拟服务取时与重查；I01/I02固定流程 | 0fc8b80；${L(base+'r4b2-u3/implementation-report.md','U3报告')} | U3 50项；兼容U1/U2 69/86另列 |
| R4C-A | 七页质量门，六项最小修复，旧断言等价映射，完整导航、P05恢复及视觉键盘检查 | c788df1；${L(base+'r4c-a/quality-gate-report.md','质量门报告')} | 默认69/86、链路34、P05 21、视觉29、文件85；旧Legacy退出保留 |
| R4C-B | 按用户整体“全部通过”反馈填写24项自述结果和缺失证据 | 本轮新增${L(base+'r4c-b/real-task-report.md','人工情况报告')} | USER_REPORTED_PASS / EVIDENCE NOT RECORDED |
| R5 | 文档、UML、源码版本、截图、规则冲突及PR草稿审计 | 本轮新增审计文件 | 不重跑产品、不创建PR、不提交Git |

职责依据为${L('Assignment-2/任务分工与交付.md','任务分工')}ChengxianWu条目；后端接口、查询算法、资料发布业务及总稿整合仍归对应负责人。未将队友课表真实导入、真实模型调用或地图试验归入个人完成。精确个人工时、Token和费用不补造。`);

console.log('Wrote R4C-B four reports + R5 evidence, screenshot and contribution summaries.');
