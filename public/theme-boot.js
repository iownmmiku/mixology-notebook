// Applies the saved look before the first paint, so a dark theme does not
// flash the paper colour on start. Keep the key and ids in step with src/theme.ts.
(function () {
  var bars = { goddess: '#140e15' };
  try {
    var theme = localStorage.getItem('mixology-theme-v1');
    if (!bars[theme]) return;
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bars[theme]);
  } catch (error) {
    // No storage: keep the default look.
  }
})();
