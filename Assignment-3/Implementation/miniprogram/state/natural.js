function createNaturalFlow(queryState, parse) {
  let task = null;
  let sequence = 0;
  const session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

  function cancel() {
    task = null;
  }

  async function send(text) {
    if (task?.request) return { duplicate: true };
    if (!task?.pending) task = { id: ++sequence, originalText: text, pending: null, request: null };
    const activeTask = task;
    const request = { id: ++sequence, taskId: task.id, revision: queryState.readRevision() };
    const isCurrent = () => task?.id === request.taskId && task.request?.id === request.id &&
      queryState.readRevision() === request.revision;
    task.request = request;
    try {
      const result = await parse({
        text, originalText: activeTask.originalText, form: queryState.readForm(), pending: activeTask.pending,
        correlation: {
          query_id: 'Q-NL-' + session + '-' + activeTask.id,
          request_revision: request.id,
          parse_operation_id: 'parse-' + request.id,
        },
      });
      if (!isCurrent()) return { stale: true };
      if (result.chooseNow) return { chooseNow: true };
      if (result.courseConflict) return { courseConflict: result.courseConflict };
      queryState.edit(result.patch);
      activeTask.pending = result.question;
      return result.question ? { question: result.question } : { ready: true, request: result.request };
    } catch (error) {
      return isCurrent() ? { error: error.message } : { stale: true };
    } finally {
      if (task?.request === request) task.request = null;
    }
  }

  function reviseAnswer() {
    if (task) task.request = null;
  }

  return { send, cancel, reviseAnswer };
}

module.exports = { createNaturalFlow };
