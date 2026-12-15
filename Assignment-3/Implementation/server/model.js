import { fileURLToPath } from 'node:url';
import { runPythonJson } from './query.js';

const service = fileURLToPath(new URL('../ai-service-trial/service.py', import.meta.url));

export async function completeModel(task, data) {
  const result = await runPythonJson(['-B', service], { task, data }, 19_000);
  if (result.error_code || !result.output) throw new Error('MODEL_UNAVAILABLE');
  // 本机联调只核对调用回执，不打印输入、模型正文或凭据。
  if (process.env.JIGO_MODEL_METRICS === '1' && result.receipt) {
    const { model, http_status, elapsed_ms, usage } = result.receipt;
    console.info(JSON.stringify({ task, model, http_status, elapsed_ms, total_tokens: usage?.total_tokens }));
  }
  return result;
}
