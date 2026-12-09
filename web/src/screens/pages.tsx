import { Connections } from './Connections';
import type { ReactNode } from 'react';
import type { TaskData } from '@kudo/shared';
import { EmptyState } from '../components';
import { makeLookup } from '../components/tasks';
import { isOpen, type Kind, type List, type Task, type Template, type View } from '../data/hooks';
import { longDay } from '../lib/dates';
import { linkProps } from '../lib/router';
import type { Route } from '../lib/routes';
import { Components } from './Components';
import { ListsScreen } from './ListsScreen';
import { InsightsScreen } from './Insights';
import { Settings } from './Settings';
import { Suggested } from './Suggested';
import { BacklogScreen, KindScreen, ListScreen, PlanScreen, SearchScreen, ViewScreen, WrapUpScreen } from './TaskScreens';

export interface Page {
  title: string;
  /** A small line above the title on the phone and below it on the PC. */
  sub?: string;
  /** Screens reached from another screen get a back button on the phone. */
  back?: string;
  body: ReactNode;
  /** Screens that take new tasks, and what a task added there starts with. */
  add?: { defaults: Partial<TaskData>; placeholder?: string };
}

export interface PageData {
  tasks: readonly Task[];
  kinds: readonly Kind[];
  lists: readonly List[];
  views: readonly View[];
  templates: readonly Template[];
  today: string;
  signOut: () => Promise<void>;
}

function openCount(tasks: readonly Task[], pred: (t: Task) => boolean): number {
  return tasks.filter((t) => isOpen(t) && pred(t)).length;
}

export function pageFor(route: Route, d: PageData): Page {
  const look = makeLookup(d.kinds, d.lists, d.today);
  const data = { tasks: d.tasks, kinds: d.kinds, lists: d.lists, look };
  switch (route.screen) {
    case 'plan': {
      const n = openCount(d.tasks, (t) => !t.backlog && t.day !== null && t.day <= d.today);
      return {
        title: longDay(new Date()),
        sub: n ? `${n} to do today` : 'Nothing left for today',
        body: <PlanScreen {...data} />,
        add: { defaults: {} },
      };
    }
    case 'backlog':
      return {
        title: 'Backlog',
        sub: `${openCount(d.tasks, (t) => t.backlog)} waiting`,
        body: <BacklogScreen {...data} />,
        add: { defaults: { backlog: true }, placeholder: 'Add to the backlog' },
      };
    case 'kind': {
      const kind = d.kinds.find((k) => k.id === route.id);
      if (!kind) return missing();
      return {
        title: kind.name,
        sub: 'Kind',
        back: '/lists',
        body: <KindScreen {...data} kind={kind} />,
        add: { defaults: { kindId: kind.id }, placeholder: `Add to ${kind.name}` },
      };
    }
    case 'list': {
      const list = d.lists.find((l) => l.id === route.id);
      if (!list) return missing();
      return {
        title: list.name,
        sub: 'List',
        back: '/lists',
        body: <ListScreen {...data} list={list} templates={d.templates} />,
        add: { defaults: { listId: list.id }, placeholder: `Add to ${list.name}` },
      };
    }
    case 'view': {
      const view = d.views.find((v) => v.id === route.id);
      if (!view) return missing();
      return {
        title: view.name,
        sub: 'Saved view',
        back: '/lists',
        body: <ViewScreen {...data} view={view} />,
        add: { defaults: { kindId: view.kindId, listId: view.listId, labels: view.label ? [view.label] : [], important: view.important } },
      };
    }
    case 'lists':
      return {
        title: 'Kinds, lists and views',
        body: <ListsScreen kinds={d.kinds} lists={d.lists} tasks={d.tasks} views={d.views} templates={d.templates} today={d.today} />,
      };
    case 'suggested':
      return {
        title: 'Suggested',
        sub: 'Nothing is added until you accept it',
        back: '/',
        body: <Suggested tasks={d.tasks} kinds={d.kinds} today={d.today} />,
      };
    case 'search':
      return { title: 'Search', back: '/', body: <SearchScreen {...data} /> };
    case 'wrapup':
      return { title: 'Wrap up the plan', back: '/', body: <WrapUpScreen {...data} /> };
    case 'insights':
      return {
        title: 'Insights',
        sub: 'How this plan is going',
        body: <InsightsScreen {...data} />,
      };
    case 'connections':
      return {
        title: 'Connections',
        back: '/settings',
        body: <Connections />,
      };
    case 'settings':
      return { title: 'Settings', back: '/', body: <Settings onSignOut={d.signOut} /> };
    case 'components':
      return { title: 'Component sheet', sub: 'Design check', back: '/settings', body: <Components /> };
    case 'missing':
      return missing();
  }
}

function missing(): Page {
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
