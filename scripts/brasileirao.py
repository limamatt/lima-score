"""
Lima Score — Brasileirão Série B (e a virada de temporada da Série A) para a Lima TV.

Lê na ESPN (gratuita, sem chave) os jogos, a classificação, os artilheiros e os líderes em assistências
e grava no mesmo formato do data/estaduais.json (times embutidos em cada jogo), que a TV já sabe mostrar:

- data/serieb.json: a Série B, sempre.
- data/seriea_nova.json: a Série A da temporada nova, só na virada. A Série A da TV vem do data/site.json
  (football-data.org), que só passa para a temporada nova quando o football-data abre a temporada.
  Na semana do primeiro jogo, se o site.json ainda estiver na temporada velha, a TV usa este arquivo
  (tabela zerada e jogos da 1ª rodada). Quando o site.json virar, o arquivo fica vazio de novo.

Virada de temporada: a TV mostra a temporada mais nova cujo primeiro jogo está a no máximo 7 dias.
Antes disso continua mostrando a temporada passada (campeão, tabela final e melhores momentos).
Se a ESPN falhar, o robô só avisa e mantém o arquivo anterior.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from estaduais import API, STANDINGS, baixar, canais_do_jogo, forma, gols, ler_canais, status, time_

ROOT = Path(__file__).resolve().parent.parent
OUT_B = ROOT / "data" / "serieb.json"
OUT_A = ROOT / "data" / "seriea_nova.json"
SITE = ROOT / "data" / "site.json"
VIDEOS = ROOT / "data" / "videos_estaduais.json"
ESTATS = "https://site.api.espn.com/apis/site/v2/sports/soccer/{lg}/statistics?season={ano}"
ANTECEDENCIA = timedelta(days=7)

SERIE_A = {"id": "seriea", "liga": "bra.1", "nome": "Brasileirão Série A", "curto": "Série A"}
SERIE_B = {"id": "serieb", "liga": "bra.2", "nome": "Brasileirão Série B", "curto": "Série B"}
FASES = {"promotion-playoffs": "Playoff do acesso"}


def jogos_da_temporada(camp, ano, manual):
    d = baixar(API.format(lg=camp["liga"]) + f"?dates={ano}&limit=1000")
    jogos = []
    for ev in d.get("events", []):
        comp = (ev.get("competitions") or [{}])[0]
        cs = comp.get("competitors", [])
        casa = next((c for c in cs if c.get("homeAway") == "home"), None)
        fora = next((c for c in cs if c.get("homeAway") == "away"), None)
        if not casa or not fora:
            continue
        tc, tf = time_(casa), time_(fora)
        fase = FASES.get(((ev.get("season") or {}).get("slug") or ""), "")
        notas = [str(n.get("headline") or "") for n in comp.get("notes", []) or []]
        if fase and notas:
            fase += " · " + ("ida" if notas[0].lower().startswith("1st") else "volta")
        jogos.append({
            "id": "e" + str(ev.get("id")),
            "camp": camp["curto"],
            "fase": fase,
            "data": ev.get("date", ""),
            "status": status(ev),
            "casa": tc, "fora": tf,
            "gols_casa": gols(casa), "gols_fora": gols(fora),
            "canais": canais_do_jogo(camp, ev, tc, tf, manual),
        })
    jogos.sort(key=lambda j: j["data"])
    rodadas(jogos)
    return jogos


def rodadas(jogos):
    """A ESPN não informa a rodada: é a ordem do jogo para os dois times (1º jogo de cada um = rodada 1...).
    Jogos de playoff ficam fora da contagem."""
    n = {}
    for j in jogos:
        if j["fase"]:
            j["rodada"] = max(n.values() or [0]) + 1
            continue
        a, b = j["casa"]["id"], j["fora"]["id"]
        r = max(n.get(a, 0), n.get(b, 0)) + 1
        n[a] = n[b] = r
        j["rodada"] = r


def tabela(camp, ano, jogos):
    """Classificação da ESPN; antes do primeiro jogo, todos os times zerados (em ordem alfabética)."""
    times = []
    try:
        d = baixar(STANDINGS.format(lg=camp["liga"], ano=ano))
        for ch in d.get("children", []) or []:
            for e in (ch.get("standings") or {}).get("entries", []) or []:
                t = time_(e)
                st = {s.get("name"): s.get("value") for s in e.get("stats", []) or []}
                num = lambda k: int(st.get(k) or 0)
                t.update(pos=num("rank") or len(times) + 1, pts=num("points"), j=num("gamesPlayed"), v=num("wins"),
                         e=num("ties"), d=num("losses"), gp=num("pointsFor"), gc=num("pointsAgainst"),
                         sg=num("pointDifferential"), forma=forma(jogos, t["id"]))
                times.append(t)
    except Exception as e:
        print(f"{camp['nome']}: classificação falhou ({e.__class__.__name__})", flush=True)
    if not times or not any(t["j"] for t in times):
        # temporada nova: monta a tabela zerada com os times dos jogos
        vistos = {}
        for j in jogos:
            for t in (j["casa"], j["fora"]):
                vistos.setdefault(t["id"], dict(t))
        if vistos:
            times = sorted(vistos.values(), key=lambda t: t["nome"])
            for i, t in enumerate(times):
                t.update(pos=i + 1, pts=0, j=0, v=0, e=0, d=0, gp=0, gc=0, sg=0, forma="")
    times.sort(key=lambda t: t["pos"])
    return [{"grupo": "", "times": times}] if times else []


def jogadores(camp, ano):
    """Artilheiros e líderes em assistências da ESPN: [{nome, time, gols, assistencias}]."""
    try:
        d = baixar(ESTATS.format(lg=camp["liga"], ano=ano))
    except Exception:
        return []
    por = {}
    for s in d.get("stats", []) or []:
        campo = {"goalsLeaders": "gols", "assistsLeaders": "assistencias"}.get(s.get("name"))
        if not campo:
            continue
        for l in s.get("leaders", []) or []:
            a = l.get("athlete") or {}
            time = "e" + str((a.get("team") or {}).get("id", ""))
            k = (a.get("displayName"), time)
            x = por.setdefault(k, {"nome": a.get("shortName") or a.get("displayName") or "?", "time": time, "gols": 0, "assistencias": 0})
            x[campo] = int(l.get("value") or 0)
    return list(por.values())


def primeiro_jogo(jogos):
    datas = [j["data"] for j in jogos if j.get("data")]
    return datetime.fromisoformat(min(datas).replace("Z", "+00:00")) if datas else None


def escolher_temporada(camp, manual, agora):
    """A temporada mais nova cujo primeiro jogo está a no máximo 7 dias (ou já passou)."""
    for ano in (agora.year + 1, agora.year, agora.year - 1):
        try:
            jogos = jogos_da_temporada(camp, ano, manual)
        except Exception as e:
            print(f"{camp['nome']} {ano}: ESPN falhou ({e.__class__.__name__})", flush=True)
            continue
        p = primeiro_jogo(jogos)
        if p and p - ANTECEDENCIA <= agora:
            return ano, jogos
    return None, []


def montar(camp, ano, jogos):
    c = {"id": camp["id"], "nome": camp["nome"], "curto": camp["curto"], "temporada": ano, "jogos": jogos,
         "tabela": tabela(camp, ano, jogos), "jogadores": jogadores(camp, ano)}
    try:
        videos = json.loads(VIDEOS.read_text(encoding="utf-8")).get("jogos", {})
    except Exception:
        videos = {}
    for j in jogos:
        if j["id"] in videos:
            j["video"] = videos[j["id"]]["id"]
    return c


def gravar(arq, campeonatos):
    novo = {"campeonatos": campeonatos}
    try:
        antes = json.loads(arq.read_text(encoding="utf-8"))
        if {"campeonatos": antes.get("campeonatos", [])} == novo:
            return
    except Exception:
        pass
    novo["atualizado"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    arq.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def ano_do_site():
    try:
        return int(str(json.loads(SITE.read_text(encoding="utf-8"))["temporada"]["inicio"])[:4])
    except Exception:
        return 0


def main():
    agora = datetime.now(timezone.utc)
    manual = ler_canais()

    ano, jogos = escolher_temporada(SERIE_B, manual, agora)
    if ano:
        gravar(OUT_B, [montar(SERIE_B, ano, jogos)])
        print(f"Série B {ano}: {len(jogos)} jogos", flush=True)
    else:
        print("Série B: sem dados novos; mantendo o arquivo anterior", flush=True)

    # Série A: só na virada, enquanto o football-data ainda não abriu a temporada nova
    ano_a, jogos_a = escolher_temporada(SERIE_A, manual, agora)
    if ano_a and ano_a > ano_do_site():
        gravar(OUT_A, [montar(SERIE_A, ano_a, jogos_a)])
        print(f"Série A {ano_a}: temporada nova na TV antes do football-data ({len(jogos_a)} jogos)", flush=True)
    elif ano_a:
        gravar(OUT_A, [])


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Brasileirão (ESPN): erro {e.__class__.__name__}: {e}", flush=True)
        sys.exit(0)
