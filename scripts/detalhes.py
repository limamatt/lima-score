"""
Lima Score — números de cada jogador em cada jogo (ESPN, API "core").

Passes, passes certos, desarmes, interceptações, recuperações, duelos, cruzamentos e afins.
A cada volta lê só os jogos encerrados que ainda não estão em data/detalhes.json.
O update.py soma tudo por jogador da temporada.
"""
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "data" / "site.json"
ESTAT = ROOT / "data" / "estatisticas.json"
OUT = ROOT / "data" / "detalhes.json"
SUMARIO = "https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/summary?event={}"
CORE = ("https://sports.core.api.espn.com/v2/sports/soccer/leagues/bra.1/events/{e}/competitions/{e}"
        "/competitors/{t}/roster/{a}/statistics/0")
# nome na ESPN -> chave curta
CAMPOS = {"totalPasses": "pt", "accuratePasses": "pc", "totalTackles": "ds", "effectiveTackles": "dsc",
          "interceptions": "it", "ballRecovery": "rb", "duelsWon": "dw", "duels": "du", "totalCrosses": "cz",
          "accurateCrosses": "czc", "totalLongBalls": "lb", "accurateLongBalls": "lbc", "shotAssists": "kp",
          "touches": "to", "totalClearance": "co", "wonContest": "drc", "totalContest": "dr",
          "aerialsWon": "aw", "bigChanceCreated": "gc", "minutes": "mi"}
POR_VEZ = int(sys.argv[1]) if len(sys.argv) > 1 else 25


def get(u):
    req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (compatible; LimaScore/1.0)"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.load(r)


def stats_jogador(e, t, a):
    try:
        st = get(CORE.format(e=e, t=t, a=a))
    except Exception:
        return None
    out = {}
    for cat in (st.get("splits") or {}).get("categories") or []:
        for x in cat.get("stats") or []:
            k = CAMPOS.get(x.get("name"))
            v = x.get("value")
            if k and v:
                out[k] = round(v, 2) if isinstance(v, float) and v != int(v) else int(v)
    return out


def ler_jogo(espn):
    s = get(SUMARIO.format(espn))
    tarefas = []
    for r in s.get("rosters") or []:
        tid = str((r.get("team") or {}).get("id") or "")
        for p in r.get("roster") or []:
            a = (p.get("athlete") or {}).get("id")
            if a and (p.get("starter") or p.get("subbedIn")):
                tarefas.append((tid, str(a)))
    if not tarefas:
        return None
    jog = {}
    with ThreadPoolExecutor(12) as ex:
        for (tid, a), st in zip(tarefas, ex.map(lambda x: stats_jogador(espn, *x), tarefas)):
            if st is not None:
                jog[a] = st
    # se a ESPN ainda não publicou os números (nenhum passe registrado), tenta de novo depois
    if not any(v.get("pt") for v in jog.values()):
        return None
    return jog


def main():
    site = json.loads(SITE.read_text(encoding="utf-8"))
    estat = (json.loads(ESTAT.read_text(encoding="utf-8")) if ESTAT.exists() else {}).get("jogos", {})
    dados = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"jogos": {}}
    feitos = dados.setdefault("jogos", {})
    alvo = [j for j in sorted(site["jogos"], key=lambda j: j["data"], reverse=True)
            if j["status"] == "FINISHED" and str(j["id"]) not in feitos and (estat.get(str(j["id"])) or {}).get("espn")]
    lidos = 0
    for j in alvo[:POR_VEZ]:
        try:
            r = ler_jogo(estat[str(j["id"])]["espn"])
        except Exception as e:
            print(f"Detalhes: jogo {j['id']} falhou ({e.__class__.__name__})")
            continue
        if r:
            feitos[str(j["id"])] = r
            lidos += 1
    if lidos:
        OUT.write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    print(f"Detalhes dos jogadores: {lidos} jogo(s) lido(s), {len(feitos)} no total, faltam {max(0, len(alvo) - lidos)}.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Erro nos detalhes: {e.__class__.__name__}: {e}")
