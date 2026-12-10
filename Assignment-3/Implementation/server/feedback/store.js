import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const defaultFeedbackDatabase = fileURLToPath(new URL('../../../../tmp/a3-maintenance-drafts/drafts.sqlite', import.meta.url));

export function openFeedbackDatabase() {
  const planData = process.env.JISHICHUFA_PLAN_DATA;
  const shared = /\.(?:sqlite|sqlite3|db)$/i.test(planData ?? '') ? planData : null;
  const path = resolve(process.env.JIGO_FEEDBACK_DB ?? process.env.JIGO_MAINTENANCE_DB ?? shared ?? defaultFeedbackDatabase);
  mkdirSync(dirname(path), { recursive: true });
  return new DatabaseSync(path);
}

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function readRecord(row) {
  if (!row) return null;
  const { snapshot_json, ...feedback } = row;
  return { ...feedback, snapshot: JSON.parse(snapshot_json) };
}

export function createFeedbackStore(database) {
  database.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS feedback_submissions (
      submission_key TEXT PRIMARY KEY,
      token_hash BLOB NOT NULL,
      previous_submission_key TEXT REFERENCES feedback_submissions(submission_key),
      plan_id TEXT NOT NULL,
      viewed_version_id TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_hash TEXT,
      state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'saved', 'failed')),
      error_code TEXT,
      feedback_id TEXT UNIQUE,
      issue_type TEXT,
      description TEXT,
      submitted_at TEXT,
      review_state TEXT CHECK (review_state IN ('pending', 'reviewing', 'needs_evidence', 'needs_update', 'resolved')),
      review_revision INTEGER NOT NULL DEFAULT 0,
      review_evidence TEXT,
      review_conclusion TEXT,
      reviewer TEXT,
      reviewed_at TEXT,
      resolution_version_id TEXT,
      CHECK (
        (state = 'pending' AND feedback_id IS NULL AND payload_hash IS NULL AND error_code IS NULL)
        OR (state = 'failed' AND feedback_id IS NULL AND payload_hash IS NOT NULL AND error_code IS NOT NULL)
        OR (state = 'saved' AND feedback_id IS NOT NULL AND payload_hash IS NOT NULL AND error_code IS NULL
          AND issue_type IS NOT NULL AND description IS NOT NULL AND submitted_at IS NOT NULL AND review_state IS NOT NULL)
      )
    ) STRICT;
    CREATE INDEX IF NOT EXISTS feedback_review_queue ON feedback_submissions (review_state, submitted_at DESC)
      WHERE state = 'saved';
  `);

  const register = database.prepare(`
    INSERT INTO feedback_submissions (submission_key, token_hash, previous_submission_key, plan_id, viewed_version_id,
      snapshot_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const readSubmission = database.prepare('SELECT * FROM feedback_submissions WHERE submission_key = ?');
  const save = database.prepare(`
    UPDATE feedback_submissions SET state = 'saved', payload_hash = ?, feedback_id = ?, issue_type = ?, description = ?,
      submitted_at = ?, review_state = 'pending'
    WHERE submission_key = ? AND state = 'pending' RETURNING *
  `);
  const fail = database.prepare(`
    UPDATE feedback_submissions SET state = 'failed', payload_hash = ?, error_code = ?
    WHERE submission_key = ? AND state = 'pending' RETURNING *
  `);
  const reviewFields = `feedback_id, plan_id, viewed_version_id, snapshot_json, issue_type, description, submitted_at,
    review_state, review_revision, review_evidence, review_conclusion, reviewer, reviewed_at, resolution_version_id`;
  const list = database.prepare(`
    SELECT ${reviewFields} FROM feedback_submissions WHERE state = 'saved' ORDER BY submitted_at DESC, feedback_id DESC
  `);
  const readFeedback = database.prepare(`SELECT ${reviewFields} FROM feedback_submissions WHERE feedback_id = ?`);
  const updateReview = database.prepare(`
    UPDATE feedback_submissions SET review_state = ?, review_evidence = ?, review_conclusion = ?, reviewer = ?, reviewed_at = ?,
      resolution_version_id = ?, review_revision = review_revision + 1
    WHERE feedback_id = ? AND review_revision = ? RETURNING ${reviewFields}
  `);

  return {
    register(snapshot, previousKey = null) {
      const key = randomUUID();
      const token = randomBytes(32).toString('base64url');
      register.run(key, digest(token), previousKey, snapshot.plan_id, snapshot.viewed_version_id,
        JSON.stringify(snapshot), new Date().toISOString());
      return { submission_key: key, submission_access: { token } };
    },
    authenticate(key, token) {
      if (!token) return null;
      const row = readSubmission.get(key);
      return row && timingSafeEqual(digest(token), row.token_hash) ? row : null;
    },
    submit(key, body, errorCode) {
      const hash = digest(JSON.stringify(body)).toString('hex');
      // 同一个 UPDATE 同时保存正文和提交结果。并发请求只有一条能写入 pending 记录。
      const updated = errorCode
        ? fail.get(hash, errorCode, key)
        : save.get(hash, `F-${randomUUID()}`, body.issue_type, body.description, new Date().toISOString(), key);
      const row = updated ?? readSubmission.get(key);
      return row?.payload_hash === hash ? row : null;
    },
    list: () => list.all().map(readRecord),
    read: (id) => readRecord(readFeedback.get(id)),
    review(feedback, change, reviewer) {
      return readRecord(updateReview.get(change.state, change.evidence, change.conclusion, reviewer,
        new Date().toISOString(), change.version, feedback.feedback_id, feedback.review_revision));
    },
  };
}
