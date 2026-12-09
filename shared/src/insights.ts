import { dayInText, daysBetween, toYmd, type Ymd } from './dates.js';
import { CLOSE_REASONS, CLOSE_REASON_TEXT, type CloseReason, type PlanData, type TaskData } from './model.js';
import { planDayNumber, planEnd } from './plan.js';

/**
 * Insights for the current plan. Every figure keeps the ids of the tasks behind it, so the screen
 * can show the records. A rate over too few tasks says so instead of giving a number.
 */
type TaskLike = TaskData & { id: string };

export const TOO_FEW = 3;

export interface Figure {
  /** "x of y": x tasks out of y. */
  x: number;
  y: number;
  /** True when y is too small for the share to mean much. */
  tooFew: boolean;
  /** One plain line comparing it with something. */
  compare: string;
  ids: string[];
}

export interface KindRow {
  kindId: string | null;
  planned: number;
  done: number;
  open: number;
  closed: number;
}

export interface WatchItem {
  id: string;
  why: string;
  /** Lower comes first. */
  rank: number;
}

export interface PlanInsights {
  day: number;
  length: number;
  ended: boolean;
  /** The plain-sentence answer to "Is this plan on track?". */
  answer: string;
  finished: Figure;
  dated: Figure;
  onTime: Figure;
  closed: Figure;
  byKind: KindRow[];
  reasons: { reason: CloseReason; n: number; ids: string[] }[];
  watch: WatchItem[];
  /** Finished in this plan, newest first. */
  doneIds: string[];
}

const pct = (x: number, y: number) => (y ? Math.round((x / y) * 100) : 0);
const dayOf = (ms: number) => toYmd(new Date(ms));

export function planInsights(all: readonly TaskLike[], plan: PlanData, today: Ymd): PlanInsights {
  const end = planEnd(plan);
  const inPlan = (ms: number | null) => ms !== null && dayOf(ms) >= plan.start && dayOf(ms) <= end;
  const live = all.filter((t) => !t.deleted);
  const done = live.filter((t) => t.done && inPlan(t.doneAt)).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  // A task closed from the backlog never entered the plan.
  const closed = live.filter((t) => !t.done && t.closed && !t.backlog && inPlan(t.closedAt));
  const open = live.filter((t) => !t.done && !t.closed && !t.backlog && (t.day === null || t.day <= end));
  const planned = [...done, ...open];

  const day = Math.min(Math.max(planDayNumber(plan, today), 1), plan.length);
  const ended = today > end;
  const gone = ended ? 100 : pct(day, plan.length);

  const finished: Figure = {
    x: done.length,
    y: planned.length,
    tooFew: planned.length < TOO_FEW,
    compare: ended ? `The plan ended ${dayInText(end, today)}.` : `Day ${day} of ${plan.length}: ${gone}% of the plan has gone.`,
    ids: done.map((t) => t.id),
  };

  const withDay = open.filter((t) => t.day !== null);
  const dated: Figure = {
    x: withDay.length,
    y: open.length,
    tooFew: open.length < TOO_FEW,
    compare: open.length === withDay.length ? 'Every open task has a day.' : `${open.length - withDay.length} open with no day yet.`,
    ids: withDay.map((t) => t.id),
  };

  // Deadlines that have been tested: met by finishing in time, or missed by passing.
  const due = planned.filter((t) => t.deadline !== null && (t.done || t.deadline < today));
  const met = due.filter((t) => t.done && t.doneAt !== null && dayOf(t.doneAt) <= t.deadline!);
  const missedOpen = open.filter((t) => t.deadline !== null && t.deadline < today).length;
  const onTime: Figure = {
    x: met.length,
    y: due.length,
    tooFew: due.length < TOO_FEW,
    compare: missedOpen ? `${missedOpen} open ${missedOpen === 1 ? 'task is' : 'tasks are'} past the deadline.` : 'No open task is past its deadline.',
    ids: met.map((t) => t.id),
  };

  const reasons = CLOSE_REASONS.map((reason) => {
    const ids = closed.filter((t) => t.closeReason === reason).map((t) => t.id);
    return { reason, n: ids.length, ids };
  }).filter((r) => r.n > 0);
  const top = [...reasons].sort((a, b) => b.n - a.n)[0];
  const left = done.length + closed.length;
  const closedFig: Figure = {
    x: closed.length,
    y: left,
    tooFew: left < TOO_FEW,
    compare: top ? `Most often: ${CLOSE_REASON_TEXT[top.reason].toLowerCase()}.` : 'Nothing closed in this plan.',
    ids: closed.map((t) => t.id),
  };

  const kinds = new Map<string | null, KindRow>();
  const row = (k: string | null) => kinds.get(k) ?? kinds.set(k, { kindId: k, planned: 0, done: 0, open: 0, closed: 0 }).get(k)!;
  for (const t of done) {
    row(t.kindId).done++;
    row(t.kindId).planned++;
  }
  for (const t of open) {
    row(t.kindId).open++;
    row(t.kindId).planned++;
  }
  for (const t of closed) row(t.kindId).closed++;

  const watch: WatchItem[] = [];
  for (const t of open) {
    if (t.deadline !== null && t.deadline < today) watch.push({ id: t.id, rank: 0, why: `Deadline passed ${daysBetween(t.deadline, today)} ${daysBetween(t.deadline, today) === 1 ? 'day' : 'days'} ago` });
    else if (t.day !== null && t.day < today && daysBetween(t.day, today) >= 3) watch.push({ id: t.id, rank: 1, why: `Waiting ${daysBetween(t.day, today)} days since its day` });
    else if (t.carried >= 2) watch.push({ id: t.id, rank: 2, why: `Carried into ${t.carried} plans` });
  }
  watch.sort((a, b) => a.rank - b.rank);

  const late = open.filter((t) => t.day !== null && t.day < today).length;
  let answer: string;
  if (planned.length < 5) answer = 'Too few tasks yet to say. As the plan fills, this answers.';
  else if (ended) answer = `The plan has ended with ${done.length} of ${planned.length} done. Wrap it up to start the next one.`;
  else if (pct(done.length, planned.length) + 10 >= gone)
    answer = `Yes. ${pct(done.length, planned.length)}% is done with ${gone}% of the plan gone.`;
  else
    answer = `Behind. ${pct(done.length, planned.length)}% is done with ${gone}% of the plan gone${late ? `, and ${late} ${late === 1 ? 'task is' : 'tasks are'} late` : ''}.`;

  return {
    day,
    length: plan.length,
    ended,
    answer,
    finished,
    dated,
    onTime,
    closed: closedFig,
    byKind: [...kinds.values()].sort((a, b) => b.planned - a.planned),
    reasons,
    watch,
    doneIds: done.map((t) => t.id),
  };
}

export const share = (f: Pick<Figure, 'x' | 'y' | 'tooFew'>): string => (f.tooFew ? 'Too few yet' : `${pct(f.x, f.y)}%`);
