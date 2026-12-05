// The one source of the header menu on the homepage and the leaderboard: the site's own public menu
// and its script, with the preview's few changes. Every edit must match exactly once.

function edit(text, pattern, replacement, label) {
  const found = text.match(new RegExp(pattern.source, "g"));
  if (found?.length !== 1) throw new Error("Public menu changed: " + label);
  return text.replace(pattern, () => replacement);
}

// The homepage's two section links. Only the homepage and leaderboard keep them: with two more entries the
// other pages' headers overflow on narrow desktop screens.
const homeSections = '<a data-ecm-home href="index.html#leagues">League hubs</a>\n<a data-ecm-home href="index.html#playoffs">Playoffs</a>\n';

// On phones the menu follows its button in the page, so Tab goes from the button into the open menu.
// Opening it is wired only where the nav says data-ecm-menu: other pages have their own button handler.
const phoneMenu = `const header=nav.closest('.top'),brand=header&&header.querySelector('.brand');
if(toggle&&brand){const phone=matchMedia('(max-width: 1080px)');
 const place=()=>{closeMenu();if(phone.matches)toggle.after(nav);else brand.after(nav);};
 place();phone.addEventListener('change',place);
 header.addEventListener('focusout',e=>{if(e.relatedTarget&&!header.contains(e.relatedTarget))closeMenu();});}
if(shared){
 toggle.addEventListener('click',()=>{if(nav.classList.contains('open'))return closeMenu();nav.classList.add('open');toggle.setAttribute('aria-expanded','true');toggle.setAttribute('aria-label','Close menu');});
 document.addEventListener('click',e=>{if(!e.target.closest('.top'))closeMenu();});}
`;

export function navigation(readRepo) {
  let script = readRepo("public-navigation.js").toString();
  let markup = JSON.parse(script.match(/const markup=(".*");/)[1]);
  // Tournaments has not moved to this build.
  markup = edit(markup, /\s*<a href="interest\.html[^"]*">Tournaments<\/a>/, "", "Tournaments link");
  markup = edit(markup, /(?=<div class="ecm-nav-group"><button [^>]*>Media )/, homeSections, "Media group");
  script = edit(script, /const markup=.*;(?=\r?\n)/, "const markup=" + JSON.stringify(markup) + ";", "markup");
  script = edit(script, /(?=function closeMenu\(\))/, "const shared=!!toggle&&nav.hasAttribute('data-ecm-menu');\nif(!shared)nav.querySelectorAll('[data-ecm-home]').forEach(a=>a.remove());\n", "menu button");
  script = edit(script, /else closeMenu\(\);\},true\);/,
    "else{const wasOpen=nav.classList.contains('open');closeMenu();if(wasOpen&&shared)toggle.focus();}},true);", "Escape");
  // Escape belongs to the locker chooser only while its list is open; otherwise it closes the phone menu.
  script = edit(script, /e\.target\.closest\('\.lg-locker-chooser'\)/, "e.target.closest(shared?'.lg-locker-chooser.is-open':'.lg-locker-chooser')", "chooser Escape");
  script = edit(script, /(?=const file=location\.pathname)/, phoneMenu, "phone menu");
  return { markup, script: Buffer.from(script) };
}
