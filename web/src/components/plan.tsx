import { useState } from 'react';
import { addDays, dayLabel, defaultWrapChoice, fromYmd, isWrapUpDue, planDayNumber, planDays, planEnd, type PlanData, type WrapChoice, dayInText } from '@kudo/shared';
import { startNextPlan } from '../data/actions';
import { usePrefs, type Task } from '../data/hooks';
import { linkProps, navigate } from '../lib/router';
import { Button, KindRing, ProgressRing, Segmented } from './index';
import { colourOf, type Lookup } from './tasks';

const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function range(plan: PlanData): string {
  const a = fromYmd(plan.start);
  const b = fromYmd(planEnd(plan));
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
}

/** How far the plan has got: tasks finished inside it out of all it holds. */
export function planProgress(tasks: readonly Task[], plan: PlanData): { done: number; total: number } {
  const start = fromYmd(plan.start).getTime();
  const end = fromYmd(planEnd(plan)).getTime() + 86_400_000;
  const end_ = planEnd(plan);
  let done = 0;
  let total = 0;
  for (const t of tasks) {
    if (t.backlog || t.closed) continue;
    if (t.done) {
      if (t.doneAt !== null && t.doneAt >= start && t.doneAt < end) {
        done++;
        total++;
      }
    } else if (t.day === null || t.day <= end_) total++;
  }
  return { done, total };
}

/** Tasks finished today, for the daily goal. */
export function doneToday(tasks: readonly Task[], today: string): number {
  const start = fromYmd(today).getTime();
  const end = fromYmd(addDays(today, 1)).getTime();
  return tasks.filter((t) => t.done && !t.deleted && t.doneAt !== null && t.doneAt >= start && t.doneAt < end).length;
}

/** The daily goal, in one quiet line: no streaks, no badges, nothing when it is off. */
function DailyGoal({ tasks, today }: { tasks: readonly Task[]; today: string }) {
  const goal = usePrefs().dailyGoal;
  if (!goal) return null;
  const done = doneToday(tasks, today);
  return (
    <p className="cap plan-goal">
      <span aria-hidden="true">
        <ProgressRing done={Math.min(done, goal)} total={goal} size={14} />
      </span>
      {done >= goal ? (
        <>Today’s goal of {goal} is done</>
      ) : (
        <>
          Today <span className="num">{done}</span> of <span className="num">{goal}</span>
        </>
      )}
    </p>
  );
}

/** The plan's days in one strip: open tasks per day, today marked, a tap jumps to the day. */
/** `days` off hides the strip of days, for views that already lay the days out. */
export function PlanStrip({ tasks, plan, look, days = true }: { tasks: readonly Task[]; plan: PlanData; look: Lookup; days?: boolean }) {
  const { today } = look;
  const { done, total } = planProgress(tasks, plan);
  const day = planDayNumber(plan, today);
  const due = isWrapUpDue(plan, today);
  const open = (d: string) => tasks.filter((t) => !t.done && !t.closed && !t.backlog && t.day === d).length;
  return (
    <section className="plan-head" aria-label="This plan">
      <div className="plan-sum">
        <ProgressRing done={done} total={total} />
        <div>
          <p className="plan-count">
            <span className="num">{done}</span> of <span className="num">{total}</span> done
          </p>
          <p className="cap">
            {day > plan.length ? `Plan ended ${dayInText(planEnd(plan), today)}` : day < 1 ? `Starts ${dayInText(plan.start, today)}` : `Day ${day} of ${plan.length}`}, {range(plan)}
          </p>
          <DailyGoal tasks={tasks} today={today} />
        </div>
        <a className={due ? 'btn primary plan-wrap' : 'link plan-wrap'} {...linkProps('/wrap-up')}>
          Wrap up plan
        </a>
      </div>
      {days && (
        <ol className="strip" style={{ gridTemplateColumns: `repeat(${Math.min(plan.length, 14)}, minmax(0, 1fr))` }}>
          {planDays(plan).map((d) => {
            const n = open(d);
            const date = fromYmd(d);
            return (
              <li key={d} className={[d === today && 'today', d < today && 'past'].filter(Boolean).join(' ')}>
                <button
                  type="button"
                  aria-label={`${dayLabel(d, today)}: ${n} open`}
                  onClick={() => document.getElementById(`day-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                >
                  <span className="cap">{WD[date.getDay()]}</span>
                  <span className="num">{date.getDate()}</span>
                  <span className="dots" aria-hidden="true">
                    {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                      <i key={i} />
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

const CHOICES: readonly { value: WrapChoice; label: string }[] = [
  { value: 'carry', label: 'Carry' },
  { value: 'backlog', label: 'Backlog' },
  { value: 'drop', label: 'Drop' },
];

/** The wrap-up: every unfinished task gets Carry, Backlog or Drop, then the next plan starts. */
export function WrapUp({ tasks, plan, look }: { tasks: readonly Task[]; plan: PlanData; look: Lookup }) {
  const end = planEnd(plan);
  const left = tasks.filter((t) => !t.done && !t.closed && !t.backlog && (t.day === null || t.day <= end)).sort((a, b) => a.order - b.order);
  const [picked, setPicked] = useState<Record<string, WrapChoice>>({});
  const choiceOf = (t: Task) => picked[t.id] ?? defaultWrapChoice(t);
  const { done, total } = planProgress(tasks, plan);
  return (
    <div className="wrapup">
      <p className="wrap-lead">
        {done} of {total} done in this plan. {left.length ? `${left.length} still open: choose where each goes.` : 'Nothing is left open.'}
        {!isWrapUpDue(plan, look.today) && ` The plan runs to ${dayInText(end, look.today)}, so this wraps it up early.`}
      </p>
      {left.length > 0 && (
        <ul className="wrap-list">
          {left.map((t) => (
            <li key={t.id} className="wrap-row">
              <KindRing token={colourOf(t, look)} />
              <span className="grow">
                {t.title}
                {t.carried > 0 && <span className="cap"> Carried {t.carried === 1 ? 'once' : `${t.carried} times`}</span>}
              </span>
              <Segmented label={`Where “${t.title}” goes`} value={choiceOf(t)} options={CHOICES} onChange={(v) => setPicked({ ...picked, [t.id]: v })} />
            </li>
          ))}
        </ul>
      )}
      <div className="wrap-actions">
        <Button
          variant="primary"
          onClick={() => {
            void startNextPlan(plan, left.map((t) => ({ task: t, choice: choiceOf(t) })), look.today);
            navigate('/');
          }}
        >
          Start the next plan
        </Button>
        <a className="link" {...linkProps('/')}>
          Not now
        </a>
      </div>
    </div>
  );
}
