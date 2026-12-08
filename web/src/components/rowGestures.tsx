import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { deleteTask, moveToBacklog, setDone } from '../data/actions';
import type { Task } from '../data/hooks';
import { linger } from '../data/linger';
import { openTask } from '../lib/router';

const SWIPE = 80;

/**
 * Phone: swipe a row right to finish it, left to send it to the backlog (or back to the plan).
 * PC: right-click a row for a short menu.
 */
export function RowGestures({ task, phone, children }: { task: Task; phone: boolean; children: ReactNode }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [dx, setDx] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const active = !task.done && !task.closed;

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
    if (!phone || !active || e.pointerType === 'mouse') return;
    start.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: ReactPointerEvent) => {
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
        start.current = null;
        setDx(0);
      }}
      onContextMenu={(e) => {
        if (phone) return;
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
