const config = require('../config/runtime');
const { requestJson } = require('./http');
const { request: normal, response: expected } = require('../fixtures/normal');

function createQueryService(settings, client) {
  if (settings.MODE === 'API') {
    return {
      query: (body) => requestJson(client, settings, '/api/v1/queries', 'POST', body),
      health: () => requestJson(client, settings, '/health'),
    };
  }
  if (settings.MODE !== 'MOCK') {
    throw new Error('运行模式须为 API 或 MOCK。');
  }
  return {
    async query(body) {
      const { conditions, query_id, request_revision } = body;
      const matches = JSON.stringify(conditions) === JSON.stringify(normal.conditions);
      if (!matches) {
        throw new Error('MOCK 仅支持固定 normal 样例，请载入样例条件。');
      }
      const response = JSON.parse(JSON.stringify(expected));
      response.query_id = query_id;
      response.request_revision = request_revision;
      response.result_id = 'MOCK-' + query_id;
      response.explanation.result_id = response.result_id;
      response.candidate_outcomes.forEach(({ itinerary }) => { itinerary.query_id = query_id; });
      return response;
    },
    async health() {
      throw new Error('请切换至 API 模式检查服务。');
    },
  };
}

function queryService() {
  return createQueryService(config, wx);
}

module.exports = { createQueryService, queryService };
