/* The school page uses this same endpoint and X_XQ key for campus selectors. */
(async function () {
  if (location.hostname !== '1.tongji.edu.cn') throw Error('校区字典只能在学校页面读取。');
  try {
  const body = {lang: 'cn', type: 'allChild', keys: ['X_XQ']};
  const authId = localStorage.getItem('activeAuthId');
  if (authId) body.authId = authId;
  const response = await fetch('/api/commonservice/dictionary/query', {
    method: 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(15000),
    headers: {'Content-Type': 'application/json', 'X-Token': sessionStorage.getItem('sessionid') || ''},
    body: JSON.stringify(body)
  });
  if (!response.ok) return {ok: false, http_status: response.status};
  const value = await response.json();
  if (value.code !== 200 || !value.data?.X_XQ) return {ok: false};
  // Only the campus dictionary leaves this page; login credentials stay here.
  return {ok: true, entries: value.data.X_XQ};
  } catch {
    return {ok: false};
  }
})();
