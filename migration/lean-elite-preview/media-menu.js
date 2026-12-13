/* The original LGCHL desk shows a phone menu button that no script on the page opens. */
(() => {
  'use strict';
  const button = document.getElementById('menuBtn');
  const nav = document.getElementById('nav');
  if (!button || !nav) return;
  button.addEventListener('click', () => {
    const open = !nav.classList.contains('open');
    nav.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
})();
