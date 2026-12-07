import { describe, expect, it } from 'vitest';
import { matchRoute } from './routes';

describe('matchRoute', () => {
  it('finds the main screens', () => {
    expect(matchRoute('/')).toEqual({ screen: 'plan' });
    expect(matchRoute('/backlog')).toEqual({ screen: 'backlog' });
    expect(matchRoute('/settings/')).toEqual({ screen: 'settings' });
  });

  it('finds kinds and lists by id', () => {
    expect(matchRoute('/kinds/people')).toMatchObject({ screen: 'kind', name: 'People' });
    expect(matchRoute('/lists/groceries')).toMatchObject({ screen: 'list', name: 'Groceries' });
  });

  it('reports anything else as missing', () => {
    expect(matchRoute('/nope')).toEqual({ screen: 'missing' });
    expect(matchRoute('/kinds/unknown')).toEqual({ screen: 'missing' });
    expect(matchRoute('/lists/projects/extra')).toEqual({ screen: 'missing' });
  });
});
