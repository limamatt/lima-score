"""
Lima Score — Libertadores e Sul-Americana (América do Sul na Lima TV).

Lê na ESPN (gratuita, sem chave) os jogos por fase, os grupos, o último campeão e os artilheiros, no mesmo formato
do data/estaduais.json, e grava em data/conmebol.json.

Virada de temporada: mostra a edição mais nova cujo primeiro jogo está a no máximo 7 dias. Antes disso continua
na edição passada (campeão, grupos, artilharia e os últimos jogos do mata-mata).
Se a ESPN falhar, mantém o que já estava no arquivo.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from estaduais import campeao, campeonato, ler_canais
from brasileirao import jogadores

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "conmebol.json"
VIDEOS = ROOT / "data" / "videos_estaduais.json"
ANTECEDENCIA = timedelta(days=7)

FASES = {
    "first-stage": "1ª fase", "second-stage": "2ª fase", "third-stage": "3ª fase",
    "group-stage": "Fase de grupos", "knockout-round-playoffs": "Playoffs das oitavas",
    "round-of-16": "Oitavas de final", "quarterfinals": "Quartas de final", "semifinals": "Semifinal", "final": "Final",
}
CAMPEONATOS = [
    {"id": "libertadores", "liga": "conmebol.libertadores", "nome": "Copa Libertadores", "curto": "Libertadores",
     "fases": FASES, "grupos": True},
    {"id": "sulamericana", "liga": "conmebol.sudamericana", "nome": "Copa Sul-Americana", "curto": "Sul-Americana",
     "fases": FASES, "grupos": True},
]


def primeiro(jogos):
    datas = [j["data"] for j in jogos if j.get("data")]
    return datetime.fromisoformat(min(datas).replace("Z", "+00:00")) if datas else None


def edicao(camp, manual, agora):
    for ano in (agora.year + 1, agora.year, agora.year - 1):
        try:
            c = campeonato(camp, ano, manual)
        except Exception as e:
            print(f"{camp['nome']} {ano}: ESPN falhou ({e.__class__.__name__})", flush=True)
            continue
        p = primeiro(c["jogos"])
        if p and p - ANTECEDENCIA <= agora:
            # último campeão: o desta edição, se a final já foi jogada; senão o da anterior
            c["campeao_anterior"] = campeao(camp, ano) or campeao(camp, ano - 1)
            c["jogadores"] = jogadores(camp, ano)
            return c
    return None


def main():
    agora = datetime.now(timezone.utc)
    manual = ler_canais()
    try:
        antes = json.loads(OUT.read_text(encoding="utf-8"))
    except Exception:
        antes = {"campeonatos": []}
    anteriores = {c["id"]: c for c in antes.get("campeonatos", [])}
    try:
        videos = json.loads(VIDEOS.read_text(encoding="utf-8")).get("jogos", {})
    except Exception:
        videos = {}
    saida = []
    for camp in CAMPEONATOS:
        c = edicao(camp, manual, agora)
        if not c:
            print(f"{camp['nome']}: sem dados novos; mantendo os anteriores", flush=True)
            if camp["id"] in anteriores:
                saida.append(anteriores[camp["id"]])
            continue
        for j in c["jogos"]:
            if j["id"] in videos:
                j["video"] = videos[j["id"]]["id"]
        saida.append(c)
        print(f"{camp['nome']} {c['temporada']}: {len(c['jogos'])} jogos, {len(c['tabela'])} grupos", flush=True)
    novo = {"campeonatos": saida}
    if {"campeonatos": antes.get("campeonatos", [])} == novo:
        return
    novo["atualizado"] = agora.isoformat(timespec="seconds")
    OUT.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Conmebol: erro {e.__class__.__name__}: {e}", flush=True)
        sys.exit(0)
