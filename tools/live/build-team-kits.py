#!/usr/bin/env python3
"""Build data/live/team-kits.json: home (dark) and away (white) uniform colors per team for
the Carbon Arena matchup mode.

World Juniors kits are hand-set from Carbon's own uniforms. LGCHL kits are read from the
team jersey art in assets/lgchl/jerseys/team<id>.webp: the largest strongly coloured (or
very dark) region is the team colour, the next distinct one the accent.

Run from the repository root:  python3 tools/live/build-team-kits.py
Teams come from the LGCHL Season 55 playoff teams in /api/lgchl-playoffs (passed as a saved
JSON file) or, without one, from every jersey file in assets/lgchl/jerseys.
"""
import colorsys
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'data' / 'live' / 'team-kits.json'
JERSEYS = ROOT / 'assets' / 'lgchl' / 'jerseys'

def hexc(rgb):
    return '#%02x%02x%02x' % tuple(max(0, min(255, round(c))) for c in rgb)

def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def shade(h, f):
    return hexc(tuple(c * f for c in rgb(h)))

def lum(c):
    r, g, b = (x / 255 for x in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b

def sat(c):
    return colorsys.rgb_to_hsv(*(x / 255 for x in c))[1]

def dist(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5

def kit(primary, secondary, stripe, number, helmet, pants):
    return dict(primary=primary, secondary=secondary, stripe=stripe, number=number, helmet=helmet, pants=pants)

def white_kit(team, accent=None):
    return kit('#f4f6fa', '#d9dee7', team, accent or team, '#e8ebf0', shade(team, 0.45) if lum(rgb(team)) > 0.2 else team)

# Carbon's existing World Juniors uniforms (src/hockeyAvatars.js / skaterPipeline.js), as
# a dark home kit and a white away kit. Sweden keeps yellow at home and blue away.
WJHC = {
    341: ('Canada', kit('#c82237', '#8e1526', '#f8fafc', '#ffffff', '#c82237', '#172030'),
                    kit('#f8fafc', '#dce2eb', '#c82237', '#c82237', '#e8e9ef', '#172030')),
    342: ('USA', kit('#163c79', '#11234d', '#f3f6fb', '#ffffff', '#163c79', '#172030'),
                 kit('#f6f8fb', '#dce2eb', '#163c79', '#b31942', '#e8ebf0', '#172030')),
    343: ('Sweden', kit('#f2c327', '#b58b11', '#1a478a', '#143661', '#214a86', '#172030'),
                    kit('#1a478a', '#123366', '#f2c327', '#f2c327', '#1a478a', '#172030')),
    344: ('Finland', kit('#18488b', '#10325f', '#f6f9ff', '#ffffff', '#18488b', '#172030'),
                     kit('#f6f9ff', '#dae7f6', '#18488b', '#18488b', '#eaf1fc', '#172030')),
    345: ('Czechia', kit('#b91d3b', '#7c1025', '#eaf3ff', '#ffffff', '#a51a34', '#172030'),
                     kit('#f6f8fb', '#dfe4ec', '#b91d3b', '#1b3f8b', '#e8e9ef', '#172030')),
    404: ('Switzerland', kit('#e12a3b', '#a01b29', '#f8f9fb', '#ffffff', '#e12a3b', '#172030'),
                         kit('#f8f9fb', '#dce2eb', '#e12a3b', '#b91d3b', '#e8e9ef', '#172030')),
    532: ('Germany', kit('#21242a', '#111318', '#f4c845', '#ffffff', '#22242a', '#172030'),
                     kit('#f6f7f9', '#dfe2e8', '#21242a', '#21242a', '#e8ebf0', '#172030')),
    1079: ('Slovakia', kit('#153869', '#102744', '#f5f7fd', '#ffffff', '#173a71', '#172030'),
                       kit('#f6f8fb', '#dce2eb', '#153869', '#153869', '#e8ebf0', '#172030')),
}

def jersey_colors(path):
    im = Image.open(path).convert('RGBA')
    im.thumbnail((160, 160))
    px = [p[:3] for p in (im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata()) if p[3] > 200]
    if not px:
        return None
    q = Image.new('RGB', (len(px), 1))
    q.putdata(px)
    pal = q.quantize(colors=14, method=Image.Quantize.MEDIANCUT)
    counts = sorted(pal.getcolors(), reverse=True)
    raw = pal.getpalette()
    clusters = [((raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]), n / len(px)) for n, i in counts]
    # Merge near-identical shades (fabric folds, lighting) so one colour isn't split up.
    merged = []
    for c, share in clusters:
        for m in merged:
            if dist(c, m[0]) < 70:
                total = m[1] + share
                m[0] = tuple((a * m[1] + b * share) / total for a, b in zip(m[0], c))
                m[1] = total
                break
        else:
            merged.append([c, share])
    clusters = sorted(((tuple(c), share) for c, share in merged), key=lambda x: -x[1])
    # Team colour: largest region that is clearly coloured or very dark (not white/grey).
    team = next((c for c, share in clusters if share > 0.06 and (sat(c) > 0.28 or lum(c) < 0.16)), clusters[0][0])
    accent = next((c for c, share in clusters if share > 0.008 and dist(c, team) > 90 and (sat(c) > 0.25 or lum(c) < 0.16)), None)
    return team, accent

# Hand fixes where the jersey photo misleads the colour reader (shading, two close darks).
OVERRIDES = {
    377: {'primary': '#1c5b36', 'stripe': '#14214d'},  # Swift Current: green with navy
}

def lgchl_kits(team_ids):
    out = {}
    for tid in team_ids:
        path = JERSEYS / f'team{tid}.webp'
        if not path.exists():
            continue
        got = jersey_colors(path)
        if not got:
            continue
        team, accent = got
        th = hexc(team)
        stripe = hexc(accent) if accent else '#f4f6fa'
        number = '#ffffff' if lum(team) < 0.55 else '#111318'
        fix = OVERRIDES.get(tid, {})
        th = fix.get('primary', th)
        stripe = fix.get('stripe', stripe)
        home = kit(th, shade(th, 0.62), stripe, number, th, '#151a24')
        away = white_kit(th, hexc(accent) if accent and lum(accent) < 0.45 else None)
        out[str(tid)] = {'home': home, 'away': away}
    return out

def main():
    teams = {}
    if len(sys.argv) > 1:
        d = json.loads(Path(sys.argv[1]).read_text())
        teams = {int(k): v['name'] for k, v in d.get('teams', {}).items()}
    ids = sorted(teams) or sorted(int(p.stem[4:]) for p in JERSEYS.glob('team*.webp') if p.stem[4:].isdigit())
    lg = lgchl_kits(ids)
    for k, v in lg.items():
        if int(k) in teams:
            v['name'] = teams[int(k)]
    data = {
        'schema': 'ecm-team-kits-v1',
        'note': 'Home = dark kit, away = white kit. LGCHL colours are read from the jersey art; edit a team here to override.',
        'wjhc': {str(k): {'name': n, 'home': h, 'away': a} for k, (n, h, a) in WJHC.items()},
        'lgchl': lg,
    }
    OUT.write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n')
    print(f'{len(data["wjhc"])} World Juniors and {len(lg)} LGCHL teams -> {OUT.relative_to(ROOT)}')

if __name__ == '__main__':
    main()
