import { readFileSync } from 'node:fs';

const readJson = (relativePath) => JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf8'));
const scheduleCase = readJson('../../query-design/data/expected/04-publish-version-update.json');
const change = scheduleCase.published_change_patch;
const scenario = scheduleCase.shared_query_conditions;
export const feedbackDemoScenario = {
  plan_id: change.target_plan_id,
  conditions: { ...scenario, departure_at: scenario.departure_at.replace('T16:26:', 'T16:20:') },
};
const sourceParagraphs = [
  '嘉定校区至四平路校区定班车，从广楼南侧上车，在赤峰路200号停车场下车。',
  '演示适用期为2026-09-01至2027-01-31，周一至周五运行，既有节假日和调休安排沿用。',
  '调整后16:40发车，预计17:35到达。',
  '在校学生和教职工凭校园一卡通刷卡乘车，无需预约。学生单程票价5元。',
];
export const sampleNotice = sourceParagraphs.join('\n\n');
export const previewConditions = scenario;

function field(field, value, evidence_paragraph, evidence_quote) {
  return { field, value, evidence_paragraph, evidence_quote };
}

const reviewedFields = [
  field('direction', '嘉定校区 → 四平路校区', 1, '嘉定校区至四平路校区'),
  field('boarding_point', '广楼南侧', 1, '从广楼南侧上车'),
  field('alighting_point', '赤峰路200号停车场', 1, '在赤峰路200号停车场下车'),
  field('effective_from', '2026-09-01', 2, '2026-09-01至2027-01-31'),
  field('effective_until', '2027-01-31', 2, '2026-09-01至2027-01-31'),
  field('operating_days', 'weekdays', 2, '周一至周五运行'),
  field('eligibility', { allowed_identity_categories: ['student', 'staff'], required_credential: '校园一卡通' },
    4, '在校学生和教职工凭校园一卡通刷卡乘车'),
  field('reservation', { status: 'not_required' }, 4, '无需预约'),
  field('fare_fen', 500, 4, '学生单程票价5元'),
];
const demoFields = [
  ...reviewedFields,
  field('departure_time', change.updated_trip.to_departure_time, 3, '调整后16:40发车'),
  field('arrival_time', '17:35', 3, '预计17:35到达'),
];

const publishSource = {
  source_snapshot_id: 'SRC-JD-SP-PUBLISH-DEMO',
  title: '嘉定至四平定班车时刻调整',
  publisher: '课程联调演示',
  reference: '期末演示算例 · 发布前后对照',
  paragraphs: sourceParagraphs,
  original: sourceParagraphs.join('\n\n'),
};
const publishDraftId = 'publish-demo';
const samples = [
  { id: 'normal', label: '正常公告' },
  { id: 'missing-eligibility', label: '缺乘车资格' },
  { id: publishDraftId, label: '班次改时与发布' },
];

function publishedExample(sampleName) {
  const { source_snapshot: source, response } = readJson(`./extractions/samples/${sampleName}.json`);
  const fields = Object.fromEntries(response.fields.map(({ field, value }) => [field, value]));
  return {
    plan_id: 'P-DEMO-JD-SP',
    version_id: 'V-DEMO-JD-SP-1',
    origin: fields.boarding_point,
    destination: fields.alighting_point,
    departure_time: fields.departure_time,
    arrival_time: fields.arrival_time,
    source: { ...source, original: source.paragraphs.join('\n\n') },
    review_fields: response.fields,
  };
}

const normal = publishedExample('normal');
const missing = publishedExample('missing-eligibility');
const examples = new Map([
  ['demo', normal], ['normal', normal], ['DRAFT-normal', normal],
  ['missing-eligibility', missing], ['DRAFT-missing-eligibility', missing],
]);

export function createPreviewSamples(runPublish, extractionMode) {
  return {
    async readDraftBase(draftId) {
      if (draftId !== publishDraftId) {
        const sample = examples.get(draftId);
        return sample && { ...sample, preview_samples: samples, extraction_mode: extractionMode };
      }

      const plan = await runPublish({ action: 'read', plan_id: change.target_plan_id });
      if (plan.state !== 'ok') return null;
      const trip = plan.trips.find(({ trip_id }) => [change.updated_trip.from_trip_id,
        change.updated_trip.to_trip_id].includes(trip_id));
      if (!trip) return null;
      return {
        plan_id: plan.plan_id,
        version_id: plan.version_id,
        trip_id: trip.trip_id,
        origin: trip.origin.name,
        destination: trip.destination.name,
        departure_time: trip.departure_time,
        arrival_time: trip.arrival_time,
        source: publishSource,
        review_fields: reviewedFields,
        preview_samples: samples,
        extraction_mode: extractionMode,
        publish_enabled: true,
        preview_query_conditions: scenario,
      };
    },

    sampleModel: extractionMode === 'sample' ? async (_task, { paragraphs }) => {
      const source = [normal, missing].find((item) =>
        JSON.stringify(item.source.paragraphs) === JSON.stringify(paragraphs));
      if (source) return { output: { fields: source.review_fields } };
      if (JSON.stringify(paragraphs) === JSON.stringify(sourceParagraphs)) return { output: { fields: demoFields } };
      throw new Error('NO_EXTRACTION_SAMPLE');
    } : undefined,
  };
}
