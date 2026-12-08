import { describe, expect, it } from 'vitest';
import { matchRoute } from './routes';

describe('matchRoute', () => {
  it('finds the main screens', () => {
    expect(matchRoute('/')).toEqual({ screen: 'plan' });
    expect(matchRoute('/backlog')).toEqual({ screen: 'backlog' });
    expect(matchRoute('/settings/')).toEqual({ screen: 'settings' });
  });

  it('finds kinds and lists by id', () => {
    expect(matchRoute('/kinds/people')).toEqual({ screen: 'kind', id: 'people' });
    expect(matchRoute('/lists/abc123')).toEqual({ screen: 'list', id: 'abc123' });
  });

  it('reports anything else as missing', () => {
    expect(matchRoute('/nope')).toEqual({ screen: 'missing' });
    expect(matchRoute('/kinds/has space')).toEqual({ screen: 'missing' });
    expect(matchRoute('/lists/projects/extra')).toEqual({ screen: 'missing' });
  });
});
