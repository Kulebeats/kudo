import { addDays, toYmd, type Ymd } from './dates.js';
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

export type MailKind = 'bill' | 'delivery' | 'school' | 'travel';

/**
 * Goes up whenever the rules below change. The server then reads the last two weeks of mail again
 * with the new rules, so a kind of message they now pick out isn't missed until it comes again.
 */
export const MAIL_RULES_VERSION = 3;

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
  /** A date read from the subject or preview: when a bill or school item is due, or when travel starts. */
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
const NOT_BILL = /\b(receipt|payment (?:received|confirmed|successful)|thank you for your payment|has been paid|paid in full|refund|confirm (?:your )?(?:subscription|email|sign-?up)|subscription (?:confirmed|confirmation)|welcome to|thanks for subscribing)\b/i;
const DELIVERY = /\b(out for delivery|(?:order|package|parcel|shipment|item)s? (?:has |have )?(?:shipped|dispatched|been dispatched|is on (?:its|the) way|are on (?:their|the) way|will arrive|arriving|is ready for (?:collection|pickup|pick-up))|ready for (?:collection|pickup|pick-up)|tracking number|delivery (?:is )?(?:scheduled|date|window|update)|courier)\b/i;
const NOT_DELIVERY = /\b(delivered|has been delivered|was delivered)\b/i;
const SCHOOL = /\b(school|teacher|classroom|pupils?|learners?|homework|pta|uniform|excursion|sports day|report card|parents'? evening|term (?:\d|one|two|three|fees|starts|begins|ends))\b/i;
const ACTION = /\b(please|reminder|required|deadline|bring|sign|consent form|pay|return|submit|rsvp|due)\b/i;
const TRAVEL = /\b(flight|boarding pass|e-?ticket|itinerary|check-?in (?:is )?(?:now )?open|online check-?in|hotel|accommodation|airbnb|guest ?house|lodge|car hire|car rental|bus ticket|coach ticket|train ticket|trip to|your (?:trip|stay|journey)|travel (?:booking|confirmation|details|itinerary))\b/i;
const BOOKED = /\b(confirm(?:ed|ation)?|booking|booked|reservation|reserved|itinerary|e-?ticket|ticket|boarding pass|check-?in|upcoming|your (?:trip|stay|journey|flight))\b/i;
const NOT_TRAVEL = /\b(cancel(?:led|lation)|refund|review your stay|tell us about your|how was your|rate your|thanks for staying|price alert|fares? from|deals?|enhance your|extras|exclusive)\b/i;
const NEWSLETTER = /\b(newsletter|unsubscribe|webinar|sale|offer|% off|deals?)\b/i;

const MON = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s?(${MON})[a-z]*\\.?(?:,?\\s+(20\\d\\d))?(?![a-z\\d])`, 'i');
const MONTH_DAY = new RegExp(`\\b(${MON})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?(?![a-z\\d])`, 'i');

/**
 * The first date a travel message names, such as "11 Dec", "11DEC" (as on an e-ticket) or
 * "December 11, 2026". Without a year it is the next such day on or after the day it came.
 */
export function travelDateIn(text: string, today: Ymd): Ymd | null {
  const a = DAY_MONTH.exec(text);
  const b = MONTH_DAY.exec(text);
  const first = a && (!b || a.index <= b.index) ? { d: a[1], m: a[2], y: a[3] } : b ? { d: b[2], m: b[1], y: b[3] } : null;
  if (!first) return null;
  const day = Number(first.d);
  const month = MON.split('|').indexOf(first.m!.slice(0, 3).toLowerCase());
  const year = first.y ? Number(first.y) : Number(today.slice(0, 4));
  let d = new Date(year, month, day);
  if (d.getMonth() !== month || !day) return null;
  if (!first.y && toYmd(d) < today) d = new Date(year + 1, month, day);
  return toYmd(d);
}

/** Which rule a message falls under, if any, and the due date it names. `today` is its day received. */
export function classifyMail(m: { from: string; subject: string; preview: string }, today: Ymd): { kind: MailKind; due: Ymd | null } | null {
  const text = `${m.subject} ${m.preview}`;
  const due = dueDateIn(text, today);
  // Travel first: a booking often says "payment" or "invoice" too, and the trip is what matters.
  if (TRAVEL.test(text) && BOOKED.test(text) && !NOT_TRAVEL.test(text) && !NEWSLETTER.test(m.subject)) return { kind: 'travel', due: travelDateIn(text, today) };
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

/** The sender's organisation, for telling one airline's or hotel's run of mail apart: "flysaa" from "noreply@flysaa.com". */
export function senderGroup(from: string): string {
  const address = (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();
  const parts = (address.split('@')[1] ?? address).split('.').filter(Boolean);
  // The name before the public ending: "flysaa.com" → flysaa, "airline.co.za" → airline.
  const short = /^(co|com|org|net|ac|gov)$/;
  let i = parts.length - 2;
  while (i > 0 && short.test(parts[i]!)) i--;
  return parts[Math.max(i, 0)] ?? address;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** The task a mail suggestion adds, with its plan: bills three days before they're due, packing the day before travel. */
export function mailTask(item: MailItem, today: Ymd): { title: string; day: Ymd; deadline: Ymd | null } {
  const who = senderName(item.from);
  if (item.kind === 'bill') {
    const early = item.due ? addDays(item.due, -3) : today;
    return { title: clip(`Pay ${who}: ${item.subject}`, 200), day: early > today ? early : today, deadline: item.due && item.due >= today ? item.due : null };
  }
  if (item.kind === 'travel') {
    const before = item.due ? addDays(item.due, -1) : today;
    return { title: clip(`Pack for the trip: ${item.subject}`, 200), day: before > today ? before : today, deadline: item.due && item.due >= today ? item.due : null };
  }
  if (item.kind === 'delivery') return { title: clip(`Look out for the delivery from ${who}`, 200), day: today, deadline: null };
  return { title: clip(`School: ${item.subject}`, 200), day: today, deadline: item.due && item.due >= today ? item.due : null };
}
