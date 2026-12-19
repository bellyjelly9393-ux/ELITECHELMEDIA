"""ECM Phone Pull file -> drop folders.

    python3 tools/phone-pull/to_drops.py ecm-pull-YYYY-MM-DD.json OUT_DIR

Box scores go through tools/lgchl-pull/convert.py (the same converter as the game-night pulls),
one run per league. Standings, playoff page and member-stats tables are written as they were read.
Nothing is guessed: games without a box score are listed as skipped.
"""
import csv, json, os, subprocess, sys

SRC, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
CONVERT = os.path.join(HERE, '..', 'lgchl-pull', 'convert.py')
LEAGUES = {'wjhc': dict(LEAGUE='LG World Junior Championships', LEAGUE_ID='77', SEASON='33'),
           'lgchl': dict(LEAGUE='LGCHL', LEAGUE_ID='39', SEASON='55')}
d = json.load(open(SRC))
assert d.get('schema') == 'ecm-phone-pull-v1', 'not an ECM Phone Pull file'
os.makedirs(OUT, exist_ok=True)
report = [f"# ECM Phone Pull ({d.get('tag')})", '',
          f"Read {d['started_at']} to {d['finished_at']} in the user's own browser.",
          f"Stopped early: {d['stopped']}" if d.get('stopped') else 'Completed: every planned page was read.', '']


def team_names(key):
    """lg_team_id -> name, from the team links on the pages read for this league."""
    names = {}
    for p in d['pages']:
        if p['key'] != key: continue
        for t in p['tables']:
            for r in t:
                for a in r['a']:
                    if a.get('team') and a.get('t') and a['team'] not in names: names[a['team']] = a['t']
    return names


for key, env in LEAGUES.items():
    boxes = [b for b in d['boxes'] if b.get('key') == key]
    if not boxes: continue
    base = os.path.join(OUT, key)
    raw = os.path.join(base, 'raw'); os.makedirs(raw, exist_ok=True)
    for b in boxes: json.dump(b, open(os.path.join(raw, f"{b['gid']}.json"), 'w'))
    e = dict(os.environ, **env, NIGHT=d['started_at'][:10], GAMES_SCHEDULED=str(len(boxes)),
             SOURCE="Public LG game pages, read one at a time with 20-25 second gaps in the user's own browser (ECM Phone Pull)")
    if key != 'lgchl':   # teams.csv covers LGCHL only; other leagues use the names read off their own pages
        names = team_names(key)
        for b in boxes:   # the period table on each game page names both teams too
            if not b.get('error'):
                for tid, row in zip(b['tids'], b['period'][2:4]): names.setdefault(int(tid), row[0].rsplit(' (', 1)[0])
        tp = os.path.join(base, 'teams.csv')
        with open(tp, 'w', newline='') as fh:
            w = csv.writer(fh); w.writerow(['id', 'abbr', 'name', 'league', 'conf'])
            for tid, n in sorted(names.items()): w.writerow([tid, '', n, env['LEAGUE'], ''])
        e['TEAMS'] = tp
    r = subprocess.run([sys.executable, CONVERT, raw, os.path.join(base, 'games')], env=e, capture_output=True, text=True)
    report += [f"## {env['LEAGUE']}", '', '```', (r.stdout + r.stderr).strip(), '```', '']
    if r.returncode: sys.exit(f'convert failed for {key}:\n{r.stderr}')

for p in d['pages']:
    if p['kind'] in ('standings', 'playoffs'):
        path = os.path.join(OUT, p['key'], f"{p['key']}-{p['kind']}.md"); os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as fh:
            fh.write(f"# {p['key']} {p['kind']} as read from LG (league {p['league']}, season {p['season']})\n\n")
            for t in p['tables']:
                rows = [r['c'] for r in t if any(r['c'])]
                if not rows: continue
                width = max(len(r) for r in rows)
                for i, r in enumerate(rows):
                    fh.write('| ' + ' | '.join((r + [''] * width)[:width]) + ' |\n')
                    if i == 0: fh.write('|' + '---|' * width + '\n')
                fh.write('\n')

for m in d['memberstats']:
    path = os.path.join(OUT, m['key'], f"{m['key']}-{m['season_type']}-{m['kind']}-stats.csv")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    heads = m['headers'] or m['cols'] or []
    with open(path, 'w', newline='') as fh:
        w = csv.writer(fh)
        w.writerow(['lg_user_id', 'gamertag', 'lg_team_id', 'team'] + [h for i, h in enumerate(heads)])
        for row in m['rows']:
            who = next((c for c in row if isinstance(c, dict)), {}) or {}
            w.writerow([who.get('uid'), who.get('name'), who.get('tid'), who.get('team')] +
                       [c.get('extra') if isinstance(c, dict) else c for c in row])
    report.append(f"- {os.path.relpath(path, OUT)}: {len(m['rows'])} rows (LG total {m['total']})")

skipped = [b for b in d['boxes'] if b.get('error')]
report += ['', f"Box scores read: {len(d['boxes']) - len(skipped)}; no box score yet: " +
           (', '.join(str(b['gid']) for b in skipped) or 'none'), '', '## Pull log', '', '```', *d['log'], '```']
open(os.path.join(OUT, 'PULL_REPORT.md'), 'w').write('\n'.join(report) + '\n')
print('\n'.join(report[:40]))
