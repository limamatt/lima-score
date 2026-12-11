import json, urllib.request
def g(u): return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=30))
for lg in ("bra.2", "bra.1"):
    try:
        d = g(f"https://site.api.espn.com/apis/site/v2/sports/soccer/{lg}/teams")
        for t in [t["team"] for l in d["sports"][0]["leagues"] for t in l["teams"]]:
            if any(x in t["displayName"] for x in ("Novorizontino", "Juventude", "Fortaleza", "Vila Nova")):
                print("TIME", lg, t["id"], t["displayName"], t.get("abbreviation"), (t.get("logos") or [{}])[0].get("href"))
    except Exception as e:
        print("TIME erro", lg, e)
