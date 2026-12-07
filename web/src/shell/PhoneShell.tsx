import {
  Archive24Regular,
  CalendarLtr24Regular,
  ChevronLeft20Regular,
  DataBarVertical24Regular,
  Settings20Regular,
  TextBulletList24Regular,
} from '@fluentui/react-icons';
import { linkProps } from '../lib/router';
import type { Page } from '../screens/pages';
import { AddBox } from './AddBox';

const TABS = [
  { path: '/', label: 'Plan', icon: <CalendarLtr24Regular />, also: [] as string[] },
  { path: '/backlog', label: 'Backlog', icon: <Archive24Regular />, also: [] },
  { path: '/lists', label: 'Lists', icon: <TextBulletList24Regular />, also: ['/kinds/', '/lists/'] },
  { path: '/insights', label: 'Insights', icon: <DataBarVertical24Regular />, also: [] },
];

export function PhoneShell({ page, path }: { page: Page; path: string }) {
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
            <a className="icon-btn" aria-label="Settings" {...linkProps('/settings')}>
              <Settings20Regular />
            </a>
          )}
        </header>
        <main className="phone-body enter">{page.body}</main>
      </div>

      <div className="bottom">
        {!page.back && (
          <div className="bottom-add">
            <AddBox />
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
    </div>
  );
}
