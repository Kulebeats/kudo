import { addDays, type Ymd } from './dates.js';
import { dueDateIn } from './quickAdd.js';

/**
 * Mail suggestions. The server reads new mail from Outlook and Gmail (sender, subject and the
 * short preview each service gives) and keeps only the messages a rule below picks out. The
 * device turns those into quiet suggestions like any other; nothing is added until accepted.
 */
export type MailProvider = 'microsoft' | 'google';
export const MAIL_PROVIDERS: readonly MailProvider[] = ['microsoft', 'google'];
export const MAIL_PROVIDER_NAME: Record<MailProvider, string> = { microsoft: 'Outlook', google: 'Gmail' };

/** Which Microsoft accounts the app registration lets in. It decides the sign-in address. */
export type MicrosoftAudience = 'personal' | 'work' | 'both';

export type MailKind = 'bill' | 'delivery' | 'school';

/** A message a rule picked out. `id` is the account's id and the service's message id. */
export interface MailItem {
  id: string;
  accountId: string;
  provider: MailProvider;
  kind: MailKind;
  from: string;
  subject: string;
  preview: string;
  receivedDay: Ymd;
  /** Opens the message in Outlook on the web or Gmail. */
  link: string | null;
  /** A due date read from the subject or preview, for bills and school mail. */
  due: Ymd | null;
}

/** An app registration (Microsoft) or OAuth client (Google), as devices see it: never the secret. */
export interface MailAppInfo {
  provider: MailProvider;
  configured: boolean;
  clientId: string | null;
  audience: MicrosoftAudience | null;
  /** The address to give Microsoft or Google as the redirect. */
  redirectUri: string;
}

export interface MailAccountInfo {
  id: string;
  provider: MailProvider;
  email: string;
  enabled: boolean;
  /** When the server last read it (ms), or null before the first read. */
  checkedAt: number | null;
  error: string | null;
}

export interface MailStatus {
  apps: MailAppInfo[];
  accounts: MailAccountInfo[];
}

export interface MailItemsResponse {
  items: MailItem[];
}

/** How far back a new account is read, and how long a picked-out message is kept. */
export const MAIL_DAYS = 14;

const BILL = /\b(invoice|bill|statement (?:is )?(?:ready|available)|payment (?:is )?due|amount due|balance due|due date|renewal|renews?|premium due|school fees|fees? due|subscription)\b/i;
const NOT_BILL = /\b(receipt|payment (?:received|confirmed|successful)|thank you for your payment|has been paid|paid in full|refund)\b/i;
const DELIVERY = /\b(out for delivery|(?:order|package|parcel|shipment|item)s? (?:has |have )?(?:shipped|dispatched|been dispatched|is on (?:its|the) way|are on (?:their|the) way|will arrive|arriving|is ready for (?:collection|pickup|pick-up))|ready for (?:collection|pickup|pick-up)|tracking number|delivery (?:is )?(?:scheduled|date|window|update)|courier)\b/i;
const NOT_DELIVERY = /\b(delivered|has been delivered|was delivered)\b/i;
const SCHOOL = /\b(school|teacher|classroom|pupils?|learners?|homework|pta|uniform|excursion|sports day|report card|parents'? evening|term (?:\d|one|two|three|fees|starts|begins|ends))\b/i;
const ACTION = /\b(please|reminder|required|deadline|bring|sign|consent form|pay|return|submit|rsvp|due)\b/i;
const NEWSLETTER = /\b(newsletter|unsubscribe|webinar|sale|offer|% off|deals?)\b/i;

/** Which rule a message falls under, if any, and the due date it names. `today` is its day received. */
export function classifyMail(m: { from: string; subject: string; preview: string }, today: Ymd): { kind: MailKind; due: Ymd | null } | null {
  const text = `${m.subject} ${m.preview}`;
  const due = dueDateIn(text, today);
  if (BILL.test(text) && !NOT_BILL.test(text) && !NEWSLETTER.test(m.subject)) return { kind: 'bill', due };
  if (DELIVERY.test(text) && !NOT_DELIVERY.test(m.subject)) return { kind: 'delivery', due: null };
  if (SCHOOL.test(`${m.from} ${text}`) && ACTION.test(text) && !NEWSLETTER.test(m.subject)) return { kind: 'school', due };
  return null;
}

/** "Lusaka Water <billing@…>" or "billing@water.example" to a short name for a title. */
export function senderName(from: string): string {
  const name = from.replace(/<[^>]*>/g, '').replace(/["']/g, '').trim();
  if (name && !name.includes('@')) return name.slice(0, 80);
  const address = (/<([^>]+)>/.exec(from)?.[1] ?? from).trim();
  const domain = address.split('@')[1] ?? address;
  const part = domain.split('.').find((p) => !/^(mail|email|info|no-?reply|noreply|news|billing|accounts?)$/i.test(p)) ?? domain;
  return part ? part.charAt(0).toUpperCase() + part.slice(1, 80) : 'the sender';
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** The task a mail suggestion adds, with its plan: bills three days before they're due. */
export function mailTask(item: MailItem, today: Ymd): { title: string; day: Ymd; deadline: Ymd | null } {
  const who = senderName(item.from);
  if (item.kind === 'bill') {
    const early = item.due ? addDays(item.due, -3) : today;
    return { title: clip(`Pay ${who}: ${item.subject}`, 200), day: early > today ? early : today, deadline: item.due && item.due >= today ? item.due : null };
  }
  if (item.kind === 'delivery') return { title: clip(`Look out for the delivery from ${who}`, 200), day: today, deadline: null };
  return { title: clip(`School: ${item.subject}`, 200), day: today, deadline: item.due && item.due >= today ? item.due : null };
}
