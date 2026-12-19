const config = require('../config/runtime');
const { requestJson } = require('./http');

const call = (path, method, data, token) => requestJson(wx, config, '/api/v1' + path, method, data, token);
const resultPath = (result) => '/results/' + encodeURIComponent(result.result_id);

function explain(result, operationId) {
  return call(resultPath(result) + '/explanations', 'POST', {
    query_id: result.query_id, request_revision: result.request_revision,
    explanation_operation_id: operationId,
    ...(result.sort_views ? { all_sorts: true } : {}),
  }, result.result_access.token);
}

function versionStatus(planId, versionId) {
  return call('/plans/' + encodeURIComponent(planId) + '/versions/' + encodeURIComponent(versionId) + '/status');
}

function guides(result, itineraryId, stepIndex) {
  const step = Number.isInteger(stepIndex) ? '&step_index=' + stepIndex : '';
  return call(resultPath(result) + '/guides?itinerary_id=' + encodeURIComponent(itineraryId) + step,
    'GET', undefined, result.result_access.token);
}

function guideAnswer(result, itineraryId, stepIndex, operationId, question, previousId) {
  return call(resultPath(result) + '/guide-answers', 'POST', {
    query_id: result.query_id, request_revision: result.request_revision, itinerary_id: itineraryId,
    ...(Number.isInteger(stepIndex) ? { step_index: stepIndex } : {}),
    ...(previousId ? { previous_operation_id: previousId } : {}),
    guide_operation_id: operationId, question,
  }, result.result_access.token);
}

function registerFeedback(result, itineraryId, stepIndex, previous) {
  const body = previous ? { previous_submission_key: previous.submission_key } : {
    result_id: result.result_id, itinerary_id: itineraryId,
    ...(Number.isInteger(stepIndex) ? { step_index: stepIndex } : {}),
  };
  return call('/feedback-submissions', 'POST', body,
    previous ? previous.submission_access.token : result.result_access.token);
}

function saveFeedback(submission, data) {
  return call('/feedback', 'POST', { ...data, submission_key: submission.submission_key },
    submission.submission_access.token);
}

function checkFeedback(submission) {
  return call('/feedback-submissions/' + encodeURIComponent(submission.submission_key),
    'GET', undefined, submission.submission_access.token);
}

module.exports = { explain, versionStatus, guides, guideAnswer, registerFeedback, saveFeedback, checkFeedback };
