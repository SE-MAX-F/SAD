const { base, alternate, conditions, originals, expectedPlans } = require('../q02/fixture');
const { createQueryService } = require('../../services/query');
const { createQueryState } = require('../../state/query');
const { comparisonView, sortOptions } = require('../../domain/comparison');
const { resultsView, diagnosesView } = require('../../domain/presentation');

const timeoutMs = 15000;
const expectedIds = new Set(expectedPlans);
const originalIds = originals.ranking_by_duration.ranked;

function render(page, patch, cardId) {
  return new Promise(resolve => page.setData(patch, () => {
    page.createSelectorQuery().select('.plan-card').fields({ rect: true, size: true, dataset: true }, node => {
      resolve(Boolean(node && node.width > 0 && node.height > 0 && node.dataset.id === cardId));
    }).exec();
  }));
}

Component({
  data: { view: resultsView(null), sortOptions, mode: 'API', campusShuttles: null, diagnoses: [] },
  lifetimes: {
    attached() { this.q02State = createQueryState(); },
  },
  methods: {
    clearResult() {
      return new Promise(resolve => this.setData({
        view: resultsView(null), diagnoses: [], showLater: false,
      }, resolve));
    },

    async measure(batch, slot) {
      const state = this.q02State;
      const { request } = state.start('manual', { conditions });
      // Offline fixture: keep the normal query path and suppress the optional map side requests.
      delete request.include_access_routes;
      const record = { batch, slot, query_id: request.query_id, outcome: 'failure' };
      let guard;
      let active = true;
      const client = {
        request(options) {
          record.request_at = Date.now();
          return wx.request({ ...options, success(response) {
            if (!active) return;
            record.http_status = response.statusCode;
            record.response_at = Date.now();
            options.success(response);
          } });
        },
      };
      const query = createQueryService({
        MODE: 'API', API_BASE_URL: slot <= 5 ? base : alternate, REQUEST_TIMEOUT_MS: timeoutMs,
      }, client);
      const settled = async () => {
        try {
          const response = await query.query(request);
          if (!active) return;
          record.state = response.overall_state;
          record.response_query_id = response.query_id;
          record.result_id = response.result_id;
          if (!state.complete(request, response) || state.read()?.status !== 'complete') {
            record.outcome = 'incorrect';
            return;
          }
          if (record.state !== 'results') {
            record.outcome = record.state === 'no_match' ? 'no_match' : 'failure';
            return;
          }
          const ranking = response.ranking.ranked;
          const originalOrder = ranking.filter(id => originalIds.includes(id));
          record.ranked_count = ranking.length;
          record.correct_facts = ranking.length === expectedIds.size && new Set(ranking).size === expectedIds.size
            && ranking.every(id => expectedIds.has(id))
            && originalOrder.join() === originalIds.join()
            && response.candidate_outcomes.filter(row => originals.candidates[row.plan_id]).every(row =>
              row.itinerary?.arrive_at === originals.candidates[row.plan_id].arrive_at);
          const context = state.read();
          const view = comparisonView(context, resultsView(context));
          const diagnoses = diagnosesView(context, state.readForm());
          record.cards = view.plans.length;
          record.first_card_id = view.plans[0]?.id;
          const visible = await render(this, { view, diagnoses, showLater: false }, record.first_card_id);
          if (!active) return;
          record.rendered_at = Date.now();
          record.first_card_in_layout = visible;
          record.outcome = visible && record.correct_facts ? 'correct' : 'incorrect';
        } catch (error) {
          if (!active) return;
          record.error = error.message;
          record.outcome = /超时/.test(error.message) ? 'timeout' : 'failure';
        }
      };
      try {
        await Promise.race([settled(), new Promise(resolve => {
          guard = setTimeout(() => { record.outcome = 'timeout'; resolve(); }, timeoutMs);
        })]);
      } finally {
        active = false;
        clearTimeout(guard);
        if (state.read()?.status === 'loading') state.cancel(request);
      }
      record.ended_at = Date.now();
      record.elapsed_ms = (record.rendered_at || record.ended_at) - record.request_at;
      return record;
    },
  },
});
