// Tonight's posted starting lineups for the Elite Live Hub (LGCHL playoffs + World Juniors).
// Lineup refreshes are committed to the `live-lineups-data` branch so they reach the hub
// without a site deploy; the checked-in copy is the fallback during a feed outage.
const seed = require('../data/live/lineups.json');
const feed = 'https://raw.githubusercontent.com/bellyjelly9393-ux/ELITECHELMEDIA/live-lineups-data/data/live/lineups.json';


// LG3s uses its existing public schedule view and independently published game sheets.
// A roster or team-selected OBS lineup is not a confirmed game sheet.
const lg3sSeed = require('../data/lg3s/pregame-lineups.json');
const lg3sFeed = 'https://raw.githubusercontent.com/bellyjelly9393-ux/ELITECHELMEDIA/lg3s-pregame-data/data/lg3s/pregame-lineups.json';
const publicDb = "https://lrgllzvwgvqagcpiyvfd.supabase.co";
const publicKey = "sb_publishable_9GD6JhLzUGgoPNtahx7eQQ_JDARGIaP";
const et = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'});
const timeEt = new Intl.DateTimeFormat('en-GB',{timeZone:'America/Toronto',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
async function json(url, headers = {}) {
  const response = await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(4000)});
  if(!response.ok)throw Error('HTTP '+response.status);
  return response.json();
}
function mergeLg3s(rows,snapshot) {
  const byId = new Map(snapshot.games.map(g=>[Number(g.lg_game_id),g]));
  return rows.filter(r=>Number.isSafeInteger(Number(r.lg_game_id))&&r.away_nation&&r.home_nation&&Number.isFinite(Date.parse(r.scheduled_at)))
    .map(r=>{
      const sheet=byId.get(Number(r.lg_game_id));
      const side=(id,name)=>({id,name,players:(Array.isArray(sheet?.teams?.[String(id)])?sheet.teams[String(id)]:[])
        .filter(p=>p.gamertag&&p.position).map(p=>({position:p.position,gamertag:p.gamertag,lgUserId:p.lg_user_id??null,jersey:p.jersey_number??null}))});
      const away=side(r.away_lg_team_id,r.away_nation),home=side(r.home_lg_team_id,r.home_nation);
      return {id:Number(r.lg_game_id),league:'LG3S',season:1,date:et.format(new Date(r.scheduled_at)),time:timeEt.format(new Date(r.scheduled_at)),label:'LG3s International',
        posted:away.players.length===4&&home.players.length===4,statsLabel:'',away,home};
    });
}
async function loadLg3s(now=new Date()) {
  // Include the upcoming week; exact game IDs prevent old lineups being reused.
  const q=new URLSearchParams({select:'lg_game_id,scheduled_at,away_lg_team_id,away_nation,home_lg_team_id,home_nation,status',order:'scheduled_at.asc,lg_game_id.asc'});
  q.append('scheduled_at','gte.'+new Date(now.getTime()-24*3600000).toISOString());
  q.append('scheduled_at','lt.'+new Date(now.getTime()+7*86400000).toISOString());
  const [schedule, published]=await Promise.allSettled([
    json(publicDb+'/rest/v1/lg3s_public_games?'+q,{apikey:publicKey,authorization:'Bearer '+publicKey}),
    json(lg3sFeed+'?minute='+Math.floor(now.getTime()/60000))]);
  if(schedule.status!=='fulfilled'||!Array.isArray(schedule.value))return {games:[],status:'unavailable'};
  const data=published.status==='fulfilled'&&published.value?.schema===lg3sSeed.schema&&Array.isArray(published.value.games)?published.value:lg3sSeed;
  return {games:mergeLg3s(schedule.value,data),status:published.status==='fulfilled'&&data!==lg3sSeed?'live':'seed'};
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const lg3sPromise = loadLg3s().catch(()=>({games:[],status:'unavailable'}));
  let snapshot = seed;
  let usingSeed = true;
  try {
    const response = await fetch(feed + '?minute=' + Math.floor(Date.now() / 60000), {
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (response.ok) {
      const raw = await response.text();
      if (raw.length > 0 && raw.length <= 256000) {
        const data = JSON.parse(raw);
        if (data?.schema === seed.schema && Array.isArray(data.games)) {
          snapshot = data;
          usingSeed = false;
        }
      }
    }
  } catch {
    // Keep serving the checked-in lineups if GitHub is unreachable.
  }
  res.setHeader('Cache-Control', usingSeed ? 'no-store' : 'public, max-age=0, s-maxage=45');
  const threes = await lg3sPromise;
  const existing = snapshot.games.filter(g => g.league !== 'LG3S');
  const publishedThrees = snapshot.games.filter(g => g.league === 'LG3S');
  const games = [...existing, ...(threes.status === 'unavailable' ? publishedThrees : threes.games)];
  return res.status(200).json({ ...snapshot, games, usingSeed, lg3sStatus: threes.status });
};
