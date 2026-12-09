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




export const MIN_PASSWORD_LENGTH = 10;
export * from './dates.js';
export * from './model.js';
export * from './quickAdd.js';
export * from './plan.js';
export * from './reminders.js';
export * from './calendar.js';
export * from './suggest.js';
export * from './insights.js';
export * from './mail.js';
export * from './views.js';
