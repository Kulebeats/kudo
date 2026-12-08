import { CLOSE_REASON_TEXT, stepProgress, type CloseReason, type Step, type TaskData } from '@kudo/shared';
import { change, changeWith, create, newId } from './store';
import { showToast } from './undo';
import type { Kind, List, Task } from './hooks';

// Every change the screens make goes through here, so each one gets its Undo.

function quote(title: string): string {
  return title.length > 40 ? `“${title.slice(0, 38)}…”` : `“${title}”`;
}

/** Changes a task and offers Undo, which puts back exactly the fields changed. */
export async function updateTask(task: Pick<Task, 'id' | 'title'>, fields: Partial<TaskData>, text?: string): Promise<void> {
  const before = await change('task', task.id, fields);
  if (text) showToast({ text, undo: () => change('task', task.id, before) });
}

/** Closes a task without doing it. It leaves the plan, keeps its reason, and can be reopened. */
export async function closeWithReason(task: Pick<Task, 'id' | 'title'>, reason: CloseReason, note: string): Promise<void> {
  await updateTask(
    task,
    { closed: true, closedAt: Date.now(), closeReason: reason, closeNote: note.trim().slice(0, 500) },
    `Closed ${quote(task.title)}: ${CLOSE_REASON_TEXT[reason].toLowerCase()}`,
  );
}

export async function reopenTask(task: Pick<Task, 'id' | 'title'>): Promise<void> {
  await updateTask(task, { closed: false, closedAt: null, closeReason: null, closeNote: '' }, `${quote(task.title)} is open again`);
}

/** Joins spoken words onto notes with a space, so dictation reads as one text. */
export const joinNotes = (notes: string, words: string): string => {
  const before = notes.replace(/\s+$/, '');
  return (before ? `${before} ${words}` : words).slice(0, 20000);
};

/** Adds words to the notes as they are stored right now, so nothing saved just before is lost. */
export async function appendNotes(taskId: string, words: string): Promise<void> {
  await changeWith('task', taskId, (cur) => ({ notes: joinNotes(cur.notes, words) }));
}

export async function setDone(task: Task, done: boolean): Promise<void> {
  const fields: Partial<TaskData> = { done, doneAt: done ? Date.now() : null };
  await updateTask(task, fields, done ? `Finished ${quote(task.title)}` : `${quote(task.title)} is open again`);
  if (done && typeof navigator.vibrate === 'function') navigator.vibrate(12);
}

export async function deleteTask(task: Task): Promise<void> {
  await updateTask(task, { deleted: true }, `Deleted ${quote(task.title)}`);
}

export async function moveToBacklog(task: Task, backlog: boolean): Promise<void> {
  // The kind and the steps stay; only the plan fields are cleared when it goes to the backlog.
  const fields: Partial<TaskData> = backlog ? { backlog: true, day: null, time: null, evening: false } : { backlog: false };
  await updateTask(task, fields, backlog ? `Moved ${quote(task.title)} to the backlog` : `Moved ${quote(task.title)} to the plan`);
}

export async function addTask(fields: Partial<TaskData> & { title: string }, kinds: readonly Kind[]): Promise<string> {
  const id = await create('task', fields);
  const undo = () => change('task', id, { deleted: true });
  if (!fields.kindId && kinds.length) {
    // The one-tap kind question: the task is already saved, a tap files it.
    showToast({
      text: `Added ${quote(fields.title)}. Which kind?`,
      undo,
      choices: kinds.map((k) => ({ label: k.name, token: k.colour, run: () => change('task', id, { kindId: k.id }) })),
    });
  } else {
    showToast({ text: `Added ${quote(fields.title)}`, undo });
  }
  return id;
}

export async function addTasks(all: (Partial<TaskData> & { title: string })[], kinds: readonly Kind[]): Promise<void> {
  if (all.length === 1) {
    await addTask(all[0]!, kinds);
    return;
  }
  const ids: string[] = [];
  for (const fields of all) ids.push(await create('task', fields));
  showToast({ text: `Added ${all.length} tasks`, undo: () => Promise.all(ids.map((id) => change('task', id, { deleted: true }))) });
}

// ---- Steps ----

/** Fields after a change to the steps. Ticking the last open step finishes the task; reopening one reopens it. */
export function stepFields(task: Pick<TaskData, 'done'>, steps: Step[], now = Date.now()): Partial<TaskData> {
  const { done, total } = stepProgress(steps);
  const fields: Partial<TaskData> = { steps };
  if (total > 0 && done === total && !task.done) Object.assign(fields, { done: true, doneAt: now });
  if (task.done && total > 0 && done < total) Object.assign(fields, { done: false, doneAt: null });
  return fields;
}

/** Changes the steps from the task as it is right now on the device, then offers Undo. */
async function editSteps(task: Pick<Task, 'id' | 'title'>, edit: (steps: Step[]) => Step[], text?: string): Promise<void> {
  let finished = false;
  const before = await changeWith('task', task.id, (cur) => {
    const fields = stepFields(cur, edit(cur.steps));
    finished = fields.done === true;
    return fields;
  });
  const message = finished ? `All steps done. Finished ${quote(task.title)}` : text;
  if (message) showToast({ text: message, undo: () => change('task', task.id, before) });
}

export function addStep(task: Task, title: string): Promise<void> {
  return editSteps(task, (steps) => [...steps, { id: newId(), title, done: false }]);
}

export function toggleStep(task: Task, stepId: string): Promise<void> {
  return editSteps(task, (steps) => steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)));
}

export function renameStep(task: Task, stepId: string, title: string): Promise<void> {
  return editSteps(task, (steps) => steps.map((s) => (s.id === stepId ? { ...s, title } : s)));
}

export function deleteStep(task: Task, stepId: string): Promise<void> {
  const step = task.steps.find((s) => s.id === stepId);
  return editSteps(task, (steps) => steps.filter((s) => s.id !== stepId), step ? `Deleted step ${quote(step.title)}` : undefined);
}

export function moveStep(task: Task, stepId: string, by: -1 | 1): Promise<void> {
  return editSteps(task, (list) => {
    const steps = [...list];
    const i = steps.findIndex((s) => s.id === stepId);
    const j = i + by;
    if (i < 0 || j < 0 || j >= steps.length) return list;
    [steps[i], steps[j]] = [steps[j]!, steps[i]!];
    return steps;
  });
}

// ---- Kinds and lists ----

export async function addKind(name: string, colour: Kind['colour'], order: number): Promise<string> {
  const id = await create('kind', { name, colour, order });
  showToast({ text: `Added the kind ${quote(name)}`, undo: () => change('kind', id, { deleted: true }) });
  return id;
}

export async function updateKind(kind: Kind, fields: Partial<Omit<Kind, 'id'>>, text: string): Promise<void> {
  const before = await change('kind', kind.id, fields);
  showToast({ text, undo: () => change('kind', kind.id, before) });
}

export async function addList(name: string, order: number): Promise<string> {
  const id = await create('list', { name, order });
  showToast({ text: `Added the list ${quote(name)}`, undo: () => change('list', id, { deleted: true }) });
  return id;
}

export async function updateList(list: List, fields: Partial<Omit<List, 'id'>>, text: string): Promise<void> {
  const before = await change('list', list.id, fields);
  showToast({ text, undo: () => change('list', list.id, before) });
}
