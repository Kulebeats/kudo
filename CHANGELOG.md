# Changelog

One entry per version, newest first. Scope for each version is in `docs/BUILD-PLAN.md`.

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
