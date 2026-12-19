"""Test-only: rebuild an LG-style game page from a converted lg-game-capture-v1 file, so the
bookmarklet + converter can be round-trip tested without reaching LeagueGaming.
Table layout follows what __boxx (tools/lgchl-pull/browser.js) reads."""
import json, sys, html

g = json.load(open(sys.argv[1])); gid = int(sys.argv[2])
E = html.escape
a, h = g['away'], g['home']
U = 'index.php?leaguegaming/league&action=league'
per_cols = list(a['goals_by_period'].keys())


def row(cells, tag='td'):
    return '<tr>' + ''.join(f'<{tag}>{c}</{tag}>' for c in cells) + '</tr>'


out = ['<html><head><title>LG Game</title></head><body><div class="p-body-main">']
out.append(f'<a href="{U}&page=team_page&teamid={a["lg_team_id"]}">{E(a["name"])}</a> <span class="lg_game_header">{a["score"]}</span> '
           f'{g["status"]} {g["played_at_text"]} <span class="lg_game_header">{h["score"]}</span> '
           f'<a href="{U}&page=team_page&teamid={h["lg_team_id"]}">{E(h["name"])}</a>')
out.append('<table>' + row(['Period Stats']) + row([''] + per_cols) +
           row([f'{E(a["name"])} ({a["record"]})'] + [a['goals_by_period'][c] for c in per_cols]) +
           row([f'{E(h["name"])} ({h["record"]})'] + [h['goals_by_period'][c] for c in per_cols]) + '</table>')
labels = {'goals': 'Goals', 'total_shots': 'Total Shots', 'hits': 'Hits', 'time_on_attack': 'Time on Attack', 'passing_pct': 'Passing%',
          'face_offs_won': 'Face offs won', 'penalty_minutes': 'Penalty Minutes', 'power_plays': 'Power Plays',
          'power_play_minutes': 'Power Play Minutes', 'blocks': 'Blocks', 'shorthanded_goals': 'Shorthanded Goals'}
out.append('<table>' + row(['Team Stats']) + ''.join(row([v['away'], labels[k], v['home']]) for k, v in g['team_stats'].items()) + '</table>')
pt = ['<table>', row(['Player Stats', 'OVR', 'Player', 'G', 'A', 'P', '+/-', 'TOI', 'TWP', 'S', 'D', 'P%', 'SP', 'H', 'TA', 'GA', 'BS', 'INT', 'PIM', 'PD', 'PK'])]
for side in ('away', 'home'):
    pt.append(row([E(g[side]['full_name'])]))
    for s in [x for x in g['skaters'] if x['side'] == side]:
        r = s['lg_ratings']; badges = (' ' + ' '.join(s['badges'])) if s['badges'] else ''
        name = f'<a href="{U}&page=member&userid={s["lg_user_id"]}">{E(s["player"])}</a> ({s["position"]}) {s["build"]}{badges}'
        pt.append(row([' '.join(map(str, r[:2])), ' '.join(map(str, r[2:])), name, s['goals'], s['ast'], s['pts'], s['plus_minus'],
                       s['time_on_ice'], s['time_with_puck'], s['shots_on_goal_attempts'], s['deflections'], s['pass_pct'],
                       s['saucer_passes'], s['hits'], s['take_aways'], s['give_aways'], s['blocked_shots'], s['interceptions'],
                       s['pims'], s['penalties_drawn'], s['pk_clears']]))
pt.append('</table>')
out += pt
gt = ['<table>', row(['Goalie Stats', 'OVR', 'Goalie', 'S', 'S%', 'GA', 'SV', 'GAA', 'PCS', 'DS', 'BA', 'BA%', 'PS%', 'SOP'])]
for x in g['goalies']:
    r = x['lg_ratings']
    name = f'<a href="{U}&page=member&userid={x["lg_user_id"]}">{E(x["player"])}</a> (G) {x["build"]}'
    gt.append(row([' '.join(map(str, r[:1])), ' '.join(map(str, r[1:])), name, x['shots'], x['s_pct'], x['ga'], x['save'], x['gaa'],
                   x['poke_check_saves'], x['desperate_saves'], x['ba_sv'], x['break_away_pct'], x['pen_shot_pct'], x['shutout_periods']]))
gt.append('</table>')
out += gt
out.append('<table>' + row(['EA Sports API Results']) + row(['Part', 'Periods', 'By', 'At']) +
           ''.join(row([f'View EA Game {p["part"]}', p['periods'], E(p['submitted_by']), p['submitted_at']]) for p in g['ea_parts']) + '</table>')
if g.get('edits'):
    e = g['edits']; out.append(f'<p>This game has been Edited {e["count"]} time(s) The Last edit was by {E(e["last_by"])} on {e["last_at"]}</p>')
out.append('</div></body></html>')
print('\n'.join(map(str, out)))
