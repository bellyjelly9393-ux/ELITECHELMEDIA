"""Build data/live/lineups.json from LG game-sheet pulls (one JSON object per line).

Each line: {"g": LG game id, "hdr": [away team id, home team id], "when": "...",
            "L": [ {POS: "gamertag|lgUserId|jersey"}, {...} ]}   (first table = away)
Only starters LG lists in the game sheet are used; an empty table means "not posted yet".
"""
import json, re, sys
from datetime import datetime, timezone

POSITIONS = ("LW", "C", "RW", "LD", "RD", "G")

def side(team_id, name, table, stats=None):
    players = []
    for pos in POSITIONS:
        raw = table.get(pos)
        if not raw or raw == "?":
            continue
        tag, uid, jersey = (raw.split("|") + ["", ""])[:3]
        p = {"position": pos, "gamertag": tag.strip()}
        if uid.isdigit():
            p["lgUserId"] = int(uid)
        if jersey.isdigit():
            p["jersey"] = jersey
        line = (stats or {}).get(uid)
        if line and line.get("kind") == ("goalie" if pos == "G" else "skater"):
            p["stats"] = {k: v for k, v in line.items() if k != "kind"}
        players.append(p)
    return {"id": int(team_id), "name": name, "players": players}

def main(raw_path, names_path, out_path, stats_path=None):
    names = json.load(open(names_path))
    stats = json.load(open(stats_path)) if stats_path else {"labels": {}, "stats": {}}
    games = []
    for line in open(raw_path):
        if not line.strip():
            continue
        r = json.loads(line)
        meta = names["games"][str(r["g"])]
        away, home = r["hdr"]
        if [str(away), str(home)] != [str(meta["away"]), str(meta["home"])]:
            raise SystemExit(f"Team mismatch for game {r['g']}")
        book = stats["stats"].get(meta["league"], {})
        a = side(away, names["teams"][str(away)], r["L"][0] if r["L"] else {}, book)
        h = side(home, names["teams"][str(home)], r["L"][1] if len(r["L"]) > 1 else {}, book)
        clock = re.search(r"(\d{1,2}):(\d{2}) ([AP]M)", r.get("when", ""))
        time = (f"{int(clock[1]) % 12 + (12 if clock[3] == 'PM' else 0):02d}:{clock[2]}" if clock else "")
        games.append({"id": r["g"], "league": meta["league"], "label": meta.get("label", ""), "time": time,
                      "statsLabel": stats["labels"].get(meta["league"], ""),
                      "posted": bool(a["players"] and h["players"]), "away": a, "home": h})
    out = {"schema": "ecm-live-lineups-v1", "date": names["date"],
           "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "source": "LeagueGaming game sheets", "games": games}
    json.dump(out, open(out_path, "w"), ensure_ascii=False, indent=2)
    open(out_path, "a").write("\n")

if __name__ == "__main__":
    main(*sys.argv[1:5])
