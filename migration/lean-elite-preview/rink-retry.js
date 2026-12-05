/* Preview mitigation: some loads of the embedded rink never ran its scripts. Reload that frame once. */
(() => {
  'use strict';
  const rink = document.getElementById('pregame-rink');
  const caption = document.getElementById('rink-caption');
  if (!rink || !caption) return;
  const observer = new MutationObserver(() => {
    if (!caption.textContent.startsWith('RINK UNAVAILABLE')) return;
    observer.disconnect();
    rink.src = rink.getAttribute('src') + '&retry=1';
  });
  observer.observe(caption, { childList: true, characterData: true, subtree: true });
})();

/* Inside the hub the two broadcast fonts sometimes fail on their first request and the frame stays in
   Arial. The files are fine, so ask for each failed one once more. */
(() => {
  'use strict';
  const files = { CardDisplay: 'Kanit-BlackItalic', CardLabel: 'Teko' };
  const retried = new Set();
  const retry = () => {
    for (const face of [...document.fonts]) {
      const family = face.family.replace(/["']/g, '');
      if (face.status !== 'error' || !files[family] || retried.has(family)) continue;
      retried.add(family);
      new FontFace(family, `url(/assets/fonts/${files[family]}.woff)`).load().then(font => document.fonts.add(font)).catch(() => {});
    }
  };
  document.fonts.addEventListener('loadingerror', retry);
  // A failure that happened before this script ran raises no further event.
  addEventListener('load', () => document.fonts.ready.then(retry));
  retry();
})();
