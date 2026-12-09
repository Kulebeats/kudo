import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { deleteTask, moveToBacklog, setDone } from '../data/actions';
import type { Task } from '../data/hooks';
import { linger } from '../data/linger';
import { toggleSelected, useSelected } from '../data/selection';
import { openTask } from '../lib/router';

const SWIPE = 80;
/** Holding a row this long on the phone selects it. */
const HOLD_MS = 450;

/**
 * Phone: swipe a row right to finish it, left to send it to the backlog (or back to the plan).
 * Phone: hold a row to start selecting several.
 * PC: right-click a row for a short menu.
 */
export function RowGestures({ task, phone, children }: { task: Task; phone: boolean; children: ReactNode }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [dx, setDx] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const active = !task.done && !task.closed;
  const selecting = useSelected().size > 0;
  const hold = useRef<number | null>(null);
  /** When a hold last selected this row; the click that ends that hold is swallowed. */
  const held = useRef(0);
  const holdAt = useRef({ x: 0, y: 0 });
  const stopHold = () => {
    if (hold.current !== null) window.clearTimeout(hold.current);
    hold.current = null;
  };
  useEffect(() => stopHold, []);

  // The menu is portalled to <body> so a view's fade-in transform can't shift it.
  // Keep the menu on screen: flip it above or left of the pointer when it would run past an edge.
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!menu || !el) return;
    const { width, height } = el.getBoundingClientRect();
    const pad = 8;
    let x = menu.x;
    let y = menu.y;
    if (x + width > window.innerWidth - pad) x = Math.max(pad, x - width);
    if (y + height > window.innerHeight - pad) y = Math.max(pad, y - height);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const down = (e: ReactPointerEvent) => {
    held.current = 0;
    stopHold();
    if (!phone || e.pointerType === 'mouse') return;
    holdAt.current = { x: e.clientX, y: e.clientY };
    hold.current = window.setTimeout(() => {
      hold.current = null;
      held.current = Date.now();
      start.current = null;
      setDx(0);
      toggleSelected(task.id);
      if (typeof navigator.vibrate === 'function') navigator.vibrate(10);
    }, HOLD_MS);
    // While selecting, a row does not swipe.
    if (active && !selecting) start.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: ReactPointerEvent) => {
    if (Math.abs(e.clientX - holdAt.current.x) > 8 || Math.abs(e.clientY - holdAt.current.y) > 8) stopHold();
    if (!start.current) return;
    const x = e.clientX - start.current.x;
    const y = e.clientY - start.current.y;
    if (Math.abs(y) > Math.abs(x) && Math.abs(dx) < 8) {
      start.current = null;
      setDx(0);
      return;
    }
    setDx(Math.max(-120, Math.min(120, x)));
  };
  const up = () => {
    stopHold();
    if (!start.current) return;
    start.current = null;
    if (dx >= SWIPE) {
      linger(task.id);
      void setDone(task, true);
    } else if (dx <= -SWIPE) void moveToBacklog(task, !task.backlog);
    setDx(0);
  };

  const run = (f: () => unknown) => () => {
    setMenu(null);
    void f();
  };

  return (
    <div
      className={dx > 0 ? 'swipe right' : dx < 0 ? 'swipe left' : 'swipe'}
      data-hint={dx >= SWIPE ? 'Finish' : dx <= -SWIPE ? (task.backlog ? 'To the plan' : 'To the backlog') : ''}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        stopHold();
        start.current = null;
        setDx(0);
      }}
      onClickCapture={(e) => {
        // The tap that ends a hold only selects; it does not also open the task.
        const recent = Date.now() - held.current < 1500;
        held.current = 0;
        if (!recent) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onContextMenu={(e) => {
        if (phone) {
          // A held row selects; the browser's own long-press menu would cover it.
          e.preventDefault();
          return;
        }
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <div className="swipe-body" style={dx ? { transform: `translateX(${dx}px)` } : undefined}>
        {children}
      </div>
      {menu &&
        createPortal(
          <div ref={menuRef} className="ctx" role="menu" aria-label={`“${task.title}”`} style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" role="menuitem" onClick={run(() => openTask(task.id))}>
              Open
            </button>
            <button type="button" role="menuitem" onClick={run(() => toggleSelected(task.id))}>
              {selecting ? 'Select this too' : 'Select'}
            </button>
            {active && (
              <button
                type="button"
                role="menuitem"
                onClick={run(() => {
                  linger(task.id);
                  return setDone(task, true);
                })}
              >
                Finish
              </button>
            )}
            <button type="button" role="menuitem" onClick={run(() => moveToBacklog(task, !task.backlog))}>
              {task.backlog ? 'Move to the plan' : 'Move to backlog'}
            </button>
            <button type="button" role="menuitem" onClick={run(() => deleteTask(task))}>
              Delete
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
