import { CLOSE_REASON_TEXT, PLAN_ID, PREFS_ID, type PrefsData, addDays, dayInText, daysBetween, nextPlanStart, nextRepeatDay, stepProgress, suggestRepeat, toYmd, wrapFields, packingItems, packingPlan, repeatWord, tripKey, mailTask, MAIL_PROVIDER_NAME, SUGGEST_RULE_TEXT, type CalendarEvent, type MailItem, type Suggestion, type SuggestRule, type CloseReason, type PlanData, type Step, type TaskData, type WrapChoice } from '@kudo/shared';
import { change, changeWith, create, db, newId } from './store';
import { showToast } from './undo';
import type { Kind, List, Task, Template, View } from './hooks';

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

/** Applies the wrap-up choices, starts the next plan, and offers one Undo for all of it. */
export async function startNextPlan(plan: PlanData, choices: readonly { task: Task; choice: WrapChoice }[], today: string): Promise<void> {
  const now = Date.now();
  const undo: (() => Promise<unknown>)[] = [];
  for (const { task, choice } of choices) {
    const before = await change('task', task.id, wrapFields(task, choice, now));
    undo.push(() => change('task', task.id, before));
  }
  const start = nextPlanStart(plan, today);
  await change('plan', PLAN_ID, { start, length: plan.length, deleted: false });
  undo.push(() => change('plan', PLAN_ID, { start: plan.start, length: plan.length, deleted: false }));
  const counts = (c: WrapChoice) => choices.filter((x) => x.choice === c).length;
  showToast({
    text: `Started the plan from ${dayInText(start, today)}: ${counts('carry')} carried, ${counts('backlog')} to the backlog, ${counts('drop')} dropped`,
    undo: () => Promise.all(undo.map((u) => u())),
  });
}

export async function setPlanLength(plan: PlanData, length: number): Promise<void> {
  await change('plan', PLAN_ID, { start: plan.start, length, deleted: false });
  showToast({ text: `The plan now runs ${length} days`, undo: () => change('plan', PLAN_ID, { start: plan.start, length: plan.length, deleted: false }) });
}

export async function setPlanStart(plan: PlanData, start: string): Promise<void> {
  await change('plan', PLAN_ID, { start, length: plan.length, deleted: false });
  showToast({ text: 'Moved the plan’s start', undo: () => change('plan', PLAN_ID, { start: plan.start, length: plan.length, deleted: false }) });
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
  if (!done && task.done && task.nextId) {
    // Reopened by hand: the next copy made when it was finished goes again, if it is still untouched.
    await dropNext(task.nextId);
    fields.nextId = null;
  }
  if (done && task.repeat && !task.done) {
    // A repeating task comes back as a fresh copy on its next day; Undo takes both back.
    const today = toYmd(new Date());
    const { copy, day } = await createNext(task, today);
    const before = await change('task', task.id, { ...fields, nextId: copy });
    showToast({
      text: `Finished ${quote(task.title)}. Next on ${dayInText(day, today)}`,
      undo: async () => {
        await change('task', copy, { deleted: true });
        await change('task', task.id, before);
      },
    });
  } else {
    await updateTask(task, fields, done ? `Finished ${quote(task.title)}` : `${quote(task.title)} is open again`);
  }
  if (done && typeof navigator.vibrate === 'function') navigator.vibrate(12);
}

/** Removes a repeating task's next copy, unless it has been finished or closed since. */
async function dropNext(nextId: string): Promise<void> {
  const r = await db.records.get(nextId);
  const t = r?.data as TaskData | undefined;
  if (t && !t.deleted && !t.done && !t.closed) await change('task', nextId, { deleted: true });
}

/** Adds the next copy of a repeating task on its next day, with the deadline moved the same distance. */
async function createNext(t: TaskData, today: string): Promise<{ copy: string; day: string }> {
  const day = nextRepeatDay(t.repeat!, t.day, today);
  const copy = await create('task', {
    ...repeatCopy(t),
    day,
    deadline: t.deadline && t.day ? addDays(t.deadline, daysBetween(t.day, day)) : null,
  });
  return { copy, day };
}

/** The fields a repeating task's next copy keeps: what it is, not how far it got. */
function repeatCopy(t: TaskData): Partial<TaskData> & { title: string } {
  return {
    title: t.title,
    kindId: t.kindId,
    listId: t.listId,
    time: t.time,
    evening: t.evening,
    repeat: t.repeat,
    reminder: t.reminder,
    moreReminders: t.moreReminders,
    remindAgain: t.remindAgain,
    important: t.important,
    labels: t.labels,
    sectionId: t.sectionId,
    notes: t.notes,
    steps: t.steps.map((s) => ({ ...s, id: newId(), done: false })),
  };
}

export async function deleteTask(task: Task): Promise<void> {
  await updateTask(task, { deleted: true }, `Deleted ${quote(task.title)}`);
}

export async function moveToBacklog(task: Task, backlog: boolean): Promise<void> {
  // The kind and the steps stay; only the plan fields are cleared when it goes to the backlog.
  const fields: Partial<TaskData> = backlog ? { backlog: true, day: null, time: null, evening: false } : { backlog: false };
  await updateTask(task, fields, backlog ? `Moved ${quote(task.title)} to the backlog` : `Moved ${quote(task.title)} to the plan`);
}

export async function addTask(fields: Partial<TaskData> & { title: string }, kinds: readonly Kind[], alsoUndo?: () => Promise<unknown>): Promise<string> {
  const id = await create('task', fields);
  const undo = async () => {
    await change('task', id, { deleted: true });
    await alsoUndo?.();
  };
  if (!fields.kindId && kinds.length) {
    // The one-tap kind question: the task is already saved, a tap files it.
    showToast({
      text: `Added ${quote(fields.title)}. Which kind?`,
      undo,
      choices: kinds.map((k) => ({ label: k.name, token: k.colour, run: () => change('task', id, { kindId: k.id }) })),
    });
  } else if (!fields.repeat && (await keepsComingBack(fields.title, id))) {
    // The same title added again and again: offer to make it repeat instead.
    showToast({
      text: `Added ${quote(fields.title)}. You add this often. Make it repeat?`,
      undo,
      choices: (['weekly', 'monthly'] as const).map((r) => ({
        label: r === 'weekly' ? 'Every week' : 'Every month',
        run: () => change('task', id, { repeat: r }),
      })),
    });
  } else {
    showToast({ text: `Added ${quote(fields.title)}`, undo });
  }
  return id;
}

async function keepsComingBack(title: string, newId_: string): Promise<boolean> {
  const key = title.trim().toLowerCase();
  const earlier = (await db.records.where('type').equals('task').toArray())
    .filter((r) => r.id !== newId_ && !(r.data as TaskData).deleted && (r.data as TaskData).title.trim().toLowerCase() === key)
    .map((r) => r.data as TaskData);
  return suggestRepeat(title, earlier);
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
  let reopened: string | null = null;
  let snapshot: TaskData | null = null;
  const before = await changeWith('task', task.id, (cur) => {
    const fields = stepFields(cur, edit(cur.steps));
    finished = fields.done === true;
    if (fields.done === false && cur.nextId) {
      reopened = cur.nextId;
      fields.nextId = null;
    }
    // The task as it is after this edit, so the next copy keeps the edited steps.
    snapshot = { ...cur, ...fields };
    return fields;
  });
  if (reopened) await dropNext(reopened);
  const repeating = finished && snapshot !== null && (snapshot as TaskData).repeat !== null;
  const next = repeating ? await createNext(snapshot!, toYmd(new Date())) : null;
  if (next) await change('task', task.id, { nextId: next.copy });
  const message = finished ? `All steps done. Finished ${quote(task.title)}` : text;
  if (message)
    showToast({
      text: message,
      undo: async () => {
        if (next) await change('task', next.copy, { deleted: true });
        await change('task', task.id, before);
      },
    });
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

// ---- Sections ----

export async function addSection(list: List, name: string): Promise<void> {
  if (list.sections.length >= 30) return;
  await updateList(list, { sections: [...list.sections, { id: newId(), name }] }, `Added the section ${quote(name)}`);
}

export async function renameSection(list: List, sectionId: string, name: string): Promise<void> {
  await updateList(list, { sections: list.sections.map((s) => (s.id === sectionId ? { ...s, name } : s)) }, `Renamed the section to ${quote(name)}`);
}

/** Its tasks stay in the list, with no section. */
export async function removeSection(list: List, sectionId: string): Promise<void> {
  const name = list.sections.find((s) => s.id === sectionId)?.name ?? '';
  await updateList(list, { sections: list.sections.filter((s) => s.id !== sectionId) }, `Removed the section ${quote(name)}. Its tasks stay in the list`);
}

export async function moveSection(list: List, sectionId: string, by: -1 | 1): Promise<void> {
  const at = list.sections.findIndex((s) => s.id === sectionId);
  const to = at + by;
  if (at < 0 || to < 0 || to >= list.sections.length) return;
  const next = [...list.sections];
  [next[at], next[to]] = [next[to]!, next[at]!];
  await updateList(list, { sections: next }, 'Moved the section');
}

// ---- Saved views and templates ----

export async function addView(fields: Partial<Omit<View, 'id'>> & { name: string }): Promise<string> {
  const id = await create('view', fields);
  showToast({ text: `Saved the view ${quote(fields.name)}`, undo: () => change('view', id, { deleted: true }) });
  return id;
}

export async function updateView(view: View, fields: Partial<Omit<View, 'id'>>, text: string): Promise<void> {
  const before = await change('view', view.id, fields);
  showToast({ text, undo: () => change('view', view.id, before) });
}

export async function addTemplate(fields: Partial<Omit<Template, 'id'>> & { name: string }): Promise<string> {
  const id = await create('template', fields);
  showToast({ text: `Added the template ${quote(fields.name)}`, undo: () => change('template', id, { deleted: true }) });
  return id;
}

export async function updateTemplate(template: Template, fields: Partial<Omit<Template, 'id'>>, text?: string): Promise<void> {
  const before = await change('template', template.id, fields);
  if (text) showToast({ text, undo: () => change('template', template.id, before) });
}

/** Adds a template's lines: as one task with them as steps, or as one task each. Planned for today unless it goes to a list. */
export async function applyTemplate(t: Template, today: string, listId: string | null = t.listId): Promise<void> {
  const items = packingItems(t.items);
  const base = { kindId: t.kindId, listId, day: listId ? null : today };
  const ids: string[] = [];
  if (t.asSteps || !items.length) {
    ids.push(await create('task', { ...base, title: t.name, steps: items.map((s) => ({ id: newId(), title: s, done: false })) }));
  } else {
    for (const title of items) ids.push(await create('task', { ...base, title: title.slice(0, 500) }));
  }
  showToast({
    text: ids.length === 1 ? `Added ${quote(t.name)}` : `Added ${ids.length} tasks from ${quote(t.name)}`,
    undo: () => Promise.all(ids.map((id) => change('task', id, { deleted: true }))),
  });
}

/** Changes reminder settings. They sync, so the server sends reminders by them. */
export async function setPrefs(fields: Partial<PrefsData>): Promise<void> {
  await change('prefs', PREFS_ID, fields);
}

// ---- Trips ----

function handled(prefs: PrefsData, key: string): string[] {
  return [...prefs.tripsHandled.filter((k) => k !== key), key].slice(-200);
}

/** Adds a packing task for a trip on the calendar, with the packing list as its steps. */
export async function addPackingList(trip: CalendarEvent, prefs: PrefsData, kinds: readonly Kind[], today: string): Promise<void> {
  const errands = kinds.find((k) => k.id === 'errands') ?? null;
  const title = `Pack for ${trip.title}`.slice(0, 500);
  const id = await create('task', {
    title,
    kindId: errands?.id ?? null,
    ...packingPlan(trip, today),
    notes: `From your calendar: ${trip.title}, ${dayInText(trip.startDay, today)}.`,
    steps: packingItems(prefs.packingList).map((s) => ({ id: newId(), title: s, done: false })),
  });
  const before = prefs.tripsHandled;
  await setPrefs({ tripsHandled: handled(prefs, tripKey(trip)) });
  showToast({
    text: `Added ${quote(title)}`,
    undo: async () => {
      await change('task', id, { deleted: true });
      await setPrefs({ tripsHandled: before });
    },
  });
}

/** Stops offering a packing list for this trip. */
export async function skipTrip(trip: CalendarEvent, prefs: PrefsData): Promise<void> {
  const before = prefs.tripsHandled;
  await setPrefs({ tripsHandled: handled(prefs, tripKey(trip)) });
  showToast({ text: `No packing list for ${quote(trip.title)}`, undo: () => setPrefs({ tripsHandled: before }) });
}

// ---- Suggestions ----

/** Where a task from mail came from, for its notes: sender, subject, preview and a link back. */
function mailNotes(m: MailItem, today: string): string {
  const from = m.from.replace(/\s*<[^>]*>/, '') || 'the sender';
  return [`From ${MAIL_PROVIDER_NAME[m.provider]}: “${m.subject}” from ${from}, ${dayInText(m.receivedDay, today)}.`, m.preview, m.link ? `View the email: ${m.link}` : '']
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 5000);
}

/** Turns one suggestion down. It isn't offered again. */
export async function dismissSuggestion(s: Suggestion, prefs: PrefsData): Promise<void> {
  if (s.rule === 'trip') return skipTrip(s.event, prefs);
  const before = prefs.dismissed;
  await setPrefs({ dismissed: [...before.filter((k) => k !== s.key), s.key].slice(-500) });
  showToast({ text: 'Suggestion turned down', undo: () => setPrefs({ dismissed: before }) });
}

/** Switches a whole kind of suggestion on or off. */
export async function setRule(rule: SuggestRule, on: boolean, prefs: PrefsData, toast = false): Promise<void> {
  const before = prefs.muted;
  await setPrefs({ muted: on ? before.filter((r) => r !== rule) : [...new Set([...before, rule])] });
  if (toast) showToast({ text: `No more suggestions about ${SUGGEST_RULE_TEXT[rule].name.toLowerCase()}`, undo: () => setPrefs({ muted: before }) });
}

/** Does what a suggestion offers. `alt` is its second choice, where it has one (Move to backlog). */
export async function acceptSuggestion(s: Suggestion, prefs: PrefsData, kinds: readonly Kind[], today: string, alt = false): Promise<void> {
  switch (s.rule) {
    case 'deadline':
    case 'stale':
      if (alt) return moveToBacklog(s.task as Task, true);
      return updateTask(s.task, { day: today, backlog: false }, `Planned ${quote(s.task.title)} for today`);
    case 'repeat':
      return updateTask(s.task, { repeat: s.repeat }, `${quote(s.task.title)} repeats ${repeatWord(s.repeat)}`);
    case 'trip':
      return addPackingList(s.event, prefs, kinds, today);
    case 'bill':
    case 'delivery':
    case 'school': {
      const m = s.mail;
      const before = prefs.dismissed;
      await setPrefs({ dismissed: [...before, s.key].slice(-500) });
      const plan = mailTask(m, today);
      const errands = kinds.find((k) => k.id === 'errands')?.id ?? null;
      const notes = mailNotes(m, today);
      await addTask({ ...plan, kindId: s.rule === 'school' ? null : errands, notes }, kinds, () => setPrefs({ dismissed: before }));
      return;
    }
    case 'travel': {
      // A booking in the mail: the same packing list as a trip on the calendar.
      const m = s.mail;
      const before = prefs.dismissed;
      await setPrefs({ dismissed: [...before, s.key].slice(-500) });
      const plan = mailTask(m, today);
      const errands = kinds.find((k) => k.id === 'errands')?.id ?? null;
      const notes = mailNotes(m, today);
      const id = await create('task', {
        ...plan,
        kindId: errands,
        notes,
        steps: packingItems(prefs.packingList).map((t) => ({ id: newId(), title: t, done: false })),
      });
      showToast({
        text: `Added ${quote(plan.title)}`,
        undo: async () => {
          await change('task', id, { deleted: true });
          await setPrefs({ dismissed: before });
        },
      });
      return;
    }
    case 'prep': {
      // Offered once: a finished get-ready task shouldn't bring the suggestion back.
      const before = prefs.dismissed;
      await setPrefs({ dismissed: [...before, s.key].slice(-500) });
      await addTask(
        { title: s.title, ...packingPlan(s.event, today), notes: `From your calendar: ${s.event.title}, ${dayInText(s.event.startDay, today)} at ${s.event.start}.` },
        kinds,
        () => setPrefs({ dismissed: before }),
      );
      return;
    }
  }
}

// ---- Several tasks at once ----

const tasksText = (n: number) => (n === 1 ? '1 task' : `${n} tasks`);

/** Changes several tasks and offers one Undo for all of them. */
export async function changeTasks(tasks: readonly Task[], fields: Partial<TaskData> | ((t: Task) => Partial<TaskData>), text: (n: string) => string): Promise<void> {
  const undo: (() => Promise<unknown>)[] = [];
  for (const t of tasks) {
    const before = await change('task', t.id, typeof fields === 'function' ? fields(t) : fields);
    undo.push(() => change('task', t.id, before));
  }
  if (tasks.length) showToast({ text: text(tasksText(tasks.length)), undo: () => Promise.all(undo.map((u) => u())) });
}

/** Finishes several tasks. Repeating ones come back on their next day, as when finished one by one. */
export async function finishTasks(tasks: readonly Task[]): Promise<void> {
  const today = toYmd(new Date());
  const now = Date.now();
  const open = tasks.filter((t) => !t.done && !t.closed);
  const undo: (() => Promise<unknown>)[] = [];
  for (const t of open) {
    const fields: Partial<TaskData> = { done: true, doneAt: now };
    if (t.repeat) {
      const { copy } = await createNext(t, today);
      fields.nextId = copy;
      undo.push(() => change('task', copy, { deleted: true }));
    }
    const before = await change('task', t.id, fields);
    undo.push(() => change('task', t.id, before));
  }
  if (open.length) showToast({ text: `Finished ${tasksText(open.length)}`, undo: () => Promise.all(undo.map((u) => u())) });
  if (open.length && typeof navigator.vibrate === 'function') navigator.vibrate(12);
}
