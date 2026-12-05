/* Existing public read-only league feeds. Overview and full lists share ranking rules. */
(()=>{'use strict';
const numeric=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v));
const categories=[['points','Points','skater'],['goals','Goals','skater'],['assists','Assists','skater'],['shots','Shots','skater'],['hits','Hits','skater'],['plus_minus','Plus/minus','skater'],['save_pct','Save percentage','goalie'],['gaa','Goals against per game','goalie'],['saves','Saves','goalie'],['goalie_gp','Games played','goalie']].map(([key,label,kind])=>({key,label,kind}));
function rank(rows,c,league){const minGP=c.kind==='goalie'&&['save_pct','gaa'].includes(c.key)?(league==='lgchl'?8:1):1;
 const sorted=rows.filter(p=>p.kind===c.kind&&numeric(p[c.key])&&Number(p.gp)>=minGP).sort((a,b)=>(Number(a[c.key])-Number(b[c.key]))*(c.key==='gaa'?1:-1)||Number(b.gp)-Number(a.gp)||String(a.gamertag).localeCompare(String(b.gamertag))||String(a.id).localeCompare(String(b.id)));
 let previous=null,r=0;return sorted.map((p,i)=>{const v=Number(p[c.key]);if(i===0||v!==previous)r=i+1;previous=v;return {...p,rank:r};});}
function normalize(p,league,kind){if(league==='lg3s')return {...p,id:p.lg_user_id,kind,team:kind==='goalie'?(p.nations_played_for||[]).join(', '):p.nation,points:p.p,goals:p.g,assists:p.a,save_pct:p.sv_pct,gaa:p.gaa_per_game,saves:p.sv,goalie_gp:p.gp};
 return {...p,id:p.lg_user_id,kind:p.player_kind,team:p.team_name,saves:numeric(p.goalie_shots_against)&&numeric(p.goalie_goals_against)?Number(p.goalie_shots_against)-Number(p.goalie_goals_against):null,goalie_gp:p.gp};}
if(typeof module!=='undefined'&&module.exports){module.exports={rank,normalize,categories};return;}
const $=id=>document.getElementById(id),full=document.body.dataset.leaderboard==='full',params=new URLSearchParams(location.search);
const state={league:params.get('league')==='lg3s'?'lg3s':'lgchl',category:categories.some(c=>c.key===params.get('category'))?params.get('category'):'points',rows:[],page:1,query:params.get('q')||'',request:0,loading:false,failed:false};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=(p,c)=>c.key==='save_pct'?(Number(p[c.key])*100).toFixed(1)+'%':c.key==='gaa'?Number(p[c.key]).toFixed(2):Number(p[c.key]).toLocaleString('en-US');
const playerName=(p,c)=>state.league==='lgchl'&&Number.isSafeInteger(Number(p.id))&&Number(p.id)>0?'<a href="lgchl-player.html?id='+Number(p.id)+'&kind='+c.kind+'&metric='+encodeURIComponent(c.key)+'">'+esc(p.gamertag)+'</a>':esc(p.gamertag);
const nationArt={CAN:'canada',USA:'usa',GBR:'great-britain',GER:'germany',SWE:'sweden',JPN:'japan',ITA:'italy',SUI:'switzerland',LVA:'latvia',POL:'poland',SVK:'slovakia',KAZ:'kazakhstan',CANADA:'canada',GERMANY:'germany',SWEDEN:'sweden',JAPAN:'japan',ITALY:'italy',SWITZERLAND:'switzerland',LATVIA:'latvia',POLAND:'poland',SLOVAKIA:'slovakia',KAZAKHSTAN:'kazakhstan','GREAT BRITAIN':'great-britain','UNITED STATES':'usa'};
const teamLogo=p=>{
 if(state.league==='lgchl')return Number.isSafeInteger(Number(p.lg_team_id))&&Number(p.lg_team_id)>0?'assets/lgchl/s55/team'+Number(p.lg_team_id)+'.png':'assets/brand/ecm-crest.webp';
 const nation=String(p.nation||(Array.isArray(p.nations_played_for)?p.nations_played_for[0]:'')||p.team||'').toUpperCase().split(',')[0].trim();
 return nationArt[nation]?'assets/lg3s/art/nation-'+nationArt[nation]+'.webp':'assets/lg3s/art/lg3s-crest-96.webp';
};
const hockeyCard=(p,c)=>Number.isSafeInteger(Number(p.id))&&Number(p.id)>0?'<a class="hockey-card-link" aria-label="View or build '+esc(p.gamertag)+' hockey card" href="player-cards.html?league='+state.league+'&id='+Number(p.id)+'&kind='+c.kind+'">View / Build Hockey Card →</a>':'';
const href=c=>'league-leaderboard.html?league='+state.league+'&category='+c.key;
function url(){const u=new URL(location.href);u.searchParams.set('league',state.league);if(full){u.searchParams.set('category',state.category);if(state.query)u.searchParams.set('q',state.query);else u.searchParams.delete('q');}history.replaceState(null,'',u);}
function render(){const league=state.league==='lgchl'?'LGCHL':'LG3s';
 if(!full){$('lb-title').textContent=league+(state.league==='lgchl'?' · Season 55 Archive · Top 10':' · Top 10');$('lb-qualification').textContent=state.league==='lgchl'?'Save percentage and goals-against rate: minimum 8 GP. Counting categories: minimum 1 GP.':'Minimum 1 GP. Save percentage and goals against per game include all active goalies.';
 for(const kind of ['skater','goalie'])$(kind==='skater'?'lb-skaters':'lb-goalies').innerHTML=categories.filter(c=>c.kind===kind).map(c=>{const rows=rank(state.rows,c,state.league).slice(0,10);return '<a class="lb-card" href="'+href(c)+'" aria-label="'+league+' '+esc(c.label)+' — view full rankings"><h3>'+esc(c.label)+'</h3>'+(rows.length?'<ol>'+rows.map(p=>'<li><span>'+p.rank+'</span><span class="lb-player">'+esc(p.gamertag)+'<small>'+esc(p.team||'Team unavailable')+'</small></span><strong>'+format(p,c)+'</strong></li>').join('')+'</ol>':'<p>'+(state.loading?'Loading leaders…':'No qualifying statistics available.')+'</p>')+'<footer>View full '+esc(c.label.toLowerCase())+' list →</footer></a>';}).join('');
 }else{const c=categories.find(c=>c.key===state.category),all=rank(state.rows,c,state.league),q=state.query.trim().toLowerCase(),rows=all.filter(p=>!q||[p.gamertag,p.team].some(v=>String(v||'').toLowerCase().includes(q))),pages=Math.max(1,Math.ceil(rows.length/25));state.page=Math.min(state.page,pages);const start=(state.page-1)*25,shown=rows.slice(start,start+25);
 $('lb-title').textContent=league+(state.league==='lgchl'?' · Season 55 Regular Season · ':' · ')+c.label;$('lb-subtitle').textContent=(state.league==='lgchl'?'Regular-season archive · ':'')+'Full '+c.kind+' rankings · '+(c.kind==='goalie'&&['save_pct','gaa'].includes(c.key)?'Minimum '+(state.league==='lgchl'?8:1)+' GP · ':'')+'Tied values share a rank. Search preserves league rank.';document.title=league+' '+c.label+' Rankings | Elitechel Media';$('lb-back').href='league-leaderboards.html?league='+state.league;
 $('lb-full').innerHTML=shown.length?'<ol class="lb-broadcast-list" aria-label="'+esc(league+' '+c.label+' rankings')+'">'+shown.map(p=>'<li class="lb-broadcast-row" style="--lb-crest:url('+teamLogo(p)+')"><div class="lb-rank-marker"><small>RANK</small><b>'+p.rank+'</b></div><img class="lb-team-crest" src="'+teamLogo(p)+'" alt="" loading="lazy"><div class="lb-player-info"><span class="lb-player-tag">'+playerName(p,c)+'</span><span class="lb-team-caption">'+esc(p.team||'Team unavailable')+'</span><span class="lb-position-caption">'+esc(p.position||p.kind.toUpperCase())+' · '+esc(p.gp)+' games played</span></div><div class="lb-metric"><small>'+esc(c.label)+'</small><strong>'+format(p,c)+'</strong></div><div class="lb-card-action">'+hockeyCard(p,c)+'</div></li>').join('')+'</ol>':'<p class="lb-error">'+(state.loading?'Loading full rankings…':q?'No players or teams match your search.':'No qualifying statistics available.')+'</p>';
 $('lb-page').textContent='Page '+state.page+' of '+pages+' · '+rows.length+' players';$('lb-prev').disabled=state.page<=1;$('lb-next').disabled=state.page>=pages;
 }
 if(state.failed)showFeedError();
}
async function readAll(table){
  const rows=[];
  let source, offset=0;
  while(true){
    const query=new URLSearchParams({feed:table,offset:String(offset)});
    const response=await fetch('/api/league-leaderboard?'+query,{cache:'no-store',signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw Error('League feed unavailable');
    const page=await response.json(), label=response.headers.get('X-ECIN-Data');
    if(!Array.isArray(page)||!['synthetic-fixture','public-supabase'].includes(label)||(source&&source!==label))
      throw Error('Unexpected league feed');
    source=label;
    rows.push(...page);
    const token=response.headers.get('X-ECIN-Next-Offset');
    if(token===null)return {rows,source};
    const next=Number(token);
    if(!Number.isSafeInteger(next)||next<=offset||next!==offset+page.length||next>10000)throw Error('Invalid feed pagination');
    offset=next;
  }
}
function showFeedError(){
  const message='<p class="lb-error">League feed unavailable. No example statistics are shown.</p>';
  if(full)$('lb-full').innerHTML=message;
  else{$('lb-skaters').innerHTML=message;$('lb-goalies').innerHTML=message;}
}
async function load(){const request=++state.request,league=state.league;state.rows=[];state.page=1;state.loading=true;state.failed=false;$('lb-data-note').textContent='Private preview. Statistics load from the configured read-only feed.';url();render();$('lb-status').textContent='Loading full league statistics…';$('lb-refresh').disabled=true;
 try{
  let rows,source;
  if(league==='lgchl'){
    const data=await readAll('wm_lgchl_s55_player_leaders');
    rows=data.rows.map(p=>normalize(p,league)); source=data.source;
  }else{
    const [skaters,goalies]=await Promise.all([readAll('lg3s_public_skater_leaders'),readAll('lg3s_public_goalie_leaders')]);
    if(skaters.source!==goalies.source)throw Error('Inconsistent league data source');
    rows=[...skaters.rows.map(p=>normalize(p,league,'skater')),...goalies.rows.map(p=>normalize(p,league,'goalie'))];
    source=skaters.source;
  }
  if(request!==state.request)return;
  const sample=source==='synthetic-fixture';
  state.rows=rows;state.loading=false;render();
  $('lb-data-note').textContent=sample?'Private preview. All rankings on this page use synthetic fixtures.':'Private preview. Rankings use the existing public league statistics feed.';
  $('lb-status').textContent=(league==='lgchl'?'LGCHL Season 55':'LG3s Season 1')+' · '+rows.length+(sample?' synthetic fixture records loaded.':' records loaded from the public league feed.');
 }
 catch(e){if(request!==state.request)return;state.loading=false;state.failed=true;$('lb-status').textContent='Statistics could not load. Select Refresh to retry.';render();}
 finally{if(request===state.request)$('lb-refresh').disabled=false;}}
$('lb-league').value=state.league;$('lb-league').addEventListener('change',()=>{state.league=$('lb-league').value;load();});$('lb-refresh').addEventListener('click',load);document.querySelector('.lb-controls').addEventListener('submit',e=>e.preventDefault());
if(full){$('lb-category').innerHTML=['skater','goalie'].map(kind=>'<optgroup label="'+(kind==='skater'?'Skaters':'Goalies')+'">'+categories.filter(c=>c.kind===kind).map(c=>'<option value="'+c.key+'">'+esc(c.label)+'</option>').join('')+'</optgroup>').join('');$('lb-category').value=state.category;$('lb-search').value=state.query;$('lb-category').addEventListener('change',()=>{state.category=$('lb-category').value;state.page=1;url();render();});$('lb-search').addEventListener('input',()=>{state.query=$('lb-search').value;state.page=1;url();render();});for(const [id,delta] of [['lb-prev',-1],['lb-next',1]])$(id).addEventListener('click',()=>{state.page+=delta;render();$('lb-full').scrollIntoView({block:'start'});});}
load();
})();
