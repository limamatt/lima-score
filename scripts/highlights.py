"""
Lima Score — vídeo de highlights de cada jogador da Série A (YouTube Data API).

A busca do YouTube custa 100 unidades da cota grátis (10.000 por dia), então o robô procura
no máximo LIMITE jogadores por dia, começando por quem mais jogou, e renova cada um a cada 21 dias.
Grava data/highlights.json: {id_do_jogador: {v: id_do_vídeo, t: título, d: data, em: dia da busca}}.
"""
import html
import json
import os
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "highlights.json"
LIMITE = 60
VALIDADE = 21


def norm(x):
    return "".join(c for c in unicodedata.normalize("NFD", (x or "").lower()) if unicodedata.category(c) != "Mn")


def main():
    chave = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not chave:
        print("Highlights: sem YOUTUBE_API_KEY.")
        return
    site = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
    times = {t["id"]: t["nome"] for t in site["times"]}
    ano = (site.get("temporada") or {}).get("inicio", str(date.today().year))[:4]
    jog = json.loads((ROOT / "data" / "jogadores.json").read_text(encoding="utf-8"))["jogadores"]
    dados = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    hoje = date.today().isoformat()
    meta = dados.setdefault("_dia", {"dia": hoje, "buscas": 0})
    if meta.get("dia") != hoje:
        meta.update(dia=hoje, buscas=0)
    limite_data = (date.today() - timedelta(days=VALIDADE)).isoformat()
    fila = sorted([x for x in jog if (x.get("minutos") or 0) >= 90 and (dados.get(x["id"]) or {}).get("em", "") < limite_data],
                  key=lambda x: -(x.get("minutos") or 0))
    feitos = 0
    for x in fila:
        if meta["buscas"] >= LIMITE:
            break
        nome = x.get("apelido") or x["nome"]
        q = f"{nome} {times.get(x['clube'], '')} highlights {ano}"
        params = dict(part="snippet", type="video", maxResults=6, q=q, order="relevance", videoEmbeddable="true",
                      publishedAfter=f"{ano}-01-01T00:00:00Z", key=chave)
        try:
            with urllib.request.urlopen("https://www.googleapis.com/youtube/v3/search?" + urllib.parse.urlencode(params), timeout=30) as r:
                itens = json.load(r).get("items", [])
        except Exception as e:
            print(f"Highlights: busca falhou ({e.__class__.__name__}); para por hoje.")
            break
        meta["buscas"] += 1
        # o título precisa citar o jogador (apelido ou sobrenome)
        chaves = {norm(nome)} | {norm(p) for p in (x.get("nomeCompleto") or x["nome"]).split() if len(p) > 3}
        chaves |= {norm(nome.split()[-1])}
        escolha = next((i for i in itens if any(k and k in norm(i["snippet"]["title"]) for k in chaves)), None)
        if escolha:
            dados[x["id"]] = dict(v=escolha["id"]["videoId"], t=html.unescape(escolha["snippet"]["title"])[:120],
                                  d=escolha["snippet"]["publishedAt"][:10], em=hoje)
        else:
            dados[x["id"]] = dict(v=None, em=hoje)
        feitos += 1
        time.sleep(0.2)
    OUT.write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    com = sum(1 for k, v in dados.items() if k != "_dia" and v.get("v"))
    print(f"Highlights: {feitos} jogador(es) buscado(s) hoje; {com} com vídeo.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Erro nos highlights: {e.__class__.__name__}: {e}")
