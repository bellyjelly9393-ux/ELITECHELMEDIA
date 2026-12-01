/* ECM Live Hub: decorative matchup layer. No card, lineup or stats mutations. */
(() => {
  'use strict';
  const brand = {LGCHL:'/assets/wildman/home/lgchl-logo.webp',LG3S:'/assets/lg3s/art/lg3s-crest-96.webp'};
  const labels = {LGCHL:'LGCHL • ROAD TO THE MEMORIAL CUP',LG3S:'LG3s INTERNATIONAL',WJHC:'LG WORLD JUNIORS'};
  const nation = {canada:'#c92735',czechia:'#235cba',finland:'#386cb6',germany:'#d4a735',slovakia:'#2654a2',sweden:'#d4b83c',switzerland:'#c72c37',usa:'#284c9e','great britain':'#3156a0',italy:'#287cbe',japan:'#bf3044',latvia:'#9d283b',poland:'#bc3445',kazakhstan:'#2ba1ad'};
  // Rows match the four-column arena artwork, left to right.
  const clubScenes = ['377','413','420','422','449','306','450','408','468','364','459','463'];
  const nationScenes = ['canada','slovakia','finland','sweden','germany','czechia','switzerland','usa'];
  const cache = new Map();
  const safeId = v => /^\d+$/.test(String(v ?? '')) ? String(v) : '';
  function asset(side) {
    const id = safeId(side.teamId);
    return side.league === 'LGCHL' ? (id ? '/assets/lgchl/s55/team'+id+'.png' : '') :
      (window.ECMNationFlag?.(side.team) || '');
  }
  // Derive an accent from the original team artwork; never recolour the artwork itself.
  function sample(img) {
    try {
      const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,32,32);
      const px=ctx.getImageData(0,0,32,32).data, bins=new Map();
      for(let i=0;i<px.length;i+=4){
        const [r,g,b,a]=px.subarray(i,i+4),max=Math.max(r,g,b),min=Math.min(r,g,b);
        if(a<180||max<70||max-min<40)continue;
        const key=[r,g,b].map(v=>Math.round(v/48)).join(',');
        const v=bins.get(key)||[0,0,0,0];v[0]++;v[1]+=r;v[2]+=g;v[3]+=b;bins.set(key,v);
      }
      const v=[...bins.values()].sort((a,b)=>b[0]-a[0])[0];
      return v?'rgb('+v.slice(1).map(x=>Math.round(x/v[0])).join(',')+')':null;
    } catch {return null;}
  }
  function image(className,src,parent) {
    const img=document.createElement('img');img.className=className;img.alt='';img.decoding='async';
    if(src)img.src=src;else img.hidden=true;
    img.addEventListener('error',()=>{img.hidden=true;});parent.append(img);return img;
  }
  function create(row) {
    const layer=document.createElement('div');layer.className='elh-match-env';layer.setAttribute('aria-hidden','true');
    const art=[];
    for(const key of ['left','right']){
      const side=document.createElement('div');side.className='elh-env-side elh-env-'+key;
      const logo=image('elh-env-team-logo','',side);
      const name=document.createElement('span');name.className='elh-env-team-name';side.append(name);
      layer.append(side);art.push({logo,name});
    }
    const mast=document.createElement('div');mast.className='elh-env-mast';
    image('elh-env-ecm','/assets/brand/ecm-crest.webp',mast);
    const league=image('elh-env-league','',mast);
    const title=document.createElement('span');mast.append(title);layer.append(mast);
    const center=document.createElement('span');center.className='elh-env-vs';center.textContent='VS';layer.append(center);
    row.prepend(layer);return {layer,art,league,title,center,signature:''};
  }
  const states=new WeakMap();
  function render(box,left,right,meta={}) {
    const row=box.querySelector('.elh-cards-row');if(!row)return;
    let state=states.get(row);if(!state){state=create(row);states.set(row,state);}
    const kind=labels[left.league]?left.league:'WJHC';
    const sig=JSON.stringify([kind,left.team,left.teamId,right.team,right.teamId,meta.label]);
    if(sig===state.signature)return;state.signature=sig;
    const playoff=kind==='LGCHL' && /final|playoff|round|cup|qualifier/i.test(meta.label||'');
    row.dataset.ecmEnv=kind==='LGCHL'?(playoff?'playoff':'chl'):kind==='LG3S'?'lg3s':'wj';
    state.title.textContent=kind==='LGCHL'&&!playoff?'LGCHL • GAME NIGHT':labels[kind];
    if(brand[kind]){state.league.hidden=false;state.league.src=brand[kind];}else{state.league.hidden=true;state.league.removeAttribute('src');}
    [left,right].forEach((side,i)=>{
      const key=i?'right':'left',ref=state.art[i],src=asset(side);
      const country = String(side.team || '').trim().toLowerCase();
      const club = kind === 'LGCHL' ? clubScenes.indexOf(safeId(side.teamId)) : -1;
      const international = kind === 'WJHC' ? nationScenes.indexOf(country === 'united states' ? 'usa' : country) : -1;
      const scene = club >= 0 ? club : international >= 0 ? 12 + international : -1;
      const wing = ref.logo.parentElement;
      wing.classList.toggle('elh-skyline', scene >= 0);
      if (scene >= 0) {
        wing.style.setProperty('--scene-x', (scene % 4) * 100 / 3 + '%');
        wing.style.setProperty('--scene-y', Math.floor(scene / 4) * 25 + '%');
      }
      ref.name.textContent=side.team||'';
      const fallback=nation[String(side.team).toLowerCase()]||'#607d99';
      const apply=color=>{if(state.signature===sig)row.style.setProperty('--env-'+key,color||fallback);};
      apply(cache.get(src)||fallback);
      ref.logo.onload=null;ref.logo.hidden=!src;
      if(!src){ref.logo.removeAttribute('src');return;}
      if(kind==='LGCHL'&&!cache.has(src))ref.logo.onload=()=>{const c=sample(ref.logo);if(c){cache.set(src,c);apply(c);}};
      ref.logo.src=src;
      if(ref.logo.complete&&ref.logo.naturalWidth&&ref.logo.onload)ref.logo.onload();
    });
  }
  window.ECMLineupEnvironment={render};
})();
