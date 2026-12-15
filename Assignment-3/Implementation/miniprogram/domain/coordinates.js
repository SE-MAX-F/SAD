function validCoordinates(latitude, longitude) {
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

// 只在本机比较收录地点的参考点，不把直线距离当作步行路程。
function nearestPlace(point, places) {
  const radians = degrees => degrees * Math.PI / 180;
  const usable = p => p?.coordinate_system === 'GCJ-02' && validCoordinates(p.latitude, p.longitude);
  if (!usable(point)) return null;
  let nearest = null;
  for (const place of places) {
    if (!usable(place)) continue;
    const a = Math.sin(radians(place.latitude - point.latitude) / 2) ** 2 +
      Math.cos(radians(place.latitude)) * Math.cos(radians(point.latitude)) *
      Math.sin(radians(place.longitude - point.longitude) / 2) ** 2;
    const meters = Math.round(12742000 * Math.asin(Math.sqrt(Math.min(a, 1))));
    if (!nearest || nearest.meters > meters) nearest = { name: place.name, meters };
  }
  return nearest;
}

module.exports = { validCoordinates, nearestPlace };
