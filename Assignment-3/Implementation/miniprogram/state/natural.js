function createNaturalFlow(queryState, parse) {
  let task = null;
  let sequence = 0;
  const session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

  function cancel() {
    task = null;
  }

  function apply(result) {
    queryState.edit(result.patch);
    task.pending = result.question;
    return result.question ? { question: result.question } : { ready: true, request: result.request };
  }

  function acceptAlternative() {
    if (!task?.alternative || task.revision !== queryState.readRevision()) return { stale: true };
    const result = task.alternative;
    task.alternative = null;
    return apply(result);
  }

  async function send(text, answers) {
    if (task?.request || task?.alternative) return { duplicate: true };
    if (!task?.pending) task = { id: ++sequence, originalText: text, pending: null, request: null };
    const activeTask = task;
    const request = { id: ++sequence, taskId: task.id, revision: queryState.readRevision() };
    const isCurrent = () => task?.id === request.taskId && task.request?.id === request.id &&
      queryState.readRevision() === request.revision;
    task.request = request;
    try {
      const result = await parse({
        text, answers, originalText: activeTask.originalText, form: queryState.readForm(), pending: activeTask.pending,
        correlation: {
          query_id: 'Q-NL-' + session + '-' + activeTask.id,
          request_revision: request.id,
          parse_operation_id: 'parse-' + request.id,
        },
      });
      if (!isCurrent()) return { stale: true };
      if (result.chooseNow) return { chooseNow: true };
      if (result.courseConflict) {
        task.alternative = result.courseConflict;
        task.revision = request.revision;
        return { courseConflict: result.courseConflict };
      }
      return apply(result);
    } catch (error) {
      return isCurrent() ? { error: error.message } : { stale: true };
    } finally {
      if (task?.request === request) task.request = null;
    }
  }

  function reviseAnswer() {
    if (task) task.request = null;
  }

  return { send, cancel, reviseAnswer, acceptAlternative };
}

module.exports = { createNaturalFlow };
