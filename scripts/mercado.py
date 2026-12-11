"""
Lima Score — mercado mundial para a Janela de Transferências.

Lê na ESPN (API "core") os números da temporada de jogadores de várias ligas do mundo
e grava data/mercado.json. Roda uma vez por semana (workflow mercado.yml).
Os jogadores da Série A vêm do próprio site (data/jogadores.json), com posições mais finas.
"""
import json
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "mercado.json"
B = "https://sports.core.api.espn.com/v2/sports/soccer/leagues/{lg}"
# liga, temporada na ESPN, nome, força relativa (Série A = 0,80)
LIGAS = [
    ("eng.1", 2026, "Inglaterra", 1.00), ("esp.1", 2026, "Espanha", 0.95), ("ita.1", 2026, "Itália", 0.93),
    ("fra.1", 2025, "França", 0.88), ("por.1", 2026, "Portugal", 0.80), ("bel.1", 2026, "Bélgica", 0.76),
    ("usa.1", 2026, "Estados Unidos", 0.72), ("mex.1", 2025, "México", 0.72), ("arg.1", 2026, "Argentina", 0.74),
    ("ksa.1", 2026, "Arábia Saudita", 0.68), ("col.1", 2026, "Colômbia", 0.62), ("chi.1", 2026, "Chile", 0.60),
    ("ecu.1", 2026, "Equador", 0.62), ("per.1", 2026, "Peru", 0.52), ("bra.2", 2025, "Brasil (Série B)", 0.60),
    ("bra.1", 2026, "Brasil (Série A)", 0.80),   # só para idade e nacionalidade; os números vêm do site
]
CAMPOS = {"appearances": "j", "minutes": "mi", "totalGoals": "g", "goalAssists": "a", "totalShots": "ch",
          "shotsOnTarget": "ca", "totalPasses": "pt", "accuratePasses": "pc", "shotAssists": "kp",
          "totalCrosses": "cz", "accurateCrosses": "czc", "totalTackles": "ds", "effectiveTackles": "dsc",
          "interceptions": "it", "totalClearance": "co", "duelsWon": "dw", "duels": "du", "aerialsWon": "aw",
          "wonContest": "drc", "totalContest": "dr", "foulsCommitted": "fc", "foulsSuffered": "fs",
          "yellowCards": "am", "redCards": "vm", "saves": "df", "goalsConceded": "gs", "ballRecovery": "rb"}
MIN_MINUTOS = 450


def get(u, tent=3):
    for k in range(tent):
        try:
            req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (compatible; LimaScore/1.0)"})
            with urllib.request.urlopen(req, timeout=25) as r:
                return json.load(r)
        except Exception:
            if k == tent - 1:
                raise
            time.sleep(1.5 * (k + 1))


def ids_da_liga(lg, yr):
    ids, pag = [], 1
    while True:
        d = get(B.format(lg=lg) + f"/seasons/{yr}/athletes?limit=1000&page={pag}")
        ids += [it["$ref"].split("/athletes/")[1].split("?")[0] for it in d.get("items", [])]
        if pag >= (d.get("pageCount") or 1):
            return ids
        pag += 1


times_cache = {}


def nome_time(ref):
    if not ref:
        return None
    if ref not in times_cache:
        try:
            t = get(ref)
            times_cache[ref] = t.get("shortDisplayName") or t.get("displayName")
        except Exception:
            times_cache[ref] = None
    return times_cache[ref]


def um(lg, yr, aid):
    try:
        st = get(B.format(lg=lg) + f"/seasons/{yr}/types/1/athletes/{aid}/statistics")
    except Exception:
        return None
    d = {}
    for c in (st.get("splits") or {}).get("categories") or []:
        for x in c.get("stats") or []:
            k = CAMPOS.get(x.get("name"))
            if k and x.get("value"):
                d[k] = round(x["value"], 1) if isinstance(x["value"], float) and x["value"] != int(x["value"]) else int(x["value"])
    if (d.get("mi") or 0) < MIN_MINUTOS:
        return None
    try:
        a = get(B.format(lg=lg) + f"/seasons/{yr}/athletes/{aid}")
    except Exception:
        return None
    pos = (a.get("position") or {}).get("abbreviation") or (a.get("position") or {}).get("displayName") or ""
    return dict(id=aid, n=a.get("displayName") or a.get("fullName"), i=a.get("age"), p=pos[:1].upper(),
                t=nome_time((a.get("team") or {}).get("$ref")), nac=a.get("citizenship"), s=d)


def main():
    antigo = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"ligas": {}}
    saida = {"atualizado": time.strftime("%Y-%m-%d"), "ligas": {}}
    for lg, yr, nome, forca in LIGAS:
        t0 = time.time()
        try:
            ids = ids_da_liga(lg, yr)
            with ThreadPoolExecutor(16) as ex:
                jog = [x for x in ex.map(lambda a: um(lg, yr, a), ids) if x]
            saida["ligas"][lg] = dict(nome=nome, temporada=yr, forca=forca, jogadores=jog)
            print(f"{nome}: {len(jog)} jogadores com {MIN_MINUTOS}+ min ({len(ids)} na liga) em {time.time() - t0:.0f}s", flush=True)
        except Exception as e:
            print(f"{nome}: falhou ({e.__class__.__name__}); mantém a leitura anterior", flush=True)
            if lg in antigo.get("ligas", {}):
                saida["ligas"][lg] = antigo["ligas"][lg]
    OUT.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Mercado:", sum(len(v["jogadores"]) for v in saida["ligas"].values()), "jogadores")


if __name__ == "__main__":
    main()
