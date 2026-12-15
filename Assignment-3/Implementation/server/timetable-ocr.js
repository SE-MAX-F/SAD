import { fileURLToPath } from 'node:url';
import { isObject, runPythonJson } from './query.js';

const script = fileURLToPath(new URL('../timetable-ocr/recognize.py', import.meta.url));
let recognizing = false;

export async function recognizeTimetable(request, response) {
  const { image_base64, context } = request.body ?? {};
  if (typeof image_base64 !== 'string' || !image_base64 || (context !== undefined && !isObject(context))) {
    return response.status(400).json({
      error_code: 'INVALID_OCR_INPUT', message: '请提交 PNG 或 JPEG 截图的 Base64 数据。',
    });
  }
  if (recognizing) return response.status(503).json({ error_code: 'OCR_BUSY', message: '正在识别课表，请稍后重试。' });
  recognizing = true;
  try {
    const output = await runPythonJson(['-B', script], { image_base64, context }, 60_000,
      process.env.JIGO_OCR_PYTHON || 'python');
    if (output.error_code === 'INVALID_OCR_INPUT') return response.status(400).json(output);
    if (output.error_code === 'OCR_DEPENDENCIES_MISSING') {
      return response.status(503).json({ ...output, message: '课表识别组件尚未安装。' });
    }
    return response.json(output);
  } catch (error) {
    return response.status(error.killed ? 504 : 503).json({
      error_code: 'OCR_UNAVAILABLE', message: '截图识别暂未完成，请重试或手动导入课次。',
    });
  } finally {
    recognizing = false;
  }
}
