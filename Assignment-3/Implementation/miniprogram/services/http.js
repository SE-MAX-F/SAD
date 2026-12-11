function requestJson(client, config, path, method = 'GET', data, token) {
  return new Promise((resolve, reject) => {
    const parseFailure = () => reject(new Error('接口返回的数据格式有误。'));
    client.request({
      url: config.API_BASE_URL.replace(/\/$/, '') + path,
      method,
      data,
      header: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      timeout: config.REQUEST_TIMEOUT_MS,
      success(response) {
        const body = response.data;
        if (response.statusCode < 200 || response.statusCode >= 300) {
          const detail = body && typeof body.message === 'string' ? ' ' + body.message : '';
          const error = new Error('接口返回 HTTP ' + response.statusCode + '。' + detail);
          error.status = response.statusCode;
          error.body = body;
          reject(error);
        } else if (body && typeof body === 'object' && !Array.isArray(body)) {
          resolve(body);
        } else {
          parseFailure();
        }
      },
      fail(error) {
        const timedOut = error && /timeout/i.test(error.errMsg || '');
        reject(new Error(timedOut ? '请求超时，请重试。' : '无法连接查询服务，请检查网络和服务地址。'));
      },
    });
  });
}

module.exports = { requestJson };
