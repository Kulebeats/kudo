import { useEffect, useRef, useState } from 'react';
import { ArrowDown16Regular, ArrowUp16Regular, Delete16Regular, Dismiss16Regular, Add16Regular, DismissCircle16Regular, Mic20Regular, MicPulse20Filled } from '@fluentui/react-icons';
import { CLOSE_REASONS, CLOSE_REASON_TEXT, MAX_MORE_REMINDERS, REMINDERS, REMIND_AGAIN, REPEATS, dayLabel, taskAlertMoments, stepProgress, type RemindAgain, type CloseReason, type Reminder, type Repeat, type TaskData, dayInText, LABEL } from '@kudo/shared';
import {
  addStep,
  appendNotes,
  closeWithReason,
  deleteStep,
  deleteTask,
  moveStep,
  moveToBacklog,
  renameStep,
  reopenTask,
  setDone,
  joinNotes,
  toggleStep,
  updateTask,
} from '../data/actions';
import { useTask, type Kind, type List, type Task } from '../data/hooks';
import { useDictation } from '../lib/dictation';
import { closeTask, linkProps } from '../lib/router';
import { useIsPhone } from '../lib/useIsPhone';
import { Button, IconButton, Panel, Switch, Tick } from './index';

const REPEAT_LABEL: Record<Repeat, string> = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
};

/** The device's wall clock, as "HH:MM". */
function localTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** When the reminder will go off, in words. Times already gone today are left out. */
function reminderText(task: Pick<TaskData, 'day' | 'time' | 'evening' | 'reminder' | 'moreReminders' | 'remindAgain'>, today: string, nowTime: string): string {
  const all = taskAlertMoments(task);
  if (!all.length) return 'A reminder needs a day.';
  const ahead = all.filter((m) => m.day > today || (m.day === today && m.time >= nowTime));
  const m = ahead[0] ?? all.at(-1)!;
  const when = `${dayLabel(m.day, today)} at ${m.time}`;
  if (!ahead.length) return `The reminder time has passed: ${when}.`;
  const more = ahead.length - 1;
  return `Reminds you: ${when}${more ? `, then ${more} more ${more === 1 ? 'time' : 'times'}` : ''}.`;
}

const REMINDER_LABEL: Record<Reminder, string> = {
  none: 'None',
  'at-time': 'At the time',
  '10-min': '10 minutes before',
  '30-min': '30 minutes before',
  '1-hour': '1 hour before',
  '2-hours': '2 hours before',
  'day-before': 'The day before',
  '2-days-before': '2 days before',
};

const AGAIN_LABEL: Record<RemindAgain, string> = {
  '30-min': 'Every 30 minutes',
  '1-hour': 'Every hour',
  '3-hours': 'Every 3 hours',
};

/** Links found in notes, shown under them so they open with one tap. */
export function findLinks(text: string): string[] {
  return [...new Set(text.match(/https?:\/\/[^\s<>"')\]]+/g) ?? [])].slice(0, 20);
}

/** Saves a text field when it loses focus (or the panel closes), so typing does not create a change per letter. */
function useDraft(value: string, save: (v: string) => void) {
  const [draft, setDraftState] = useState(value);
  const [focused, setFocusedState] = useState(false);
  const isFocused = useRef(false);
  const setFocused = (v: boolean) => {
    isFocused.current = v;
    setFocusedState(v);
  };
  // The draft as of the last change, read by callbacks that run before React renders again.
  const latest = useRef(value);
  const setDraft = (v: string) => {
    latest.current = v;
    setDraftState(v);
  };
  const pending = useRef<{ draft: string; value: string; save: (v: string) => void } | null>(null);
  useEffect(
    () => () => {
      const p = pending.current;
      if (p && p.draft !== p.value) p.save(p.draft);
    },
    [],
  );
  const props = {
    value: focused ? draft : value,
    onFocus: () => {
      setDraft(value);
      setFocused(true);
      pending.current = { draft: value, value, save };
    },
    onChange: (e: { target: { value: string } }) => {
      setDraft(e.target.value);
      pending.current = { draft: e.target.value, value, save };
    },
    onBlur: () => {
      setFocused(false);
      pending.current = null;
      if (draft !== value) save(draft);
    },
  };
  return {
    props,
    /** Adds to the draft while editing; several calls before a render all count. */
    append: (words: string) => {
      const next = joinNotes(latest.current, words);
      setDraft(next);
      pending.current = { draft: next, value, save };
    },
    isFocused: () => isFocused.current,
  };
}

/** Labels as typed words: "waiting, home" or "@waiting @home". Saved on leaving the box. */
function LabelsRow({ task, onSave }: { task: Task; onSave: (labels: string[]) => void }) {
  const shown = task.labels.map((l) => `@${l}`).join(' ');
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const next = [...new Set(draft.split(/[\s,]+/).map((w) => w.replace(/^@/, '').toLowerCase()).filter((w) => LABEL.test(w)))].slice(0, 10);
    setDraft(null);
    if (next.join(' ') !== task.labels.join(' ')) onSave(next);
  };
  return (
    <div className="drow">
      <label htmlFor="d-labels">Labels</label>
      <input
        id="d-labels"
        type="text"
        className="d-labels"
        placeholder="@waiting @home"
        autoComplete="off"
        value={draft ?? shown}
        onFocus={() => setDraft(shown)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </div>
  );
}

export function TaskDetailsHost({ id, kinds, lists, today }: { id: string | null; kinds: readonly Kind[]; lists: readonly List[]; today: string }) {
  const task = useTask(id);
  const isPhone = useIsPhone();
  // A link to a task that no longer exists (deleted on another device) just closes.
  useEffect(() => {
    if (id && task === null) closeTask();
  }, [id, task]);
  return (
    <Panel kind={isPhone ? 'screen' : 'drawer'} title="Task details" open={!!id && !!task} onClose={closeTask} hideTitle>
      {task && <TaskDetails task={task} kinds={kinds} lists={lists} today={today} />}
    </Panel>
  );
}

function TaskDetails({ task, kinds, lists, today }: { task: Task; kinds: readonly Kind[]; lists: readonly List[]; today: string }) {
  const kind = kinds.find((k) => k.id === task.kindId);
  const list = lists.find((l) => l.id === task.listId);
  const steps = stepProgress(task.steps);
  const save = (fields: Partial<TaskData>, text?: string) => void updateTask(task, fields, text);
  const title = useDraft(task.title, (v) => v.trim() && save({ title: v.trim() }, 'Renamed the task'));
  const notes = useDraft(task.notes, (v) => save({ notes: v }));
  const notesBox = useRef<HTMLTextAreaElement>(null);
  const [closing, setClosing] = useState(false);
  // Spoken notes go into the box while it has focus and are saved with it on leaving. Words that
  // arrive after it lost focus (the browser finishing a phrase) are added to the stored notes.
  const voice = useDictation((phrase) => {
    if (notes.isFocused()) notes.append(phrase);
    else void appendNotes(task.id, phrase);
  });
  const [stepDraft, setStepDraft] = useState('');
  const stepInput = useRef<HTMLInputElement>(null);
  const afterDeadline = task.day && task.deadline && task.day > task.deadline;

  function submitStep() {
    const t = stepDraft.trim();
    if (!t) return;
    setStepDraft('');
    void addStep(task, t.slice(0, 500));
    stepInput.current?.focus();
  }

  return (
    <div className={task.done || task.closed ? 'details done' : 'details'}>
      <div className="d-title">
        <Tick token={kind?.colour ?? 'text3'} checked={task.done} label={task.done ? 'Mark not done' : 'Finish task'} onChange={(d) => void setDone(task, d)} />
        <label className="sr-only" htmlFor="d-title">
          Title
        </label>
        <textarea id="d-title" rows={1} maxLength={500} {...title.props} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())} />
      </div>

      <div className="d-rows">
        <div className="drow">
          <label htmlFor="d-kind">Kind</label>
          <select id="d-kind" value={task.kindId ?? ''} onChange={(e) => save({ kindId: e.target.value || null }, 'Changed the kind')}>
            <option value="">No kind</option>
            {kinds.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </div>
        <div className="drow">
          <label htmlFor="d-list">List</label>
          <select id="d-list" value={task.listId ?? ''} onChange={(e) => save({ listId: e.target.value || null, sectionId: null }, 'Changed the list')}>
            <option value="">No list</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        {list && list.sections.length > 0 && (
          <div className="drow">
            <label htmlFor="d-section">Section</label>
            <select id="d-section" value={task.sectionId ?? ''} onChange={(e) => save({ sectionId: e.target.value || null }, 'Changed the section')}>
              <option value="">No section</option>
              {list.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="drow">
          <span className="label">Important</span>
          <Switch label="Important" checked={task.important} onChange={(on) => save({ important: on }, on ? 'Marked important' : 'No longer important')} />
        </div>
        <LabelsRow task={task} onSave={(labels) => save({ labels }, 'Changed the labels')} />
        <DateRow id="d-day" label="Day" value={task.day} today={today} onChange={(day) => save(day ? { day, backlog: false } : { day: null, time: null, evening: false }, day ? 'Changed the day' : 'Cleared the day')} />
        <div className="drow">
          <label htmlFor="d-time">Time</label>
          <input id="d-time" type="time" value={task.time ?? ''} onChange={(e) => save({ time: e.target.value || null, evening: false, ...(task.day ? {} : { day: today }) }, 'Changed the time')} />
          {task.time && (
            <IconButton label="Clear the time" onClick={() => save({ time: null }, 'Cleared the time')}>
              <Dismiss16Regular />
            </IconButton>
          )}
        </div>
        <DateRow id="d-deadline" label="Deadline" value={task.deadline} today={today} onChange={(deadline) => save({ deadline }, deadline ? 'Changed the deadline' : 'Cleared the deadline')} />
        <div className="drow">
          <label htmlFor="d-repeat">Repeat</label>
          <select id="d-repeat" value={task.repeat ?? ''} onChange={(e) => save({ repeat: (e.target.value || null) as Repeat | null }, 'Changed the repeat')}>
            <option value="">Never</option>
            {REPEATS.map((r) => (
              <option key={r} value={r}>
                {REPEAT_LABEL[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="drow">
          <label htmlFor="d-reminder">Reminder</label>
          <select id="d-reminder" value={task.reminder} onChange={(e) => save({ reminder: e.target.value as Reminder }, 'Changed the reminder')}>
            {REMINDERS.map((r) => (
              <option key={r} value={r}>
                {REMINDER_LABEL[r]}
              </option>
            ))}
          </select>
        </div>
        {task.reminder !== 'none' &&
          task.moreReminders.map((r, i) => (
            <div className="drow sub" key={i}>
              <label htmlFor={`d-also-${i}`}>Also</label>
              <select
                id={`d-also-${i}`}
                value={r}
                onChange={(e) => {
                  const v = e.target.value as Reminder;
                  const next = v === 'none' ? task.moreReminders.filter((_, j) => j !== i) : task.moreReminders.map((x, j) => (j === i ? v : x));
                  save({ moreReminders: [...new Set(next)] }, v === 'none' ? 'Removed a reminder' : 'Changed a reminder');
                }}
              >
                {REMINDERS.map((x) => (
                  <option key={x} value={x} disabled={x !== r && x !== 'none' && (x === task.reminder || task.moreReminders.includes(x))}>
                    {x === 'none' ? 'Remove' : REMINDER_LABEL[x]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        {task.reminder !== 'none' && task.moreReminders.length < MAX_MORE_REMINDERS && (
          <div className="drow sub">
            <button
              type="button"
              className="link d-more"
              onClick={() => {
                const free = REMINDERS.find((x) => x !== 'none' && x !== task.reminder && !task.moreReminders.includes(x));
                if (free) save({ moreReminders: [...task.moreReminders, free] }, 'Added a reminder');
              }}
            >
              Add another reminder
            </button>
          </div>
        )}
        {task.reminder !== 'none' && (
          <div className="drow sub">
            <label htmlFor="d-again">Again until done</label>
            <select
              id="d-again"
              value={task.remindAgain ?? ''}
              onChange={(e) => save({ remindAgain: (e.target.value || null) as RemindAgain | null }, e.target.value ? 'Reminds you again until it’s done' : 'Reminds you once')}
            >
              <option value="">Off</option>
              {REMIND_AGAIN.map((a) => (
                <option key={a} value={a}>
                  {AGAIN_LABEL[a]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {afterDeadline && <p className="d-warn">The planned day is after the deadline.</p>}
      {task.reminder !== 'none' && (
        <p className="cap d-meta">
          {reminderText(task, today, localTime())}
          {task.remindAgain ? ' Comes back until it’s done, up to 10 pm.' : ''}{' '}
          <a className="link" {...linkProps('/settings')}>
            Reminder settings
          </a>
        </p>
      )}

      <section className="d-section" aria-labelledby="d-steps">
        <h3 className="h2" id="d-steps">
          Steps{' '}
          {steps.total > 0 && (
            <span className="cap num" style={{ fontWeight: 400 }}>
              {steps.done}/{steps.total}, {steps.percent}%
            </span>
          )}
        </h3>
        {steps.total > 0 && (
          <div className="bar" role="progressbar" aria-label="Steps done" aria-valuemin={0} aria-valuemax={steps.total} aria-valuenow={steps.done}>
            {task.steps.map((s) => (
              <i key={s.id} className={s.done ? 'on' : undefined} />
            ))}
          </div>
        )}
        {task.steps.map((s, i) => (
          <StepRow key={s.id} task={task} index={i} colour={kind?.colour ?? 'text3'} />
        ))}
        <div className="add-row">
          <Add16Regular style={{ width: 'var(--tick-box)' }} />
          <label className="sr-only" htmlFor="d-newstep">
            Add a step
          </label>
          <input
            id="d-newstep"
            ref={stepInput}
            className="inline-input"
            type="text"
            placeholder="Add a step"
            maxLength={500}
            value={stepDraft}
            onChange={(e) => setStepDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), submitStep())}
            onBlur={submitStep}
          />
        </div>
      </section>

      <section className="d-section" aria-labelledby="d-notes-h">
        <div className="d-notes-head">
          <h3 className="h2" id="d-notes-h">
            <label htmlFor="d-notes">Notes</label>
          </h3>
          {voice.supported && (
            <IconButton
              label={voice.listening ? 'Stop listening' : 'Speak notes'}
              aria-pressed={voice.listening}
              className={voice.listening ? 'mic on' : 'mic'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                notesBox.current?.focus();
                voice.toggle();
              }}
            >
              {voice.listening ? <MicPulse20Filled /> : <Mic20Regular />}
            </IconButton>
          )}
        </div>
        <textarea
          id="d-notes"
          ref={notesBox}
          className="notes"
          maxLength={20000}
          placeholder="Anything worth keeping, links included"
          {...notes.props}
          onBlur={() => {
            voice.stop();
            notes.props.onBlur();
          }}
        />
        {voice.listening && (
          <p className="cap heard" aria-live="polite">
            {voice.interim ? `“${voice.interim}”` : 'Listening. Tap the mic to stop.'}
          </p>
        )}
        {voice.error && (
          <p className="cap field-error" role="alert">
            {voice.error}
          </p>
        )}
        {findLinks(task.notes).length > 0 && (
          <div className="links">
            {findLinks(task.notes).map((href) => (
              <a key={href} href={href} target="_blank" rel="noopener noreferrer">
                {href}
              </a>
            ))}
          </div>
        )}
      </section>

      {task.closed && (
        <div className="d-closed">
          <p>
            Closed {task.closedAt ? dayInText(toYmdLocal(task.closedAt), today) : ''}
            {task.closeReason ? `: ${CLOSE_REASON_TEXT[task.closeReason].toLowerCase()}` : ''}
            {task.closeNote ? `. “${task.closeNote}”` : ''}
          </p>
          <Button onClick={() => void reopenTask(task)}>Reopen</Button>
        </div>
      )}
      {closing && <CloseForm task={task} onDone={() => setClosing(false)} />}
      <div className="d-actions">
        {!task.done && !task.closed && !closing && (
          <Button onClick={() => setClosing(true)}>
            <DismissCircle16Regular /> Close…
          </Button>
        )}
        <Button onClick={() => void moveToBacklog(task, !task.backlog)}>{task.backlog ? 'Move to the plan' : 'Move to backlog'}</Button>
        <Button
          onClick={() => {
            closeTask();
            void deleteTask(task);
          }}
        >
          <Delete16Regular /> Delete
        </Button>
      </div>
      <p className="cap d-meta">
        Added {new Date(task.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
        {task.done && task.doneAt ? `, finished ${dayInText(toYmdLocal(task.doneAt), today)}` : ''}
      </p>
    </div>
  );
}

/** Close without doing: one reason, and a few words if wanted. */
function CloseForm({ task, onDone }: { task: Task; onDone: () => void }) {
  const [reason, setReason] = useState<CloseReason | null>(null);
  const [note, setNote] = useState('');
  return (
    <form
      className="close-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!reason) return;
        void closeWithReason(task, reason, note);
        onDone();
      }}
    >
      <fieldset>
        <legend className="h2">Why close it?</legend>
        {CLOSE_REASONS.map((r) => (
          <label key={r} className="close-reason">
            <input type="radio" name="close-reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
            {CLOSE_REASON_TEXT[r]}
          </label>
        ))}
      </fieldset>
      <label className="sr-only" htmlFor="close-note">
        A few words (optional)
      </label>
      <input
        id="close-note"
        type="text"
        maxLength={500}
        placeholder="A few words, if you like"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="close-actions">
        <Button type="submit" variant="primary" disabled={!reason}>
          Close task
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function toYmdLocal(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function DateRow({ id, label, value, today, onChange }: { id: string; label: string; value: string | null; today: string; onChange: (v: string | null) => void }) {
  return (
    <div className="drow">
      <label htmlFor={id}>
        {label}
        {value && <span className="cap" style={{ marginLeft: 8 }}>{dayLabel(value, today)}</span>}
      </label>
      <input id={id} type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} />
      {value && (
        <IconButton label={`Clear the ${label.toLowerCase()}`} onClick={() => onChange(null)}>
          <Dismiss16Regular />
        </IconButton>
      )}
    </div>
  );
}

function StepRow({ task, index, colour }: { task: Task; index: number; colour: string }) {
  const step = task.steps[index]!;
  const title = useDraft(step.title, (v) => (v.trim() ? void renameStep(task, step.id, v.trim()) : void deleteStep(task, step.id)));
  return (
    <div className={step.done ? 'step done' : 'step'}>
      <Tick token={colour} checked={step.done} label={step.done ? `Mark step “${step.title}” not done` : `Finish step “${step.title}”`} onChange={() => void toggleStep(task, step.id)} />
      <input type="text" aria-label={`Step ${index + 1}`} maxLength={500} {...title.props} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      <span className="tools">
        <IconButton label="Move step up" disabled={index === 0} onClick={() => void moveStep(task, step.id, -1)}>
          <ArrowUp16Regular />
        </IconButton>
        <IconButton label="Move step down" disabled={index === task.steps.length - 1} onClick={() => void moveStep(task, step.id, 1)}>
          <ArrowDown16Regular />
        </IconButton>
        <IconButton label="Delete step" onClick={() => void deleteStep(task, step.id)}>
          <Delete16Regular />
        </IconButton>
      </span>
    </div>
  );
}
