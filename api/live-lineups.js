// Tonight's posted starting lineups for the Elite Live Hub (LGCHL playoffs + World Juniors).
// Lineup refreshes are committed to the `live-lineups-data` branch so they reach the hub
// without a site deploy; the checked-in copy is the fallback during a feed outage.
const seed = require('../data/live/lineups.json');
const feed = 'https://raw.githubusercontent.com/bellyjelly9393-ux/ELITECHELMEDIA/live-lineups-data/data/live/lineups.json';

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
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
  return res.status(200).json({ ...snapshot, usingSeed });
};
