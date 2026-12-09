import { useState, type ReactNode } from "react";
import { Flag16Filled } from "@fluentui/react-icons";
import {
  CLOSE_REASON_TEXT,
  addDays,
  dayInText,
  dayLabel,
  fromYmd,
  rolledFrom,
  stepProgress,
  type CloseReason,
} from "@kudo/shared";
import { setDone, updateTask } from "../data/actions";
import { isOpen, type Kind, type List, type Task } from "../data/hooks";
import { linger, unlinger, useLinger } from "../data/linger";
import { toggleSelected, useSelected } from "../data/selection";
import { openTask } from "../lib/router";
import { useIsPhone } from "../lib/useIsPhone";
import { RowGestures } from "./rowGestures";
import { byTimeThenOrder } from "./planDays";

export { byTimeThenOrder };
import { Button, Fold, KindRing, Panel, StepBlocks, Tick } from "./index";

export interface Lookup {
  kinds: ReadonlyMap<string, Kind>;
  lists: ReadonlyMap<string, List>;
  today: string;
}

export function makeLookup(
  kinds: readonly Kind[],
  lists: readonly List[],
  today: string,
): Lookup {
  return {
    kinds: new Map(kinds.map((k) => [k.id, k])),
    lists: new Map(lists.map((l) => [l.id, l])),
    today,
  };
}

/** The kind's colour token, or a neutral one when the task has no kind (or its kind was deleted). */
export function colourOf(task: Task, look: Lookup): string {
  return (task.kindId && look.kinds.get(task.kindId)?.colour) || "text3";
}

/** Open tasks first in their order; ticked tasks still lingering stay where they were. */
export function useVisible(
  tasks: readonly Task[],
  filter: (t: Task) => boolean,
): Task[] {
  const phases = useLinger();
  return tasks.filter((t) => filter(t) && (isOpen(t) || phases.has(t.id)));
}


export function byDayThenOrder(a: Task, b: Task): number {
  if (a.day && b.day)
    return a.day.localeCompare(b.day) || byTimeThenOrder(a, b);
  if (a.day) return -1;
  if (b.day) return 1;
  return a.order - b.order;
}

function dayText(task: Task, today: string): string {
  if (!task.day) return "";
  // A late task rolls over into today and says where it came from.
  const rolled = rolledFrom(task, today);
  if (rolled) return rolled;
  const label = dayLabel(task.day, today);
  if (task.time) return `${label} ${task.time}`;
  if (task.evening) return `${label} evening`;
  return label;
}

export function TaskRow({
  task,
  look,
  showPick,
  hideDay,
}: {
  task: Task;
  look: Lookup;
  showPick?: boolean;
  hideDay?: boolean;
}) {
  const phases = useLinger();
  const phase = phases.get(task.id);
  const [picking, setPicking] = useState(false);
  const isPhoneRow = useIsPhone();
  const selected = useSelected();
  const selecting = selected.size > 0;
  const isSelected = selected.has(task.id);
  const steps = stepProgress(task.steps);
  const list = task.listId ? look.lists.get(task.listId) : undefined;
  const late = isOpen(task) && task.day !== null && task.day < look.today;
  const deadlineLate =
    isOpen(task) && task.deadline !== null && task.deadline < look.today;
  const afterDeadline = task.day && task.deadline && task.day > task.deadline;

  function toggle(done: boolean) {
    if (done) linger(task.id);
    else unlinger(task.id);
    void setDone(task, done);
  }

  const day = hideDay ? "" : dayText(task, look.today);
  return (
    <RowGestures task={task} phone={isPhoneRow}>
      <div
        className={[
          "trow",
          task.done && "done",
          task.closed && "closed",
          phase === "leaving" && "leaving",
          isSelected && "selected",
        ]
          .filter(Boolean)
          .join(" ")}
        data-task={task.id}
      >
        <div className="row task">
          {selecting ? (
            <span
              className={`sel-box${isSelected ? " on" : ""}`}
              aria-hidden="true"
              onClick={() => toggleSelected(task.id)}
            />
          ) : task.closed ? (
            <span
              className="closed-mark"
              aria-hidden="true"
              style={{ color: `var(--${colourOf(task, look)})` }}
            >
              <span />
            </span>
          ) : (
            <Tick
              token={colourOf(task, look)}
              checked={task.done}
              label={
                task.done
                  ? `Mark “${task.title}” not done`
                  : `Finish “${task.title}”`
              }
              onChange={toggle}
            />
          )}
          <button
            type="button"
            className="t-open"
            onClick={(e) => {
              // Ctrl, Cmd or Shift and a click picks rows to change together; once picking, a click picks.
              if (selecting || e.ctrlKey || e.metaKey || e.shiftKey) {
                e.preventDefault();
                toggleSelected(task.id);
              } else openTask(task.id);
            }}
            aria-label={
              selecting ? `Select “${task.title}”` : `Open “${task.title}”`
            }
            aria-pressed={selecting ? isSelected : undefined}
          >
            <span className="t-main">
              <span className="t-title">
                {task.important && (
                  <Flag16Filled className="t-flag" aria-label="Important" />
                )}
                {task.title}
                {list && <span className="t-list">{list.name}</span>}
                {task.labels.map((l) => (
                  <span key={l} className="t-list t-label">
                    @{l}
                  </span>
                ))}
              </span>
              <span className="t-meta">
                {task.closed && task.closeReason && (
                  <span>
                    Closed: {CLOSE_REASON_TEXT[task.closeReason].toLowerCase()}
                    {task.closeNote ? `, “${task.closeNote}”` : ""}
                  </span>
                )}
                {day && (
                  <span className={late ? "late" : undefined}>{day}</span>
                )}
                {task.deadline && (
                  <span
                    className={
                      deadlineLate || afterDeadline ? "late" : undefined
                    }
                  >
                    by {dayLabel(task.deadline, look.today)}
                  </span>
                )}
                {steps.total > 0 && (
                  <span className="num">
                    {steps.done}/{steps.total} steps
                  </span>
                )}
                {list && <span>{list.name}</span>}
                {task.labels.length > 0 && (
                  <span>{task.labels.map((l) => `@${l}`).join(" ")}</span>
                )}
                {task.repeat && <span>Repeats</span>}
              </span>
            </span>
            <span className="t-col t-steps num">
              {steps.total > 0 && (
                <>
                  <StepBlocks
                    done={steps.done}
                    total={Math.min(steps.total, 8)}
                  />
                  {steps.done}/{steps.total}
                </>
              )}
            </span>
            <span className={`t-col t-day num${late ? " late" : ""}`}>
              {day}
            </span>
            {showPick && !task.day && !task.done && (
              <span className="t-col t-pick" aria-hidden="true" />
            )}
            <span
              className={`t-col t-due num${deadlineLate || afterDeadline ? " late" : ""}`}
            >
              {task.deadline ? `by ${dayLabel(task.deadline, look.today)}` : ""}
            </span>
          </button>
          {showPick && !task.day && !task.done && !selecting && (
            <button
              type="button"
              className="pick"
              onClick={() => setPicking(true)}
              aria-label={`Pick a day for “${task.title}”`}
            >
              Pick day
            </button>
          )}
        </div>
        {picking && (
          <PickDay
            task={task}
            today={look.today}
            onClose={() => setPicking(false)}
          />
        )}
      </div>
    </RowGestures>
  );
}

/** Next 14 days as a grid, plus any other date. */
export function PickDay({
  task,
  today,
  onClose,
}: {
  task: Task;
  today: string;
  onClose: () => void;
}) {
  const isPhone = useIsPhone();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const pick = (day: string | null) => {
    void updateTask(
      task,
      { day, backlog: false },
      day
        ? `Planned “${task.title}” for ${dayInText(day, today)}`
        : undefined,
    );
    onClose();
  };
  return (
    <Panel
      kind="sheet"
      title={isPhone ? "Pick a day" : `Pick a day for “${task.title}”`}
      open
      onClose={onClose}
    >
      <div className="dg">
        {days.map((d) => {
          const date = fromYmd(d);
          return (
            <button
              key={d}
              type="button"
              className="dgb"
              aria-pressed={task.day === d}
              onClick={() => pick(d)}
              aria-label={dayLabel(d, today)}
            >
              {date.toLocaleDateString("en-GB", { weekday: "short" })}
              <b className="num">{date.getDate()}</b>
            </button>
          );
        })}
      </div>
      <div className="drow" style={{ marginTop: 16 }}>
        <label htmlFor={`other-${task.id}`}>Another date</label>
        <input
          id={`other-${task.id}`}
          type="date"
          defaultValue={task.day ?? ""}
          onChange={(e) => e.target.value && pick(e.target.value)}
        />
      </div>
      <div className="d-actions" style={{ marginTop: 16 }}>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Panel>
  );
}

export function TableHead() {
  return (
    <div className="table-head" aria-hidden="true">
      <span className="grow">Task</span>
      <span className="t-col t-steps">Steps</span>
      <span className="t-col t-day">Day</span>
      <span className="t-col t-due">Deadline</span>
    </div>
  );
}

/** A folding group of rows under a heading, such as a kind or a day. */
/** Important tasks first, the rest keeping their order. */
export function importantFirst(tasks: readonly Task[]): Task[] {
  return [...tasks.filter((t) => t.important), ...tasks.filter((t) => !t.important)];
}

export function TaskGroup(props: {
  title: ReactNode;
  count?: number;
  tasks: readonly Task[];
  look: Lookup;
  showPick?: boolean;
  hideDay?: boolean;
  empty?: string;
  defaultOpen?: boolean;
  /** An id the plan strip jumps to. */
  anchor?: string;
}) {
  if (props.tasks.length === 0 && !props.empty) return null;
  return (
    <section className="group" id={props.anchor}>
      <Fold
        headClassName="fold-head group-head"
        defaultOpen={props.defaultOpen}
        title={
          <>
            {props.title}
            <span className="cap num">{props.count ?? props.tasks.length}</span>
          </>
        }
      >
        {props.tasks.length === 0 ? (
          <p className="group-empty">{props.empty}</p>
        ) : (
          <div className="rows">
            {importantFirst(props.tasks).map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                look={props.look}
                showPick={props.showPick}
                hideDay={props.hideDay}
              />
            ))}
          </div>
        )}
      </Fold>
    </section>
  );
}

/** Groups by kind in the kinds' order, with "No kind" last. */
export function ByKind({
  tasks,
  look,
  kinds,
  showPick,
}: {
  tasks: readonly Task[];
  look: Lookup;
  kinds: readonly Kind[];
  showPick?: boolean;
}) {
  const groups = kinds.map((k) => ({
    key: k.id,
    kind: k as Kind | null,
    tasks: tasks.filter((t) => t.kindId === k.id),
  }));
  const loose = tasks.filter((t) => !t.kindId || !look.kinds.has(t.kindId));
  if (loose.length) groups.push({ key: "none", kind: null, tasks: loose });
  return (
    <>
      {groups
        .filter((g) => g.tasks.length > 0)
        .map((g) => (
          <TaskGroup
            key={g.key}
            title={
              <>
                {g.kind ? (
                  <KindRing token={g.kind.colour} />
                ) : (
                  <KindRing token="text3" />
                )}
                {g.kind?.name ?? "No kind"}
              </>
            }
            tasks={g.tasks}
            look={look}
            showPick={showPick}
          />
        ))}
    </>
  );
}

/** Closed tasks, newest first, folded away, with how many were closed for each reason. */
export function Closed({
  tasks,
  look,
}: {
  tasks: readonly Task[];
  look: Lookup;
}) {
  const closed = tasks
    .filter((t) => t.closed && !t.done)
    .sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
  if (!closed.length) return null;
  return (
    <TaskGroup
      title={
        <>
          Closed
          <span className="cap closed-why">{closeSummary(closed)}</span>
        </>
      }
      count={closed.length}
      tasks={closed.slice(0, 50)}
      look={look}
      hideDay
      defaultOpen={false}
    />
  );
}

/** "3 not needed any more, 1 couldn’t do it", largest first. */
export function closeSummary(
  closed: readonly Pick<Task, "closeReason">[],
): string {
  const counts = new Map<CloseReason, number>();
  for (const t of closed)
    if (t.closeReason)
      counts.set(t.closeReason, (counts.get(t.closeReason) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, n]) => `${n} ${CLOSE_REASON_TEXT[reason].toLowerCase()}`)
    .join(", ");
}

/** Finished tasks, newest first, folded away. */
export function Finished({
  tasks,
  look,
}: {
  tasks: readonly Task[];
  look: Lookup;
}) {
  const phases = useLinger();
  const done = tasks
    .filter((t) => t.done && !phases.has(t.id))
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    .slice(0, 50);
  if (!done.length) return null;
  return (
    <TaskGroup title="Finished" tasks={done} look={look} defaultOpen={false} />
  );
}
