import json, urllib.request, time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
def g(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=30))
e = json.load(open("data/estatisticas.json"))["jogos"]
ids = [v["espn"] for v in e.values() if v.get("espn")][:400]
cnt = Counter(); porform = {}
def um(i):
    try:
        s = g(f"https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/summary?event={i}")
    except Exception:
        return []
    out = []
    for r in s.get("rosters", []):
        f = r.get("formation")
        ab = tuple(sorted((p.get("position") or {}).get("abbreviation") for p in r.get("roster", []) if p.get("starter")))
        out.append((f, ab))
    return out
t = time.time()
with ThreadPoolExecutor(8) as ex:
    for res in ex.map(um, ids):
        for f, ab in res:
            porform.setdefault(f, Counter())[ab] += 1
print("TEMPO", round(time.time() - t), len(ids))
for f, c in sorted(porform.items(), key=lambda x: -sum(x[1].values())):
    print("FORM", f, sum(c.values()))
    for ab, n in c.most_common(3):
        print("   ", n, " ".join(ab))
B = "https://sports.core.api.espn.com/v2/sports/soccer/leagues/bra.1"
t = time.time()
for aid in ("158382", "124068", "280978"):
    st = g(B + f"/seasons/2026/types/1/athletes/{aid}/statistics")
    d = {x["name"]: x.get("value") for c in st["splits"]["categories"] for x in c["stats"]}
    print("SEASON", aid, {k: d.get(k) for k in ("appearances", "minutes", "totalPasses", "accuratePasses", "passPct", "totalTackles", "interceptions", "yellowCards", "foulsCommitted", "totalGoals", "goalAssists")})
print("T3", round(time.time() - t, 1))
a = g(B + "/seasons/2026/athletes/124068")
print("ATHLETE", json.dumps({k: a.get(k) for k in ("displayName", "position")})[:400])
