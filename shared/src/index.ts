// Types and constants used by both the web app and the server.

/** The signed-in account, as the web app sees it. */
export interface Me {
  username: string;
}

export interface Health {
  ok: true;
  version: string;
}

export interface LoginRequest {
  password: string;
}

export interface ApiError {
  error: string;
}

/** A kind groups tasks by what they are: someone to talk to, work, or an errand. */
export interface Kind {
  id: string;
  name: string;
  /** Name of the CSS colour token, used as var(--<token>). */
  token: string;
}

/** The three kinds KuDo starts with. From 0.2 they live in the database and can be edited. */
export const STARTING_KINDS: readonly Kind[] = [
  { id: 'people', name: 'People', token: 'people' },
  { id: 'work', name: 'Work', token: 'work' },
  { id: 'errands', name: 'Errands', token: 'errands' },
];

/** The lists KuDo starts with. */
export const STARTING_LISTS: readonly { id: string; name: string }[] = [
  { id: 'projects', name: 'Projects' },
  { id: 'groceries', name: 'Groceries' },
];

export const MIN_PASSWORD_LENGTH = 10;
