# Lelo specification

Version of this spec: 7 December 2026. Owner: Kule.

Lelo is Kule's own to-do app for phone and PC. It replaces Microsoft To Do, whose apps stop working on 30 June 2027 with no replacement for personal accounts. Lelo v1 is a real, deployed, installable app on Kule's Oracle Cloud server. It is not a Claude artifact.

This spec replaces the older plan ("Lelo plan: replacing Microsoft To Do"), which assumed Lelo would stay inside Claude until March 2027. That decision is now made: Lelo is a standalone app.

## 1. Sources

| What | Where | Status |
| --- | --- | --- |
| Design source of truth | Prototype canvas, Proto* artboards (phone and PC, light and dark): https://claude.ai/artifact/K9u17mbZu1nNyvZhjaj857. A snapshot of the four source files is in `design/prototype/`. | Current |
| v1 review, 27 numbered items | https://claude.ai/artifact/QXVcaXsc1oM63kGa7o6BSE | Kule agreed to its v1 items on 7 Dec 2026. Leftovers go to 1.1. |
| Design patterns research | https://claude.ai/artifact/1MKnSZbFJKXXeqqiTDAbNB | Background |
| Older plan | https://claude.ai/artifact/3ofbjkGjabq3S9goDEw5ss | Superseded by this spec. Still correct on how Kule uses To Do and on what data has to move. |
| Build plan | `docs/BUILD-PLAN.md` | Current |

Where the prototype and this spec disagree on how a screen looks, the prototype wins. Where the prototype lacks something listed here, this spec wins and the screen is designed during the build.

## 2. Principles

1. **When on top, what below.** The week and today's timed list sit on top. Tasks grouped by kind sit below. Undated tasks stay in their kind with "Pick day". There is no separate inbox pool.
2. **Planned day and deadline are different things.** A task has a day Kule intends to do it and, separately, a date it must be done by. Lelo warns when the planned day falls after the deadline.
3. **Suggestions add nothing until accepted.** Anything Lelo proposes from email, calendar or automations is a quiet suggestion with its evidence one tap away.
4. **Undo on every change.**
5. **Phone and PC are equal.** Every feature is designed and built for both, from one shared set of components.
6. **Looks like a tool, not a template.** Flat, ruled, Microsoft To Do cleanliness, checked against the Impeccable rules (section 4).
7. **Kule's data stays on Kule's server.** Lelo reads other accounts read-only unless a feature says otherwise.

## 3. Feature set for v1

Numbers in brackets are items in the v1 review.

### 3.1 Tasks

- A task has: title, kind, optional list, planned day, optional time, optional deadline, repeat rule, reminder, notes with links, steps, source (if it came from a suggestion), and a carried count.
- **Kinds.** People, Work and Errands to start. Kinds can be added, renamed and recoloured, so personal tasks have a home (8). When quick add cannot tell the kind it asks with one tap.
- **Steps (subtasks).** Each task can hold steps, shown as "2/5", a percentage and a segmented progress bar with one block per step. Ticking the last step completes the task. Steps can be added, renamed, reordered and deleted (9).
- **Notes and links.** Free text on every task. A task made from a suggestion keeps a link to its email or event (12).
- **Repeat.** Daily, weekly, monthly and custom (10). Completing a repeating task creates the next one.
- **Lists.** Real lists that open, take new items, tick and reorder (8). Projects and Groceries exist from the start. A trip packing list is a list template.
- **Backlog.** Items can be opened, edited and added directly. "Move to backlog" in task details keeps the kind and steps (9).
- **Finishing.** A ticked row stays in place struck through for about a second, then slides out and the gap closes, with a light vibration on the phone (20).

### 3.2 Smart quick add

- One text box. Lelo shows how it read the sentence, and each part is one tap to change.
- Understands any date: weekday names, "tomorrow", "15 jan", "in 3 days", "next fri" (1).
- Understands a time ("3pm", "14:30"), a deadline ("by thu"), a repeat ("every month"), the evening ("tonight") and a list ("#groceries").
- Pasting several lines adds one task per line.

### 3.3 Task details

- PC: a fixed, full-height drawer on the right edge (4). Phone: a screen that slides in.
- Day, Time, Deadline, Repeat and Reminder are one-line rows that each open a picker. Any date and any time are allowed (5).
- Steps, notes, source link, Move to backlog, Delete.

### 3.4 The plan

- A plan is a run of days, 14 by default. Length and start day are settings (a week, a month or any dates).
- **Plan strip.** A strip of 14 small day marks shows days passed, today and days left, filled by each day's tasks (23). The header carries a progress ring and "5 of 16".
- **Today.** Timed list for the day, with a "This Evening" section and the "now" line.
- **Daily rollover.** An unfinished task moves to the next day marked with where it came from, such as "from Mon" (2).
- **Wrap-up.** On day 14 a "Wrap up plan" link opens the wrap-up. Each unfinished task gets Carry, Backlog or Drop. Backlog is pre-picked after two carries. "Start the next plan" applies it, with Undo.
- **Planning undated tasks.** Phone: a planner takes undated tasks one at a time and shows how full each day is. PC: drag onto a day in the week.
- Tasks can carry dates outside the current plan (1).

### 3.5 Views

- **PC:** Week, List and Calendar views. List is one aligned table (Task, Steps, Day, Deadline) grouped by kind.
- **Phone:** a Day and Calendar switch. Calendar is a two-week grid with event times, a grey bar for multi-day events and task rings by kind. Tapping a day shows it below (3).
- Phone header shrinks on scroll, and the week strip switches weeks by swiping (6). Phone titles wrap to two lines (7).
- Every section folds with an animated chevron: week, "Everything in this plan", each kind, the sidebar groups and the whole sidebar.

### 3.6 Finding and controlling

- **Ctrl+K** command box on PC with arrow-key selection. **Search** on the phone (15).
- **Keyboard on PC:** N new task, arrows move, Space finish, D set day, Delete, Ctrl+Z (16).
- **Right-click menu on PC** (tomorrow, pick day, backlog, delete). **Swipes on phone:** right to finish, left to reschedule (17).
- **Drag on PC:** the row lifts, a gap opens where it will land, and tasks reorder within a day (22).

### 3.7 Reminders

- An alert at the task's time, on phone and PC (11).
- A morning summary just before 8:00 Lusaka time: what is due, what is overdue and where the plan stands.
- An evening nudge to plan tomorrow.
- A warning before a deadline.
- Each kind of reminder has its own switch in Settings.

### 3.8 Calendars and connections

- Lelo signs in to Outlook (calendar and mail) and Google (Calendar and Gmail) directly. Both of Kule's accounts are personal accounts.
- Calendar events show as grey rows in Today, in the week and in the Calendar views, on phone and PC (3).
- A **Connections** screen has one switch per account. Switching one off hides its events and suggestions.
- **Trip packing list.** When a trip appears on the calendar, Lelo quietly offers to add the packing list, due the day before. Kule's real packing list still has to be supplied; the prototype items are placeholders.
- **Personal Finance app:** shown in Connections as "later". The real feed is deferred to after v1 at Kule's request. Lelo never writes to the finance app, and ticking a task never marks a bill as paid.

### 3.9 Suggested

A screen of quiet suggestions on phone and PC. Nothing is added until accepted.

- From mail: a flagged or starred email, a bill (task three days before it is due), a delivery, a school email that needs action.
- From the calendar: a preparation task before an event, and the trip packing list.
- From Lelo itself: a stale-task nudge (do it, or move it to backlog).
- Every suggestion has "View the email" (or event) and "Stop suggesting these". One plain page lists exactly what Lelo reads (19).

### 3.10 Insights

v1 ships figures for the current plan only. The three-plan history waits for real data (1.1).

- One framing question with a plain-sentence answer.
- Four headline figures, each with "x of y" and a comparison line. "Too few yet" replaces a misleading rate. No colour ratings.
- A by-kind table, a watch-list of tasks to follow up, and the done list.
- The records behind every figure, and a footer on coverage and limits.

### 3.11 Import from Microsoft To Do

- A first-run import brings lists, tasks, steps, due dates, reminders and repeats from Microsoft To Do through Microsoft's To Do API (13).
- Kule's date-range blocks (one To Do task per date range, with the real to-dos as steps) need a mapping: steps of a block become tasks, and the block becomes the plan or goes to the backlog. Kule chooses per list on an import screen before anything is written.
- About 260 open items were still only in To Do when last counted, spread over a backlog list, a projects list, a shopping list and older date-range blocks.
- The 17 tasks in the old Lelo page inside Claude come across from its backup file.

### 3.12 Offline and sync

- Adding, editing and ticking work with no signal. Changes sync when the connection returns (18).
- A small mark shows when changes are saved.
- Phone and PC show the same data within seconds when both are online.

### 3.13 Settings, first run and empty screens

- **Settings:** connected accounts, plan length and start day, reminders, kinds, theme (light, dark, follow the system), high contrast (14).
- **First run:** sign in, optional import, an empty first plan.
- **Empty states:** "today is clear", an empty list, no suggestions (19).

### 3.14 Installable app

- Installs to the phone home screen and the Windows taskbar with its own icon and wordmark (24).
- Opens in its own window with no browser bars.

## 4. Visual system

Taken from the prototype after the Impeccable pass. The prototype source in `design/prototype/` holds the exact values.

- **Type:** the Segoe UI system stack. Sizes 12, 14, 16, 20 and 28 only. Segoe UI ships with Windows, not with phones, so on the phone the stack falls back to the phone's own system font (Roboto on Android, San Francisco on iPhone). Segoe cannot be bundled without a licence.
- **Spacing:** a 4 px grid.
- **Colour:**

| Token | Light | Dark |
| --- | --- | --- |
| Background | #FFFFFF | #111317 |
| Sidebar | #F4F5F7 | #0C0E11 |
| Surface | #FFFFFF | #181B20 |
| Text | #15171C | #ECEEF2 |
| Line | #E4E6EA | #262A31 |
| Accent | #2563C9 | #8FB1F5 |
| Accent soft | #E9EFFA | #1B2740 |
| People | #8A3A8F | #DDA0E0 |
| Work | #9A4A12 | #E7A06E |
| Errands | #26734F | #74C7A0 |
| Now line | #B93A0A | #FF9166 |

- **Layout:** flat and ruled. Hairlines, no shadows, no gradients, no glass, no cards inside cards, no tinted column fills. Kind is a hollow ring, never a filled dot. In PC week columns the kind's name shows on hover (25).
- **Progress:** a ring in the header, segmented bars for steps and kinds, thick rounded accent bars on Insights that grow in.
- **Motion:** ease-out only, no bounce. Views fade up, sections fold, details and sheets slide (21).
- **Icons:** one family, Microsoft's Fluent System Icons (27).
- **One component set** for phone and PC. No pill chips or dashed buttons on the phone (26).
- **Impeccable:** every screen is run through `npx impeccable detect` and audited by hand against its rule catalogue before a version is tagged.

## 5. Not in v1

These go to 1.1 or later.

- The real Personal Finance app feed (needs a small read-only endpoint added to the finance app first).
- Three-plan history in Insights.
- A global Windows hotkey for quick add, and Windows materials (tinted sidebar, native title bar). An installed web app cannot register a global hotkey, so this needs a desktop wrapper. See the build plan.
- Blocking tasks into hours, sharing a list with a partner, files and photos on tasks, home-screen widget, watch app, voice add, bulk select, an "important" star, a choice of accent colours, a weekly digest email.

## 6. Open questions for Kule

1. Which web address will Lelo use? An installable app needs HTTPS, and HTTPS needs a domain or subdomain pointed at the Oracle server.
2. Is the phone an iPhone or an Android phone? Both work. On an iPhone, alerts only arrive after Lelo is added to the home screen.
3. Should mail triage in v1 be rules only (flagged, starred, known senders, bill and delivery patterns), or may the server also ask the Claude API to judge emails such as school notices? The second costs a little per email and sends email text to the API.
4. What is on Kule's real trip packing list?
5. Is it acceptable that the global quick-add hotkey waits for 1.1?
