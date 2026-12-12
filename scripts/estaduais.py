"""
Lima Score — Campeonato Carioca e Paulistão (para a Lima TV).

Lê na ESPN (gratuita, sem chave) os jogos da temporada de cada estadual e grava em data/estaduais.json,
no mesmo formato de jogo usado pelo Brasileirão (status, data, gols), com os dois times embutidos.

Onde passa: cada campeonato tem canais padrão e exceções por jogo, em data/transmissoes_estaduais.json
(editável à mão). Se a ESPN informar um canal brasileiro conhecido, ele também entra.
Se a ESPN falhar, o robô só avisa e mantém o arquivo anterior: nada na TV quebra.
"""
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "estaduais.json"
CANAIS = ROOT / "data" / "transmissoes_estaduais.json"
API = "https://site.api.espn.com/apis/site/v2/sports/soccer/{lg}/scoreboard"

CAMPEONATOS = [
    {"id": "carioca", "liga": "bra.camp.carioca", "nome": "Campeonato Carioca", "curto": "Carioca"},
    {"id": "paulista", "liga": "bra.camp.paulista", "nome": "Paulistão", "curto": "Paulistão"},
]

# nomes de canal que a ESPN pode mandar -> nome usado na Lima TV
CANAIS_CONHECIDOS = {
    "globo": "Globo", "tv globo": "Globo", "sportv": "sportv", "premiere": "Premiere", "ge tv": "ge tv",
    "record": "Record", "recordtv": "Record", "tnt": "TNT", "tnt sports": "TNT", "hbo max": "HBO Max",
    "max": "HBO Max", "cazétv": "CazéTV", "cazetv": "CazéTV", "band": "Band", "sbt": "SBT",
}


def baixar(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (LimaScore)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def temporada():
    """Em novembro e dezembro já olha a temporada seguinte (os estaduais começam em janeiro)."""
    agora = datetime.now(timezone.utc)
    return agora.year + 1 if agora.month >= 11 else agora.year


def status(ev):
    tipo = (ev.get("status") or {}).get("type") or {}
    nome, estado = tipo.get("name", ""), tipo.get("state", "")
    if nome in ("STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_SUSPENDED", "STATUS_ABANDONED"):
        return "POSTPONED"
    if nome == "STATUS_HALFTIME":
        return "PAUSED"
    if estado == "in":
        return "IN_PLAY"
    if estado == "post":
        return "FINISHED"
    return "SCHEDULED"


def time_(c):
    t = c.get("team") or {}
    logo = t.get("logo") or ((t.get("logos") or [{}])[0].get("href", ""))
    return {
        "id": "e" + str(t.get("id", "")),
        "nome": t.get("shortDisplayName") or t.get("displayName") or "?",
        "sigla": (t.get("abbreviation") or "")[:3].upper(),
        "escudo": logo,
    }


def gols(c):
    try:
        return int(float(c.get("score")))
    except (TypeError, ValueError):
        return None


def ler_canais():
    try:
        return json.loads(CANAIS.read_text(encoding="utf-8"))
    except Exception:
        return {}


def canais_do_jogo(camp, ev, casa, fora, manual):
    cfg = manual.get(camp["id"], {})
    excecoes = cfg.get("jogos", {})
    chave = f"{casa['nome']} x {fora['nome']}"
    if str(ev.get("id")) in excecoes:
        return list(excecoes[str(ev.get("id"))])
    if chave in excecoes:
        return list(excecoes[chave])
    out = list(cfg.get("padrao", []))
    comp = (ev.get("competitions") or [{}])[0]
    for b in comp.get("broadcasts", []) or []:
        for n in b.get("names", []) or []:
            c = CANAIS_CONHECIDOS.get(str(n).strip().lower())
            if c and c not in out:
                out.append(c)
    return out


def fase(ev):
    comp = (ev.get("competitions") or [{}])[0]
    for n in comp.get("notes", []) or []:
        if n.get("headline"):
            return n["headline"]
    return ""


def campeonato(camp, ano, manual):
    url = API.format(lg=camp["liga"]) + f"?dates={ano}0101-{ano}0630&limit=500"
    try:
        d = baixar(url)
    except Exception as e:
        print(f"{camp['nome']}: ESPN falhou com datas ({e.__class__.__name__}); tentando sem datas", flush=True)
        d = baixar(API.format(lg=camp["liga"]))
    jogos = []
    for ev in d.get("events", []):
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
            "data": ev.get("date", ""),
            "status": status(ev),
            "casa": tc, "fora": tf,
            "gols_casa": gols(casa), "gols_fora": gols(fora),
            "canais": canais_do_jogo(camp, ev, tc, tf, manual),
        })
    jogos.sort(key=lambda j: j["data"])
    return {"id": camp["id"], "nome": camp["nome"], "curto": camp["curto"], "temporada": ano, "jogos": jogos}


def main():
    ano = temporada()
    manual = ler_canais()
    try:
        antes = json.loads(OUT.read_text(encoding="utf-8"))
    except Exception:
        antes = {"campeonatos": []}
    anteriores = {c["id"]: c for c in antes.get("campeonatos", [])}
    saida = []
    for camp in CAMPEONATOS:
        try:
            c = campeonato(camp, ano, manual)
            # se a temporada nova ainda não tem jogos na ESPN, guarda vazio (a TV esconde a fileira)
            saida.append(c)
            print(f"{camp['nome']} {ano}: {len(c['jogos'])} jogos", flush=True)
        except Exception as e:
            print(f"{camp['nome']}: ESPN falhou ({e.__class__.__name__}); mantendo os dados anteriores", flush=True)
            if camp["id"] in anteriores:
                saida.append(anteriores[camp["id"]])
    novo = {"campeonatos": saida}
    if {"campeonatos": antes.get("campeonatos", [])} == novo:
        return
    novo["atualizado"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    OUT.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Estaduais: erro {e.__class__.__name__}: {e}", flush=True)
        sys.exit(0)
