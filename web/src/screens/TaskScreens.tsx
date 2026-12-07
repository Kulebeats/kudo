import { dayLabel } from '@kudo/shared';
import { EmptyState, KindRing } from '../components';
import { byDayThenOrder, byTimeThenOrder, ByKind, Finished, TableHead, TaskGroup, useVisible, type Lookup } from '../components/tasks';
import type { Kind, List, Task } from '../data/hooks';
import { linkProps } from '../lib/router';

export interface ScreenData {
  tasks: readonly Task[];
  kinds: readonly Kind[];
  lists: readonly List[];
  look: Lookup;
}

/** When on top, what below: today and what is coming, then everything else grouped by kind. */
export function PlanScreen({ tasks, kinds, look }: ScreenData) {
  const { today } = look;
  const planned = useVisible(tasks, (t) => !t.backlog);
  const todays = planned.filter((t) => t.day !== null && t.day <= today).sort(byDayThenOrder);
  const daytime = todays.filter((t) => !t.evening).sort(byTimeThenOrder);
  const evening = todays.filter((t) => t.evening);
  const later = planned.filter((t) => t.day !== null && t.day > today).sort(byDayThenOrder);
  const undated = planned.filter((t) => t.day === null).sort((a, b) => a.order - b.order);
  const days = [...new Set(later.map((t) => t.day!))];

  if (!tasks.some((t) => !t.backlog)) {
    return (
      <EmptyState title="Today is clear">
        Add a task above. Try “call bank fri 3pm”, “pay school fees by thu” or “milk #groceries”.
      </EmptyState>
    );
  }

  return (
    <>
      <TableHead />
      <TaskGroup title="Today" tasks={daytime} look={look} empty="Nothing planned for today." hideDay={false} />
      {evening.length > 0 && <TaskGroup title="This evening" tasks={evening} look={look} />}
      {days.map((d) => (
        <TaskGroup key={d} title={dayLabel(d, today)} tasks={later.filter((t) => t.day === d)} look={look} />
      ))}
      {undated.length > 0 && (
        <>
          <h2 className="h2 section-title">Not planned yet</h2>
          <ByKind tasks={undated} look={look} kinds={kinds} showPick />
        </>
      )}
      <Finished tasks={tasks.filter((t) => !t.backlog)} look={look} />
    </>
  );
}

export function BacklogScreen({ tasks, kinds, look }: ScreenData) {
  const open = useVisible(tasks, (t) => t.backlog).sort((a, b) => a.order - b.order);
  if (!tasks.some((t) => t.backlog)) {
    return <EmptyState title="The backlog is empty">Tasks set aside for later wait here. Add one above, or use “Move to backlog” in a task.</EmptyState>;
  }
  return (
    <>
      <TableHead />
      {open.length ? <ByKind tasks={open} look={look} kinds={kinds} /> : <EmptyState title="Nothing waiting">Everything in the backlog is finished.</EmptyState>}
      <Finished tasks={tasks.filter((t) => t.backlog)} look={look} />
    </>
  );
}

export function KindScreen({ tasks, look, kind }: ScreenData & { kind: Kind }) {
  const mine = tasks.filter((t) => t.kindId === kind.id);
  const planned = useVisible(mine, (t) => !t.backlog).sort(byDayThenOrder);
  const backlog = useVisible(mine, (t) => t.backlog).sort((a, b) => a.order - b.order);
  if (!mine.length) {
    return <EmptyState title={`Nothing in ${kind.name} yet`}>Tasks added here are filed under {kind.name}.</EmptyState>;
  }
  return (
    <>
      <TableHead />
      <TaskGroup title={<><KindRing token={kind.colour} />In the plan</>} tasks={planned} look={look} empty="Nothing open." showPick />
      {backlog.length > 0 && <TaskGroup title="In the backlog" tasks={backlog} look={look} />}
      <Finished tasks={mine} look={look} />
    </>
  );
}

export function ListScreen({ tasks, look, list }: ScreenData & { list: List }) {
  const mine = tasks.filter((t) => t.listId === list.id);
  const open = useVisible(mine, () => true).sort((a, b) => a.order - b.order);
  if (!mine.length) {
    return <EmptyState title="This list is empty">Add items above. From anywhere else, add “#{list.name.replace(/\s+/g, '').toLowerCase()}” to a task.</EmptyState>;
  }
  return (
    <>
      <TableHead />
      <TaskGroup title={list.name} tasks={open} look={look} empty="Everything is ticked." />
      <Finished tasks={mine} look={look} />
      <p className="cap section-note">
        <a className="link" {...linkProps('/lists')}>
          Rename or delete this list
        </a>
      </p>
    </>
  );
}
