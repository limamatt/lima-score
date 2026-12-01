import json, urllib.request
def g(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=30))
s = g("https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/summary?event=401841327")
print("SUMMARY KEYS", list(s.keys()))
for r in s.get("rosters", [])[:1]:
    for p in r.get("roster", [])[:3]:
        print("PLAYER", json.dumps({k: v for k, v in p.items() if k != "athlete"})[:1500])
        print("ATH", json.dumps(p.get("athlete"))[:400])
bx = s.get("boxscore", {})
print("BOX KEYS", list(bx.keys()))
for pl in bx.get("players", [])[:1]:
    print("BOXPLAYERS", json.dumps(pl)[:1500])
m = g("https://api.cartola.globo.com/atletas/mercado")
a = m["atletas"][:400]
ks = set()
for x in a: ks |= set((x.get("scout") or {}).keys())
print("CARTOLA SCOUTS", sorted(ks))
print("CARTOLA ATL", json.dumps({k: v for k, v in m["atletas"][0].items() if k not in ("gato_meia_hora",)})[:700])
print("POSICOES", m.get("posicoes"))
# core API athlete stats
try:
    c = g("https://sports.core.api.espn.com/v2/sports/soccer/leagues/bra.1/events/401841327/competitions/401841327/competitors")
    print("CORE", json.dumps(c)[:500])
except Exception as e:
    print("CORE erro", e)
