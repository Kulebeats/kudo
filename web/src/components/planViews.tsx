import { useState, type DragEvent } from 'react';
import { ChevronLeft20Regular, ChevronRight20Regular } from '@fluentui/react-icons';
import { addDays, dayLabel, fromYmd, mondayOf, planDays, planEnd, rolledFrom, stepProgress, type PlanData } from '@kudo/shared';
import { setDone, updateTask } from '../data/actions';
import type { Kind, Task } from '../data/hooks';
import { linger, unlinger, useLinger } from '../data/linger';
import { openTask } from '../lib/router';
import { IconButton, KindRing, Segmented, Tick } from './index';
import { ByKind, byTimeThenOrder, colourOf, TaskGroup, type Lookup } from './tasks';

export type PlanView = 'list' | 'week' | 'calendar';

const KEY = 'kudo.planView';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function readView(): PlanView {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'week' || v === 'calendar' ? v : 'list';
  } catch {
    return 'list';
  }
}

/** The plan view is a choice per device, so the phone and the PC can each keep their own. */
export function usePlanView(phone: boolean): [PlanView, (v: PlanView) => void] {
  const [view, setView] = useState<PlanView>(readView);
  const set = (v: PlanView) => {
    setView(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* private mode: the choice lasts until the page closes */
    }
  };
  // The phone has no week view: a narrow screen shows the day list instead.
  return [phone && view === 'week' ? 'list' : view, set];
}

export function PlanViewSwitch({ view, phone, onChange }: { view: PlanView; phone: boolean; onChange: (v: PlanView) => void }) {
  const options = phone
    ? ([
        { value: 'list', label: 'Day' },
        { value: 'calendar', label: 'Calendar' },
      ] as const)
    : ([
        { value: 'list', label: 'List' },
        { value: 'week', label: 'Week' },
        { value: 'calendar', label: 'Calendar' },
      ] as const);
  return (
    <div className="view-switch">
      <Segmented label="Plan view" value={view} options={options} onChange={onChange} />
    </div>
  );
}

/** The plan's days in whole weeks from Monday, so every row of the grid lines up. */
export function planWeeks(plan: PlanData): string[][] {
  const first = mondayOf(plan.start);
  const last = planEnd(plan);
  const weeks: string[][] = [];
  for (let d = first; d <= last; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  return weeks;
}

/**
 * The tasks a day shows. Open tasks from earlier days roll into today, so a past day keeps only
 * what was finished on it; today and later show their open and finished tasks.
 */
export function tasksForDay(tasks: readonly Task[], day: string, today: string, lingering: ReadonlySet<string>): Task[] {
  return tasks
    .filter((t) => {
      if (t.backlog || t.closed || t.day === null) return false;
      const open = !t.done || lingering.has(t.id);
      if (day === today) return t.day === today || (open && t.day < today);
      if (day < today) return t.day === day && t.done;
      return t.day === day;
    })
    .sort((a, b) => Number(a.evening) - Number(b.evening) || Number(a.done) - Number(b.done) || byTimeThenOrder(a, b));
}

function shortDate(day: string): string {
  const d = fromYmd(day);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function weekRange(days: readonly string[]): string {
  const a = fromYmd(days[0]!);
  const b = fromYmd(days[days.length - 1]!);
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}` : `${shortDate(days[0]!)} – ${shortDate(days[days.length - 1]!)}`;
}

// The task being dragged. dataTransfer can't be read during dragover, so the id is kept here as well.
let dragging: string | null = null;

/** One task as a small card in a day column: tick, title, and its time or steps. */
function TaskChip({ task, look }: { task: Task; look: Lookup }) {
  const steps = stepProgress(task.steps);
  const meta = [rolledFrom(task, look.today), task.time, task.evening && !task.time ? 'evening' : '', steps.total ? `${steps.done}/${steps.total}` : '']
    .filter(Boolean)
    .join(' · ');
  const toggle = (done: boolean) => {
    if (done) linger(task.id);
    else unlinger(task.id);
    void setDone(task, done);
  };
  return (
    <div
      className={task.done ? 'wchip done' : 'wchip'}
      draggable={!task.done}
      data-task={task.id}
      onDragStart={(e) => {
        dragging = task.id;
        e.dataTransfer.setData('text/plain', task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => {
        dragging = null;
      }}
    >
      <Tick token={colourOf(task, look)} checked={task.done} label={`Finish “${task.title}”`} onChange={toggle} />
      <button type="button" className="wchip-title" aria-label={`Open “${task.title}”`} onClick={() => openTask(task.id)}>
        <span>{task.title}</span>
        {meta && <small className="num">{meta}</small>}
      </button>
    </div>
  );
}

/** A day that takes dropped tasks. Past days don't: a task can't be planned for yesterday. */
function DayColumn({
  day,
  tasks,
  all,
  look,
  plan,
  compact,
}: {
  day: string;
  tasks: readonly Task[];
  all: readonly Task[];
  look: Lookup;
  plan: PlanData;
  compact?: boolean;
}) {
  const [over, setOver] = useState(false);
  const { today } = look;
  const date = fromYmd(day);
  const past = day < today;
  const outside = day < plan.start || day > planEnd(plan);
  const weekend = date.getDay() === 0 || date.getDay() === 6;
  const accept = (e: DragEvent) => {
    if (past || !dragging) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!over) setOver(true);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const id = dragging ?? e.dataTransfer.getData('text/plain');
    dragging = null;
    const task = all.find((t) => t.id === id);
    if (!task || past || task.day === day) return;
    void updateTask(task, { day, backlog: false }, `Planned “${task.title}” for ${dayLabel(day, today).toLowerCase()}`);
  };
  const cls = ['dcol', compact && 'compact', day === today && 'today', past && 'past', outside && 'outside', over && 'over'].filter(Boolean).join(' ');
  return (
    <section
      className={cls}
      id={`day-${day}`}
      aria-label={`${dayLabel(day, today)}, ${shortDate(day)}`}
      data-day={day}
      onDragOver={accept}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <h3 className="dcol-head">
        <b className="num">{date.getDate()}</b>
        {WEEKDAYS[(date.getDay() + 6) % 7]}
        {day === today && <span className="dcol-today">Today</span>}
      </h3>
      <div className="dcol-body">
        {tasks.map((t) => (
          <TaskChip key={t.id} task={t} look={look} />
        ))}
        {tasks.length === 0 && !compact && !past && !weekend && <p className="dcol-empty">Nothing planned</p>}
      </div>
    </section>
  );
}

/** Tasks in the plan with no day yet, as cards that drag onto a day. */
function Unplanned({ tasks, kinds, look }: { tasks: readonly Task[]; kinds: readonly Kind[]; look: Lookup }) {
  if (!tasks.length) return null;
  const groups: { key: string; name: string; colour: string; items: Task[] }[] = [...kinds.map((k) => ({ key: k.id, name: k.name, colour: k.colour as string, items: tasks.filter((t) => t.kindId === k.id) }))];
  const known = new Set(kinds.map((k) => k.id));
  groups.push({ key: 'none', name: 'No kind', colour: 'text3', items: tasks.filter((t) => !t.kindId || !known.has(t.kindId)) });
  return (
    <section className="unplanned" aria-labelledby="unplanned-h">
      <div className="unplanned-head">
        <h2 id="unplanned-h" className="h2">
          Not planned yet <span className="cap num">{tasks.length}</span>
        </h2>
        <span className="cap">Drag a task onto a day.</span>
      </div>
      {groups
        .filter((g) => g.items.length)
        .map((g) => (
          <div key={g.key} className="unplanned-group">
            <h3 className="unplanned-kind">
              <KindRing token={g.colour} />
              {g.name}
            </h3>
            <div className="unplanned-chips">
              {g.items.map((t) => (
                <TaskChip key={t.id} task={t} look={look} />
              ))}
            </div>
          </div>
        ))}
    </section>
  );
}

/** PC: one week of the plan as columns, with the weeks paged; the unplanned tasks wait below. */
export function WeekView({ tasks, plan, look, kinds, undated }: { tasks: readonly Task[]; plan: PlanData; look: Lookup; kinds: readonly Kind[]; undated: readonly Task[] }) {
  const weeks = planWeeks(plan);
  const lingering = new Set(useLinger().keys());
  const current = Math.max(0, weeks.findIndex((w) => w.includes(look.today)));
  const [picked, setPicked] = useState<number | null>(null);
  const index = Math.min(picked ?? current, weeks.length - 1);
  const days = weeks[index]!;
  return (
    <>
      <section className="week" aria-labelledby="week-h">
        <div className="week-head">
          <h2 id="week-h" className="h2">
            {weekRange(days)} <span className="cap">Week {index + 1} of {weeks.length}</span>
          </h2>
          <div className="week-nav">
            <IconButton label="Previous week" disabled={index === 0} onClick={() => setPicked(index - 1)}>
              <ChevronLeft20Regular />
            </IconButton>
            <IconButton label="Next week" disabled={index >= weeks.length - 1} onClick={() => setPicked(index + 1)}>
              <ChevronRight20Regular />
            </IconButton>
          </div>
        </div>
        <div className="dgrid week-grid">
          {days.map((d) => (
            <DayColumn key={d} day={d} tasks={tasksForDay(tasks, d, look.today, lingering)} all={tasks} look={look} plan={plan} />
          ))}
        </div>
      </section>
      <Unplanned tasks={undated} kinds={kinds} look={look} />
    </>
  );
}

/** PC: the whole plan at once, a row per week. */
export function CalendarView({ tasks, plan, look, kinds, undated }: { tasks: readonly Task[]; plan: PlanData; look: Lookup; kinds: readonly Kind[]; undated: readonly Task[] }) {
  const lingering = new Set(useLinger().keys());
  const weeks = planWeeks(plan);
  const days = planDays(plan);
  return (
    <>
      <section className="cal" aria-labelledby="cal-h">
        <div className="week-head">
          <h2 id="cal-h" className="h2">
            {weekRange(days)} <span className="cap">The whole plan</span>
          </h2>
        </div>
        {weeks.map((w) => (
          <div key={w[0]} className="dgrid cal-row">
            {w.map((d) => (
              <DayColumn key={d} day={d} tasks={tasksForDay(tasks, d, look.today, lingering)} all={tasks} look={look} plan={plan} compact />
            ))}
          </div>
        ))}
      </section>
      <Unplanned tasks={undated} kinds={kinds} look={look} />
    </>
  );
}

/** Phone: a two-week grid with a ring per task; tapping a day lists it below. */
export function PhoneCalendar({ tasks, plan, look, kinds, undated }: { tasks: readonly Task[]; plan: PlanData; look: Lookup; kinds: readonly Kind[]; undated: readonly Task[] }) {
  const { today } = look;
  const phases = useLinger();
  const lingering = new Set(phases.keys());
  const weeks = planWeeks(plan);
  const inPlanToday = today >= plan.start && today <= planEnd(plan);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? (inPlanToday ? today : plan.start);
  const dayTasks = tasksForDay(tasks, selected, today, lingering).filter((t) => !t.done || phases.has(t.id));
  return (
    <>
      <section className="pcal" aria-label="Plan calendar">
        <div className="pcal-head" aria-hidden="true">
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="pcal-grid">
          {weeks.flat().map((d) => {
            const open = tasksForDay(tasks, d, today, lingering).filter((t) => !t.done);
            const date = fromYmd(d);
            const cls = ['pcal-day', d === today && 'today', d < today && 'past', (d < plan.start || d > planEnd(plan)) && 'outside'].filter(Boolean).join(' ');
            return (
              <button
                key={d}
                type="button"
                className={cls}
                aria-pressed={d === selected}
                aria-label={`${dayLabel(d, today)}, ${shortDate(d)}: ${open.length} open`}
                onClick={() => setPicked(d)}
              >
                <span className="num">{date.getDate()}</span>
                <span className="pcal-rings" aria-hidden="true">
                  {open.slice(0, 3).map((t) => (
                    <KindRing key={t.id} token={colourOf(t, look)} />
                  ))}
                  {open.length > 3 && <small className="num">+{open.length - 3}</small>}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <TaskGroup
        title={`${dayLabel(selected, today)}, ${shortDate(selected)}`}
        tasks={dayTasks}
        look={look}
        hideDay={selected !== today}
        empty={selected < today ? 'Unfinished tasks from this day are on today.' : 'Nothing planned. Tap Pick day on a task below, or add one with this day.'}
      />
      {undated.length > 0 && (
        <>
          <h2 className="h2 section-title">Not planned yet</h2>
          <ByKind tasks={undated} look={look} kinds={kinds} showPick />
        </>
      )}
    </>
  );
}
