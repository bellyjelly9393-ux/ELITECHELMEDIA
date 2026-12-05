// Which score may call itself official. League results come from LeagueGaming game records,
// ECM tournament results from a record the operator has confirmed, and everything else is
// provisional. Nothing here takes a model detection: a detection cannot change a score.
(function (root) {
  'use strict';
  var TABLES = {
    lgchl_games: { id: 'lg_game_id', authority: 'LeagueGaming' },
    lg3s_public_games: { id: 'lg_game_id', authority: 'LeagueGaming' },
    esports_games: { id: 'id', authority: 'ECM operator' }
  };
  function whole(value) { return Number.isInteger(value) && value >= 0; }

  function isConfirmed(link, record, operatorConfirms) {
    var table = link && TABLES[link.table];
    if (!table || !record || String(record[table.id]) !== String(link.id)) return false;
    if (record.status !== 'final' || !whole(record.home_score) || !whole(record.away_score)) return false;
    if (link.table === 'lg3s_public_games') return record.is_verified === true;
    // A tournament row can be written by imports, so the operator has to say it is the result.
    if (link.table === 'esports_games') return operatorConfirms === true;
    return true;
  }

  // broadcast = {home, away} as typed at the desk. link.swapped: the overlay's home team is the record's away team.
  function resolve(link, record, broadcast, operatorConfirms) {
    var typed = { home: broadcast.home, away: broadcast.away, status: 'provisional', source: 'broadcast desk', differs: false };
    if (!isConfirmed(link, record, operatorConfirms)) return typed;
    var home = link.swapped ? record.away_score : record.home_score;
    var away = link.swapped ? record.home_score : record.away_score;
    return { home: home, away: away, status: 'confirmed', source: link.table + ':' + link.id,
      authority: TABLES[link.table].authority, differs: home !== broadcast.home || away !== broadcast.away };
  }

  // Adds a line when the score, its standing or the game changes. Earlier lines are never edited.
  function logScore(log, entry) {
    var list = Array.isArray(log) ? log : [];
    var last = list.filter(function (item) { return item.game === entry.game; }).pop();
    if (last && ['home', 'away', 'status', 'typedHome', 'typedAway'].every(function (key) { return last[key] === entry[key]; })) return list;
    return list.concat([entry]).slice(-200);
  }

  var api = { TABLES: TABLES, isConfirmed: isConfirmed, resolve: resolve, logScore: logScore };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EcmScore = api;
})(typeof window === 'object' ? window : this);
