import json, urllib.request
def g(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=30))
B = "https://sports.core.api.espn.com/v2/sports/soccer/leagues/{}"
for lg in ["bra.2","arg.1","uru.1","chi.1","col.1","ecu.1","par.1","per.1","por.1","mex.1","usa.1","esp.1","eng.1","ita.1","ger.1","fra.1","ned.1","bel.1","tur.1","ksa.1","bra.1"]:
    for yr in (2026, 2025):
        try:
            a = g(B.format(lg) + f"/seasons/{yr}/athletes?limit=3")
            n = a.get("count")
            ref = a["items"][0]["$ref"]
            aid = ref.split("/athletes/")[1].split("?")[0]
            ath = g(ref)
            st = g(B.format(lg) + f"/seasons/{yr}/types/1/athletes/{aid}/statistics")
            d = {x["name"]: x.get("value") for c in st["splits"]["categories"] for x in c["stats"]}
            print("LIGA", lg, yr, "atletas", n, "| pos", (ath.get("position") or {}).get("displayName"), "| idade", ath.get("age"),
                  "| apps", d.get("appearances"), "passes", d.get("totalPasses"), "desarmes", d.get("totalTackles"), "min", d.get("minutes"))
            break
        except Exception as e:
            print("LIGA", lg, yr, "erro", str(e)[:80])
