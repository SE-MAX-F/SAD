# JiGo High-Fidelity UI Mockup

阶段说明（2026-10-20）：本文件记录创意展示阶段原型及当时检查结果，P02 的固定确认操作不适用于当前 V1.5。当前规则见[负责人决定](../../SRS/设计取舍记录.md#1-ai-是否减少查询负担)；ChengxianWu 按[SRS 交互分稿](../../SRS/用例流程与界面.md)同步模型、页面源文件和预览，历史通过记录不计为本轮验收。

任务 B Step 6/7：在保留 ../low-fi/ 中 Low-Fi 的基础上，以独立高保真视觉呈现相同业务范围。**当前交付是 `final/` 中实际浏览器生成的 PNG**；`rendered/` 保留 Step 6 导出。当前视觉基线已收口，下一步是 C 技术交叉核对与 O 审核。

所有页面均标“原型演示”；交通数字、位置、维护统计与事项均为 Synthetic Demo Data。请先阅读 [设计说明](design-notes.md)，不要把图片用于真实出行决策。

## 交付目录

```text
high-fi/
├── src/
│   ├── p01-query.html
│   ├── p02-ai-confirm.html
│   ├── p03-comparison.html
│   ├── p04-guide.html
│   ├── p05-feedback.html
│   ├── p06-maintainer-dashboard.html
│   ├── p07-maintainer-review.html
│   └── assets/
│       ├── hifi.css
│       ├── hifi.js
│       ├── icons.svg
│       └── demo-data.json
├── rendered/
│   ├── mobile/                 # Traveller 五页及 P04 全页
│   ├── admin/                  # Maintainer 两页
│   ├── states/                 # P03 核实提示、P05 成功/未知
│   ├── traveller_showcase.png  # PPT 五页组合
│   ├── traveller_showcase.svg  # 含嵌入 PNG 的可编辑组合源
│   ├── render-manifest.json
│   └── interaction-checks.json
├── final/
│   ├── mobile/                 # 五主图、三状态图、P04 全页
│   ├── admin/                  # 已有 P06/P07
│   ├── showcase/               # 最终五页 PNG 与 SVG 组合
│   ├── render-manifest.json
│   ├── interaction-checks.json
│   └── acceptance-report.json   # Step 7 检查记录，不表示 C/O 已通过
├── tools/
│   ├── build.cjs               # 可选 HTML 生成器
│   ├── server.cjs              # 仅监听本机的静态 HTTP 服务
│   ├── render.cjs              # 复用既有浏览器/截图依赖
│   └── verify.cjs              # 浏览器交互核对
├── design-notes.md
└── README.md
```

## 本地预览

在本目录运行：

```powershell
node tools/server.cjs
```

默认访问 `http://127.0.0.1:5173/p01-query.html`。5173 占用时自动尝试 5174、5175，以终端打印的地址为准。仅监听 `127.0.0.1`，不向局域网开放。停止服务按 Ctrl+C。请使用 HTTP 预览，避免 `file://`。

## PNG 导出

保持本地服务运行，另一个终端在本目录运行：

```powershell
node tools/render.cjs --final
```

脚本优先使用已安装 Chrome，找不到时使用 Edge，并复用已有 Puppeteer 缓存。不执行安装，也不改动任何项目 package 文件。换电脑若缺少依赖，脚本会明确报错；需要自行提供已存在的 Puppeteer 模块或按团队环境安排工具，不能把本机缓存当团队必要依赖。

可选环境变量：

```powershell
$env:JIGO_HIFI_URL='http://127.0.0.1:5174'
$env:JIGO_CHROME_PATH='[本机已安装 Chrome 或 Edge 的完整路径]'
$env:JIGO_PUPPETEER_PATH='[已存在 puppeteer.js 模块的完整路径]'
$env:JIGO_RENDER_ROUND='2'
node tools/render.cjs
```

Traveller 画布 390×844、DPR 3，生成 1170×2532 PNG；Maintainer 1440×900、DPR 2，生成 2880×1800 PNG。P04 额外生成全页图。PPT 五页组合使用白色背景，输出 3600×2100 PNG。

`--final` 只覆盖 `final/` 中同名导出；不带参数时仍导出到 `rendered/`。当前 PPT 请使用 `final/`，避免混用 Step 6 的 P02 状态。临时浏览器资料只写入 `.tmp/`（已忽略）。最终必须实际打开图片检查，不能只凭脚本退出码认定视觉通过。

## 编辑源文件

HTML/CSS/JS/SVG 均可直接编辑。`tools/build.cjs` 保留七页的生成模板；运行 `node tools/build.cjs` 会重新生成 HTML，**覆盖本目录的七个 HTML**，因此若直接修改 HTML，不要随后无意运行生成器。共享颜色、圆角、间距在 `hifi.css`；线性图标在 `icons.svg`；合成数值在 `demo-data.json`。

## 状态与流程核对

| URL 示例 | 演示内容 |
|---|---|
| `p02-ai-confirm.html?state=clarify` | 当前示例需补问；确认查询禁用，补充条件为主动作 |
| `p02-ai-confirm.html?state=ready` | 构造的候选就绪；仍需用户检查并主动确认 |
| `p02-ai-confirm.html?state=parsing` / `timeout` | AI 等待或超时，仍可转普通输入 |
| `p02-ai-confirm.html?state=unavailable` | AI 不可用，可转普通查询 |
| `p02-ai-confirm.html?state=parse-failed` | 解析失败，可修改表达或转普通查询 |
| `p03-comparison.html?state=results` | 两个合成方案 |
| `p03-comparison.html?state=mixed` | 正常合成 A/B 与独立核实提示；不确定候选无攻略入口 |
| `p03-comparison.html?state=uncertain` | 仅展示资料核实提示；另一政策候选 |
| `p03-comparison.html?state=none` | 暂无适用方案 |
| `p03-comparison.html?state=failed` | 查询未正常完成 |
| `p05-feedback.html?state=submitted` | 交维护者核实 |
| `p05-feedback.html?state=unknown` | 先核查状态，禁止直接重提 |
| `p05-feedback.html?state=failed` | 明确未保存，可修改重试 |
| `p05-feedback.html?state=submitting` / `checking` | 仅显示等待，不显示成功操作 |
| `p05-feedback.html?state=unknown&check-result=saved` / `missing` | 显式模拟核查为已保存/未保存；不传结果则仍未知 |
| `p07-maintainer-review.html?mode=new` / `changed` / `feedback` | 三类触发汇合到人工核实 |
| `p07-maintainer-review.html?state=no-change` | 无证据支持修改时记录复核判断 |
| `p07-maintainer-review.html?state=publish-unknown` / `publish-failed` | 先核查，禁用重复发布；恢复策略未定 |
| `p07-maintainer-review.html?state=publish-unknown&operation-result=success` | 核查按钮显式模拟已确认结果；无真实发布 |

这些都是本地模拟状态，没有实际 AI、查询、反馈、地图或发布服务。

保持服务运行可执行 `node tools/verify.cjs --final`，核对共同查询入口、AI 补问/确认/降级、反馈核查分支、地图保留攻略和人工检查等交互，并写入 `final/interaction-checks.json`。不带参数仍写入 `rendered/`。它不是正式小程序测试，也不能验证外部平台 API 能力。

## PPT 使用

优先用 `final/showcase/traveller_showcase.png` 展示五页产品形态。可多一页时选 P03 四维比较；P02 解释 AI 边界；P05 Submitted 或维护端解释核实闭环。P04 全页用于文档补充，维护端与关键异常放附录。图片中的演示标识应保留。

本目录没有改变团队范围或已知待决规则，未新增登录、支付、预约、历史、推荐评分等功能。进入下一阶段前请由团队复核 `design-notes.md` 的未决事项。

正式成果说明、Flow → IA → UI 矩阵与 C 核对清单见 [流程与页面说明](../../Ideate/流程与页面说明.md)。交负责人是“待检查”，不是 O 已审定或 C 已验证。

## Step 8 协作状态

任务 B 的流程和页面设计已完成当前 Idea Submission 阶段基线，现进入 B ↔ C 技术可行性交叉核对。查看 [原型总览](../README.md)、[Low-Fi 详细说明](../low-fi/README.md)及 [B ↔ C 核对清单](../../Ideate/B_C技术可行性交叉核对.md)。当前为待 C 确认、待 O 审核；本轮目录调整未改变页面、视觉或业务逻辑。
