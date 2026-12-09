# Lelo build plan

7 December 2026. This plan takes Lelo from an empty folder to v1.0 in ten versions. Each version ends with something Kule can open on the phone and the PC, and each is tagged in git. No app code exists yet. The spec is `docs/SPEC.md`.

The hard date behind the plan: Microsoft To Do's apps stop on 30 June 2027. The aim is to be living in Lelo well before then, with To Do kept only as a backup.

## 1. The versions at a glance

| Version | Name | What Kule can do when it is done |
| --- | --- | --- |
| 0.1 | Foundation, live on the server | Open Lelo at its own web address, sign in, install it on the phone and the PC, and see the empty app shell in light and dark |
| 0.2 | Tasks | Add tasks with smart quick add, edit them, add steps and notes, tick them off, use lists and the backlog |
| 0.3 | The plan | Run a 14-day plan: Today, the week, planning undated tasks, rollover, repeat, the day-14 wrap-up |
| 0.4 | Offline and control | Use Lelo with no signal, search, use the keyboard, right-click and swipes, change settings |
| 0.5 | Plan views | See the whole plan at once: Week and Calendar on the PC (drag a task onto a day), Day and Calendar on the phone |
| 0.6 | Reminders | Get alerts at a task's time, the morning summary, the evening nudge and deadline warnings |
| 0.7 | Calendars | See Outlook and Google events on phone and PC, inside the plan views, and get the trip packing-list prompt |
| 0.8 | Suggested | Accept or dismiss quiet suggestions from mail, the calendar and stale tasks |
| 0.9 | Insights | Read this plan's Insights, including why tasks were closed |
| 0.10 | Mail suggestions | Get quiet suggestions from Outlook and Gmail: bills, deliveries and school mail |
| 0.11 | Look | Pick a light grey or a softer dark theme, a compact density, see quick-add words in colour, fold the sidebar away or focus on one list |
| 0.12 | Organise | Mark priority, split a list into sections, save views with optional labels, and start a list from a template |
| 0.13 | Act faster | Select several tasks to change at once, add extra or repeating reminders, and keep a quiet daily goal |
| 0.14 | Release candidate | Use Lelo every day for two weeks beside To Do while faults are fixed |
| 1.0 | Lelo replaces To Do | Stop opening To Do |

Tasks come before integrations on purpose. From 0.3 Lelo is usable day to day, so every later version is tested by real use.

## 2. Proposed stack

Lelo uses the same family of tools as Kule's other apps (React, Vite, Express and PostgreSQL with Drizzle), so they share one database server, one way of deploying and one set of habits.

| Layer | Choice | Why |
| --- | --- | --- |
| App type | Installable web app (PWA) | One codebase gives a home-screen app on the phone and a windowed app on the PC. No app store. |
| Front end | React, TypeScript, Vite | Same as Kule's other apps. The prototype is already component-shaped. |
| Styling | Plain CSS with design tokens (CSS variables) | The visual system is small and strict. Tokens come straight from the prototype. No UI kit, which keeps the look from drifting toward a template. |
| Icons | Fluent System Icons | Review item 27. Matches the Segoe and To Do look. |
| Data on the device | IndexedDB (through Dexie) | Every read and write hits the device first, so the app is instant and works offline. |
| Sync | A change log pushed and pulled over the API, last change wins per field | Simple and enough for one person on two devices. Built into the data layer from 0.2 so offline is not bolted on later. |
| Server | Node.js, Express, TypeScript | Same as Kule's other apps. |
| Database | PostgreSQL with Drizzle | Same as Kule's other apps. One PostgreSQL server holds a separate database per app. |
| Sign-in to Lelo | One account (Kule), password plus a long-lived session on each device | Single user. No public sign-up. |
| Reminders | Web Push from a small scheduler on the server | Alerts arrive when Lelo is closed. On an iPhone this needs Lelo added to the home screen. |
| Outlook | Microsoft Graph with an app registration that allows personal accounts | Calendar, mail and the To Do import all come through Graph. |
| Google | Google Calendar and Gmail APIs with a Google Cloud project | Read-only scopes. |
| Tests | Vitest for logic (quick-add parsing, repeat, rollover, sync), Playwright for the main flows at phone and PC sizes | The date and sync rules are where mistakes hurt. |

Two things to check when their version starts, because provider rules change:

- **Google sign-in lifetime (0.6).** A Google project left in "testing" mode has made its users sign in again every 7 days. The plan is to publish the project for personal use so the sign-in lasts. To confirm against Google's current rules at 0.6.
- **Microsoft To Do API (0.8).** The import relies on Graph's To Do endpoints staying available for personal accounts until the June 2027 shutdown. If Microsoft's promised export tool arrives first, the import reads that file instead.

### The PC app

v1 on the PC is the same installable web app, installed from Edge or Chrome. It gets its own window, a taskbar icon and Windows notifications. It cannot register a global hotkey or use Windows materials. Review item 27 asked for the hotkey in v1; this plan moves it to 1.1, where a thin desktop wrapper (Tauri) around the same code adds it. That keeps v1 to one codebase and one deploy.

## 3. Hosting

One Oracle Cloud server runs Lelo beside Kule's other apps.

```
Internet (HTTPS)
      |
   Caddy  (one reverse proxy, automatic HTTPS certificates)
      |-- kudo.<domain>       ->  kudo container        (web app + API)
      |-- other.<domain>      ->  other apps, one container each
      |
   PostgreSQL  (one server, one database per app, not reachable from the internet)
```

- **Docker Compose** runs everything. Each app is its own container with its own settings file, so one app can be updated or restarted without touching the others.
- **Caddy** gives each app its own subdomain and renews HTTPS certificates by itself. An installable app requires HTTPS.
- **Backups:** a nightly dump of each database, kept for 30 days on the server and copied off the server. A restore is rehearsed in 0.9.
- **Deploys:** pushing a version tag builds the container image for `linux/amd64` and `linux/arm64`, and the server pulls it. Rolling back is redeploying the previous tag.
- **Secrets** (database password, Microsoft and Google keys, push keys) live only in a settings file on the server, never in the repository.

### What already exists on the server (checked 7 December 2026)

The server already runs another of Kule's apps with the layout above: Ubuntu with Docker Compose, Caddy with automatic HTTPS certificates, PostgreSQL and a nightly database backup. It has 2 CPUs and 12 GB of memory, which is enough for Lelo beside it.

So 0.1 does not build hosting from nothing. It adds Lelo as its own Compose project with its own database, and adds one site to Caddy. The Caddy change is made only with Kule's go-ahead at that moment, and nothing belonging to the other app is touched.

Checks and gaps to close in 0.1:

- **The server must move or be paid for.** The Oracle account is a Free Trial, ending around 15 December 2026. The current server's shape is `VM.Standard.E5.Flex` (AMD x86, 1 OCPU, 12 GB), which is a paid shape. Oracle reclaims it a few days after the trial ends. There are two ways forward, and Kule is deciding between them:
    - **Move to `VM.Standard.A1.Flex` (ARM).** This is the Always Free shape. The console showed a free allowance of up to 2 OCPU and 12 GB in total on 7 December 2026. It costs nothing, but everything on the server has to be rebuilt for ARM and moved across, including the other app's data.
    - **Upgrade the account and keep E5.Flex.** Nothing moves, and the server is billed monthly.
- **Images for both processors.** Until that is decided, every Lelo container image is built for both `linux/amd64` and `linux/arm64`, so the same version tag runs on either server. No dependency without builds for both is used.
- **Backups off the server.** Today they stay on the same disk.
- **A domain.** There is no owned domain yet.

Needed from Kule before 0.1 can finish: the decision between A1.Flex and a paid E5.Flex, a way in for the build session, and a domain or subdomain to point at it.

## 4. Each version in detail

Numbers in brackets are v1 review items. Every version ends the same way: tests pass, the Impeccable check is clean, it is deployed, Kule tries it on phone and PC, then it is tagged.

### 0.1 Foundation, live on the server

- Repository, project skeleton (web app, server, shared types), tests and checks wired up.
- Design tokens from the prototype, with the accent and People colours separated (25).
- The shared component set for phone and PC: rows, kind rings, buttons, pickers, drawer, sheet, section fold (26). Fluent icons (27).
- App shell: PC sidebar and main area, phone header and bottom bar, light, dark and follow-the-system.
- App icon and wordmark (24). Installable on phone and PC.
- Sign-in.
- Server set up: Docker Compose, Caddy, PostgreSQL, HTTPS, nightly backup, deploy from a tag.

Done when: Kule opens the web address on the phone, signs in, adds Lelo to the home screen, and sees the empty shell match the prototype in light and dark. The same on the PC.

### 0.2 Tasks

- The data model and the device-first data layer with sync between phone and PC.
- Tasks, kinds (add, rename, recolour) and real lists (8).
- Smart quick add: any date, time, deadline, repeat wording, "tonight", "#list", multi-line paste, and the one-tap kind question (1).
- Task details as a right drawer on PC and a slide-in screen on the phone, with one-line Day, Time, Deadline, Repeat and Reminder rows (4, 5).
- Steps with progress, auto-complete of the parent, rename, reorder and delete (9).
- Notes and links (12).
- Backlog that can be opened, edited and added to; "Move to backlog" (9).
- The tick that lingers, then slides out (20). Undo on every change.
- Phone titles wrap to two lines (7). Empty states for lists and kinds (19).

Done when: Kule can keep a real list of tasks in Lelo for a day, on both devices, and both show the same thing.

### 0.3 The plan

- The plan: 14 days by default, the plan strip (23), the progress ring and "5 of 16".
- Today with This Evening and the "now" line. The week on PC and the week strip on the phone.
- PC Week and List views. Drag a task onto a day, with lift, gap and reorder within a day (22).
- The phone planner for undated tasks, and "Pick day".
- Daily rollover with the "from Mon" mark (2).
- The repeat engine (10). The warning when a planned day falls after its deadline.
- The day-14 wrap-up: Carry, Backlog or Drop, then "Start the next plan", with Undo.
- Folding sections and screen transitions (21). Phone header shrink and week swipe (6).

Done when: Kule plans a real fortnight in Lelo and starts using it daily. The wrap-up is tested with a short test plan rather than by waiting 14 days.

### 0.4 Offline and control

- Full offline use: the app opens and works with no signal, changes queue and sync, and a saved mark shows the state (18). Tested in flight mode on the phone with the PC editing the same tasks.
- Search on the phone (15). Ctrl+K on the PC.
- Keyboard control on PC (16). Right-click menu on PC and swipes on the phone (17).
- Settings: plan length and start day, kinds, theme, high contrast (14).

Done when: Kule adds and ticks tasks with the phone in flight mode, and they appear on the PC after reconnecting, with nothing lost or doubled.

### 0.5 Plan views

Added on 8 December 2026 at Kule's request, ahead of reminders. The PC Plan screen gets a List | Week | Calendar switch: Week shows one week of the plan as columns, paged by week, and Calendar shows the whole plan a row per week. Tasks drag from day to day and from "Not planned yet" onto a day. The phone gets Day | Calendar: a grid of the plan's days with a ring per open task, and the tapped day listed below. Each device keeps its own choice. Calendar events join these views in 0.7.

### 0.6 Reminders

- Push notifications on phone and PC.
- The alert at a task's time, the morning summary before 8:00 Lusaka time, the evening nudge and the deadline warning (11).
- A switch for each in Settings.
- Built 8 December 2026: the server checks every minute and keeps a record of what it sent, so nothing goes twice. The signing keys are made on first start and kept in the database; no new settings are needed on the server.

Done when: an alert set for a given minute arrives on the locked phone and on the PC with Lelo closed.

### 0.7 Calendars

- Sign in to Outlook and Google from the Connections screen, with a switch per account.
- Events as grey rows in Today and the week, on phone and PC (3).
- The PC Calendar view and the phone Calendar view (two-week grid, multi-day bar, task rings).
- The kind's name on hover in PC week columns (25).
- The trip packing-list prompt and the packing list template.
- Built 8 December 2026 without a Microsoft or Google sign-in: each calendar is added by its private ICS link, which Outlook and Google both offer. The server reads the link every 15 minutes, keeps it to itself and never sends it to a device. Mail still needs the sign-ins, so it waits for 0.8 or later. The packing list is a starter list edited in Settings.

Done when: Kule's real calendar for the next two weeks shows correctly in Lelo, and switching an account off hides its events.

### 0.8 Suggested

- The Suggested screen on phone and PC.
- Mail suggestions from Outlook and Gmail: flagged or starred emails, bills, deliveries, school emails.
- Calendar suggestions: a preparation task before an event.
- The stale-task nudge.
- "View the email", "Stop suggesting these", and the page that lists what Lelo reads (19).
- The Personal Finance app shown in Connections as "later".
- Built 8 December 2026 without mail: rules over the tasks and the calendars, worked out on the device. Deadlines coming up, trips, getting ready for events, tasks that keep waiting, and tasks that come back. Turned-down suggestions and switched-off rules sync in prefs. Mail needs the Microsoft and Google sign-ins and moves to a later version.

Done when: a week of Kule's real mail produces suggestions worth accepting, and none that add themselves.

### 0.9 Insights

- Insights for the current plan: the framing question, four headline figures, the by-kind table, the watch-list, the done list, the records behind each figure, and the limits footer.
- Import from Microsoft To Do: lists, tasks, steps, due dates, reminders and repeats, with a preview screen where Kule decides what each To Do list becomes (13).
- Import of the 17 tasks from the old KuDo page.
- First-run flow: sign in, import, first plan (19).
- Built 8 December 2026: the Insights screen for the current plan. The To Do import was done separately (255 tasks brought in), so the import screen and the old-page import are no longer needed; the first-run flow moves to the release candidate.

Done when: everything Kule wants from To Do is in Lelo, checked by count against To Do.

### 0.10 Mail suggestions

- Connections: Outlook and Gmail, each through an app of Kule's own (a Microsoft Entra app registration for personal accounts, a Google OAuth client). The client ID and secret are pasted in Connections and stay on the server.
- Read-only access (Mail.Read, gmail.readonly). The server reads sender, subject and preview of new inbox mail every 15 minutes and keeps only what a rule picks out, for two weeks.
- Rules: bills (planned three days before the due date the mail names), deliveries, school mail that asks for something. Each has its own switch in Suggested.
- Built 9 December 2026.

Done when: a week of Kule's real mail produces suggestions worth accepting, and none that add themselves.

### 0.11 to 0.13

Picked by Kule on 9 December 2026 from a comparison with Todoist: see the CHANGELOG as each one is built.

### 0.14 Release candidate

- Two weeks of daily use by Kule, with To Do kept only as a backup.
- Fixes from that use. No new features.
- A full Impeccable audit of every screen, a contrast and keyboard pass, speed on the phone.
- A backup restored onto a blank database, to prove the backups work.

Done when: a full week passes with no fault that sends Kule back to To Do.

### 1.0 Lelo replaces To Do

- Remaining fixes from the release candidate.
- The final safety export from Microsoft To Do, kept as an archive.
- Tag v1.0.0.

## 5. After v1

1.1 picks from: the real Personal Finance feed, three-plan Insights history, the Windows wrapper with the global hotkey, and the review's after-v1 list (time blocking, shared lists, attachments, widget, bulk select, the star, accent choice, weekly digest).

## 6. How the building will happen

Building needs somewhere to run code, tests and deploys. There are two ways, and they combine well:

- **A GitHub repository** (private, under Kule's account). Each version is built on a branch, opened as a pull request, and tagged when merged. This gives history, review and the deploy-from-tag step. Recommended.
- **A Remote Control session** on Kule's PC in `C:\Dev\kudo`. Needed for anything that must run on the PC itself, and for reaching the Oracle server with Kule's own keys.

The folder `C:\Dev\kudo` holds the documents today. Git is initialised and the first commit made as the first step of 0.1.

## 7. Needed from Kule

1. A go-ahead on this plan, or changes to it.
2. A private GitHub repository for Lelo (Claude can create it when asked).
3. The Oracle server's details and a way in, at the start of 0.1.
4. A domain or subdomain for Lelo.
5. Answers to the open questions at the end of the spec.
