import json, urllib.request
def g(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=30))
B = "https://sports.core.api.espn.com/v2/sports/soccer/leagues/bra.1"
r = g(B + "/events/401841327/competitions/401841327/competitors/9967/roster")
print("ROSTER", json.dumps(r)[:600])
it = (r.get("entries") or r.get("items") or [])
e = it[1] if len(it) > 1 else it[0]
print("ENTRY", json.dumps(e)[:800])
ref = (e.get("statistics") or {}).get("$ref")
if ref:
    st = g(ref)
    for cat in st.get("splits", {}).get("categories", []):
        print("CAT", cat.get("name"), [(x["name"], x.get("value")) for x in cat.get("stats", [])])
aid = (e.get("athlete") or {}).get("$ref", "").split("/athletes/")[-1].split("?")[0] or e.get("playerId")
print("AID", aid)
for u in (B + f"/seasons/2026/types/1/athletes/{aid}/statistics", B + f"/seasons/2026/athletes/{aid}/statistics"):
    try:
        st = g(u)
        for cat in st.get("splits", {}).get("categories", []):
            print("SEASON", cat.get("name"), [(x["name"], x.get("value")) for x in cat.get("stats", [])])
        break
    except Exception as ex:
        print("SEASON erro", u, ex)
s = g("https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/summary?event=401841327")
for r_ in s.get("rosters", []):
    print("FORMATION", r_.get("formation"), [ (p.get("position") or {}).get("abbreviation") for p in r_.get("roster", [])])
