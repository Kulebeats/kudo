import { useState } from 'react';
import {
  Add20Regular,
  Archive24Regular,
  CalendarLtr24Regular,
  ChevronLeft20Regular,
  DataBarVertical24Regular,
  Search20Regular,
  Settings20Regular,
  TextBulletList24Regular,
} from '@fluentui/react-icons';
import { Panel } from '../components';
import { QuickAdd } from '../components/QuickAdd';
import type { Kind, List } from '../data/hooks';
import { linkProps } from '../lib/router';
import type { Page } from '../screens/pages';

const TABS = [
  { path: '/', label: 'Plan', icon: <CalendarLtr24Regular />, also: [] as string[] },
  { path: '/backlog', label: 'Backlog', icon: <Archive24Regular />, also: [] },
  { path: '/lists', label: 'Lists', icon: <TextBulletList24Regular />, also: ['/kinds/', '/lists/'] },
  { path: '/insights', label: 'Insights', icon: <DataBarVertical24Regular />, also: [] },
];

interface Props {
  page: Page;
  path: string;
  kinds: readonly Kind[];
  lists: readonly List[];
  today: string;
}

export function PhoneShell({ page, path, kinds, lists, today }: Props) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="phone">
      <div className="phone-scroll" key={path}>
        <header className={page.back ? 'phone-head with-back enter' : 'phone-head enter'}>
          {page.back && (
            <a className="icon-btn" aria-label="Back" {...linkProps(page.back)}>
              <ChevronLeft20Regular />
            </a>
          )}
          <div className="titles">
            {page.sub && <p className="cap">{page.sub}</p>}
            <h1 className="h1">{page.title}</h1>
          </div>
          {!page.back && (
            <span className="head-icons">
              <a className="icon-btn" aria-label="Search" {...linkProps('/search')}>
                <Search20Regular />
              </a>
              <a className="icon-btn" aria-label="Settings" {...linkProps('/settings')}>
                <Settings20Regular />
              </a>
            </span>
          )}
        </header>
        <main className="phone-body enter">{page.body}</main>
      </div>

      <div className="bottom">
        {page.add && (
          <div className="bottom-add">
            <button type="button" className="add-box" onClick={() => setAdding(true)}>
              <Add20Regular />
              <span className="grow">{page.add.placeholder ?? 'Add a task'}</span>
            </button>
          </div>
        )}
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => {
            const on = t.path === path || t.also.some((p) => path.startsWith(p));
            return (
              <a key={t.path} className="tab" aria-current={on ? 'page' : undefined} {...linkProps(t.path)}>
                {t.icon}
                {t.label}
              </a>
            );
          })}
        </nav>
      </div>

      {page.add && (
        <Panel kind="sheet" title={page.add.placeholder ?? 'Add a task'} open={adding} onClose={() => setAdding(false)}>
          <QuickAdd
            kinds={kinds}
            lists={lists}
            today={today}
            defaults={page.add.defaults}
            placeholder="call bank fri 3pm, milk #groceries"
            autoFocus
            onAdded={() => setAdding(false)}
          />
        </Panel>
      )}
    </div>
  );
}
