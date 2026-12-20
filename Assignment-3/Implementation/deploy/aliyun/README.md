# 阿里云演示部署

在一台 Linux ECS 上运行查询服务和维护后台。微信体验版访问 Nginx 的 HTTPS 接口，维护者通过 SSH 访问维护后台。两个进程共用 `/var/lib/jigo/maintenance.sqlite`，代码更新时沿用这份数据库。

## 准备实例和域名

1. 准备支持 systemd 的 Linux ECS、API 域名和该域名的有效 TLS 证书。在中国内地实例上配置域名前，先办理对应备案。[阿里云备案服务器要求](https://help.aliyun.com/zh/icp-filing/basic-icp-service/user-guide/icp-filing-server-access-information-check)
2. 将 API 域名解析到实例公网 IP。安全组放行 TCP 443，SSH 只对维护者的来源地址放行，查询进程和维护后台使用的 3000、3001 保持在实例内部。[阿里云 HTTPS 部署检查](https://help.aliyun.com/zh/ssl-certificate/troubleshoot-ssl-certificate-deployment-failures/)

## 安装和启动

1. 安装 Nginx、Node.js `22.23.5`、Python `3.13.x` 与其 venv 支持。将 Node.js 安装到 `/opt/jigo/node`，创建无登录权限的系统账号和同名组 `jigo`。用部署账号把团队选定的提交放在 `/opt/jigo/SAD`，让运行账号具有读取权限。
2. 用部署账号安装服务依赖。用 `sudo` 创建 Python 环境并安装 OCR 和反馈图片依赖。

   ```bash
   cd /opt/jigo/SAD/Assignment-3/Implementation
   export PATH=/opt/jigo/node/bin:$PATH
   node --version
   npm --prefix server ci
   sudo python3.13 -m venv /opt/jigo/python
   sudo /opt/jigo/python/bin/pip install -r timetable-ocr/requirements.txt
   ```

3. 首次安装复制密钥示例并用 `sudoedit` 填写高德和 DeepSeek 的部署专用 Key。启用语音时填豆包 Key。之后更新代码时沿用服务器上的文件。

   ```bash
   sudo install -d -m 0750 /etc/jigo
   sudo test -f /etc/jigo/jigo.env || sudo install -m 0600 deploy/aliyun/jigo.env.example /etc/jigo/jigo.env
   sudoedit /etc/jigo/jigo.env
   ```

4. 装载 systemd 配置。首次启动维护后台会初始化公开班次库。两项服务分别检查健康接口和监听端口。

   ```bash
   sudo install -m 0644 deploy/aliyun/jigo-{api,maintenance}.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now jigo-maintenance
   sudo systemctl enable --now jigo-api
   curl -fsS http://127.0.0.1:3000/health
   curl -fsS -o /dev/null http://127.0.0.1:3001/maintenance
   ```

5. 将 [Nginx 示例](jigo.nginx.conf) 安装到 Nginx 在 `http` 内加载的站点配置目录，例如 `/etc/nginx/conf.d/jigo.conf`。将 `api.example.com` 和两个证书路径换成实际值。用 `sudo nginx -t` 检查，再执行 `sudo systemctl enable --now nginx` 和 `sudo systemctl reload nginx`。

## 接通微信体验版

1. 在微信公众平台把 API 的 HTTPS 域名加入小程序的 **request 合法域名**。[微信小程序网络配置](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/network.html)
2. 在 [cloud.js](../../miniprogram/config/cloud.js) 填同一个 HTTPS 地址，重新编译并上传体验版。填入地址后，开发者工具和手机都走云端。清空地址可回到本机或局域网调试。
3. 从实例外访问 `https://实际域名/health`，应返回 `{"status":"ok"}`。访问同域名的 `/maintenance` 和 `/api/v1/admin/trips`，应返回 HTTP 404。
4. 在手机关闭开发者工具的远程调试后，打开体验版。查「嘉定校区 → 四平路校区」核对已收录班次，再用「嘉定到五角场」核对一句话解析、高德搜索和方案展示。记录使用的提交号、时间和实际结果。

## 维护与更新

- 从有 SSH 权限的电脑执行 `ssh -N -L 127.0.0.1:3001:127.0.0.1:3001 部署账号@实例地址`，再打开 `http://127.0.0.1:3001/maintenance`。已有本地维护端占用 3001 时，先停止本地维护端。
- 更新代码前备份 SQLite。迁入已有库时，先停止两个进程，再将通过 SQLite 备份功能生成的数据库文件放到 `/var/lib/jigo/maintenance.sqlite`，属主设为 `jigo:jigo`，权限设为 `0600`。保留独立备份，启动后核对小程序公开班次和维护后台的发布版本。
- 部署新提交后重新安装 Node 依赖，执行 `sudo systemctl restart jigo-maintenance jigo-api`。排查启动失败时用 `sudo journalctl -u jigo-api -u jigo-maintenance -n 80` 查看日志。
- 这套配置用于团队演示。面向普通用户开放前，先补用户侧访问控制及用量配额，并在真实域名和真机上验收。
