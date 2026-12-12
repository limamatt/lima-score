"""
Lima Score — Campeonato Carioca e Paulistão (para a Lima TV).

Lê na ESPN (gratuita, sem chave) os jogos da temporada de cada estadual e grava em data/estaduais.json,
no mesmo formato de jogo usado pelo Brasileirão (status, data, gols), com os dois times embutidos.

Onde passa: cada campeonato tem canais padrão e exceções por jogo, em data/transmissoes_estaduais.json
(editável à mão). Se a ESPN informar um canal brasileiro conhecido, ele também entra.
Se a ESPN falhar, o robô só avisa e mantém o arquivo anterior: nada na TV quebra.
"""
import json
import re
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
    # mata-mata: sem classificação; mostra os jogos e o campeão da edição anterior
    {"id": "copa", "liga": "bra.copa_do_brazil", "nome": "Copa do Brasil", "curto": "Copa do Brasil", "copa": True},
]
# fases da Copa do Brasil (a ESPN manda no "slug" da temporada)
FASES_COPA = {"first-round": "1ª fase", "second-round": "2ª fase", "third-round": "3ª fase", "fourth-round": "4ª fase",
              "fifth-round": "5ª fase", "round-of-16": "Oitavas de final", "quarterfinals": "Quartas de final",
              "semifinals": "Semifinal", "final": "Final"}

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
    nome = t.get("shortDisplayName") or t.get("displayName") or "?"
    # nome curto cortado pela ESPN ("Boca "): usa o completo quando ele é curto
    if nome != nome.strip() and len(t.get("displayName") or "") <= 18:
        nome = t["displayName"]
    return {
        "id": "e" + str(t.get("id", "")),
        "nome": nome.strip(),
        "sigla": (t.get("abbreviation") or "")[:3].upper(),
        "escudo": logo,
        "completo": t.get("displayName") or "",   # nome completo, para achar o time nos títulos dos vídeos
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
        h = str(n.get("headline") or "").strip().lower()
        # a ESPN escreve em inglês ("2nd Leg - Flamengo advance 11-0 on aggregate"): fica só a parte que interessa
        if h.startswith("1st leg"):
            return "Jogo de ida"
        if h.startswith("2nd leg"):
            return "Jogo de volta"
        if "penalties" in h:
            return "Decidido nos pênaltis"
        if h.startswith("final"):
            return "Final"
    return ""


def campeonato(camp, ano, manual):
    url = API.format(lg=camp["liga"]) + f"?dates={ano}&limit=500"  # a ESPN não aceita mais intervalo de datas; o ano inteiro funciona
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
        f = fase(ev)
        if camp.get("copa") or camp.get("fases"):
            if camp.get("copa"):
                nome_copa(tc); nome_copa(tf)
            etapa = (camp.get("fases") or FASES_COPA).get(((ev.get("season") or {}).get("slug") or ""), "")
            f = etapa + (" · " + f.lower() if f and etapa and f != "Final" else "") if etapa else f
        jogos.append({
            "id": "e" + str(ev.get("id")),
            "camp": camp["curto"],
            "fase": f,
            "data": ev.get("date", ""),
            "status": status(ev),
            "casa": tc, "fora": tf,
            "gols_casa": gols(casa), "gols_fora": gols(fora),
            "canais": canais_do_jogo(camp, ev, tc, tf, manual),
        })
    jogos.sort(key=lambda j: j["data"])
    c = {"id": camp["id"], "nome": camp["nome"], "curto": camp["curto"], "temporada": ano, "jogos": jogos,
         "tabela": [] if camp.get("copa") and not camp.get("grupos") else tabela(camp, ano, jogos)}
    if camp.get("copa"):
        c["campeao_anterior"] = campeao(camp, ano - 1)
    return c


MINUSCULAS = {"de", "da", "do", "das", "dos", "e"}


def nome_copa(t):
    """Na Copa do Brasil a ESPN corta o nome dos clubes pequenos ("União São") e manda o completo em
    maiúsculas ("UNIÃO SÃO JOÃO"): usa o completo, arrumado, quando é curto."""
    c = re.sub(r"\s+U-?\d{2}$", "", t.get("completo") or "").strip()
    cortado = (t.get("nome") or "").rstrip() != (t.get("nome") or "") or \
        (t.get("nome") or "").split()[-1:] in ([p] for p in MINUSCULAS)
    if not c or len(c) > (22 if cortado else 16):
        return
    if c.isupper() and " " not in c and len(c) <= 4:
        pass   # sigla: CSE, URT
    elif c.isupper():
        partes = c.lower().split()
        c = " ".join(p if (p in MINUSCULAS and i) else (p.upper() if len(p) <= 2 and p not in MINUSCULAS else p.capitalize())
                     for i, p in enumerate(partes))
    t["nome"] = c


def campeao(camp, ano):
    """Campeão de uma edição da copa: quem venceu o último jogo (a final), contando os pênaltis."""
    try:
        d = baixar(API.format(lg=camp["liga"]) + f"?dates={ano}&limit=1000")
    except Exception:
        return None
    finais = [ev for ev in d.get("events", []) if ((ev.get("season") or {}).get("slug") == "final")]
    if not finais:
        return None
    ev = max(finais, key=lambda e: e.get("date", ""))
    if status(ev) != "FINISHED":
        return None
    for c in (ev.get("competitions") or [{}])[0].get("competitors", []):
        if c.get("winner"):
            t = time_(c)
            return {"ano": ano, "nome": t["nome"], "escudo": t["escudo"]}
    return None


STANDINGS = "https://site.api.espn.com/apis/v2/sports/soccer/{lg}/standings?season={ano}"
GRUPOS = {"group a": "Grupo A", "group b": "Grupo B", "group c": "Grupo C", "group d": "Grupo D"}


def nome_grupo(nome):
    """"Group A", "Taça Guanabara - Group A" -> "Grupo A"."""
    m = re.search(r"group\s+([a-h])\b", nome.lower())
    return "Grupo " + m.group(1).upper() if m else GRUPOS.get(nome.strip().lower(), nome)


def forma(jogos, tid):
    """Últimos 5 resultados do time (V, E, D), do mais antigo para o mais recente."""
    out = ""
    for j in jogos:
        if j["status"] != "FINISHED" or tid not in (j["casa"]["id"], j["fora"]["id"]):
            continue
        gc, gf = j["gols_casa"] or 0, j["gols_fora"] or 0
        meu, deles = (gc, gf) if j["casa"]["id"] == tid else (gf, gc)
        out += "V" if meu > deles else "E" if meu == deles else "D"
    return out[-5:]


def tabela(camp, ano, jogos):
    """Classificação da ESPN, por grupo quando houver: [{grupo, times: [{id, nome, sigla, escudo, pos, pts, j, v, e, d, sg, forma}]}].
    Se a ESPN não tiver a classificação, devolve lista vazia (a TV esconde a tabela)."""
    try:
        d = baixar(STANDINGS.format(lg=camp["liga"], ano=ano))
    except Exception as e:
        print(f"{camp['nome']}: classificação falhou ({e.__class__.__name__})", flush=True)
        return []
    grupos = []
    filhos = d.get("children", []) or []
    for ch in filhos:
        nome = str(ch.get("name") or "")
        # tabela única (ex.: "2026-27 LALIGA", "League Phase"): sem título de grupo
        grupo = "" if len(filhos) == 1 else nome_grupo(nome)
        times = []
        for e in (ch.get("standings") or {}).get("entries", []) or []:
            t = time_(e)
            st = {s.get("name"): s.get("value") for s in e.get("stats", []) or []}
            num = lambda k: int(st.get(k) or 0)
            t.update(pos=num("rank") or len(times) + 1, pts=num("points"), j=num("gamesPlayed"), v=num("wins"),
                     e=num("ties"), d=num("losses"), sg=num("pointDifferential"), forma=forma(jogos, t["id"]))
            times.append(t)
        times.sort(key=lambda t: t["pos"])
        # antes do primeiro jogo a tabela vem zerada: mostra assim mesmo (o torcedor já vê os grupos),
        # em ordem alfabética
        if times:
            if not any(t["j"] for t in times):
                times.sort(key=lambda t: t["nome"])
                for i, t in enumerate(times):
                    t["pos"] = i + 1
            grupos.append({"grupo": grupo, "times": times})
    return grupos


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
    # melhores momentos achados pelo videos_estaduais.py
    try:
        videos = json.loads((ROOT / "data" / "videos_estaduais.json").read_text(encoding="utf-8")).get("jogos", {})
    except Exception:
        videos = {}
    for c in saida:
        for j in c.get("jogos", []):
            if j["id"] in videos:
                j["video"] = videos[j["id"]]["id"]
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
