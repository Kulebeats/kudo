// Runs before the page paints. Keep in step with web/src/lib/theme.ts.
(function () {
  var pref = 'system';
  var contrast = 'normal';
  var light = 'white';
  var density = 'comfortable';
  try {
    pref = localStorage.getItem('kudo.theme') || 'system';
    contrast = localStorage.getItem('kudo.contrast') || 'normal';
    light = localStorage.getItem('kudo.light') || 'white';
    density = localStorage.getItem('kudo.density') || 'comfortable';
  } catch (e) {}
  var dark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.contrast = contrast === 'high' ? 'high' : 'normal';
  root.dataset.light = light === 'grey' ? 'grey' : 'white';
  root.dataset.density = density === 'compact' ? 'compact' : 'comfortable';
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#1C1F24' : light === 'grey' ? '#F1F2F4' : '#FFFFFF');
})();
