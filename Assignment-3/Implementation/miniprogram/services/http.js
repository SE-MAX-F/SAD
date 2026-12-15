function failureMessage(status, body) {
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (status === 410) return /课表/.test(message) ? '课表已过期，请重新导入。' : '这次查询已过期，请重新查询。';
  if (status === 429) return '操作过于频繁，请稍后再试。';
  if (status === 504) return '等待时间过长，请稍后重试。';
  if (status >= 500) return '服务暂时不可用，请稍后重试。';
  if (message && /[\u4e00-\u9fff]/.test(message) && !/HTTP|\b[A-Z_]{4,}\b|[<>]/i.test(message)) return message;
  return status === 403 ? '这次操作已失效，请返回后重试。' : '暂时无法完成操作，请检查输入后重试。';
}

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
          const error = new Error(failureMessage(response.statusCode, body));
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
