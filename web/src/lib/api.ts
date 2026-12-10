import type { AccessKeysResponse, ApiError, CalendarEventsResponse, CalendarInfo, Health, MailItemsResponse, MailProvider, MailStatus, Me, MicrosoftAudience, NewAccessKey } from '@kudo/shared';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The server could not be reached at all (no signal, or it is down). */
export class OfflineError extends Error {}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new OfflineError('Lelo cannot reach its server.');
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => undefined)) as T | ApiError | undefined;
  if (!res.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? data.error : `The server answered ${res.status}.`;
    // A gateway error means the proxy is up but Lelo behind it is not.
    if (res.status >= 502 && res.status <= 504) throw new OfflineError(message);
    throw new HttpError(res.status, message);
  }
  return data as T;
}

export const api = {
  health: () => call<Health>('GET', '/health'),
  me: () => call<Me>('GET', '/me'),
  login: (password: string) => call<Me>('POST', '/login', { password }),
  logout: () => call<void>('POST', '/logout'),
  pushKey: () => call<{ publicKey: string }>('GET', '/push/key'),
  addPushDevice: (subscription: PushSubscriptionJSON) => call<void>('POST', '/push/devices', subscription),
  removePushDevice: (endpoint: string) => call<void>('POST', '/push/devices/remove', { endpoint }),
  testPush: (endpoint: string) => call<{ sent: number }>('POST', '/push/test', { endpoint }),
  calendars: () => call<CalendarInfo[]>('GET', '/calendars'),
  addCalendar: (name: string, url: string) => call<CalendarInfo>('POST', '/calendars', { name, url }),
  updateCalendar: (id: string, fields: { enabled?: boolean; name?: string }) => call<CalendarInfo>('POST', `/calendars/${encodeURIComponent(id)}`, fields),
  removeCalendar: (id: string) => call<void>('POST', `/calendars/${encodeURIComponent(id)}/remove`),
  events: (from: string, to: string) => call<CalendarEventsResponse>('GET', `/calendar/events?from=${from}&to=${to}`),
  mail: () => call<MailStatus>('GET', '/mail'),
  saveMailApp: (provider: MailProvider, fields: { clientId: string; clientSecret: string; audience?: MicrosoftAudience }) => call<MailStatus>('POST', `/mail/apps/${provider}`, fields),
  removeMailApp: (provider: MailProvider) => call<MailStatus>('POST', `/mail/apps/${provider}/remove`),
  updateMailAccount: (id: string, enabled: boolean) => call<MailStatus>('POST', `/mail/accounts/${encodeURIComponent(id)}`, { enabled }),
  removeMailAccount: (id: string) => call<MailStatus>('POST', `/mail/accounts/${encodeURIComponent(id)}/remove`),
  checkMail: () => call<MailStatus>('POST', '/mail/check'),
  mailItems: () => call<MailItemsResponse>('GET', '/mail/items'),
  accessKeys: () => call<AccessKeysResponse>('GET', '/access-keys'),
  addAccessKey: (name: string) => call<NewAccessKey>('POST', '/access-keys', { name }),
  removeAccessKey: (id: string) => call<AccessKeysResponse>('POST', `/access-keys/${encodeURIComponent(id)}/remove`),
};
