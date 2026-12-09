import { useState } from 'react';
import { CLOSE_REASON_TEXT, dayInText, fromYmd, planEnd, planInsights, share, toYmd, type Figure } from '@kudo/shared';
import { KindRing } from '../components';
import type { Lookup } from '../components/tasks';
import { usePlan, type Kind, type Task } from '../data/hooks';
import { openTask } from '../lib/router';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function range(start: string, end: string): string {
  const a = fromYmd(start);
  const b = fromYmd(end);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
}

type FigureId = 'finished' | 'dated' | 'onTime' | 'closed';
const FIGURES: { id: FigureId; label: string; of: string }[] = [
  { id: 'finished', label: 'Finished', of: 'tasks in the plan' },
  { id: 'dated', label: 'Planned for a day', of: 'open tasks' },
  { id: 'onTime', label: 'Done by the deadline', of: 'deadlines so far' },
  { id: 'closed', label: 'Closed, not done', of: 'tasks that left the plan' },
];

/** One task in a list of records: its title opens it, with a short note beside it. */
function Record({ task, note }: { task: Task | undefined; note: string }) {
  if (!task) return null;
  return (
    <li className="rec">
      <button type="button" className="rec-title" onClick={() => openTask(task.id)}>
        {task.title}
      </button>
      <span className="cap rec-note">{note}</span>
    </li>
  );
}

function Bar({ f }: { f: Figure }) {
  if (f.tooFew || !f.y) return <span className="ins-bar none" aria-hidden="true" />;
  return (
    <span className="ins-bar" aria-hidden="true">
      <span style={{ width: `${(f.x / f.y) * 100}%` }} />
    </span>
  );
}

/** How this plan is going: one question answered, four figures with the tasks behind them, and lists to act on. */
export function InsightsScreen({ tasks, kinds, look }: { tasks: readonly Task[]; kinds: readonly Kind[]; look: Lookup }) {
  const { today } = look;
  const plan = usePlan(today);
  const ins = planInsights(tasks, plan, today);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const [shown, setShown] = useState<FigureId | null>(null);
  const [allDone, setAllDone] = useState(false);
  const kindName = (id: string | null) => (id && look.kinds.get(id)?.name) || 'No kind';
  const dayNote = (t: Task | undefined) => {
    if (!t) return '';
    if (t.done && t.doneAt) return `Finished ${dayInText(toYmd(new Date(t.doneAt)), today)}`;
    if (t.closed && t.closeReason) return CLOSE_REASON_TEXT[t.closeReason];
    return t.day ? `Planned ${dayInText(t.day, today)}` : 'No day yet';
  };
  const done = allDone ? ins.doneIds : ins.doneIds.slice(0, 10);
  const pickedFig = shown ? ins[shown] : null;
  const known = new Set(kinds.map((k) => k.id));

  return (
    <div className="insights">
      <section className="ins-q" aria-labelledby="ins-q">
        <p className="cap">
          This plan, {range(plan.start, planEnd(plan))} · {ins.ended ? 'ended' : `day ${ins.day} of ${ins.length}`}
        </p>
        <h2 className="ins-question" id="ins-q">
          Is this plan on track?
        </h2>
        <p className="ins-answer">{ins.answer}</p>
      </section>

      <div className="ins-figures">
        {FIGURES.map(({ id, label, of }) => {
          const f = ins[id];
          return (
            <button key={id} type="button" className="ins-fig" aria-pressed={shown === id} aria-controls="ins-records" onClick={() => setShown(shown === id ? null : id)}>
              <span className="ins-label">{label}</span>
              <span className="ins-big">
                <span className="num">{f.x}</span> of <span className="num">{f.y}</span>
              </span>
              <span className="cap">
                {of} · <span className="num">{share(f)}</span>
              </span>
              <Bar f={f} />
              <span className="cap ins-compare">{f.compare}</span>
            </button>
          );
        })}
      </div>

      {pickedFig && shown && (
        <section className="ins-records" id="ins-records" aria-label={`Tasks behind “${FIGURES.find((x) => x.id === shown)!.label}”`}>
          {pickedFig.ids.length ? (
            <ul className="recs">
              {pickedFig.ids.map((id) => (
                <Record key={id} task={byId.get(id)} note={dayNote(byId.get(id))} />
              ))}
            </ul>
          ) : (
            <p className="group-empty">No tasks behind this figure yet.</p>
          )}
        </section>
      )}

      <h2 className="h2 section-title">Watch-list</h2>
      {ins.watch.length ? (
        <ul className="recs">
          {ins.watch.map((w) => (
            <Record key={w.id} task={byId.get(w.id)} note={w.why} />
          ))}
        </ul>
      ) : (
        <p className="group-empty">Nothing late, past its deadline or carried again and again.</p>
      )}

      {ins.byKind.length > 0 && (
        <>
          <h2 className="h2 section-title">By kind</h2>
          <table className="stats wide">
            <thead>
              <tr>
                <th scope="col">Kind</th>
                <td>In plan</td>
                <td>Done</td>
                <td>Open</td>
                <td>Closed</td>
                <td>Done share</td>
              </tr>
            </thead>
            <tbody>
              {ins.byKind.map((k) => (
                <tr key={k.kindId ?? 'none'}>
                  <th scope="row">
                    <KindRing token={(k.kindId && known.has(k.kindId) && look.kinds.get(k.kindId)?.colour) || 'text3'} />
                    {kindName(k.kindId && known.has(k.kindId) ? k.kindId : null)}
                  </th>
                  <td className="num">{k.planned}</td>
                  <td className="num">{k.done}</td>
                  <td className="num">{k.open}</td>
                  <td className="num">{k.closed}</td>
                  <td className="num">{share({ x: k.done, y: k.planned, tooFew: k.planned < 3 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2 className="h2 section-title">Why tasks were closed</h2>
      {ins.reasons.length === 0 ? (
        <p className="group-empty">Nothing closed in this plan. Use “Close…” in a task to close it with a reason.</p>
      ) : (
        <table className="stats">
          <tbody>
            {ins.reasons.map(({ reason, n }) => (
              <tr key={reason}>
                <th scope="row">{CLOSE_REASON_TEXT[reason]}</th>
                <td className="num">{n}</td>
                <td className="num">{share({ x: n, y: ins.closed.x, tooFew: ins.closed.x < 3 })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="h2 section-title">
        Done in this plan <span className="cap num">{ins.doneIds.length}</span>
      </h2>
      {ins.doneIds.length ? (
        <>
          <ul className="recs">
            {done.map((id) => (
              <Record key={id} task={byId.get(id)} note={dayNote(byId.get(id))} />
            ))}
          </ul>
          {!allDone && ins.doneIds.length > 10 && (
            <button type="button" className="link section-note" onClick={() => setAllDone(true)}>
              Show all {ins.doneIds.length}
            </button>
          )}
        </>
      ) : (
        <p className="group-empty">Nothing finished in this plan yet.</p>
      )}

      <p className="cap insights-foot">
        Counts the tasks in this plan: open ones planned up to its last day or with no day, and those finished or closed during it. The backlog is left out
        unless a task was finished in the plan. A share over fewer than three tasks says “Too few yet”. Earlier plans are not compared yet.
      </p>
    </div>
  );
}
