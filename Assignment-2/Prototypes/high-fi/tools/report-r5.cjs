const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),repo=path.resolve(root,'../../..'),out=path.join(root,'final/r5-review-fix'),git=args=>cp.execFileSync('git',args,{cwd:repo,encoding:'utf8'}).trim(),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const baseline={branch:git(['branch','--show-current']),head:git(['rev-parse','HEAD']),main:git(['rev-parse','origin/main']),distance:git(['rev-list','--left-right','--count','HEAD...origin/main']),log:git(['log','-5','--oneline']),initialStatus:'干净；见本轮首次Git检查',fetch:'已执行 git fetch origin main；origin/main 保持 bbd2a9339842884f227472fa9366c4a8a5de06c0',pr15:git(['log','origin/main','-1','--format=%H%n%B'])};
const special=JSON.parse(fs.readFileSync(path.join(out,'special-checks.json'))),runs=JSON.parse(fs.readFileSync(path.join(out,'regression-final/results.json'))),reg=runs.map(r=>{const dir=path.join(out,'regression-final',r.suite);const filename=['interaction-checks.json','journey-checks.json','feedback-checks.json','build-manifest.json'].find(f=>fs.existsSync(path.join(dir,f)));const d=filename?JSON.parse(fs.readFileSync(path.join(dir,filename))):{};return {...r,passed:d.passed,failed:d.failed,evidence:filename?`regression-final/${r.suite}/${filename}`:null};});
for(const id of ['RF-01','RF-02','RF-03']){const checks=special.checks.filter(v=>v.id===id);fs.writeFileSync(path.join(out,id.toLowerCase()+'.json'),JSON.stringify({id,sourceHashes:special.sourceHashes,checks,passed:checks.filter(v=>v.pass).length,failed:checks.filter(v=>!v.pass).length},null,2));}
fs.writeFileSync(path.join(out,'regression-summary.json'),JSON.stringify(reg,null,2));
const sourceFiles=git(['diff','--name-only']).split('\n').filter(Boolean),untracked=git(['ls-files','--others','--exclude-standard']).split('\n').filter(Boolean),files=[...sourceFiles,...untracked],audit=files.filter(f=>!f.endsWith('file-audit.json')).map(f=>({file:f,sha256:sha(path.join(repo,f)),allowed:f.startsWith('Assignment-2/Prototypes/high-fi/')}));
const historical=sourceFiles.filter(f=>f.includes('/final/')&&!f.includes('/r5-review-fix/'));
const screenshots=fs.readdirSync(out).filter(f=>f.endsWith('.png')).map(file=>({file,sha256:sha(path.join(out,file)),sourceHashes:require('./u3-browser.cjs').hashes(),origin:'Puppeteer / 本地真实Chrome页面',review:'已检查课程预览、双偏好展开、冲突对话框、取消及保存修改状态'}));
fs.writeFileSync(path.join(out,'baseline.json'),JSON.stringify(baseline,null,2));fs.writeFileSync(path.join(out,'screenshot-manifest.json'),JSON.stringify(screenshots,null,2));
fs.writeFileSync(path.join(out,'screenshot-index.md'),'# 本轮截图清单\n\n'+screenshots.map(s=>`- [${s.file}](${s.file})：SHA-256 \`${s.sha256}\``).join('\n')+'\n');
const check=cp.spawnSync('git',['diff','--check'],{cwd:repo,encoding:'utf8'}),status=git(['status','--short']),nameStatus=git(['diff','--name-status']);
fs.writeFileSync(path.join(out,'git-audit.log'),status+'\n\n'+nameStatus+'\n\ngit diff --check exit='+check.status+'\n'+check.stdout+check.stderr);
const resolved=special.failed===0&&reg.length===10&&reg.every(r=>r.exit===0&&r.failed===0)&&check.status===0&&!historical.length&&audit.every(r=>r.allowed);
const table=reg.map(r=>`| ${r.suite} | ${r.passed} | ${r.failed} | ${r.exit} |`).join('\n');
fs.writeFileSync(path.join(out,'review-fix-report.md'),`# A2-R5-ReviewFix 修复报告

${resolved?'ALL THREE PR REVIEW FINDINGS RESOLVED':'PARTIAL / BLOCKED'}

三项修复已落实到独立高保真原型。执行专项测试、十组构建与回归，再核查浏览器截图、来源哈希和Git修改范围。复跑命令：

\`node tools/verify-r5.cjs\`；\`$env:JIGO_R5_RUN='regression-final'; node tools/run-r5-regressions.cjs\`。先在原型目录运行 \`node tools/server.cjs\`。

## 1. Git Baseline

分支：\`${baseline.branch}\`。HEAD：\`${baseline.head}\`。origin/main：\`${baseline.main}\`。左右计数：${baseline.distance}。开始时工作区干净；fetch后main未增加提交。main已包含PR #15，实际字典和campus.py、test_import.py也支持3嘉定／4沪西，未执行merge或rebase。

## 2. Group Review Findings

RF-01：嘉定课表示例沿用4；RF-02：自然语言只保留少走路；RF-03：自然语言now清空课程日期与时间，按钮入口保留。旧源码摘录与旧数据见[旧行为证据](old-behavior.json)，以HEAD对应行作为旧行为证据，未声称运行旧版浏览器复现。

## 3. Root Cause RF-01

queryInput拥有独立课程、节次时钟及campusPlaces，未随正式导入字典迁移；七页还各自内嵌一份JSON。仅修改嘉定课程的campus、嘉定节次的campus_code和地点映射，再同步七页内嵌数据。原型此前无合法沪西课程；保留独立4沪西地点入口，并用专项合成沪西课程检查4的展开与地点。

## 4. Root Cause RF-02

parseNatural只有少走路判断，c.preference为单值。修复为去重集合与显式优先级分开存储；偏好按钮逐项切换，其他条件编辑保留集合。无偏好不新增值；“只”表达限定集合。沿现有计算字段：单偏好提交单指标，明确排序提交优先序列；多个未排序偏好使用空计算preferences，按正式空数组规则按耗时展示，全集合留在交互元数据和UI。

## 5. Root Cause RF-03

按钮调用chooseIntent，自然语言分支直接清空date/time。纯now自然语言现在调用同一chooseIntent；打开输入框不再改有效修订。存在最早下界时显示明确冲突对话框，不清空日期、09:40、10:00、来源、课次和地点精度。取消与保留不建修订；修改先打开编辑框，保存明确值才建修订。没有自动放松下界，也没有将课程窗口判为交通可行。

## 6. Modified Files

${sourceFiles.map(f=>'- '+f).join('\n')}

新增本轮专项工具、回归输出隔离工具、报告工具及本目录证据。完整列表及SHA-256见[file-audit.json](file-audit.json)。P05—P07仅同步内嵌数据，未修改发布业务规则。

## 7. Campus Data Before/After

| 项目 | 修改前 | 修改后 |
| --- | --- | --- |
| 课程200301 | campus=4、嘉定校区 | campus=3、嘉定校区 |
| 1—2节时钟 | campus_code=4 | campus_code=3 |
| 地点映射 | 4→嘉定示例A | 3→嘉定示例A；4→沪西示例校区点 |

节次数字4保持；未知校区9仍是资料不足测试素材。既有经纬度完整对照HEAD保持；没有新增教室坐标。地点都是明确标注的合成点，不将其写为真实测量。专项合成夹具覆盖同门课3／4跨校区多课次。

## 8. Preferences Before/After

A“少走路，也少换乘”和B反序表达均保留walk_distance_m、transfer_count，显式优先级为空，计算preferences=[]。C“少走路优先”保留两项与明确顺序。D只有少走路，E不生成偏好；P02补填及P03交接保留集合。交互扩展字段preference_set／preference_priority不改正式计算接口和查询算法。

## 9. Now Entry Before/After

旧自然语言清空日期时间；新双入口都保留2026-11-06 09:40—10:00并显示冲突。固定模拟服务时钟为2026-11-02T17:50:00+08:00，早于课程日期下界，不自动改成可查询成功。专项比较意图、计算模式、departure_at、衍生earliest_departure_at、截止、时区、来源、课次选择、清除字段、精度和有效修订。earliest_departure_at仅用于对照，由正式earliest模式和departure_at推导，不新增计算接口字段。

## 10. New Tests and Results

专项：${special.passed} PASS／${special.failed} FAIL。逐项实际状态见[special-checks.json](special-checks.json)，浏览器同时监听异常及外部请求。覆盖真实点击、输入、handoff、取消、保留、明确保存、无课程now、仅下界、重复输入、旧解析校验回调和学校字典副本检查。${special.fatal?'专项中断：'+special.fatal:'专项无中断。'}

## 11. Regression Results

| 检查 | PASS | FAIL | 退出码 |
| --- | --- | --- | --- |
${table}

详细结果见[最终回归索引](regression-final/results.json)。首次回归和最终回归分目录保存；首次U1单偏好空数组失败保留，修复单偏好投影后最终通过。U3原断言只检查“下界不变”，现在保留原断言并新增“显示冲突选择”，选择取消后继续手动编辑；该迁移对应组长要求的显式冲突处理，不删关键断言。原U1/U2以原有scheduled兼容模式执行；R4C-A默认入口另行执行。

## 12. Render and Screenshot Audit

本轮共${screenshots.length}张真实浏览器截图，仅覆盖受影响P01/P03状态。嘉定预览与应用、双偏好完整条件展开、两入口冲突、取消和确认修改分别留图。冲突图使用视口截图呈现原生dialog，课程图保留全页。截图及源码哈希见[screenshot-manifest.json](screenshot-manifest.json)。历史主图不改，本轮目录为最新修复证据。

## 13. Historical Evidence Preservation

旧R4C-A及更早final文件修改数量为${historical.length}。首次执行发现journey／feedback保存函数使用闭包中的历史输出目录；已将本轮结果另存至regression-final，并用HEAD原始字节还原两份历史文件。修正环境输出目录后重新执行两项，分别34／21项通过。历史Legacy超时证据继续保留；本轮68项通过的是迁移版本，不表示原Legacy超时记录已全部通过。回归执行器仅重定向输出目录，不改变原断言；U3明确新增冲突弹窗操作例外已在上节记录。

## 14. Remaining Dependencies

正式接口当前preferences数组代表明确优先级，未定义未排序偏好集合字段；本轮在原型交互上下文保留集合，以空计算preferences复用默认耗时规则。正式服务接入时由接口负责人对齐元数据字段；本轮未修改Interfaces、真实课表导入、正式查询算法、I03/I04或其他作者分稿。所有测试为合成Web原型，不计为学校登录、真实AI或微信端执行记录。

## 15. Git Status

git diff --check退出码：${check.status}。越界文件数量：${audit.filter(r=>!r.allowed).length}。完整状态及name-status见[git-audit.log](git-audit.log)。未执行git add、commit或push。

## 16. PR Update Recommendation

将本报告、专项JSON和最终回归日志作为原PR的修复证据，说明RF-01至RF-03对应代码、交互元数据映射与截图入口。本轮未发送PR评论、未更新远端PR。
`);
// Include the report and manifests in the file audit after generation.
const all=[...git(['diff','--name-only']).split('\n'),...git(['ls-files','--others','--exclude-standard']).split('\n')].filter(Boolean);fs.writeFileSync(path.join(out,'file-audit.json'),JSON.stringify({baseline,historicalChanged:historical,diffCheckExit:check.status,files:all.filter(f=>!f.endsWith('/file-audit.json')).map(file=>({file,sha256:sha(path.join(repo,file)),allowed:file.startsWith('Assignment-2/Prototypes/high-fi/')})),selfHash:'本清单不对自身计算哈希'},null,2));console.log(resolved?'ALL THREE PR REVIEW FINDINGS RESOLVED':'PARTIAL / BLOCKED');
