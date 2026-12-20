const cloudApiUrl = require('./cloud.js');

// 手机开发版、体验版和模拟器可使用演示入口。正式版及无法识别的手机环境不代填。
function previewEnvironment(client) {
  let version;
  try {
    version = client?.getAccountInfoSync?.().miniProgram?.envVersion;
  } catch {
    // 旧版基础库缺少账号信息时，仅保留开发者工具本身的示例。
  }
  const devtools = client?.getDeviceInfo?.().platform === 'devtools';
  return { devtools, preview: version === 'develop' || version === 'trial' || (devtools && !version) };
}

function apiBaseUrl(client) {
  if (cloudApiUrl) return cloudApiUrl;

  const { devtools, preview } = previewEnvironment(client);
  if (preview && !devtools) {
    try {
      // 仅本地联调时生成。入口固定到网关端口，不从扫码参数、对话或请求响应读取。
      const host = require('./phone.local.js');
      const octets = typeof host === 'string' ? host.split('.') : [];
      const [a, b] = octets.map(Number);
      const lan = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127);
      if (lan && octets.length === 4 && octets.every(n => /^(0|[1-9]\d{0,2})$/.test(n) && Number(n) <= 255)) {
        return 'http://' + host + ':3000';
      }
    } catch {
      // 未配置网关时沿用项目默认地址。
    }
  }
  return 'http://127.0.0.1:3000';
}

module.exports = {
  MODE: 'API',
  API_BASE_URL: apiBaseUrl(typeof wx === 'undefined' ? null : wx),
  REQUEST_TIMEOUT_MS: 15000,
  previewEnvironment,
};
