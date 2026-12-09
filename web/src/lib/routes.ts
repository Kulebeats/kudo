export type Route =
  | { screen: 'plan' | 'suggested' | 'backlog' | 'insights' | 'connections' | 'lists' | 'settings' | 'components' | 'wrapup' | 'search' }
  | { screen: 'kind'; id: string }
  | { screen: 'list'; id: string }
  | { screen: 'view'; id: string }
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
  '/wrap-up': { screen: 'wrapup' },
  '/search': { screen: 'search' },
};

export function matchRoute(pathname: string): Route {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const simple = SIMPLE[path];
  if (simple) return simple;
  const [, group, id, extra] = path.split('/');
  if (extra === undefined && id && /^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    if (group === 'kinds') return { screen: 'kind', id };
    if (group === 'lists') return { screen: 'list', id };
    if (group === 'views') return { screen: 'view', id };
  }
  return { screen: 'missing' };
}
