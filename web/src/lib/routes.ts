import { STARTING_KINDS, STARTING_LISTS } from '@kudo/shared';

export type Route =
  | { screen: 'plan' | 'suggested' | 'backlog' | 'insights' | 'connections' | 'lists' | 'settings' | 'components' }
  | { screen: 'kind'; id: string; name: string; token: string }
  | { screen: 'list'; id: string; name: string }
  | { screen: 'missing' };

const SIMPLE: Record<string, Route> = {
  '/': { screen: 'plan' },
  '/suggested': { screen: 'suggested' },
  '/backlog': { screen: 'backlog' },
  '/insights': { screen: 'insights' },
  '/connections': { screen: 'connections' },
  '/lists': { screen: 'lists' },
  '/settings': { screen: 'settings' },
  '/components': { screen: 'components' },
};

export function matchRoute(pathname: string): Route {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const simple = SIMPLE[path];
  if (simple) return simple;
  const [, group, id, extra] = path.split('/');
  if (extra === undefined && group === 'kinds') {
    const kind = STARTING_KINDS.find((k) => k.id === id);
    if (kind) return { screen: 'kind', ...kind };
  }
  if (extra === undefined && group === 'lists') {
    const list = STARTING_LISTS.find((l) => l.id === id);
    if (list) return { screen: 'list', ...list };
  }
  return { screen: 'missing' };
}
