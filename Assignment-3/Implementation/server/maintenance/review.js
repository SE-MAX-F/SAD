export const reviewFieldLabels = {
  departure_time: '发车时间',
  arrival_time: '到达时间',
  direction: '行驶方向',
  boarding_point: '上车点',
  alighting_point: '下车点',
  effective_from: '适用期开始',
  effective_until: '适用期结束',
  operating_days: '运行日与例外',
  eligibility: '乘车资格',
  reservation: '预约要求',
  fare_fen: '票价（分）',
  luggage: '行李限制',
};

const optionalFields = {
  reservation: '预约要求未明确。',
  fare_fen: '票价未明确，保留缺项。',
  luggage: '行李限制未明确。',
};
const literalFields = new Set(['departure_time', 'arrival_time', 'boarding_point', 'alighting_point']);
const clockTime = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
const shanghaiDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' });

export function todayInShanghai() {
  return shanghaiDate.format(new Date());
}

export function isClockTime(value) {
  return clockTime.test(value);
}

export function sourceParagraphs(source) {
  if (Array.isArray(source?.paragraphs)) return source.paragraphs;
  return typeof source?.original === 'string' ? [source.original] : [];
}

function emptyField() {
  return { value: '', evidence_quote: '', evidence_paragraph: null };
}

export function reviewFromPublished(published) {
  const fields = Object.fromEntries(Object.keys(reviewFieldLabels).map((field) => [field, emptyField()]));
  fields.boarding_point.value = published.origin ?? '';
  fields.alighting_point.value = published.destination ?? '';
  fields.arrival_time.value = published.arrival_time ?? '';

  for (const candidate of published.review_fields ?? []) {
    if (!Object.hasOwn(fields, candidate.field)) continue;
    let value = candidate.value ?? '';
    if (candidate.field === 'operating_days' && value === 'daily') value = '每天';
    if (candidate.field === 'operating_days' && value === 'weekdays') value = '周一至周五';
    if (typeof value === 'object') value = candidate.evidence_quote;
    fields[candidate.field] = {
      value: String(value ?? ''),
      evidence_quote: candidate.evidence_quote ?? '',
      evidence_paragraph: candidate.evidence_paragraph ?? null,
    };
  }
  return { fields, verified: false, verified_at: null };
}

export function parseReview(input) {
  if (typeof input?.verified !== 'boolean' || !input.fields || Array.isArray(input.fields)
    || typeof input.fields !== 'object') return null;

  const fields = {};
  for (const name of Object.keys(reviewFieldLabels)) {
    const field = input.fields[name] ?? emptyField();
    if (typeof field.value !== 'string' || typeof field.evidence_quote !== 'string'
      || !(field.evidence_paragraph === null || Number.isSafeInteger(field.evidence_paragraph))) return null;
    fields[name] = {
      value: field.value,
      evidence_quote: field.evidence_quote.trim(),
      evidence_paragraph: field.evidence_paragraph,
    };
  }
  return { fields, verified: input.verified };
}

function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function inspectDraft(draft, source, checkedOn) {
  const blockingIssues = [];
  const warnings = [];
  const paragraphs = sourceParagraphs(source);
  const { fields, verified, verified_at: verifiedAt } = draft.review;

  if (!source?.title?.trim() || !source?.publisher?.trim() || !paragraphs.some((p) => p.trim())) {
    blockingIssues.push({ field: 'source', message: '请补齐公告标题、发布方和原文。' });
  }
  for (const [name, label] of Object.entries(reviewFieldLabels)) {
    const { value, evidence_quote: quote, evidence_paragraph: paragraph } = fields[name];
    const sourceText = paragraph > 0 ? paragraphs[paragraph - 1] : undefined;
    if (name === 'eligibility' && (!value.trim() || !quote)) {
      blockingIssues.push({ field: name, message: '缺少乘车资格依据。' });
    } else if (!value.trim()) {
      const warning = optionalFields[name];
      if (warning) warnings.push({ field: name, message: warning });
      else blockingIssues.push({ field: name, message: `请补充${label}。` });
    } else if (!quote || !sourceText?.includes(quote)) {
      blockingIssues.push({ field: name, message: `${label}需要当前公告原文中的依据。` });
    } else if (literalFields.has(name) && !quote.includes(value.trim())) {
      blockingIssues.push({ field: name, message: `${label}与所选原句不一致。` });
    }
  }

  const departure = draft.departure_time;
  const arrival = fields.arrival_time.value;
  for (const [name, time] of [['departure_time', departure], ['arrival_time', arrival]]) {
    if (time.trim() && !isClockTime(time)) {
      blockingIssues.push({ field: name, message: `${reviewFieldLabels[name]}须使用 24 小时制。` });
    }
  }
  if (isClockTime(departure) && isClockTime(arrival) && arrival < departure) {
    blockingIssues.push({ field: 'arrival_time', message: '到达时间早于发车时间。' });
  }

  const start = fields.effective_from.value;
  const end = fields.effective_until.value;
  for (const [name, date] of [['effective_from', start], ['effective_until', end]]) {
    if (date.trim() && !isCalendarDate(date)) {
      blockingIssues.push({ field: name, message: `${reviewFieldLabels[name]}须填写有效的日期（YYYY-MM-DD）。` });
    }
  }
  if (isCalendarDate(start) && isCalendarDate(end)) {
    if (end < start) {
      blockingIssues.push({ field: 'effective_until', message: '适用期结束日期早于开始日期。' });
    } else if (end < checkedOn) {
      blockingIssues.push({ field: 'effective_until', message: '公告适用期已结束。' });
    }
  }

  const { value: fare, evidence_quote: fareQuote } = fields.fare_fen;
  if (fare.trim() && (!/^\d+$/.test(fare) || !Number.isSafeInteger(Number(fare)))) {
    blockingIssues.push({ field: 'fare_fen', message: '票价须填写以分为单位的非负整数。' });
  } else if (fare.trim() && Number(fare) === 0 && !/免费|免收|(?:^|[^\d.])0(?:\.0{1,2})?\s*[元分]/.test(fareQuote)) {
    blockingIssues.push({ field: 'fare_fen', message: '请提供免费依据，未知票价留空。' });
  }
  if (!draft.change_summary.trim()) {
    blockingIssues.push({ field: 'change_summary', message: '请填写变更摘要。' });
  }
  if (!verified || !verifiedAt) {
    blockingIssues.push({ field: 'verified', message: '请核对原文与草稿字段，确认后保存。' });
  }

  return { state: blockingIssues.length ? 'blocked' : 'passed', blocking_issues: blockingIssues, warnings };
}
