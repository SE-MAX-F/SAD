@echo off
setlocal
chcp 65001 >nul
if not exist "%~dp0demo\cli.mjs" (
  echo [济时出发] 缺少 demo 目录，请拉取完整仓库并在原目录双击脚本。
  if not defined JIGO_DEMO_NO_PAUSE pause
  exit /b 1
)
node.exe -e "const v=process.versions.node.split('.'); process.exit(Number(v[0])*1000+Number(v[1]) < 22013 ? 1 : 0)" >nul 2>&1
if errorlevel 1 (
  echo [济时出发] 请先安装 Node.js 22.23.5 并重新打开本窗口。
  if not defined JIGO_DEMO_NO_PAUSE pause
  exit /b 1
)
node.exe "%~dp0demo\cli.mjs" reset
set "jigo_exit=%errorlevel%"
if not defined JIGO_DEMO_NO_PAUSE pause
exit /b %jigo_exit%
