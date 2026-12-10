# Changelog

One entry per version, newest first. Scope for each version is in `docs/BUILD-PLAN.md`.

## 0.14.1 Security review

From a review of the whole app. Nothing was found that let anyone in without the password; these close the gaps it did find.

- The mail sign-in tokens, the mail apps' client secrets and the notification signing key can now be locked in the database with a key that lives only in the server's `.env` (`KUDO_SECRET_KEY`, 32 characters or more). A copy of the database or a backup is then no use for reading mail. On the first start with the key, what is already saved is locked. Without the key everything works as before and the server says so when it starts. Keep a copy of the key: with a wrong or missing key the server refuses to start rather than break mail quietly.
- Calendar links are read only from the public internet. A link, or a redirect from one, that leads to the server itself or its private network is refused.
- Sync no longer accepts names every object has, such as `constructor`, as fields of a task.
- A flood of wrong passwords from strangers no longer pauses sign-in on a device that has signed in before. The password is still needed, and wrong tries from that device still count against it. A password change ends this for every device.
- Signing out also clears the mail suggestions and calendar events kept on the device. A device the server signed out (signed out elsewhere, or the password changed) clears its tasks too, unless it holds changes not yet sent, which are kept for the next sign-in.
- Server: no migration. Add `KUDO_SECRET_KEY` to `.env` to switch locking on.

## 0.14 Claude

- Lelo can be added to Claude as a connector. Claude can then see the plan (late, today and the coming days), find tasks, add a task with a day, time, reminder, list, kind, notes and steps, change a task, tick steps, and finish or reopen a task. A repeating task finished by Claude comes back on its next day, as in the app.
- Connections > Claude makes an access key. The key is shown once, with the connector's address, and can be removed at any time. Up to five keys, each with a name and the day it was last used. Changing the password removes every key.
- A key opens the connector and nothing else. It can't sign in, delete anything, or reach calendars, mail, devices or Connections. Ten wrong keys from one address pause it for up to 15 minutes.
- Tasks Claude adds carry the label `@claude`, so a saved view can show them.
- Works in claude.ai, the Claude desktop and phone apps (Customize > Connectors > add a custom connector, sign-in “API key”, sent as a Bearer token) and in Claude Code (`claude mcp add --transport http lelo https://<host>/mcp --header "Authorization: Bearer <key>"`).
- Server: migration `0006_access_keys`. The connector's address is `/mcp` on the same host, so the proxy needs no change. New packages: `@modelcontextprotocol/sdk` and `zod` (plain JavaScript, no native add-ons).
## 0.13.2 Travel bookings, tidied

- Mail from a trip that's already over is no longer offered: when every date a sender's travel mail names is past, its undated mail (a reminder, a boarding pass) is taken to belong to that trip too. Travel mail with no date at all is only offered for three days after it comes.
- Travel mail with no date that came the same day, such as a boarding pass from a booking agent and a check-in reminder from the airline, is one trip and gives one suggestion.
- “Tell us about your stay” and “travel extras” offers are no longer read as bookings. The mail already kept is sorted again under these rules on the first start.

## 0.13.1 Travel bookings

- Travel bookings: a flight, hotel or ticket booking in Outlook or Gmail (an e-ticket, a check-in reminder, a boarding pass, a stay confirmation) now brings a suggestion for a packing list. Accepting it adds “Pack for the trip” with the packing list from Settings > Trips as its steps, planned the day before the travel date when the mail names one (“11 Dec”, “11DEC” as on e-tickets, “December 11”), otherwise today. One trip's run of mail from the same airline or for the same day gives one suggestion, which takes the travel date any of them names, and turning it down (or accepting it) holds for the whole trip, even after the first mails are no longer kept. Cancellations, refunds, fare offers and “how was your stay” mail are left alone. It can be switched off like any other rule.
- A “please confirm your subscription” mail is no longer read as a bill.
- When the mail rules change, the server sorts the mail it kept again under the new rules and reads the last two weeks of each mailbox again, so mail the new rules cover shows up straight away instead of only when the next one comes. Nothing kept is lost if a mailbox can't be read at that moment.
- Connections: Chrome no longer fills the saved Lelo sign-in into the Client ID and app secret boxes. The secret box still shows dots.
- A public privacy page at `/privacy`, which Google asks for before an app with Gmail access can be published (otherwise Gmail has to be signed in again every 7 days).
- Server: no migration. The first start reads the connected mailboxes again.

## 0.13 Act faster

- Select several tasks and change them together. On the PC, Ctrl+click (Cmd+click on a Mac) a task, or right-click it and pick Select. On the phone, hold a task. Then tap more tasks to add them. The bar that shows can move them to today, tomorrow or any day, move them to a list, change their kind, mark them important, send them to the backlog, finish them or delete them. Every change comes with one Undo for all of them. “Select all” picks every task on the screen, and Esc or the cross stops selecting.
- More than one reminder: in a task's details, “Add another reminder” adds up to three more, such as the day before as well as at the time. New choices: 30 minutes before, 2 hours before, 2 days before.
- Reminders that come back until the task is done: “Again until done” can be every 30 minutes, every hour or every 3 hours. It starts after the last reminder and stops at 10 pm that day, or as soon as the task is finished or closed. These say “Still to do” on the phone.
- The details say when the next reminder goes off and how many more follow. Times already gone today are left out.
- A daily goal, off unless you set it: Settings > Plan > Daily goal. It shows as one quiet line under the plan's progress, such as “Today 2 of 5”, and “Today’s goal of 5 is done” once you reach it. No streaks, no badges, no sounds.
- A repeating task's next copy keeps all its reminders, including the extra ones and the ones that come back.
- Server: no migration. The server sends the extra reminders and the ones that come back by itself.

## 0.12 Organise

- Important: one mark, not four levels. Type `!` (or `p1`) in quick add, or switch Important on in a task's details. Important tasks show a small flag and sit at the top of their group.
- Labels: type `@waiting` or any one word after `@` in quick add, or add them in details. Labels are optional and show beside the task. A task can have several.
- Sections inside a list: open a list and use “Add a section”. Each section has its own add row. Sections can be renamed, moved up or down, and removed from Kinds, lists and views; removing one keeps its tasks in the list. A task's section can also be picked in its details.
- Saved views: a named filter in the sidebar under Views, with a count. A view can match a kind, a list, a label, important only, when (any day, today and late, the next 7 days, late or past the deadline, no day yet) and words in the title or notes. Parts left empty match everything. Views are set up and edited in Kinds, lists and views, which also lists the labels in use.
- Templates for any list: a named set of lines, added in one go from a list (“Add from a template”) or into today's plan. A template adds one task with the lines as steps, or one task per line. The packing list for trips stays where it is in Settings.
- Quick add colours `!` and `@label` as you type, like the other parts.
- The page for kinds and lists is now called Kinds, lists and views.
- Server: no change. Views and templates sync like tasks; there is no migration.

## 0.11 Look

- A softer dark theme: charcoal instead of near-black, with the sidebar a step lighter than the page.
- Light background in Settings: White, or Light grey (the page on a soft grey, the add box and panels on white). It applies whenever the light theme is on, including when the theme follows the system.
- Density in Settings: Comfortable or Compact. Compact makes rows and controls shorter so more tasks fit; type sizes stay the same. Set on each device.
- Quick add colours the words it reads as you type: the day and time in blue, a deadline in orange, a repeat in teal, a list in gold, a #kind in the kind's colour. Dropping a part takes its colour away.
- Focus on the PC: the Focus button on the plan, or F, shows only today's tasks in one column, with the sidebar out of the way. Esc or F leaves it. The sidebar can still be folded away on any screen, as before.

## 0.10 Mail suggestions

- Connections has a Mail section for Outlook and Gmail. Each needs an app of your own at Microsoft or Google first; the steps and the exact redirect address are on the screen. The client ID and secret are pasted there and stay on the server, like calendar links.
- Sign in with Microsoft or Google once per account. Lelo asks only to read mail (Mail.Read, gmail.readonly) and never sends or changes anything.
- Every 15 minutes the server reads the sender, subject and preview of new inbox mail and keeps only the messages a rule picks out, for two weeks:
  - Bills: a bill, invoice, statement or renewal, with the due date when the mail says one. The task is planned three days before it, with the due date as its deadline.
  - Deliveries: a parcel or order on its way.
  - School: mail from school that asks for something, such as a form, a payment or something to bring.
- They show in Suggested with “View the email”, “Add task” and “Not now”, and each rule has its own switch. Bills past their due date and deliveries older than three days aren't offered.
- Each account can be switched off or signed out. “Read mail now” reads at once.
- Server: tables mail_accounts and mail_items (migration 0005_mail). No new settings in .env.

## 0.9.2 Lelo

- The app is now called Lelo, with a new icon: a teal and gold star on navy. It shows on the home screen, in the browser tab, beside the name in the app, and as the small icon on Android notifications.
- The packing list for trips is now Kule's own: belt, socks, boxers and watches under clothes, deodorant, toothpaste and perfumes under toiletries, and no medicines. A list already edited in Settings is left as it is.
- Inside, nothing else changes: the address, the data on each device, the sign-in and the server settings stay as they were.
- On a phone where the app is already installed, Chrome updates the name and icon the next time it checks the app, usually within a day, and may ask to confirm the change. Removing the app and installing it again does it at once.

## 0.9.1 Reminder test

- "Send a test" now says what happened: "Sent" with what to check if nothing appears, or the notification service's answer if it refused. Before, a successful test showed nothing.
- "Show one from this device" shows a notification without the server, to tell the device's own settings apart from delivery.

## 0.9 Insights

- Insights now covers the current plan: open tasks planned up to its last day or with no day, and tasks finished or closed during it.
- One question, "Is this plan on track?", answered in a plain sentence that compares the share done with the share of the plan gone. It says "Too few tasks yet" while the plan has fewer than five.
- Four figures, each as "x of y" with a bar and a comparison line: Finished, Planned for a day, Done by the deadline, Closed not done. A share over fewer than three tasks says "Too few yet". Tap a figure to see the tasks behind it, and tap a task to open it.
- A watch-list: tasks past their deadline, waiting three days or more since their day, or carried into two plans or more.
- By kind: in the plan, done, open and closed, with the done share.
- Why tasks were closed, for this plan.
- Done in this plan, newest first.
- A footer says what is counted and what isn't. Earlier plans aren't compared yet.

## 0.8 Suggested

- The Suggested screen, on the PC from the sidebar (with a count) and on the phone from the plan ("3 suggestions") and Settings. Nothing is added or changed until a suggestion is accepted.
- Deadlines coming up: a task due in the next three days that isn't planned before its deadline (no day, a later day, or in the backlog). "Plan for today".
- Trips: the packing list offer, also here.
- Getting ready for events: a meeting, review, interview, appointment, exam and the like in the next week gets "Get ready for …", planned the day before. Offered once.
- Tasks that keep waiting: a task a week past its day, or three weeks in the plan with no day. "Do today" or "Move to backlog".
- Tasks that come back: a task finished at least twice before that doesn't repeat. "Make it repeat", every day, week or month going by how often it was done.
- Each suggestion has "Not now", which keeps it from coming back, and "Stop suggesting these", which switches its kind off. "What KuDo looks at" lists each kind with a switch. Choices sync between devices.
- Mail suggestions wait for a Microsoft and Google sign-in.
- Weekday names inside sentences keep their capital ("planned for Thu", "today").
- Wrapping up a plan early now starts the next plan today, so today always sits inside a plan. A plan that hasn't begun says "Starts …" instead of a day number.

## 0.7 Calendars

- Connections lists the calendars KuDo reads. Add an Outlook or Google calendar by its private link (ICS); Connections says where to find it. Each calendar has a switch and Remove.
- Events show in the plan: under Today in the List view, in each day of the Week and Calendar views on the PC, and on the phone as a mark on the day in Calendar and a list under the tapped day. Events can't be changed in KuDo.
- Repeating events, moved and cancelled meetings, all-day and multi-day events and time zones are read correctly. Times show in the time zone set for reminders.
- The server reads each calendar every 15 minutes. Devices keep the last events, so they show with no connection. The private link stays on the server.
- When a trip is on the calendar within a month (an event over several days, or one called a trip, flight, holiday and so on), the plan offers a packing task due the day before you leave. "Add packing list" adds it, in Errands, with the packing list as its steps; "No thanks" turns it down. Each trip is offered once.
- Settings, Trips: the packing list, one item per line. It starts with a short generic list.
- On the PC, hovering over a task in the Week or Calendar view shows its kind.

## 0.6 Reminders

- Notifications on the phone and the PC, even with KuDo closed. Turn them on per device in Settings, Reminders, and send yourself a test.
- A task's own reminder (at the time, 10 minutes before, an hour before, or the day before) now goes off. A task with no time is reminded at 09:00, or 18:00 for the evening. Its details say when.
- Morning summary (07:45 to start with): what's planned today, what's left from earlier days, deadlines today, and the day of the plan.
- Evening nudge (19:00 to start with): what's planned tomorrow and how many tasks still have no day.
- Deadline warning at 09:00 the day before a deadline.
- Each one has its own switch, and the two daily ones have a time. Settings sync, so the server sends by them; times are in the device's time zone.
- Tapping a notification opens KuDo at that task.

## 0.5 Plan views

- The Plan screen has a view switch. On the PC: List (as before), Week (one week of the plan as columns, with previous and next week) and Calendar (the whole plan, a row per week). On the phone: Day (as before) and Calendar (the plan's days in a grid with a ring per open task; tap a day to list it below).
- On the PC, drag a task onto another day, or from "Not planned yet" onto a day. Past days don't take tasks.
- A day shows its open and finished tasks; unfinished tasks from earlier days show on today.
- Each device remembers its own view.

## 0.4 Offline and control

- Search on the phone (an icon in the header) and on the PC (Search in the sidebar, Ctrl+K or /). It looks through titles, notes and steps, open tasks first.
- PC keys: N goes to the add box, G then P, B, I or S opens the plan, backlog, Insights or Settings, and Esc closes details. Settings lists them.
- Right-click a task on the PC for Open, Finish, Move to backlog and Delete. On the phone, swipe a task right to finish it or left to move it to the backlog.
- Settings has a Plan section: the plan's length (7, 14, 21 or 28 days), the day it started, and a link to kinds and lists.
- Offline use is tested: a task added with no connection stays on the device and is sent when the connection comes back.

## 0.3 The plan

- Voice entry: a mic button beside quick add on phone and PC. Each phrase becomes its own task line, "next task" starts another, and KuDo reads spoken lines like typed ones ("tomorrow at 3 p.m.", "hashtag groceries"). Nothing is added until you press Add. Task notes have a mic too. It uses the browser's own speech service (Chrome, Edge, Safari); where there is none, the button is hidden and the keyboard's mic still works.
- "next mon" said on a Tuesday now means the coming Monday of next week, not the one after.
- Close a task without doing it, with a reason: not needed any more, someone else did it, couldn't do it, or another reason, plus a few words if wanted. Closed tasks leave the plan, wait folded under "Closed" with a count per reason, and can be reopened.
- Insights shows the first real figures: open, finished and closed tasks, why tasks were closed and closed tasks by kind.
- Quick add reads "Follow up …" and "Chase …" as People.
- The plan: 14 days from Monday, with a strip of its days (open tasks per day, today marked, a tap jumps to the day), a progress ring and "5 of 16 done", and "Day 2 of 14".
- Daily rollover: an open task whose day has passed shows in Today with "from Mon".
- Repeats work: finishing a repeating task adds the next one on its next day (deadline moved the same distance), and Undo takes both back. A missed daily task comes back tomorrow, not in the past.
- Adding the same title again and again offers to make it repeat.
- The wrap-up: each open task gets Carry, Backlog or Drop (Backlog is suggested after two carries), then "Start the next plan", with one Undo for all of it.

## 0.2 Tasks

- Tasks are kept on the device first, so adding and ticking are instant, and they sync with the server and the other device. When two devices change the same task, each field keeps its latest change, so a rename on the PC and a tick on the phone both survive.
- Smart quick add reads any date ("fri", "next fri", "15 jan", "in 3 days"), a time ("3pm", "14:30"), a deadline ("by thu"), "tonight", a repeat ("every month") and a list ("#groceries"). It shows how it read the line, and each part can be dropped with a tap. Pasting several lines adds one task per line.
- When quick add cannot tell the kind, a one-tap question files the task.
- The plan screen shows today, this evening and the coming days on top, and tasks not yet planned grouped by kind below, each with "Pick day".
- Task details open as a drawer on the PC and a full screen on the phone: kind, list, day, time, deadline (with a warning when the day is after it), repeat, reminder, steps, notes with links, Move to backlog and Delete.
- Steps show "2/5", a percentage and one block per step. Ticking the last step finishes the task. Steps can be renamed, reordered and deleted.
- Kinds can be added, renamed, recoloured and deleted; lists can be added, renamed and deleted.
- The backlog opens, takes new tasks and lists them by kind.
- A ticked task stays struck through for a moment, then slides out. Every change offers Undo.
- Repeating tasks and reminder alerts are stored but start working in 0.3 and 0.5.

## 0.1 Foundation

- Sign in with one password. Each device stays signed in, and the session extends itself while the device is used. Wrong passwords are slowed down after five tries.
- The app shell for the PC (sidebar with Plan, Suggested, Backlog, Insights, Connections, kinds and lists, and a sidebar that folds away) and for the phone (header, add box and bottom tabs).
- Light, dark and follow-the-system themes, and a higher-contrast switch, in Settings. The theme is set before the first paint, so there is no white flash.
- The design tokens and one shared component set for phone and PC, with Fluent icons. A component sheet in Settings shows them all.
- Installable on phone and PC: app icon, manifest and service worker. The shell opens with no connection and says so.
- Settings shows the app and server version.
- Runs with `docker compose up`. Images are built for amd64 and arm64.
- Not yet: live on a server. Hosting waits for the server and domain decision.

## Planned

- 0.1 Foundation, live on the server
- 0.2 Tasks
- 0.3 The plan
- 0.4 Offline and control
- 0.5 Reminders
- 0.6 Calendars
- 0.7 Suggested
- 0.8 Insights and import
- 0.9 Release candidate
- 1.0 KuDo replaces To Do
