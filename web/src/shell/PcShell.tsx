import { useEffect, useState, type ReactNode } from 'react';
import { PanelLeftContract20Regular, PanelLeftExpand20Regular, Search16Regular } from '@fluentui/react-icons';
import { Button, Fold, IconButton, Kbd, KindRing, Wordmark } from '../components';
import { QuickAdd } from '../components/QuickAdd';
import { SyncMark } from '../components/SyncMark';
import { isOpen, type Kind, type List, type Task, type View } from '../data/hooks';
import { inView } from '@kudo/shared';
import { setFocus, useFocus } from '../lib/focus';
import { linkProps } from '../lib/router';
import { useShortcuts } from '../lib/shortcuts';
import { setThemePref, useTheme } from '../lib/theme';
import type { Page } from '../screens/pages';
import { useSuggestions } from '../data/suggest';

const SIDE_KEY = 'kudo.sidebar';

// Storage can be refused (private browsing, blocked site data). The choice then lasts until the page closes.
function readSide(): boolean {
  try {
    return localStorage.getItem(SIDE_KEY) !== 'hidden';
  } catch {
    return true;
  }
}

function writeSide(open: boolean): void {
  try {
    localStorage.setItem(SIDE_KEY, open ? 'shown' : 'hidden');
  } catch {
    // Kept in memory only.
  }
}

function NavLink({ path, current, quiet, children }: { path: string; current: string; quiet?: boolean; children: ReactNode }) {
  return (
    <a className={quiet ? 'nav quiet' : 'nav'} aria-current={path === current ? 'page' : undefined} {...linkProps(path)}>
      {children}
    </a>
  );
}

interface Props {
  page: Page;
  path: string;
  tasks: readonly Task[];
  kinds: readonly Kind[];
  lists: readonly List[];
  views: readonly View[];
  today: string;
}

export function PcShell({ page, path, tasks, kinds, lists, views, today }: Props) {
  const { theme } = useTheme();
  useShortcuts();
  const [sideOpen, setSideOpen] = useState(readSide);
  const focusOn = useFocus();
  const onPlan = path === '/';
  const focus = focusOn && onPlan;

  // "f" turns focus on and off on the plan; Esc leaves it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || el?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName ?? '')) return;
      if (e.key === 'f' && onPlan) {
        e.preventDefault();
        setFocus(!focusOn);
      } else if (e.key === 'Escape' && focus && !document.querySelector('[role="dialog"]')) {
        setFocus(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onPlan, focusOn, focus]);
  const open = tasks.filter(isOpen);
  const suggested = useSuggestions(tasks, today);
  const count = (pred: (t: Task) => boolean) => open.filter(pred).length || '';

  function toggleSide() {
    const next = !sideOpen;
    setSideOpen(next);
    writeSide(next);
  }

  const nav = [
    { path: '/', label: 'Plan', n: count((t) => !t.backlog && t.day !== null && t.day <= today) },
    { path: '/suggested', label: 'Suggested', n: suggested.length || '' },
    { path: '/backlog', label: 'Backlog', n: count((t) => t.backlog) },
    { path: '/insights', label: 'Insights', n: '' },
    { path: '/connections', label: 'Connections', n: '' },
  ];

  return (
    <div className={focus ? 'pc focus' : 'pc'}>
      <aside className={sideOpen && !focus ? 'side' : 'side hidden'} id="sidebar">
        <Wordmark />
        <a className="nav search-link" {...linkProps('/search')}>
          <Search16Regular />
          <span className="label">Search</span>
          <Kbd>Ctrl K</Kbd>
        </a>
        <nav aria-label="Main">
          {nav.map((n) => (
            <NavLink key={n.path} path={n.path} current={path}>
              <span className="label">{n.label}</span>
              <span className="cap num">{n.n}</span>
            </NavLink>
          ))}
          {views.length > 0 && (
            <Fold title="Views" headClassName="side-section">
              {views.map((v) => (
                <NavLink key={v.id} path={`/views/${v.id}`} current={path}>
                  <span className="label">{v.name}</span>
                  <span className="cap num">{tasks.filter((t) => inView(t, v, today)).length || ''}</span>
                </NavLink>
              ))}
            </Fold>
          )}
          <Fold title="Kinds" headClassName="side-section">
            {kinds.map((k) => (
              <NavLink key={k.id} path={`/kinds/${k.id}`} current={path}>
                <KindRing token={k.colour} />
                <span className="label">{k.name}</span>
                <span className="cap num">{count((t) => t.kindId === k.id)}</span>
              </NavLink>
            ))}
          </Fold>
          <Fold title="Lists" headClassName="side-section">
            {lists.map((l) => (
              <NavLink key={l.id} path={`/lists/${l.id}`} current={path}>
                <span className="label">{l.name}</span>
                <span className="cap num">{count((t) => t.listId === l.id)}</span>
              </NavLink>
            ))}
            <NavLink path="/lists" current={path} quiet>
              <span className="label">Edit kinds, lists and views</span>
            </NavLink>
          </Fold>
        </nav>
        <div className="side-spacer" />
        <NavLink path="/settings" current={path} quiet>
          <span className="label">Settings</span>
        </NavLink>
        <button type="button" className="nav quiet" onClick={() => setThemePref(theme === 'dark' ? 'light' : 'dark')}>
          <span className="label">{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
        </button>
        <SyncMark />
      </aside>

      <main className="main">
        {!focus && (
          <IconButton
            className="side-toggle"
            label={sideOpen ? 'Hide sidebar' : 'Show sidebar'}
            aria-expanded={sideOpen}
            aria-controls="sidebar"
            onClick={toggleSide}
          >
            {sideOpen ? <PanelLeftContract20Regular /> : <PanelLeftExpand20Regular />}
          </IconButton>
        )}
        {/* Keyed by page only: going into focus and out keeps the add box, and anything typed in it. */}
        <div className="enter" key={path}>
          <header className="page-head">
            <div>
              <h1 className="h1">{focus ? 'Today' : page.title}</h1>
              {focus ? <p className="sub">Focus: only today’s tasks. Press Esc or F to leave.</p> : page.sub && <p className="sub">{page.sub}</p>}
            </div>
            {onPlan && (
              <Button onClick={() => setFocus(!focus)} aria-pressed={focus}>
                {focus ? 'Leave focus' : 'Focus'}
                <Kbd>F</Kbd>
              </Button>
            )}
          </header>
          <div className="page-body">
            {page.add && (
              <div style={{ marginBottom: 32 }}>
                <QuickAdd kinds={kinds} lists={lists} today={today} defaults={page.add.defaults} placeholder={page.add.placeholder} />
              </div>
            )}
            {page.body}
          </div>
        </div>
      </main>
    </div>
  );
}
