"""
Lima Score — fotos reais dos jogadores, só com licença livre (Wikimedia Commons, via Wikidata).

As fotos do Commons podem ser usadas em qualquer site, desde que se dê o crédito do autor e a licença,
que ficam guardados junto com cada foto. Grava data/fotos.json: {id: {u: url, a: autor, l: licença, p: página}}.
Roda uma vez por semana (as fotos mudam pouco).
"""
import json
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "fotos.json"
UA = {"User-Agent": "LimaScore/1.0 (https://limamatt.github.io/lima-score/; fotos com licença livre)"}
SPARQL = """
SELECT ?p ?pLabel ?alt ?img ?teamLabel WHERE {
  ?p wdt:P106 wd:Q937857 ; wdt:P18 ?img ; p:P54 ?st .
  ?st ps:P54 ?team .
  ?team wdt:P17 wd:Q155 ; wdt:P31 wd:Q476028 .
  OPTIONAL { ?p skos:altLabel ?alt FILTER(LANG(?alt) IN ("pt","en")) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "pt,en". }
}"""


def norm(x):
    x = "".join(c for c in unicodedata.normalize("NFD", (x or "").lower()) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9 ]+", " ", x).strip()


def get(u, dados=None):
    req = urllib.request.Request(u, data=dados, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def chave_clube(nome):
    n = norm(nome)
    return {"athletico pr": "athletico", "atletico mg": "mineiro", "sao paulo": "sao paulo", "bragantino": "bragantino",
            "vitoria": "vitoria", "gremio": "gremio"}.get(n, n.split()[0])


def main():
    site = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
    times = {t["id"]: t["nome"] for t in site["times"]}
    jog = json.loads((ROOT / "data" / "jogadores.json").read_text(encoding="utf-8"))["jogadores"]
    r = get("https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(SPARQL))
    linhas = r["results"]["bindings"]
    print(f"Fotos: {len(linhas)} linhas do Wikidata")
    # índice: nome normalizado -> lista de (time, imagem)
    idx = {}
    for b in linhas:
        img = b["img"]["value"]
        time_ = norm(b.get("teamLabel", {}).get("value"))
        for nome in (b.get("pLabel", {}).get("value"), b.get("alt", {}).get("value")):
            if nome:
                idx.setdefault(norm(nome), set()).add((time_, img))
    fotos = {}
    for x in jog:
        clube = chave_clube(times.get(x["clube"], ""))
        nomes = [x["nome"], x.get("apelido")]
        achou = None
        for n in nomes:
            cand = idx.get(norm(n), set())
            if not cand:
                continue
            # o clube atual precisa estar no histórico dele no Wikidata, e o nome do arquivo da foto
            # precisa ter uma parte do nome do jogador (evita homônimos e fotos de outra pessoa)
            partes = {t for t in norm(" ".join(filter(None, nomes))).split() if len(t) >= 4}
            arq = lambda img: norm(urllib.parse.unquote(img.rsplit("/", 1)[-1]).replace("_", " "))
            ok = {img for time_, img in cand if clube and clube in time_ and any(t in arq(img) for t in partes)}
            if len(ok) == 1:
                achou = ok.pop()
                break
        if achou:
            fotos[x["id"]] = achou
    print(f"Fotos: {len(fotos)} de {len(jog)} jogadores com foto livre")
    # crédito e licença de cada arquivo (API do Commons, 50 por vez)
    arqs = {urllib.parse.unquote(u.rsplit("/", 1)[-1]): pid for pid, u in fotos.items()}
    meta = {}
    nomes = list(arqs)
    for i in range(0, len(nomes), 50):
        lote = nomes[i:i + 50]
        q = dict(action="query", format="json", prop="imageinfo", iiprop="extmetadata|url", iiurlwidth=240,
                 titles="|".join("File:" + n for n in lote))
        d = get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(q))
        for pg in d.get("query", {}).get("pages", {}).values():
            ii = (pg.get("imageinfo") or [{}])[0]
            em = ii.get("extmetadata") or {}
            autor = re.sub(r"<[^>]+>", "", (em.get("Artist") or {}).get("value", "")).strip()[:80]
            lic = (em.get("LicenseShortName") or {}).get("value", "")
            if not ii.get("thumburl") or not lic:
                continue
            meta[pg["title"].replace("File:", "")] = dict(u=ii["thumburl"], a=autor or "autor no Commons", l=lic,
                                                          p=ii.get("descriptionurl"))
        time.sleep(0.5)
    out = {}
    for arq, pid in arqs.items():
        m = meta.get(arq) or meta.get(arq.replace("_", " "))
        if m:
            out[pid] = m
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Fotos: {len(out)} gravadas com crédito")


if __name__ == "__main__":
    main()
