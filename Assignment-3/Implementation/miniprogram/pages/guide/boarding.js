const { validCoordinates } = require('../../domain/coordinates');

function openPoint(point, origin, navigation) {
  const coords = point?.coordinates;
  if (!point?.name || coords?.coordinate_system !== 'GCJ-02' || !validCoordinates(coords.latitude, coords.longitude)) {
    return Promise.reject(new Error('上车点坐标缺失'));
  }
  return new Promise((resolve, reject) => {
    if (!navigation) {
      wx.openLocation({ latitude: coords.latitude, longitude: coords.longitude,
        name: point.name, address: point.address || '', success: resolve, fail: reject });
      return;
    }
    // 当前页面之间传递所选站点，不把定位写到路由、缓存或分享链接。
    wx.navigateTo({
      url: '/pages/boarding-walk/index',
      success: ({ eventChannel }) => {
        eventChannel.emit('boarding', { point, origin, ...(navigation === 'cycle' ? { mode: 'cycle' } : {}) });
        resolve();
      },
      fail: reject,
    });
  });
}

module.exports = { openPoint };
