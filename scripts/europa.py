"""
Lima Score — Champions League, Premier League e LaLiga (para a Lima TV).

Mesmo formato do data/estaduais.json (jogos com os dois times embutidos + classificação), gravado em
data/europa.json. Lê na ESPN (gratuita, sem chave) só os jogos de 45 dias atrás até 60 dias à frente:
é o que a TV mostra (resultados recentes, ao vivo, próximos jogos e a forma dos últimos 5 jogos).

Onde passa: canais padrão de cada campeonato e exceções por jogo em data/transmissoes_europa.json
(editável à mão, no mesmo formato do transmissoes_estaduais.json).
Se a ESPN falhar, mantém os dados anteriores daquele campeonato.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from estaduais import API, baixar, fase, gols, status, tabela, time_  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "europa.json"
CANAIS = ROOT / "data" / "transmissoes_europa.json"

CAMPEONATOS = [
    # a Champions tem uma rodada por mês: olha 100 dias para trás para ter os últimos 5 jogos de cada time
    {"id": "ucl", "liga": "uefa.champions", "nome": "UEFA Champions League", "curto": "Champions", "antes": 100},
    {"id": "premier", "liga": "eng.1", "nome": "Premier League", "curto": "Premier League"},
    {"id": "laliga", "liga": "esp.1", "nome": "LaLiga", "curto": "LaLiga"},
]
ANTES, DEPOIS = timedelta(days=45), timedelta(days=60)  # 60 dias: a Champions para entre dezembro e janeiro


def canais_do_jogo(camp, ev, casa, fora, manual):
    """Canais do arquivo de transmissões. (Os canais que a ESPN informa são dos Estados Unidos: não servem aqui.)"""
    cfg = manual.get(camp["id"], {})
    excecoes = cfg.get("jogos", {})
    for chave in (str(ev.get("id")), f"{casa['nome']} x {fora['nome']}"):
        if chave in excecoes:
            return list(excecoes[chave])
    return list(cfg.get("padrao", []))


def temporada(agora):
    """Temporada europeia pelo ano em que começa: de julho a dezembro de 2026 e de janeiro a junho de 2027 = 2026."""
    return agora.year if agora.month >= 7 else agora.year - 1


def meses(agora, antes=ANTES):
    """Meses (AAAAMM) que cobrem a janela da TV. A ESPN não aceita intervalo de datas, mas aceita o mês."""
    out, d = [], (agora - antes).replace(day=1)
    while d <= agora + DEPOIS:
        out.append(d.strftime("%Y%m"))
        d = (d + timedelta(days=32)).replace(day=1)
    return out


def campeonato(camp, agora, manual):
    ano = temporada(agora)
    vistos, jogos = set(), []
    antes = timedelta(days=camp["antes"]) if camp.get("antes") else ANTES
    for mes in meses(agora, antes):
        d = baixar(API.format(lg=camp["liga"]) + f"?dates={mes}&limit=500")
        for ev in d.get("events", []):
            if str(ev.get("id")) in vistos:
                continue
            vistos.add(str(ev.get("id")))
            data = ev.get("date", "")
            try:
                t = datetime.fromisoformat(data.replace("Z", "+00:00"))
            except ValueError:
                continue
            if not (agora - antes <= t <= agora + DEPOIS):
                continue
            comp = (ev.get("competitions") or [{}])[0]
            cs = comp.get("competitors", [])
            casa = next((c for c in cs if c.get("homeAway") == "home"), None)
            fora = next((c for c in cs if c.get("homeAway") == "away"), None)
            if not casa or not fora:
                continue
            tc, tf = time_(casa), time_(fora)
            jogos.append({
                "id": "e" + str(ev.get("id")),
                "camp": camp["curto"],
                "fase": fase(ev),
                "data": data,
                "status": status(ev),
                "casa": tc, "fora": tf,
                "gols_casa": gols(casa), "gols_fora": gols(fora),
                "canais": canais_do_jogo(camp, ev, tc, tf, manual),
            })
    jogos.sort(key=lambda j: j["data"])
    return {"id": camp["id"], "nome": camp["nome"], "curto": camp["curto"], "temporada": ano, "jogos": jogos,
            "tabela": tabela(camp, ano, jogos)}


def main():
    agora = datetime.now(timezone.utc)
    try:
        manual = json.loads(CANAIS.read_text(encoding="utf-8"))
    except Exception:
        manual = {}
    try:
        antes = json.loads(OUT.read_text(encoding="utf-8"))
    except Exception:
        antes = {"campeonatos": []}
    anteriores = {c["id"]: c for c in antes.get("campeonatos", [])}
    try:
        videos = json.loads((ROOT / "data" / "videos_estaduais.json").read_text(encoding="utf-8")).get("jogos", {})
    except Exception:
        videos = {}
    saida = []
    for camp in CAMPEONATOS:
        try:
            c = campeonato(camp, agora, manual)
            saida.append(c)
            print(f"{camp['nome']}: {len(c['jogos'])} jogos na janela da TV", flush=True)
        except Exception as e:
            print(f"{camp['nome']}: ESPN falhou ({e.__class__.__name__}); mantendo os dados anteriores", flush=True)
            if camp["id"] in anteriores:
                saida.append(anteriores[camp["id"]])
    # melhores momentos achados pelo videos_estaduais.py
    for c in saida:
        for j in c.get("jogos", []):
            if j["id"] in videos:
                j["video"] = videos[j["id"]]["id"]
    novo = {"campeonatos": saida}
    if {"campeonatos": antes.get("campeonatos", [])} == novo:
        return
    novo["atualizado"] = agora.isoformat(timespec="seconds")
    OUT.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Europa: erro {e.__class__.__name__}: {e}", flush=True)
        sys.exit(0)
