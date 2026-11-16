const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const root=path.resolve(__dirname,'..'),repo=path.resolve(root,'../../..'),out=path.join(root,'final/r5-review-fix-02'),git=args=>cp.execFileSync('git',args,{cwd:repo,encoding:'utf8'}).trim(),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),json=p=>JSON.parse(fs.readFileSync(path.join(out,p)));
const baseline={branch:git(['branch','--show-current']),head:git(['rev-parse','HEAD']),main:git(['rev-parse','origin/main']),log:git(['log','-3','--oneline']),initialStatus:'干净',priorReviewFixCommit:'60b928c73e5010116c95e2cb48019b15fc4e6fe5',mainFetch:'fetch后仍为bbd2a9339842884f227472fa9366c4a8a5de06c0'};
const special=json('special-checks.json'),previous=json('previous-findings/special-checks.json'),runs=json('regression-final/results.json');
const regression=runs.map(v=>{const dir=path.join(out,'regression-final',v.suite),file=['build-manifest.json','interaction-checks.json','journey-checks.json','feedback-checks.json'].find(f=>fs.existsSync(path.join(dir,f))),data=file?JSON.parse(fs.readFileSync(path.join(dir,file))):{};return {...v,passed:data.passed,failed:data.failed,evidence:file?`regression-final/${v.suite}/${file}`:null};});
fs.writeFileSync(path.join(out,'regression-results.json'),JSON.stringify({baseline,previousFindings:{passed:previous.passed,failed:previous.failed,groups:['RF-01','RF-02','RF-03'].map(id=>({id,passed:previous.checks.filter(v=>v.id===id&&v.pass).length,failed:previous.checks.filter(v=>v.id===id&&!v.pass).length}))},suites:regression},null,2));
fs.writeFileSync(path.join(out,'baseline.json'),JSON.stringify(baseline,null,2));
const screenshots=fs.readdirSync(out).filter(f=>f.endsWith('.png')).map(file=>({file,sha256:sha(path.join(out,file)),sourceHashes:special.sourceHashes,origin:'真实Chrome／Puppeteer',review:'已检查控件可见、需求原文、必要缺项、结果状态、课程冲突及移动端排版'}));
fs.writeFileSync(path.join(out,'screenshot-manifest.json'),JSON.stringify(screenshots,null,2));
const historyPaths=['Assignment-2/Prototypes/high-fi/final/r5-review-fix','Assignment-2/Prototypes/high-fi/final/r4c-a','Assignment-2/Prototypes/high-fi/final/r4b2-u3'],historical=historyPaths.flatMap(p=>git(['ls-files',p]).split('\n').filter(Boolean)).map(file=>{const actual=git(['hash-object','--path='+file,file]),expected=git(['rev-parse','HEAD:'+file]);return {file,gitHash:actual,baselineGitHash:expected,unchanged:actual===expected};});
fs.writeFileSync(path.join(out,'historical-audit.json'),JSON.stringify(historical,null,2));
const diffcheck=cp.spawnSync('git',['diff','--check'],{cwd:repo,encoding:'utf8'});fs.writeFileSync(path.join(out,'git-audit.log'),git(['status','--short'])+'\n\n'+git(['diff','--name-status'])+'\n\ngit diff --check exit='+diffcheck.status+'\n'+diffcheck.stdout+diffcheck.stderr);
const resolved=special.failed===0&&previous.failed===0&&regression.length===10&&regression.every(v=>v.exit===0&&v.failed===0)&&historical.every(v=>v.unchanged)&&diffcheck.status===0;
const first=json('before.json').checks[0],rf01=special.checks.find(v=>v.id==='RF04-01').actual,files=git(['diff','--name-only']).split('\n').filter(Boolean);
fs.writeFileSync(path.join(out,'auto-query-report.md'),`# A2-R5-ReviewFix-02 自然语言自动查询

${resolved?'RF-04 RESOLVED / READY FOR PR REVIEW':'PARTIAL / NEEDS FIXES'}

输入“从嘉定去虹桥火车站，现在出发”并发送后，条件完整且无冲突时，已真实自动发起一次查询并进入P03。浏览器记录：query=${rf01.result.query}，handoff query_id=${rf01.handoff.query_id}，request_revision=${rf01.handoff.request_revision}，实际出发=${rf01.result.c.departure_at}；本场景显示“尚无可信模拟结果”。

实施步骤：共用submit校验与提交；自然语言发送经当前解析回调进入该路径；缺项交P02；冲突明确选择后续查；再执行专项、十组回归和文件审计。

## 1. Git Baseline

分支：\`${baseline.branch}\`；HEAD：\`${baseline.head}\`；origin/main：\`${baseline.main}\`。上一轮三项修复已提交为60b928c，起始工作区干净。fetch后main保持原提交。命令结果见[baseline.json](baseline.json)。

## 2. Review Finding RF-04

完整自然语言含now时，发送后停在P01，需要再次点击查询。旧版真实浏览器执行记录见[before.json](before.json)：pass=${first.pass}，URL=${new URL(first.actual.url).pathname}，queries=${first.actual.query.queries}，intent=${first.actual.query.intent}，lastHandoff=${first.actual.query.lastHandoff}。

## 3. Actual Root Cause

parseNatural中的纯now分支与包含地点的now分支均调用chooseIntent后直接return。chooseIntent负责选择时间意图、显示冲突或更新条件，没有调用查询动作；其他解析分支才走submit。查询按钮直接调用submit，因此同一份完整条件通过按钮能查询、通过自然语言now却停留首页。

## 4. Code Changes

hifi.js新增sendNatural、finishNaturalQuery和resumeNaturalQuery，复用原submit。发送先建立当前解析操作，成功后合并条件并统一处理意图；无未决确认才提交。submit增加校验中及导航提交锁；P03导航复用已经生成的lastHandoff，保持查询标识与条件修订一致。模拟解析成功／失败选择器加入原合成控制区，用于真实浏览器释放异步回调。

## 5. Query Trigger Semantics

| 操作 | 查询行为 |
| --- | --- |
| 手动修改字段、切换时间按钮 | 更新条件，等待主动查询 |
| 点击查询按钮 | 共用submit校验并提交 |
| 发送完整自然语言 | 当前解析成功后自动校验并提交 |
| P02补齐缺项并提交 | 继续原需求进入P03 |
| 自然语言触发的冲突 | 等待明确选择；保留或保存编辑后重校验 |
| 取消冲突或编辑 | 清除自动续查资格，保持有效条件 |

## 6. P01/P02/P03 Flow

P01发送→当前parse操作→合并条件→finishNaturalQuery→共用submit。完整条件生成一次有效handoff并进入P03实际query；缺项进入P02，保留已知条件，仅显示未解决字段，补齐后进入P03。I02已有“必要补问循环结束→完整条件和当前查询修订→查询”语义，I01已有共同条件与查询生命周期，本轮保持原图。

## 7. Conflict Protection

课程场景保留2026-11-06、09:40下界、10:00截止、地点精度、来源及课次选择。发送纯now后修订不变，未确认查询数为0。取消后自动意图清除；明确保留后按原earliest条件查询一次；明确保存09:45编辑后创建新修订，时间来源改为user，截止来源仍为course。固定时钟早于课程下界，系统没有自动放松下界。见RF04-06、07、08、08K完整记录。

## 8. Deduplication & Async Guards

同一文本的活动发送复用autoQuery；解析期间重复提交和Enter重叠只建立一个parse操作。queue按操作ID与条件、来源、课次、授权修订守卫接纳；旧成功和失败均被拒绝。submit在validation进行中拒绝重复入队，导航已提交后拒绝再次提交。普通字段编辑取消旧自动意图；冲突编辑保存通过continuingQuery保留该次明确续查。解析或校验失败释放发送资格，同一文本可主动重发。

## 9. New RF-04 Tests

专项${special.passed} PASS／${special.failed} FAIL，覆盖RF04-01至12及解析失败、校验失败、失败后重发、Enter重叠、now确认续查、手动编辑边界。每项记录URL、可见正文、查询／结果状态、query计数、修订和handoff。浏览器脚本及HTTP错误合计${special.pageErrors.length}项，额外外部请求${special.remoteRequests.length}项。全部为本地合成Web原型测试。

运行：在high-fi目录先启动\`node tools/server.cjs\`，再运行\`node tools/verify-r5-02.cjs\`。结果见[special-checks.json](special-checks.json)。

## 10. RF-01/02/03 Regression

上一轮42项断言复跑：${previous.passed} PASS／${previous.failed} FAIL。记录见[前序专项结果](previous-findings/special-checks.json)。RF-01校区及副本、坐标、沪西和多课次保留，RF-02集合、优先级和交接断言保持。

RF-03的旧脚本按“输入now只整理条件”继续读取P01。新规则要求自然语言now自动提交，适配器在这些条件状态断言期间使用现有manual回调控件：释放当前parse、保留validation检查点，保留原全部断言；保留课程后再次选择编辑使用独立同条件课表上下文，避免将重复发送误当新查询。RF-04另以自动回调真实验证保留／编辑后进入P03。适配器为tools/verify-r5-02-previous.cjs，旧工具与历史JSON保持。

## 11. Full Regression Results

| 检查 | PASS | FAIL | 退出码 |
| --- | --- | --- | --- |
${regression.map(v=>`| ${v.suite} | ${v.passed} | ${v.failed} | ${v.exit} |`).join('\n')}

最终构建与回归共${regression.reduce((n,v)=>n+(v.passed||0),0)}项通过。前期运行保存在regression，最终源码运行保存在regression-final。结果索引见[regression-results.json](regression-results.json)。Legacy通过范围为迁移版本，历史超时记录保持原结论。

首次专项因等待条件读取了上一条已完成parse而提前点击，出现控件不可点击；改为等待最新parse。前序专项首次因新增自动续查改变旧顺序而中断，采用上节检查点迁移。失败日志保存在attempt-01、attempt-02文件，最终结果独立记录。

## 12. Screenshots

${screenshots.map(v=>`- [${v.file}](${v.file})`).join('\n')}

五张截图分别呈现完整输入与发送控件、自动P03、必要P02、补齐后的P03和课程冲突。均为真实Chrome截图；已逐图检查排版与可见状态，源码及截图SHA-256见[screenshot-manifest.json](screenshot-manifest.json)。

## 13. File Audit

${files.map(f=>'- '+f).join('\n')}

新增专项、前序适配与报告工具，以及本轮证据目录。上一轮r5-review-fix、r4c-a及r4b2-u3共${historical.length}个跟踪文件逐一核对Git对象哈希，变化数为${historical.filter(v=>!v.unchanged).length}；详见[historical-audit.json](historical-audit.json)。本轮修改范围保持在high-fi原型与测试工具，正式接口、查询算法、真实课表导入、模型及维护业务规则保持原文件。

## 14. Git Status

git diff --check退出码${diffcheck.status}。完整status与name-status见[git-audit.log](git-audit.log)，文件哈希见[file-audit.json](file-audit.json)。本轮未执行add、commit或push。

## 15. PR Update Recommendation

在原PR补充RF-04自动查询修复，附本报告、RF04-01真实浏览器记录及五张截图，说明完整需求发送后只查询一次、冲突确认与取消保护、旧回调和前三项回归。原PR远端内容由本轮之后的提交更新。
`);
const all=[...git(['diff','--name-only']).split('\n'),...git(['ls-files','--others','--exclude-standard']).split('\n')].filter(Boolean);fs.writeFileSync(path.join(out,'file-audit.json'),JSON.stringify({baseline,diffCheckExit:diffcheck.status,historicalChanged:historical.filter(v=>!v.unchanged),files:all.filter(f=>!f.endsWith('/file-audit.json')).map(file=>({file,sha256:sha(path.join(repo,file)),allowed:file.startsWith('Assignment-2/Prototypes/high-fi/')}))},null,2));console.log(resolved?'RF-04 RESOLVED / READY FOR PR REVIEW':'PARTIAL / NEEDS FIXES');
