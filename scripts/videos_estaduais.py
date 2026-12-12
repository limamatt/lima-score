"""
Lima Score — melhores momentos do Carioca, do Paulistão, da Champions, da Premier League e da LaLiga (Lima TV).

Lê os envios dos canais do YouTube que publicam os melhores momentos dos estaduais, acha os vídeos
"MELHORES MOMENTOS" de cada jogo encerrado (pelos dois times e pela data) e grava:
- data/videos_estaduais.json: {id_do_jogo: {id, titulo, publicado, canal}} (o estaduais.py junta nos jogos);
- o campo "video" de cada jogo em data/estaduais.json (é o que a TV lê).
(O estaduais.py também junta os vídeos ao regravar o arquivo.)

Usa a mesma chave YOUTUBE_API_KEY do videos.py. Cada página de 50 vídeos custa 1 unidade da cota,
o robô só relê o que saiu depois da última busca (na primeira vez, os últimos 15 dias), busca no máximo
a cada 20 minutos e só quando teve jogo encerrado nos últimos 3 dias.
"""
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EST = ROOT / "data" / "estaduais.json"
OUT = ROOT / "data" / "videos_estaduais.json"
API = "https://www.googleapis.com/youtube/v3"
MAX_PAGINAS = 40
ESPERA = timedelta(minutes=20)  # no máximo uma busca a cada 20 min (a cota do YouTube é dividida com o resto do robô)
JANELA = timedelta(days=3)      # só procura se teve jogo encerrado nos últimos 3 dias

# canais de cada campeonato, em ordem de preferência
CANAIS = {
    "carioca": ["getv", "RecordRio.Oficial", "TV_FERJ"],
    "paulista": ["paulistao", "CazeTV", "TNTSportsBR"],
    "serieb": ["getv", "xsports.brasil", "espnbrasil", "redetv"],
    "copa": ["getv", "espnbrasil"],
    "libertadores": ["getv", "espnbrasil"],
    "sulamericana": ["espnbrasil", "getv"],
}
# canais cujos títulos às vezes não citam o campeonato ("ARSENAL VENCE O LIVERPOOL | MELHORES MOMENTOS")
SEM_NOME_DO_CAMPEONATO = set()
# o título tem que citar o campeonato...
CAMPEONATO = {
    "carioca": re.compile(r"CARIOCA|CARIOCAO"),
    "paulista": re.compile(r"PAULISTAO|CAMPEONATO PAULISTA"),
    "serieb": re.compile(r"SERIE B"),
    "copa": re.compile(r"COPA DO BRASIL"),
    "libertadores": re.compile(r"LIBERTADORES"),
    "sulamericana": re.compile(r"SUL-?AMERICANA"),
}
# ...e não pode ser de outra categoria (feminino, base, divisões de acesso)
OUTRA_CATEGORIA = re.compile(r"FEMININ|WOMEN|PAULISTAO F\b|\bF \d{4}|SUB-?\d|COPINHA|\bA2\b|\bA3\b|SERIE B|SEGUNDA DIVISAO|TACA INDEPENDENCIA|"
                             r"COPA DA |COPA DO REI|FA CUP|CARABAO|SUPERCOPA|EUROPA LEAGUE|CONFERENCE LEAGUE|AMISTOSO")

# times europeus: nome da ESPN (em inglês) -> como aparecem nos títulos em português
APELIDOS = {
    "BAYERN MUNICH": ["BAYERN DE MUNIQUE", "BAYERN"], "ATLETICO MADRID": ["ATLETICO DE MADRID"],
    "INTERNAZIONALE": ["INTER DE MILAO", "INTER"], "INTER MILAN": ["INTER DE MILAO", "INTER"], "AC MILAN": ["MILAN"],
    "MAN CITY": ["MANCHESTER CITY"], "MAN UNITED": ["MANCHESTER UNITED", "MAN UTD"], "NOTTM FOREST": ["NOTTINGHAM FOREST", "FOREST"], "NOTTINGHAM FOREST": ["FOREST"],
    "SPURS": ["TOTTENHAM"], "TOTTENHAM HOTSPUR": ["TOTTENHAM"], "ATHLETIC CLUB": ["ATHLETIC BILBAO", "ATHLETIC"],
    "REAL BETIS": ["BETIS"], "CELTA VIGO": ["CELTA DE VIGO", "CELTA"], "DEPORTIVO LA CORUNA": ["A CORUNA", "DEPORTIVO"],
    "BORUSSIA DORTMUND": ["DORTMUND"], "BAYER LEVERKUSEN": ["LEVERKUSEN"], "PARIS SAINT-GERMAIN": ["PSG"],
    "SPORTING CP": ["SPORTING"], "WEST HAM UNITED": ["WEST HAM"], "WOLVERHAMPTON WANDERERS": ["WOLVES", "WOLVERHAMPTON"],
    "BRIGHTON & HOVE ALBION": ["BRIGHTON"], "NEWCASTLE UNITED": ["NEWCASTLE"], "RB LEIPZIG": ["LEIPZIG"],
    "PSV EINDHOVEN": ["PSV"], "CLUB BRUGGE": ["BRUGGE"], "SLAVIA PRAGUE": ["SLAVIA PRAGA"], "C PALACE": ["CRYSTAL PALACE"],
    "LEEDS UNITED": ["LEEDS"], "IPSWICH TOWN": ["IPSWICH"], "COVENTRY CITY": ["COVENTRY"], "HULL CITY": ["HULL"],
    "RAYO VALLECANO": ["RAYO"], "REAL SOCIEDAD": ["SOCIEDAD"], "RACING SANTANDER": ["RACING"],
}
# nomes que sozinhos confundem ("DEPORTIVO" também aparece em "DEPORTIVO ALAVÉS"): trocados pelos nomes completos
AMBIGUOS = {"DEPORTIVO": ["A CORUNA", "DEPORTIVO LA CORUNA", "DEPORTIVO DE LA CORUNA"]}
# jogo de liga não tem pênaltis nem eliminação: esses títulos são de copa
SO_COPA = re.compile(r"PENALTIS|ELIMINA")
LIGAS = set()   # ligas sem mata-mata (títulos com pênaltis/eliminação são de copa)
PREFIXOS = r"^(FC|CF|AFC|SC|AC|SSC|SS|RC|CD|UD|RCD|AS|OGC|SL|SK|FK|GNK|KRC|1\. FC) |"
PREFIXOS += r" (FC|CF|AFC|SC|CP|FK|SK)$"
PORTUGUES = [("MUNICH", "MUNIQUE"), ("PRAGUE", "PRAGA"), ("LISBON", "LISBOA"), ("MILAN", "MILAO"), ("ATHENS", "ATENAS")]


def norm(txt):
    txt = unicodedata.normalize("NFKD", txt or "").encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", txt.upper())


CHAVE = ""


def api(caminho, **params):
    params["key"] = CHAVE
    url = f"{API}/{caminho}?{urllib.parse.urlencode(params)}"
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.load(r)


def playlist_de_envios(handle):
    d = api("channels", part="contentDetails", forHandle=handle)
    itens = d.get("items") or []
    return itens[0]["contentDetails"]["relatedPlaylists"]["uploads"] if itens else None


def variantes(nome, completo=""):
    """Jeitos de o time aparecer no título: 'Portuguesa-R' -> PORTUGUESA-R e PORTUGUESA; 'Sampaio RJ' -> SAMPAIO;
    'Bayern Munich' -> BAYERN DE MUNIQUE e BAYERN; 'FC Barcelona' -> BARCELONA."""
    out = set()
    for x in {norm(nome), norm(completo)} - {""}:
        if x in AMBIGUOS:
            out |= set(AMBIGUOS[x])
            continue
        out |= {x, re.sub(r"[- ](R|RJ|SP)$", "", x), re.sub(PREFIXOS, "", x).strip()}
        out |= set(APELIDOS.get(x, []))
        for en, pt in PORTUGUES:
            if en in x:
                out.add(x.replace(en, pt))
    if "BRAGANTINO" in out:
        out |= {"RB BRAGANTINO", "RED BULL BRAGANTINO"}
    return sorted((v for v in out if len(v) >= 3), key=len, reverse=True)


def times_no_titulo(titulo, times):
    """Ids dos times do campeonato citados no título."""
    achados = set()
    for tid, nomes in times.items():
        for v in nomes:
            if re.search(r"(?<![A-Z])" + re.escape(v) + r"(?![A-Z])", titulo):
                achados.add(tid)
                break
    return achados


def jogo_do_video(titulo, publicado, camp_id, jogos, times, handle=""):
    """O jogo encerrado destes dois times que começou até 4 dias antes do vídeo (ou None)."""
    if "MELHORES MOMENTOS" not in titulo:
        return None
    outra = OUTRA_CATEGORIA.search(titulo)
    # na Série B, "SÉRIE B" é justamente o campeonato
    if outra and not (camp_id == "serieb" and outra.group(0) in ("SERIE B", "SEGUNDA DIVISAO")):
        return None
    if not CAMPEONATO[camp_id].search(titulo) and handle not in SEM_NOME_DO_CAMPEONATO:
        return None
    if camp_id in LIGAS and SO_COPA.search(titulo):
        return None
    par = times_no_titulo(titulo, times)
    if len(par) != 2:
        return None
    cands = [j for j in jogos if {j["casa"]["id"], j["fora"]["id"]} == par and j["status"] == "FINISHED"
             and timedelta(0) <= publicado - datetime.fromisoformat(j["data"].replace("Z", "+00:00")) <= timedelta(days=4)]
    return cands[0] if len(cands) == 1 else None


def prioridade(handle, camp_id, jogo):
    """Menor = preferido. Quem transmitiu o jogo vem primeiro (ex.: jogo da CazéTV -> vídeo da CazéTV)."""
    canais = norm(" ".join(jogo.get("canais") or []))
    if handle == "CazeTV" and "CAZE" in canais:
        return 0
    if handle == "TNTSportsBR" and "TNT" in canais:
        return 1
    lista = CANAIS[camp_id]
    return 2 + (lista.index(handle) if handle in lista else 9)


def main():
    global CHAVE
    CHAVE = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not CHAVE:
        print("Vídeos dos estaduais: sem YOUTUBE_API_KEY.")
        return
    arquivos = {}
    for arq in (EST, ROOT / "data" / "serieb.json", ROOT / "data" / "conmebol.json"):
        try:
            arquivos[arq] = json.loads(arq.read_text(encoding="utf-8"))
        except Exception:
            pass
    dados = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    videos = dados.get("jogos", {})
    ultimo = dados.get("ultimo_visto", {})
    playlists = dados.get("playlists", {})
    agora = datetime.now(timezone.utc)
    if dados.get("ultima_busca") and agora - datetime.fromisoformat(dados["ultima_busca"]) < ESPERA:
        return
    antes = json.dumps(videos, sort_keys=True)
    buscou = False

    for camp in [c for d in arquivos.values() for c in d.get("campeonatos", [])]:
        cid = camp["id"]
        if cid not in CANAIS:
            continue
        jogos = camp.get("jogos", [])
        # só vale procurar se teve jogo encerrado nos últimos dias (fora da temporada não gasta nada da cota)
        if not any(j["status"] == "FINISHED" and agora - datetime.fromisoformat(j["data"].replace("Z", "+00:00")) < JANELA
                   for j in jogos):
            continue
        buscou = True
        times = {}
        for j in jogos:
            for t in (j["casa"], j["fora"]):
                times.setdefault(t["id"], variantes(t["nome"], t.get("completo", "")))
        for handle in CANAIS.get(cid, []):
            try:
                pl = playlists.get(handle) or playlist_de_envios(handle)
                if pl:
                    playlists[handle] = pl
            except Exception as e:
                print(f"@{handle}: não deu para ler o canal ({e.__class__.__name__})")
                continue
            if not pl:
                print(f"@{handle}: canal não encontrado")
                continue
            # a CazéTV serve a mais de um campeonato: a última leitura é guardada por campeonato e canal
            chave = f"{cid}:{pl}"
            corte = datetime.fromisoformat(ultimo[chave]) - timedelta(days=1) if chave in ultimo else agora - timedelta(days=15)
            token, paginas, lidos, ligados = None, 0, 0, 0
            while paginas < MAX_PAGINAS:
                params = dict(part="snippet", playlistId=pl, maxResults=50)
                if token:
                    params["pageToken"] = token
                d = api("playlistItems", **params)
                paginas += 1
                parar = False
                for it in d.get("items", []):
                    sn = it["snippet"]
                    pub = datetime.fromisoformat(sn["publishedAt"].replace("Z", "+00:00"))
                    if pub < corte:
                        parar = True
                        break
                    lidos += 1
                    if chave not in ultimo or pub.isoformat() > ultimo[chave]:
                        ultimo[chave] = pub.isoformat()
                    jogo = jogo_do_video(norm(sn.get("title", "")), pub, cid, jogos, times, handle)
                    if not jogo:
                        continue
                    novo = dict(id=sn["resourceId"]["videoId"], titulo=sn.get("title", ""), publicado=sn["publishedAt"], canal=handle)
                    atual = videos.get(jogo["id"])
                    p, pa = prioridade(handle, cid, jogo), prioridade((atual or {}).get("canal"), cid, jogo)
                    # mais de um vídeo do mesmo jogo: fica o do canal preferido e, no mesmo canal, o publicado primeiro
                    if not atual or p < pa or (p == pa and novo["publicado"] < atual["publicado"]):
                        videos[jogo["id"]] = novo
                        ligados += 1
                token = d.get("nextPageToken")
                if parar or not token:
                    break
            print(f"@{handle} ({cid}): {paginas} páginas, {lidos} vídeos lidos, {ligados} melhores momentos ligados")

    if not buscou:
        return
    OUT.write_text(json.dumps(dict(jogos=videos, ultimo_visto=ultimo, playlists=playlists, ultima_busca=agora.isoformat(timespec="seconds")),
                              ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if json.dumps(videos, sort_keys=True) != antes:
        # já põe o vídeo nos jogos do arquivo que a TV lê
        for arq, d in arquivos.items():
            for camp in d.get("campeonatos", []):
                for j in camp.get("jogos", []):
                    if j["id"] in videos:
                        j["video"] = videos[j["id"]]["id"]
            arq.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # vídeo de jogo que já saiu da janela da TV não precisa ficar guardado
    ids = {j["id"] for d in arquivos.values() for c in d.get("campeonatos", []) for j in c.get("jogos", [])}
    if ids:
        for k in [k for k in videos if k not in ids]:
            del videos[k]
        OUT.write_text(json.dumps(dict(jogos=videos, ultimo_visto=ultimo, playlists=playlists, ultima_busca=agora.isoformat(timespec="seconds")),
                                  ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Vídeos dos estaduais: {len(videos)} jogos com melhores momentos.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Vídeos dos estaduais: erro {e.__class__.__name__}: {e}")
        sys.exit(0)
