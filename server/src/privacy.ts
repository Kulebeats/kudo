/**
 * The privacy page Google asks for before an OAuth app with Gmail access can be published.
 * Plain HTML from the server, so it opens without signing in and without the app.
 */
export const PRIVACY_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lelo · Privacy</title>
<style>
  body { font: 16px/1.55 "Segoe UI", system-ui, sans-serif; color: #1c1f24; background: #f7f7f5; margin: 0; }
  main { max-width: 42rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  h1 { font-size: 1.6rem; margin: 0 0 0.25rem; }
  h2 { font-size: 1.1rem; margin: 2rem 0 0.5rem; }
  p, li { margin: 0 0 0.75rem; }
  .cap { color: #5b616b; font-size: 0.9rem; }
  a { color: inherit; }
  @media (prefers-color-scheme: dark) { body { color: #e6e7e9; background: #1c1f24; } .cap { color: #a3a8b0; } }
</style>
</head>
<body>
<main>
<h1>Lelo privacy</h1>
<p class="cap">Lelo is a personal to-do app run by one person, for their own use, on their own server.</p>

<h2>What Lelo reads</h2>
<p>When you connect Outlook or Gmail, Lelo reads the sender, subject and short preview of new mail in your inbox every 15 minutes, with read-only access. It never sends, changes, moves or deletes mail, and it doesn’t read attachments.</p>
<p>When you add a calendar link, Lelo reads the events on it.</p>

<h2>What Lelo keeps</h2>
<p>Only messages that look like a bill, a delivery, a request from school or a travel booking are kept, and only their sender, subject, preview, date and a link back to the message. They are deleted after two weeks. Everything else is looked at and forgotten.</p>
<p>The sign-in tokens Microsoft and Google give Lelo are kept on Lelo’s server and never sent to a phone or browser. Your tasks are kept on the same server and on your own devices.</p>

<h2>Who sees it</h2>
<p>No one else. Lelo doesn’t share, sell or send your data anywhere, has no ads or tracking, and doesn’t use it to train anything.</p>
<p>Lelo’s use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>

<h2>Stopping</h2>
<p>Sign out of an account in Lelo’s Connections to stop reading it and delete what was kept from it. You can also remove Lelo’s access at any time from your Microsoft or Google account settings.</p>
</main>
</body>
</html>
`;
