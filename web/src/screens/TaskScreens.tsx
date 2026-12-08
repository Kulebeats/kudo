import { CLOSE_REASONS, CLOSE_REASON_TEXT, dayLabel } from '@kudo/shared';
import { useState } from 'react';
import { EmptyState, KindRing } from '../components';
import { byDayThenOrder, byTimeThenOrder, ByKind, Closed, Finished, TableHead, TaskGroup, useVisible, type Lookup } from '../components/tasks';
import { usePlan, type Kind, type List, type Task } from '../data/hooks';
import { PlanStrip, WrapUp } from '../components/plan';
import { CalendarView, PhoneCalendar, PlanViewSwitch, usePlanView, WeekView } from '../components/planViews';
import { DayEvents, TripPrompt } from '../components/events';
import { useEvents } from '../data/calendar';
import { useSuggestions } from '../data/suggest';
import { useIsPhone } from '../lib/useIsPhone';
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
  const plan = usePlan(today);
  const planned = useVisible(tasks, (t) => !t.backlog);
  const todays = planned.filter((t) => t.day !== null && t.day <= today).sort(byDayThenOrder);
  const daytime = todays.filter((t) => !t.evening).sort(byTimeThenOrder);
  const evening = todays.filter((t) => t.evening);
  const later = planned.filter((t) => t.day !== null && t.day > today).sort(byDayThenOrder);
  const undated = planned.filter((t) => t.day === null).sort((a, b) => a.order - b.order);
  const days = [...new Set(later.map((t) => t.day!))];
  const phone = useIsPhone();
  const [view, setView] = usePlanView(phone);
  const { events } = useEvents(today);
  const suggested = useSuggestions(tasks, today).filter((s) => s.rule !== 'trip').length;
  // The PC sidebar counts suggestions; the phone has no sidebar, so the plan says so.
  const trip = (
    <>
      <TripPrompt events={events} today={today} kinds={kinds} />
      {phone && suggested > 0 && (
        <a className="sugg-link link" {...linkProps('/suggested')}>
          {suggested === 1 ? '1 suggestion' : `${suggested} suggestions`}
        </a>
      )}
    </>
  );

  const strip = (
    <>
      <PlanStrip tasks={tasks} plan={plan} look={look} />
      {trip}
    </>
  );
  const views = <PlanViewSwitch view={view} phone={phone} onChange={setView} />;
  if (!tasks.some((t) => !t.backlog)) {
    return (
      <>
        {strip}
        <EmptyState title="Today is clear">
          Add a task above. Try “call bank fri 3pm”, “pay school fees by thu” or “milk #groceries”.
        </EmptyState>
        <DayEvents events={events} day={today} title="On your calendar today" />
      </>
    );
  }

  if (view !== 'list') {
    const Grid = phone ? PhoneCalendar : view === 'week' ? WeekView : CalendarView;
    return (
      <>
        <PlanStrip tasks={tasks} plan={plan} look={look} days={false} />
        {trip}
        {views}
        <Grid tasks={tasks} plan={plan} look={look} kinds={kinds} undated={undated} events={events} />
      </>
    );
  }

  return (
    <>
      {strip}
      {views}
      <TableHead />
      <TaskGroup title="Today" tasks={daytime} look={look} empty="Nothing planned for today." hideDay={false} anchor={`day-${today}`} />
      <DayEvents events={events} day={today} title="On your calendar today" />
      {evening.length > 0 && <TaskGroup title="This evening" tasks={evening} look={look} />}
      {days.map((d) => (
        <TaskGroup key={d} title={dayLabel(d, today)} tasks={later.filter((t) => t.day === d)} look={look} anchor={`day-${d}`} />
      ))}
      {undated.length > 0 && (
        <>
          <h2 className="h2 section-title">Not planned yet</h2>
          <ByKind tasks={undated} look={look} kinds={kinds} showPick />
        </>
      )}
      <Finished tasks={tasks.filter((t) => !t.backlog)} look={look} />
      <Closed tasks={tasks.filter((t) => !t.backlog)} look={look} />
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
      <Closed tasks={tasks.filter((t) => t.backlog)} look={look} />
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
      <Closed tasks={mine} look={look} />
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
      <Closed tasks={mine} look={look} />
      <p className="cap section-note">
        <a className="link" {...linkProps('/lists')}>
          Rename or delete this list
        </a>
      </p>
    </>
  );
}

/** The first real figures: how tasks leave the list, and why closed ones were closed. The full Insights come in 0.8. */
export function InsightsScreen({ tasks, kinds }: ScreenData) {
  const finished = tasks.filter((t) => t.done).length;
  const closed = tasks.filter((t) => t.closed && !t.done);
  const open = tasks.filter((t) => !t.done && !t.closed).length;
  const byReason = CLOSE_REASONS.map((r) => ({ r, n: closed.filter((t) => t.closeReason === r).length })).filter((x) => x.n > 0);
  const byKind = [...kinds.map((k) => ({ name: k.name, id: k.id as string | null })), { name: 'No kind', id: null }]
    .map((k) => ({ ...k, n: closed.filter((t) => t.kindId === k.id || (k.id === null && !kinds.some((x) => x.id === t.kindId))).length }))
    .filter((k) => k.n > 0);
  return (
    <div className="insights">
      <dl className="figures">
        <div>
          <dt>Open</dt>
          <dd className="num">{open}</dd>
        </div>
        <div>
          <dt>Finished</dt>
          <dd className="num">{finished}</dd>
        </div>
        <div>
          <dt>Closed</dt>
          <dd className="num">{closed.length}</dd>
        </div>
      </dl>
      <h2 className="h2 section-title">Why tasks were closed</h2>
      {closed.length === 0 ? (
        <p className="group-empty">Nothing closed yet. Use “Close…” in a task to close it with a reason.</p>
      ) : (
        <table className="stats">
          <tbody>
            {byReason.map(({ r, n }) => (
              <tr key={r}>
                <th scope="row">{CLOSE_REASON_TEXT[r]}</th>
                <td className="num">{n}</td>
                <td className="num">{Math.round((n / closed.length) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {byKind.length > 0 && (
        <>
          <h2 className="h2 section-title">Closed by kind</h2>
          <table className="stats">
            <tbody>
              {byKind.map((k) => (
                <tr key={k.id ?? 'none'}>
                  <th scope="row">{k.name}</th>
                  <td className="num">{k.n}</td>
                  <td className="num">{Math.round((k.n / closed.length) * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="cap insights-foot">Counts every task in KuDo. Figures for each 14-day plan arrive in version 0.8.</p>
    </div>
  );
}

export function WrapUpScreen({ tasks, look }: ScreenData) {
  const plan = usePlan(look.today);
  return <WrapUp tasks={tasks} plan={plan} look={look} />;
}

/** Finds tasks by their title, notes or steps. Open ones first, then finished and closed. */
export function SearchScreen({ tasks, look }: ScreenData) {
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? tasks.filter((t) => {
        const text = `${t.title} ${t.notes} ${t.steps.map((s) => s.title).join(' ')}`.toLowerCase();
        return words.every((w) => text.includes(w));
      })
    : [];
  const open = hits.filter((t) => !t.done && !t.closed).sort(byDayThenOrder);
  const rest = hits.filter((t) => t.done || t.closed).sort((a, b) => (b.doneAt ?? b.closedAt ?? 0) - (a.doneAt ?? a.closedAt ?? 0));
  return (
    <>
      <div className="search-box">
        <label className="sr-only" htmlFor="search-input">
          Search tasks
        </label>
        <input
          id="search-input"
          type="search"
          autoFocus
          autoComplete="off"
          placeholder="Search titles, notes and steps"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && (query ? setQuery('') : history.back())}
        />
      </div>
      {words.length > 0 && hits.length === 0 && <p className="group-empty">Nothing matches “{query.trim()}”.</p>}
      {open.length > 0 && <TaskGroup title="Open" tasks={open.slice(0, 100)} count={open.length} look={look} />}
      {rest.length > 0 && <TaskGroup title="Finished or closed" tasks={rest.slice(0, 50)} count={rest.length} look={look} defaultOpen={open.length === 0} />}
    </>
  );
}
