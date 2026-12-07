import { useState } from 'react';
import { PanelLeftContract20Regular, PanelLeftExpand20Regular } from '@fluentui/react-icons';
import { STARTING_KINDS, STARTING_LISTS } from '@kudo/shared';
import { Fold, IconButton, KindRing, Wordmark } from '../components';
import { linkProps } from '../lib/router';
import { setThemePref, useTheme } from '../lib/theme';
import type { Page } from '../screens/pages';
import { AddBox } from './AddBox';

const NAV = [
  { path: '/', label: 'Plan' },
  { path: '/suggested', label: 'Suggested' },
  { path: '/backlog', label: 'Backlog' },
  { path: '/insights', label: 'Insights' },
  { path: '/connections', label: 'Connections' },
];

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

function NavLink({ path, current, quiet, children }: { path: string; current: string; quiet?: boolean; children: React.ReactNode }) {
  return (
    <a className={quiet ? 'nav quiet' : 'nav'} aria-current={path === current ? 'page' : undefined} {...linkProps(path)}>
      {children}
    </a>
  );
}

export function PcShell({ page, path, showAdd }: { page: Page; path: string; showAdd: boolean }) {
  const { theme } = useTheme();
  const [sideOpen, setSideOpen] = useState(readSide);

  function toggleSide() {
    const next = !sideOpen;
    setSideOpen(next);
    writeSide(next);
  }

  return (
    <div className="pc">
      <aside className={sideOpen ? 'side' : 'side hidden'} id="sidebar">
        <Wordmark />
        <nav aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.path} path={n.path} current={path}>
              <span className="label">{n.label}</span>
            </NavLink>
          ))}
          <Fold title="Kinds" headClassName="side-section">
            {STARTING_KINDS.map((k) => (
              <NavLink key={k.id} path={`/kinds/${k.id}`} current={path}>
                <KindRing token={k.token} />
                <span className="label">{k.name}</span>
              </NavLink>
            ))}
          </Fold>
          <Fold title="Lists" headClassName="side-section">
            {STARTING_LISTS.map((l) => (
              <NavLink key={l.id} path={`/lists/${l.id}`} current={path}>
                <span className="label">{l.name}</span>
              </NavLink>
            ))}
          </Fold>
        </nav>
        <div className="side-spacer" />
        <NavLink path="/settings" current={path} quiet>
          <span className="label">Settings</span>
        </NavLink>
        <button type="button" className="nav quiet" onClick={() => setThemePref(theme === 'dark' ? 'light' : 'dark')}>
          <span className="label">{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
        </button>
      </aside>

      <main className="main">
        <IconButton
          className="side-toggle"
          label={sideOpen ? 'Hide sidebar' : 'Show sidebar'}
          aria-expanded={sideOpen}
          aria-controls="sidebar"
          onClick={toggleSide}
        >
          {sideOpen ? <PanelLeftContract20Regular /> : <PanelLeftExpand20Regular />}
        </IconButton>
        <div className="enter" key={path}>
          <header className="page-head">
            <div>
              <h1 className="h1">{page.title}</h1>
              {page.sub && <p className="sub">{page.sub}</p>}
            </div>
          </header>
          <div className="page-body">
            {showAdd && (
              <div style={{ marginBottom: 40 }}>
                <AddBox />
              </div>
            )}
            {page.body}
          </div>
        </div>
      </main>
    </div>
  );
}
