/* Loads the standalone Great Britain 3D app only when the visitor enters.
 * Keeps WebGL off normal EliteChel Media pages and never embeds the private AI Studio app.
 */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const button=$('enterLocker'), status=$('lockerStatus'), frame=$('lockerFrame'), splash=$('lockerSplash'), standalone=$('openStandalone');
const raw=String(window.ECM_GB_LOCKER_ORIGIN||'').trim();
let base=null;
try{
  const candidate=new URL(raw);
  if(candidate.protocol==='https:' &&
     (/^elitechel-gb-locker(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(candidate.hostname)
      || candidate.hostname==='gb-locker.elitechelmedia.app'
      || candidate.hostname==='gb-locker.wildmanhockey-elitechelmedia.app')
      && candidate.pathname==='/' && !candidate.search && !candidate.hash){
    base=candidate.origin+'/';
  }
}catch{}
if(!base){
  status.textContent='The 3D app is prepared but its separate hosting connection is not live yet. The official roster and hockey cards remain accessible below.';
  button.disabled=true;
  return;
}
button.disabled=false;
standalone.hidden=false;
standalone.href=base;
status.textContent='Explore the interactive 3D dressing room. The experience loads only when you enter.';
const enterRoom=()=>{
  if(frame.src)return;
  button.disabled=true;
  status.textContent='Opening 3D locker room…';
  frame.src=base;
  frame.hidden=false;
  splash.hidden=true;
};
button.addEventListener('click',enterRoom);
// Nation-card visitors have already chosen the 3D room: enter directly.
// On data-saver connections keep the explicit Enter button, with a 2D fallback.
if(!navigator.connection?.saveData) enterRoom();
})();
