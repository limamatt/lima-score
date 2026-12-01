"""
Lima Score — scouts oficiais do Cartola (Globo), a mesma base dos apps da TV.

Lê o acumulado da temporada (atletas/mercado) e, com a rodada em andamento, soma o que já
aconteceu nela (atletas/pontuados). Grava data/cartola.json com gols, assistências e jogos
de cada atleta. O update.py usa as assistências daqui no lugar das contadas pela narração.
"""
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from estatisticas import clube_por_nome  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "cartola.json"
API = "https://api.cartola.globo.com"
SIGLA = {"FLA": "Flamengo", "BOT": "Botafogo", "COR": "Corinthians", "BAH": "Bahia", "FLU": "Fluminense", "VAS": "Vasco",
         "PAL": "Palmeiras", "SAO": "São Paulo", "SAN": "Santos", "RBB": "Bragantino", "CAM": "Atlético-MG", "CRU": "Cruzeiro",
         "GRE": "Grêmio", "INT": "Internacional", "VIT": "Vitória", "CAP": "Athletico-PR", "CFC": "Coritiba",
         "CHA": "Chapecoense", "REM": "Remo", "MIR": "Mirassol", "CEA": "Ceará", "FOR": "Fortaleza", "JUV": "Juventude",
         "SPT": "Sport", "CUI": "Cuiabá", "GOI": "Goiás", "ACG": "Atlético-GO", "AME": "América-MG"}


def get(caminho):
    req = urllib.request.Request(API + caminho, headers={"User-Agent": "Mozilla/5.0 (compatible; LimaScore/1.0)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def clube(c):
    for nome in (c.get("nome_fantasia"), SIGLA.get(c.get("abreviacao") or c.get("nome")), c.get("nome")):
        if nome:
            cid = clube_por_nome(nome)
            if cid:
                return cid
    return None


def main():
    status = get("/mercado/status")
    mercado = get("/atletas/mercado")
    clubes = {k: clube(v) for k, v in (mercado.get("clubes") or {}).items()}
    atletas = {}
    for a in mercado.get("atletas") or []:
        sc = a.get("scout") or {}
        atletas[str(a["atleta_id"])] = dict(apelido=a.get("apelido"), nome=a.get("nome"), clube=clubes.get(str(a.get("clube_id"))),
                                            A=sc.get("A", 0), G=sc.get("G", 0), jogos=a.get("jogos_num", 0), ate=a.get("rodada_id"),
                                            pos=a.get("posicao_id"))
    # rodada em andamento (mercado fechado): soma o parcial dela
    if status.get("status_mercado") == 2:
        try:
            parcial = get("/atletas/pontuados").get("atletas") or {}
            rod = status.get("rodada_atual")
            for aid, p in parcial.items():
                x = atletas.get(str(aid))
                if x and (x.get("ate") or 0) < rod:
                    sc = p.get("scout") or {}
                    x["A"] += sc.get("A", 0)
                    x["G"] += sc.get("G", 0)
        except Exception as e:
            print(f"Cartola: parcial da rodada indisponível ({e.__class__.__name__})")
    novo = dict(rodada=status.get("rodada_atual"), atletas=atletas)
    antigo = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    if json.dumps(novo, sort_keys=True) != json.dumps({k: antigo.get(k) for k in ("rodada", "atletas")}, sort_keys=True):
        novo["atualizado"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        OUT.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Cartola: {len(atletas)} atletas, {sum(1 for a in atletas.values() if a['A'])} com assistência.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Erro no Cartola: {e.__class__.__name__}: {e}")
