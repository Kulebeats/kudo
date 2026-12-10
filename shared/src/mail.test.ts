import { describe, expect, it } from 'vitest';
import { classifyMail, mailTask, senderGroup, senderName, travelDateIn, type MailItem } from './mail.js';
import { dueDateIn } from './quickAdd.js';

const today = '2026-12-09';
const mail = (subject: string, preview = '', from = 'Sender <a@b.example>') => classifyMail({ subject, preview, from }, today);

describe('mail rules', () => {
  it('picks out bills with their due date, but not receipts', () => {
    expect(mail('Your December bill is ready', 'Amount due K450. Payment due 15 Dec.')).toEqual({ kind: 'bill', due: '2026-12-15' });
    expect(mail('Invoice INV-2041', 'Please pay by 20/12.')).toEqual({ kind: 'bill', due: '2026-12-20' });
    expect(mail('Thank you for your payment', 'Your bill has been paid.')).toBeNull();
    expect(mail('Receipt for your invoice')).toBeNull();
  });

  it('picks out deliveries on their way, not ones already delivered', () => {
    expect(mail('Your parcel is on its way', 'Tracking number 12345')?.kind).toBe('delivery');
    expect(mail('Out for delivery today')?.kind).toBe('delivery');
    expect(mail('Your order has been delivered')).toBeNull();
  });

  it('picks out school mail that asks for something', () => {
    expect(mail('Excursion consent form', 'Please sign and return by Friday.', 'Hillside School <office@school.example>')).toEqual({ kind: 'school', due: '2026-12-11' });
    expect(mail('School newsletter', 'Please read', 'office@school.example')).toBeNull();
    expect(mail('Updated terms and conditions', 'Please read')).toBeNull();
  });

  it('picks out travel bookings, not offers or trips already over', () => {
    expect(mail('Online Check-In Reminder', 'Online check-in is open for your flight. Thank you for booking with the airline.', 'Airline <noreply@flyair.example>')).toEqual({ kind: 'travel', due: null });
    expect(mail('Boarding pass', 'Your boarding pass for flight XY 123 on 11 Dec')).toEqual({ kind: 'travel', due: '2026-12-11' });
    expect(mail('E-Ticket - SMITH/JO 18DEC LUN JNB', 'Your e-ticket itinerary')?.kind).toBe('travel');
    expect(mail('Your stay at Lakeside Lodge is confirmed', 'Check-in 20 December 2026')).toEqual({ kind: 'travel', due: '2026-12-20' });
    expect(mail('Your booking is cancelled', 'Flight booking cancelled, refund on its way')).toBeNull();
    expect(mail('Flights to Cape Town from K2,000', 'Book now: deals on every flight')).toBeNull();
    expect(mail('How was your stay?', 'Rate your hotel')).toBeNull();
    expect(mail('Tell us about your stay at the Lakeside Hotel', 'Your recent stay')).toBeNull();
    expect(mail('Enhance your journey with exclusive travel extras', 'Add bags to your booking')).toBeNull();
  });

  it('reads the travel date in the forms tickets and bookings use', () => {
    expect(travelDateIn('E-Ticket - SMITH/JO 11DEC LUN JNB', '2026-11-23')).toBe('2026-12-11');
    expect(travelDateIn('Departs December 20, 2026 at 10:00', today)).toBe('2026-12-20');
    expect(travelDateIn('Check-in 3rd Jan', today)).toBe('2027-01-03');
    expect(travelDateIn('Check-in opens 24 hours before', today)).toBeNull();
  });

  it('does not read a subscription confirmation as a bill', () => {
    expect(mail('Please confirm your subscription', 'Click to confirm your subscription to our updates')).toBeNull();
    expect(mail('Your subscription renews', 'Amount due 20 Dec')).toEqual({ kind: 'bill', due: '2026-12-20' });
  });

  it('leaves everything else alone', () => {
    expect(mail('Lunch on Friday?', 'Are you free?')).toBeNull();
    expect(mail('Big sale on subscriptions', '50% off')).toBeNull();
  });

  it('reads due dates in several forms', () => {
    expect(dueDateIn('payment due on the 3rd January', today)).toBe('2027-01-03');
    expect(dueDateIn('Due date: 18 December 2026', today)).toBe('2026-12-18');
    // A year in the mail is kept, not guessed: a past date stays past, a later year stays later.
    expect(dueDateIn('Due date: 18 December 2027', today)).toBe('2027-12-18');
    expect(dueDateIn('Due date: 1 December 2026', today)).toBe('2026-12-01');
    expect(dueDateIn('Pay by 18/12/2027 to avoid charges', today)).toBe('2027-12-18');
    expect(dueDateIn('due December 20, 2027', today)).toBe('2027-12-20');
    expect(dueDateIn('no date here', today)).toBeNull();
    expect(dueDateIn('standby 12 hours', today)).toBeNull();
  });

  it('names the sender and plans the task', () => {
    expect(senderName('"Lusaka Water" <billing@water.example>')).toBe('Lusaka Water');
    expect(senderName('noreply@billing.power.example')).toBe('Power');
    expect(senderGroup('South African Airways <noreply@flyair.com>')).toBe('flyair');
    expect(senderGroup('stepup@mail.flyair.com')).toBe('flyair');
    expect(senderGroup('bookings@lodge.co.za')).toBe('lodge');
    const item: MailItem = {
      id: 'a:1', accountId: 'a', provider: 'google', kind: 'bill', from: 'City Power <bills@power.example>',
      subject: 'December bill', preview: '', receivedDay: today, link: null, due: '2026-12-20',
    };
    expect(mailTask(item, today)).toEqual({ title: 'Pay City Power: December bill', day: '2026-12-17', deadline: '2026-12-20' });
    expect(mailTask({ ...item, due: '2026-12-10' }, today).day).toBe(today);
    expect(mailTask({ ...item, kind: 'delivery', due: null }, today).title).toBe('Look out for the delivery from City Power');
    expect(mailTask({ ...item, kind: 'travel', subject: 'Boarding pass', due: '2026-12-12' }, today)).toEqual({ title: 'Pack for the trip: Boarding pass', day: '2026-12-11', deadline: '2026-12-12' });
    expect(mailTask({ ...item, kind: 'travel', subject: 'Boarding pass', due: null }, today)).toEqual({ title: 'Pack for the trip: Boarding pass', day: today, deadline: null });
  });
});
