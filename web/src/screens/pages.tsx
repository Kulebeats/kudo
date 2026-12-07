import type { ReactNode } from 'react';
import { ChevronRight16Regular } from '@fluentui/react-icons';
import { STARTING_KINDS, STARTING_LISTS } from '@kudo/shared';
import { EmptyState, KindRing } from '../components';
import { longDay } from '../lib/dates';
import { linkProps } from '../lib/router';
import type { Route } from '../lib/routes';
import { Components } from './Components';
import { Settings } from './Settings';

export interface Page {
  title: string;
  /** A small line above the title on the phone and below it on the PC. */
  sub?: string;
  /** Screens reached from another screen get a back button on the phone. */
  back?: string;
  body: ReactNode;
}

function ListsIndex() {
  return (
    <>
      <section className="section" aria-labelledby="li-kinds" style={{ marginTop: 0 }}>
        <h2 className="h2" id="li-kinds">
          Kinds
        </h2>
        <div className="rows">
          {STARTING_KINDS.map((k) => (
            <a className="row" key={k.id} {...linkProps(`/kinds/${k.id}`)}>
              <KindRing token={k.token} />
              <span className="grow">{k.name}</span>
              <ChevronRight16Regular className="muted" />
            </a>
          ))}
        </div>
      </section>
      <section className="section" aria-labelledby="li-lists">
        <h2 className="h2" id="li-lists">
          Lists
        </h2>
        <div className="rows">
          {STARTING_LISTS.map((l) => (
            <a className="row" key={l.id} {...linkProps(`/lists/${l.id}`)}>
              <span className="grow">{l.name}</span>
              <ChevronRight16Regular className="muted" />
            </a>
          ))}
        </div>
      </section>
    </>
  );
}

export function pageFor(route: Route, actions: { signOut: () => Promise<void> }): Page {
  switch (route.screen) {
    case 'plan':
      return {
        title: longDay(new Date()),
        sub: 'No plan yet',
        body: (
          <EmptyState title="Today is clear">
            This is KuDo 0.1, the empty app. Adding tasks arrives in version 0.2 and the 14-day plan in 0.3.
          </EmptyState>
        ),
      };
    case 'suggested':
      return {
        title: 'Suggested',
        back: '/settings',
        body: (
          <EmptyState title="No suggestions">
            Quiet suggestions from mail, the calendar and stale tasks arrive in version 0.7. Nothing is added until you accept it.
          </EmptyState>
        ),
      };
    case 'backlog':
      return {
        title: 'Backlog',
        body: <EmptyState title="The backlog is empty">Tasks set aside for later will wait here. They arrive in version 0.2.</EmptyState>,
      };
    case 'insights':
      return {
        title: 'Insights',
        body: <EmptyState title="Nothing to count yet">Figures for the current plan arrive in version 0.8.</EmptyState>,
      };
    case 'connections':
      return {
        title: 'Connections',
        back: '/settings',
        body: (
          <EmptyState title="No accounts connected">Outlook and Google calendars connect here from version 0.6. KuDo only reads them.</EmptyState>
        ),
      };
    case 'lists':
      return { title: 'Lists', body: <ListsIndex /> };
    case 'kind':
      return {
        title: route.name,
        sub: 'Kind',
        back: '/lists',
        body: <EmptyState title={`Nothing in ${route.name}`}>Tasks of this kind will show here from version 0.2.</EmptyState>,
      };
    case 'list':
      return {
        title: route.name,
        sub: 'List',
        back: '/lists',
        body: <EmptyState title="This list is empty">Lists open, take new items and tick from version 0.2.</EmptyState>,
      };
    case 'settings':
      return { title: 'Settings', back: '/', body: <Settings onSignOut={actions.signOut} /> };
    case 'components':
      return { title: 'Component sheet', sub: 'Design check', back: '/settings', body: <Components /> };
    case 'missing':
      return {
        title: 'Page not found',
        back: '/',
        body: (
          <EmptyState title="There is nothing at this address">
            <a className="link" {...linkProps('/')}>
              Go to the plan
            </a>
          </EmptyState>
        ),
      };
  }
}
