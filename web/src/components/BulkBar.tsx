import { useEffect } from 'react';
import { Dismiss20Regular } from '@fluentui/react-icons';
import { addDays } from '@kudo/shared';
import { changeTasks, finishTasks } from '../data/actions';
import type { Kind, List, Task } from '../data/hooks';
import { clearSelected, selectMany, useSelected } from '../data/selection';
import { IconButton } from './index';

/** The tasks shown on the screen right now, in order. Rows in a folded group (finished, closed) are not shown, so not picked. */
function shownIds(): string[] {
  return [...document.querySelectorAll<HTMLElement>('main .trow[data-task]')]
    .filter((el) => !el.closest('.fold.shut') && !el.classList.contains('leaving'))
    .map((el) => el.dataset.task!)
    .filter(Boolean);
}

/**
 * Shows while tasks are selected: one change for all of them, with one Undo. Esc or the cross stops
 * selecting. It sits where the toast does; the toast takes over once a change is made.
 */
export function BulkBar({ tasks, kinds, lists, today, aboveBar }: { tasks: readonly Task[]; kinds: readonly Kind[]; lists: readonly List[]; today: string; aboveBar: boolean }) {
  const selected = useSelected();
  const picked = tasks.filter((t) => selected.has(t.id));
  const count = picked.length;

  useEffect(() => {
    if (!selected.size) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Before anything else that Esc would close, such as focus mode.
      e.stopPropagation();
      clearSelected();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [selected.size]);

  if (!selected.size) return null;

  const run = (f: () => Promise<void>) => () => {
    void f().then(clearSelected);
  };
  const allImportant = count > 0 && picked.every((t) => t.important);
  const shown = shownIds();
  const allShown = shown.length > 0 && shown.every((id) => selected.has(id));

  return (
    <div className={aboveBar ? 'bulk' : 'bulk no-bar'} role="toolbar" aria-label="Change the selected tasks">
      <span className="bulk-count num" aria-live="polite">
        {count} selected
      </span>
      <div className="bulk-actions">
        <button type="button" disabled={!count} onClick={run(() => changeTasks(picked, { day: today, backlog: false }, (n) => `Moved ${n} to today`))}>
          Today
        </button>
        <button type="button" disabled={!count} onClick={run(() => changeTasks(picked, { day: addDays(today, 1), backlog: false }, (n) => `Moved ${n} to tomorrow`))}>
          Tomorrow
        </button>
        <label className="bulk-pick">
          <span>Day…</span>
          <input
            type="date"
            aria-label="Move to a day"
            disabled={!count}
            value=""
            onChange={(e) => {
              const day = e.target.value;
              if (day) run(() => changeTasks(picked, { day, backlog: false }, (n) => `Moved ${n}`))();
            }}
          />
        </label>
        {lists.length > 0 && (
          <select
            aria-label="Move to a list"
            disabled={!count}
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              const list = v === '-' ? null : (lists.find((l) => l.id === v) ?? null);
              run(() => changeTasks(picked, { listId: list?.id ?? null, sectionId: null }, (n) => (list ? `Moved ${n} to ${list.name}` : `Took ${n} out of their list`)))();
            }}
          >
            <option value="">List…</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
            <option value="-">No list</option>
          </select>
        )}
        <select
          aria-label="Change the kind"
          disabled={!count}
          value=""
          onChange={(e) => {
            const kind = kinds.find((k) => k.id === e.target.value);
            if (kind) run(() => changeTasks(picked, { kindId: kind.id }, (n) => `Made ${n} ${kind.name}`))();
          }}
        >
          <option value="">Kind…</option>
          {kinds.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!count}
          onClick={run(() => changeTasks(picked, { important: !allImportant }, (n) => (allImportant ? `${n} no longer important` : `Marked ${n} important`)))}
        >
          {allImportant ? 'Not important' : 'Important'}
        </button>
        <button
          type="button"
          disabled={!count}
          onClick={run(() => changeTasks(picked, { backlog: true, day: null, time: null, evening: false }, (n) => `Moved ${n} to the backlog`))}
        >
          Backlog
        </button>
        <button type="button" disabled={!count} onClick={run(() => finishTasks(picked))}>
          Finish
        </button>
        <button type="button" disabled={!count} onClick={run(() => changeTasks(picked, { deleted: true }, (n) => `Deleted ${n}`))}>
          Delete
        </button>
        {!allShown && (
          <button type="button" onClick={() => selectMany(shown)}>
            Select all
          </button>
        )}
      </div>
      <IconButton label="Stop selecting" className="bulk-close" onClick={clearSelected}>
        <Dismiss20Regular />
      </IconButton>
    </div>
  );
}
