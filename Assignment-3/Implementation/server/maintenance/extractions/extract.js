import { isObject } from '../../query.js';
import { completeModel } from '../../model.js';

const dateValue = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const clock = (value, quote) => typeof value === 'string'
  && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) && quote.includes(value);
const literal = (value, quote) => typeof value === 'string' && value.length > 0 && quote.includes(value);
const fieldRules = {
  direction: (value, quote) => typeof value === 'string' && value.split(' → ').length === 2
    && value.split(' → ').every(part => literal(part, quote)),
  boarding_point: literal,
  alighting_point: literal,
  effective_from: dateValue,
  effective_until: dateValue,
  operating_days: (value, quote) => value === 'daily' && quote.includes('每天')
    || value === 'weekdays' && /周一(?:至|到|—|–|-)周五|工作日/.test(quote),
  departure_time: clock,
  arrival_time: clock,
  eligibility: (value, quote) => {
    const labels = { student: /学生/, staff: /教职工|教师/, public: /所有人|公众|不限身份/ };
    return isObject(value) && Array.isArray(value.allowed_identity_categories)
      && value.allowed_identity_categories.length > 0
      && value.allowed_identity_categories.every(key => typeof key === 'string'
        && Object.hasOwn(labels, key) && labels[key].test(quote))
      && (value.required_credential == null || literal(value.required_credential, quote));
  },
  reservation: (value, quote) => isObject(value) && (
    value.status === 'not_required' && /无需预约|不用预约|免预约/.test(quote)
    || value.status === 'required' && /须预约|需预约|必须预约|提前预约/.test(quote) && !/无需预约|不用预约|免预约/.test(quote)
  ),
  fare_fen: (value, quote) => Number.isSafeInteger(value) && value >= 0 && (
    (value === 0 && /免费|0\s*元/.test(quote))
    || Array.from(quote.matchAll(/(\d+(?:\.\d{1,2})?)\s*元/g)).some(match => Math.round(Number(match[1]) * 100) === value)
  ),
  luggage: literal,
};

export function verifyExtraction(output, paragraphs) {
  if (!Array.isArray(output.fields)) throw new Error('INVALID_MODEL_OUTPUT');
  const candidates = new Map();
  const conflicts = [];
  const field_issues = [];
  for (const item of output.fields) {
    if (!isObject(item) || typeof item.field !== 'string' || !Object.hasOwn(fieldRules, item.field)) continue;
    const { field, value, evidence_quote, evidence_paragraph } = item;
    const source = paragraphs[evidence_paragraph - 1];
    if (!Number.isSafeInteger(evidence_paragraph) || typeof source !== 'string'
        || typeof evidence_quote !== 'string' || !evidence_quote.trim() || !source.includes(evidence_quote)
        || !fieldRules[field](value, evidence_quote)) {
      field_issues.push({ field, code: 'invalid_evidence', message: '候选值或引用原文未通过检查' });
      continue;
    }
    if (conflicts.some(conflict => conflict.field === field)) continue;
    const entry = { field, value, evidence_quote, evidence_paragraph };
    if (candidates.has(field) && JSON.stringify(candidates.get(field).value) !== JSON.stringify(value)) {
      conflicts.push({ field, candidates: [candidates.get(field), entry] });
      candidates.delete(field);
      continue;
    }
    if (!candidates.has(field)) candidates.set(field, entry);
  }
  const missing_fields = Object.keys(fieldRules).filter(field => !candidates.has(field)
    && !conflicts.some(conflict => conflict.field === field));
  for (const field of missing_fields) {
    if (!field_issues.some(issue => issue.field === field)) {
      field_issues.push({ field, code: 'not_mentioned', message: '原文未提及' });
    }
  }
  return {
    state: missing_fields.length || conflicts.length || field_issues.length ? 'partial' : 'ready',
    fields: [...candidates.values()], missing_fields, conflicts, field_issues,
  };
}

export function createExtractionHandler({ readExtractionSource, model = completeModel }) {
  return async (request, response) => {
    const { draft_id } = request.params;
    const { draft_revision, source_snapshot_id, extraction_operation_id } = request.body ?? {};
    if (!Number.isSafeInteger(draft_revision) || draft_revision < 0
        || ![source_snapshot_id, extraction_operation_id].every(value => typeof value === 'string' && value.trim())) {
      return response.status(400).json({ error_code: 'INVALID_EXTRACTION_REQUEST' });
    }
    const source = await readExtractionSource(draft_id);
    if (!source) return response.status(404).json({ error_code: 'DRAFT_NOT_FOUND' });
    if (source.draft_revision !== draft_revision || source.source_snapshot_id !== source_snapshot_id) {
      return response.status(409).json({ error_code: 'EXTRACTION_SOURCE_CHANGED' });
    }
    const correlation = { draft_id, draft_revision, source_snapshot_id, extraction_operation_id };
    if (!Array.isArray(source.paragraphs) || !source.paragraphs.length
        || !source.paragraphs.every(part => typeof part === 'string')
        || source.paragraphs.join('').length > 8000) {
      return response.status(400).json({ error_code: 'INVALID_EXTRACTION_SOURCE' });
    }
    try {
      const { output } = await model('extract', {
        plan_id: source.plan_id,
        direction: source.direction,
        paragraphs: source.paragraphs,
      });
      const current = await readExtractionSource(draft_id);
      if (current?.draft_revision !== draft_revision || current?.source_snapshot_id !== source_snapshot_id) {
        return response.status(409).json({ error_code: 'EXTRACTION_SOURCE_CHANGED' });
      }
      return response.json({ ...correlation, ...verifyExtraction(output, source.paragraphs) });
    } catch (error) {
      return response.status(error.killed ? 504 : 502).json({
        ...correlation, state: 'failed', fields: [], missing_fields: [], conflicts: [],
        field_issues: [{ field: 'announcement', code: 'extraction_failed', message: '提取失败，可重试或手动录入。' }],
      });
    }
  };
}
