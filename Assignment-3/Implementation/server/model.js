import { fileURLToPath } from 'node:url';
import { runPythonJson } from './query.js';

const service = fileURLToPath(new URL('../ai-service-trial/service.py', import.meta.url));

export async function completeModel(task, data) {
  const result = await runPythonJson(['-B', service], { task, data }, 19_000);
  if (result.error_code || !result.output) throw new Error('MODEL_UNAVAILABLE');
  return result;
}
