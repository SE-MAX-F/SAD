import { amapRouting } from './amap-routing.js';

export async function handleJourneyPlaces(request, response) {
  response.set('Cache-Control', 'no-store');
  const term = typeof request.query.q === 'string' ? request.query.q.trim() : '';
  if (term.length < 2 || term.length > 40) {
    return response.status(422).json({ message: '请输入 2 至 40 个字的地名或地址。' });
  }
  try {
    return response.json({ places: await amapRouting().places(term) });
  } catch {
    return response.status(503).json({ message: '地点搜索暂时不可用，可直接选择校区或稍后重试。' });
  }
}
