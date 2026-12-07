// Runs before the page paints. Keep in step with web/src/lib/theme.ts.
(function () {
  var pref = 'system';
  var contrast = 'normal';
  try {
    pref = localStorage.getItem('kudo.theme') || 'system';
    contrast = localStorage.getItem('kudo.contrast') || 'normal';
  } catch (e) {}
  var dark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.contrast = contrast === 'high' ? 'high' : 'normal';
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#111317' : '#FFFFFF');
})();
