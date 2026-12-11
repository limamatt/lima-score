"""
Lima Score — Janela de Transferências (scout por carência).

1) Dá a cada jogador (Série A e mercado mundial) um NÍVEL de 0 a 99 na sua função, comparando
   com todos os jogadores da mesma função (percentis por 90 min) e ajustando pela força da liga.
2) Monta o 11 provável de cada clube da Série A 2027 e acha as posições mais fracas
   (carências) em relação à média da Série A.
3) Guarda os melhores de cada função para o site sugerir reforços para cada carência.

Entrada: data/jogadores.json, data/mercado.json, data/site.json. Saída: data/janela.json.
"""
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data"
FORCA_SERIE_A = 0.80

# clubes que sobem para a Série A 2027 (nome na ESPN) e os que caem
SOBEM = ["Novorizontino", "Juventude", "Fortaleza", "Vila Nova"]
CAEM = ["Botafogo", "Internacional", "Remo", "Chapecoense"]

FUNCOES = ["Goleiro", "Zagueiro", "Lateral", "Volante", "Meia", "Ponta", "Centroavante"]
# vagas no 11 (4-3-3 / 4-2-3-1 juntos): 1 GOL, 2 ZAG, 2 LAT, 2 VOL, 1 MEI, 2 PON, 1 CA
VAGAS = {"Goleiro": 1, "Zagueiro": 2, "Lateral": 2, "Volante": 2, "Meia": 1, "Ponta": 2, "Centroavante": 1}

# métricas de cada função: (chave, peso, rótulo) — por 90 min, salvo as taxas
p90 = lambda k: (lambda s: 90 * (s.get(k) or 0) / max(s.get("mi") or 1, 1))
taxa = lambda a, b, minimo: (lambda s: (s.get(a) or 0) / s[b] if (s.get(b) or 0) >= minimo else None)
METRICAS = {
    "Goleiro": [("defesas", 1.2, p90("df"), "defesas por jogo"),
                ("pct_def", 1.6, lambda s: (s.get("df") or 0) / max((s.get("df") or 0) + (s.get("gs") or 0), 1) if (s.get("df") or 0) + (s.get("gs") or 0) >= 15 else None, "% de defesas"),
                ("gs", 1.0, lambda s: -p90("gs")(s), "poucos gols sofridos"),
                ("pct_passe", 0.6, taxa("pc", "pt", 100), "passe certo")],
    "Zagueiro": [("desarmes", 1.0, p90("ds"), "desarmes"), ("intercept", 1.0, p90("it"), "interceptações"),
                 ("cortes", 0.8, p90("co"), "cortes"), ("duelos", 1.2, taxa("dw", "du", 30), "duelos ganhos"),
                 ("aereos", 0.8, p90("aw"), "bolas aéreas ganhas"), ("pct_passe", 1.0, taxa("pc", "pt", 150), "passe certo"),
                 ("passes", 0.6, p90("pt"), "volume de passe")],
    "Lateral": [("cruz", 1.0, p90("czc"), "cruzamentos certos"), ("decisivos", 1.0, p90("kp"), "passes decisivos"),
                ("assist", 0.8, p90("a"), "assistências"), ("desarmes", 1.0, p90("ds"), "desarmes"),
                ("intercept", 0.8, p90("it"), "interceptações"), ("dribles", 0.7, p90("drc"), "dribles"),
                ("pct_passe", 0.8, taxa("pc", "pt", 150), "passe certo")],
    "Volante": [("desarmes", 1.2, p90("ds"), "desarmes"), ("intercept", 1.0, p90("it"), "interceptações"),
                ("duelos", 1.0, taxa("dw", "du", 30), "duelos ganhos"), ("pct_passe", 1.2, taxa("pc", "pt", 150), "passe certo"),
                ("passes", 1.0, p90("pt"), "volume de passe"), ("decisivos", 0.5, p90("kp"), "passes decisivos")],
    "Meia": [("decisivos", 1.4, p90("kp"), "passes decisivos"), ("assist", 1.2, p90("a"), "assistências"),
             ("gols", 1.0, p90("g"), "gols"), ("chutes", 0.6, p90("ch"), "finalizações"),
             ("pct_passe", 0.8, taxa("pc", "pt", 150), "passe certo"), ("passes", 0.6, p90("pt"), "volume de passe"),
             ("dribles", 0.6, p90("drc"), "dribles")],
    "Ponta": [("dribles", 1.2, p90("drc"), "dribles"), ("decisivos", 1.0, p90("kp"), "passes decisivos"),
              ("gols", 1.2, p90("g"), "gols"), ("assist", 1.0, p90("a"), "assistências"),
              ("chutes", 0.7, p90("ch"), "finalizações"), ("cruz", 0.5, p90("czc"), "cruzamentos certos")],
    "Centroavante": [("gols", 1.8, p90("g"), "gols"), ("no_alvo", 1.0, p90("ca"), "chutes no gol"),
                     ("chutes", 0.6, p90("ch"), "finalizações"), ("aereos", 0.6, p90("aw"), "bolas aéreas ganhas"),
                     ("assist", 0.6, p90("a"), "assistências"), ("decisivos", 0.4, p90("kp"), "passes decisivos")],
}


def ler(nome, padrao):
    try:
        return json.loads((D / nome).read_text(encoding="utf-8"))
    except Exception:
        return padrao


def funcao_estimada(pos, s):
    """Mercado mundial: a ESPN só diz G/D/M/F. A função fina sai do perfil de números."""
    q = lambda k: p90(k)(s)
    if pos == "G":
        return "Goleiro", None
    if pos == "D":
        return ("Lateral" if q("cz") >= 0.9 or q("drc") >= 0.45 or q("kp") >= 0.55 else "Zagueiro"), None
    if pos == "M":
        if q("drc") >= 1.1 and (q("cz") >= 0.7 or q("ch") >= 1.3):
            return "Ponta", None
        if q("ds") + q("it") >= 2.8 and q("kp") < 1.0:
            return "Volante", None
        return "Meia", None
    if pos == "F":
        return ("Ponta" if q("drc") >= 1.0 or q("cz") >= 1.0 else "Centroavante"), None
    return None, None


def serie_a(jog, idades):
    """Jogadores da Série A no mesmo formato do mercado (as chaves curtas da ESPN)."""
    M = {"jogos": "j", "minutos": "mi", "gols": "g", "assist": "a", "chutes": "ch", "no_alvo": "ca", "passes": "pt",
         "passes_certos": "pc", "passes_chave": "kp", "cruzamentos": "cz", "cruzamentos_certos": "czc", "desarmes": "ds",
         "desarmes_certos": "dsc", "interceptacoes": "it", "cortes": "co", "duelos_ganhos": "dw", "duelos": "du",
         "aereos_ganhos": "aw", "dribles": "drc", "dribles_tentados": "dr", "faltas": "fc", "sofridas": "fs",
         "amarelos": "am", "vermelhos": "vm", "defesas": "df", "gols_sofridos": "gs", "recuperacoes": "rb"}
    out = []
    for x in jog:
        if not x.get("pos") or (x.get("minutos") or 0) < 180:
            continue
        s = {M[k]: v for k, v in x.items() if k in M and v}
        if x.get("pos") != "Goleiro":
            s.pop("gs", None)
        out.append(dict(id=x["id"], n=x.get("apelido") or x["nome"], f=x["pos"], lado=x.get("lado"), clube=x["clube"], cam=x.get("camisa"), i=(idades.get(x["id"]) or {}).get("i"),
                        nac=(idades.get(x["id"]) or {}).get("nac"), liga="bra.1", forca=FORCA_SERIE_A, nota=x.get("nota"), s=s, est=False))
    return out


def percentil(valores, v):
    if v is None or not valores:
        return None
    abaixo = sum(1 for x in valores if x < v)
    igual = sum(1 for x in valores if x == v)
    return (abaixo + 0.5 * igual) / len(valores)


def escudos_promovidos():
    """Escudos dos clubes que sobem (ESPN, Série B)."""
    try:
        req = urllib.request.Request("https://site.api.espn.com/apis/site/v2/sports/soccer/bra.2/teams",
                                     headers={"User-Agent": "Mozilla/5.0"})
        d = json.load(urllib.request.urlopen(req, timeout=20))
        times = [t["team"] for lg in d["sports"][0]["leagues"] for t in lg["teams"]]
        out = {}
        for nome in SOBEM:
            for t in times:
                if nome.lower() in (t.get("displayName") or "").lower() or nome.lower() in (t.get("shortDisplayName") or "").lower():
                    out[nome] = dict(escudo=((t.get("logos") or [{}])[0]).get("href"), sigla=t.get("abbreviation"))
                    break
        return out
    except Exception:
        return {}


IND = [  # (chave, rótulo, função valor, formato)
    ("g", "Gols", p90("g"), 2), ("ch", "Finalizações", p90("ch"), 2), ("ca", "Chutes no gol", p90("ca"), 2),
    ("conv", "Gols por chute", taxa("g", "ch", 10), "%"), ("a", "Assistências", p90("a"), 2),
    ("kp", "Passes decisivos", p90("kp"), 2), ("pt", "Passes", p90("pt"), 1), ("pp", "Passe certo", taxa("pc", "pt", 100), "%"),
    ("cz", "Cruzamentos certos", p90("czc"), 2), ("drc", "Dribles", p90("drc"), 2), ("fs", "Faltas sofridas", p90("fs"), 2),
    ("ds", "Desarmes", p90("ds"), 2), ("it", "Interceptações", p90("it"), 2), ("rb", "Recuperações", p90("rb"), 2),
    ("co", "Cortes", p90("co"), 2), ("du", "Duelos ganhos", taxa("dw", "du", 30), "%"), ("aw", "Bolas aéreas", p90("aw"), 2),
    ("df", "Defesas", p90("df"), 2), ("pd", "% de defesas", lambda s: (s.get("df") or 0) / max((s.get("df") or 0) + (s.get("gs") or 0), 1) if (s.get("df") or 0) + (s.get("gs") or 0) >= 15 else None, "%"),
]
ATRIB = {"ATA": ["g", "ca", "ch"], "FIN": ["conv", "g"], "PAS": ["pt", "pp", "kp", "a"], "DRI": ["drc", "fs"],
         "DEF": ["ds", "it", "rb", "co"], "FIS": ["du", "aw"]}
ATRIB_GOL = {"DEF": ["df", "pd"], "PAS": ["pt", "pp"]}


def fichas(todos, mundo_ids=()):
    """Percentis de cada indicador dentro da mesma função na Série A (data/fichas.json).
    Jogadores de outras ligas sugeridos na Janela ganham ficha em "_m", comparando com a mesma função em todas as ligas."""
    serie = [p for p in todos if p["liga"] == "bra.1"]
    out = {}
    mundo = {}
    mids = set(mundo_ids)
    for f in FUNCOES:
        for ref, g, alvo, dest in (("bra", [p for p in serie if p["f"] == f], None, out),
                                   ("mundo", [p for p in todos if p["f"] == f and (p["s"].get("mi") or 0) >= 450], mids, mundo)):
            _ficha_grupo(f, g, alvo, dest, ref)
    (D / "fichas_mundo.json").write_text(json.dumps(mundo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (D / "fichas.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def _ficha_grupo(f, g, alvo, out, ref):
        vals = {k: sorted(v for v in (fn(p["s"]) for p in g) if v is not None) for k, _, fn, _ in IND}
        for p in g:
            if alvo is not None and (p["id"] not in alvo or p["liga"] == "bra.1"):
                continue
            ind = []
            pct = {}
            for k, rot, fn, fmt in IND:
                if f != "Goleiro" and k in ("df", "pd"):
                    continue
                if f == "Goleiro" and k not in ("df", "pd", "pt", "pp", "du", "aw"):
                    continue
                v = fn(p["s"])
                if v is None:
                    continue
                pr = percentil(vals[k], v)
                pct[k] = round(100 * pr)
                ind.append([k, rot, round(v * 100, 1) if fmt == "%" else round(v, 2), fmt == "%", pct[k]])
            atr = {}
            for a, ks in (ATRIB_GOL if f == "Goleiro" else ATRIB).items():
                xs = [pct[k] for k in ks if k in pct]
                if xs:
                    atr[a] = max(1, min(99, round(sum(xs) / len(xs))))
            d = dict(ov=p["nivel"], f=f, n=len(g), atr=atr, ind=ind)
            if ref == "mundo":
                s = p["s"]
                d.update(j=s.get("j"), mi=s.get("mi"), g=s.get("g") or 0, a=s.get("a") or 0)
            out[p["id"]] = d


PROF = {"Goleiro": 0, "Zagueiro": 1, "Lateral": 1.5, "Volante": 2, "Meia": 3, "Ponta": 3.5, "Centroavante": 4}


def desenhar(vagas, form):
    """Põe cada vaga numa linha do esquema (ex.: 3-4-2-1) e espalha da esquerda para a direita. x/y em %, ataque para cima."""
    linhas = [int(x) for x in (form or "4-2-3-1").split("-") if x.isdigit()]
    if sum(linhas) != 10:
        linhas = [4, 2, 3, 1]
    gol = [v for v in vagas if v["f"] == "Goleiro"]
    resto = sorted([v for v in vagas if v["f"] != "Goleiro"], key=lambda v: PROF[v["f"]])
    for v in gol:
        v["x"], v["y"] = 50, 91
    i = 0
    nl = len(linhas)
    for k, n in enumerate(linhas):
        fila = resto[i:i + n]
        i += n
        # esquerda primeiro, centro no meio, direita no fim
        fila.sort(key=lambda v: (0 if v.get("lado") == "E" else 2 if v.get("lado") == "D" else 1))
        y = 75 - k * (63 / max(nl - 1, 1))
        for j, v in enumerate(fila):
            v["x"] = round(10 + 80 * (j + 0.5) / len(fila), 1) if len(fila) > 1 else 50
            v["y"] = round(y, 1)


ESQUEMAS = {}
ATIVOS = {}
RESERVAS = {}


def minutos_recentes(site, todos, n=10, n_tit=7):
    """Quantas vezes cada jogador começou como titular em cada função (e lado) nos últimos n_tit jogos do clube.
    A função de cada jogo sai do esquema tático daquele jogo. Valor = titularidades x 1000 + minutos (desempate).
    Também guarda o esquema dos últimos n jogos e quem esteve nas listas desses jogos (ainda no clube)."""
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from update import classe_posicao
    esc = ler("escalacoes.json", {})
    est = ler("estatisticas.json", {}).get("jogos", {})
    funcao = {p["id"]: (p["f"], p.get("lado")) for p in todos if p["liga"] == "bra.1"}
    jogos = sorted([j for j in site.get("jogos", []) if j["status"] == "FINISHED" and str(j["id"]) in esc], key=lambda j: j["data"], reverse=True)
    out, contados, ativos_n = {}, {}, {}
    ESQUEMAS.clear()
    ATIVOS.clear()
    # time-base de cada clube: os 11 que mais começaram jogando na temporada.
    # Jogo com menos de 6 deles em campo é time reserva (ex.: rodada depois de título) e não conta.
    inicios = {}
    for j in jogos:
        for lado_t, clube in (("casa", j["casa"]), ("fora", j["fora"])):
            for p in esc[str(j["id"])].get(lado_t) or []:
                if p.get("titular"):
                    inicios.setdefault(clube, {}).setdefault(p["id"], 0)
                    inicios[clube][p["id"]] += 1
    base = {c: set(sorted(d, key=d.get, reverse=True)[:11]) for c, d in inicios.items()}
    RESERVAS.clear()
    for j in jogos:
        for lado_t, clube in (("casa", j["casa"]), ("fora", j["fora"])):
            lista = esc[str(j["id"])].get(lado_t) or []
            ativos_n[clube] = ativos_n.get(clube, 0) + 1
            if ativos_n[clube] <= n:   # quem esteve na lista dos últimos n jogos ainda está no clube
                ATIVOS.setdefault(clube, set()).update(p["id"] for p in lista)
            tit = [p["id"] for p in lista if p.get("titular")]
            if len(set(tit) & base.get(clube, set())) < 5:
                if ativos_n[clube] <= n:
                    RESERVAS.setdefault(clube, []).append(j["data"][:10])
                continue
            contados[clube] = contados.get(clube, 0) + 1
            recente = contados[clube] <= n
            form = (((est.get(str(j["id"])) or {}).get("escalacao") or {}).get(lado_t) or {}).get("formacao")
            linha = {(p.get("pos_espn") or "").lower() for p in lista if p.get("titular")}
            comp = []
            for p in lista:
                if p.get("titular"):
                    f_, l_ = classe_posicao(p.get("pos_espn"), form, linha)
                    if f_:
                        comp.append(f_)
            if recente and form and len(comp) == 11:
                ESQUEMAS.setdefault(clube, []).append((form, tuple(sorted(comp))))
            for p in lista:
                if not p.get("titular") or contados[clube] > n_tit:   # titularidade: só os últimos n_tit jogos
                    continue
                f, ld = classe_posicao(p.get("pos_espn"), form, linha)
                if not f:
                    continue
                v = 1000 + min(p.get("minutos") or 0, 120)
                d = out.setdefault(clube, {}).setdefault(p["id"], {})
                d[(f, None)] = d.get((f, None), 0) + v
                if ld:
                    d[(f, ld)] = d.get((f, ld), 0) + v
    return out


def main():
    site = ler("site.json", {})
    jog = ler("jogadores.json", {}).get("jogadores", [])
    merc = ler("mercado.json", {"ligas": {}})
    ligas = merc.get("ligas", {})
    idades = {p["id"]: p for p in (ligas.get("bra.1") or {}).get("jogadores", [])}
    times = {t["id"]: t for t in site.get("times", [])}

    todos = serie_a(jog, idades)
    ids_a = {p["id"] for p in todos}
    for lg, L in ligas.items():
        if lg == "bra.1":
            continue
        for p in L["jogadores"]:
            if p["id"] in ids_a:
                continue
            f, lado = funcao_estimada(p.get("p"), p["s"])
            if f:
                obvia = p.get("p") == "G" or (p.get("p") == "F" and f == "Centroavante") or (p.get("p") == "D" and f == "Zagueiro")
                todos.append(dict(id=p["id"], n=p["n"], f=f, lado=lado, time=p.get("t"), i=p.get("i"), nac=p.get("nac"),
                                  liga=lg, forca=L["forca"], s=p["s"], est=not obvia))

    # nível: média ponderada dos percentis na função, ajustada pela força da liga
    for f in FUNCOES:
        grupo = [p for p in todos if p["f"] == f]
        vals = {}
        for k, w, fn, _ in METRICAS[f]:
            vals[k] = sorted(v for v in (fn(p["s"]) for p in grupo) if v is not None)
        for p in grupo:
            soma = peso = 0.0
            pct = {}
            for k, w, fn, _ in METRICAS[f]:
                pr = percentil(vals[k], fn(p["s"]))
                if pr is None:
                    continue
                pct[k] = round(100 * pr)
                soma += w * pr
                peso += w
            base = soma / peso if peso else 0
            # amostra pequena puxa para a média; liga forte sobe, liga fraca desce
            conf = min(1.0, (p["s"].get("mi") or 0) / 1500)
            base = 0.5 + (base - 0.5) * (0.6 + 0.4 * conf)
            ajuste = 0.55 + 0.45 * p["forca"] / FORCA_SERIE_A
            p["nivel"] = max(1, min(99, round(100 * base * ajuste)))
            p["pct"] = pct

    # 11 de cada clube da Série A 2027 (quem mais jogou na função em 2026) e as carências
    nome_id = {t["nome"]: t["id"] for t in times.values()}
    clubes_2027 = [t for t in times.values() if t["nome"] not in CAEM]
    por_clube = {}
    for p in todos:
        if p.get("clube") is not None:
            por_clube.setdefault(p["clube"], []).append(p)
    media = {}
    for f in FUNCOES:
        niveis = []
        for t in clubes_2027:
            g = sorted([p for p in por_clube.get(t["id"], []) if p["f"] == f], key=lambda p: -(p["s"].get("mi") or 0))[:VAGAS[f]]
            niveis += [p["nivel"] for p in g]
        media[f] = round(sum(niveis) / len(niveis)) if niveis else 50

    def rotulo(f, lado):
        if f == "Lateral" and lado:
            return "Lateral-direito" if lado == "D" else "Lateral-esquerdo"
        if f == "Ponta" and lado:
            return "Ponta-direita" if lado == "D" else "Ponta-esquerda"
        return f

    recentes = minutos_recentes(site, todos)
    clubes = []
    for t in sorted(times.values(), key=lambda t: t["nome"]):
        ativos = ATIVOS.get(t["id"])
        elenco = [p for p in por_clube.get(t["id"], []) if not ativos or p["id"] in ativos]   # quem já saiu não entra
        rec = recentes.get(t["id"], {})
        vagas = []
        no11 = set()
        from collections import Counter
        jogos_esq = ESQUEMAS.get(t["id"], [])
        if jogos_esq:
            form = Counter(f for f, _ in jogos_esq).most_common(1)[0][0]
            comp = Counter(c for f, c in jogos_esq if f == form).most_common(1)[0][0]
            qtd = Counter(comp)
        else:
            form, qtd = "4-2-3-1", Counter(VAGAS)
        # 1º) quem mais começou jogando (somando todas as funções) pega primeiro uma vaga na função em que mais atuou;
        #     assim um jogador que alterna volante/meia não perde a vaga para quem começou menos vezes
        total = lambda p: sum(v for (ff, ld), v in rec.get(p["id"], {}).items() if ld is None)
        livres, pre, reservado = dict(qtd), {}, set()
        for p in sorted([p for p in elenco if total(p) > 0], key=lambda p: -total(p)):
            fs = sorted([ff for (ff, ld), v in rec[p["id"]].items() if ld is None and v > 0], key=lambda ff: -rec[p["id"]][(ff, None)])
            for ff in fs:
                if livres.get(ff, 0) > 0:
                    pre.setdefault(ff, []).append(p)
                    reservado.add(p["id"])
                    livres[ff] -= 1
                    break
        for f in FUNCOES:
            if not qtd.get(f):
                continue
            # titular = quem mais começou jogando nessa função nos últimos 7 jogos (entre quem ainda está no clube)
            mf = lambda p, lado=None: rec.get(p["id"], {}).get((f, lado)) or 0
            ja = [p for p in pre.get(f, []) if p["id"] not in no11]
            g = ja + sorted([p for p in elenco if p["id"] not in no11 and p["id"] not in reservado and mf(p) > 0], key=lambda p: (-mf(p), -(p["s"].get("mi") or 0)))
            g += sorted([p for p in elenco if p["id"] not in no11 and p["id"] not in reservado and p["f"] == f and p not in g], key=lambda p: -(p["s"].get("mi") or 0))
            n = qtd[f]
            if f in ("Lateral", "Ponta") and n == 2:
                # os dois que mais começaram na função; cada um vai para o lado em que mais jogou
                dois = g[:2]
                if len(dois) == 2:
                    a, b = dois
                    pref = lambda p: (mf(p, "D") - mf(p, "E")) if (mf(p, "D") or mf(p, "E")) else (1 if p.get("lado") == "D" else -1 if p.get("lado") == "E" else 0)
                    tit = [a, b] if pref(a) >= pref(b) else [b, a]
                else:
                    tit = dois + [None] * (2 - len(dois))
                lados = ["D", "E"]
            else:
                tit = g[:n] + [None] * (n - len(g[:n]))
                lados = [None] * n
                if f in ("Lateral", "Ponta") and n == 1 and tit[0]:
                    p0 = tit[0]
                    lados = ["D" if mf(p0, "D") >= mf(p0, "E") and (mf(p0, "D") or p0.get("lado") == "D") else "E" if (mf(p0, "E") or p0.get("lado") == "E") else None]
            no11 |= {p["id"] for p in tit if p}
            for p, lado in zip(tit, lados):
                nv = p["nivel"] if p else 0
                fraco = None
                if p:
                    piores = sorted(((v, k) for k, v in p["pct"].items()), key=lambda x: x[0])[:2]
                    rot = {k: r for k, _, _, r in METRICAS[p["f"]]}
                    fraco = [rot[k] for v, k in piores if v < 40 and k in rot]
                vagas.append(dict(f=f, rotulo=rotulo(f, lado), lado=lado, id=p["id"] if p else None, nome=p["n"] if p else None, cam=p.get("cam") if p else None,
                                  nivel=nv, media=media[f], gap=media[f] - nv, fraco=fraco))
        # esquema sem essa posição (ex.: sem pontas): a vaga fica com quem mais jogou e ainda não está no 11
        usados = {v["id"] for v in vagas if v["id"]}
        sobra = sorted([p for p in elenco if p["id"] not in usados and p["f"] != "Goleiro"], key=lambda p: -(p["s"].get("mi") or 0))
        for v in vagas:
            if not v["id"] and sobra:
                p = sobra.pop(0)
                v.update(id=p["id"], nome=p["n"], cam=p.get("cam"), nivel=p["nivel"], gap=v["media"] - p["nivel"], fraco=None, improvisado=p["f"])
        desenhar(vagas, form)
        if form.startswith(("3-", "5-")):   # com três zagueiros, o lateral é ala
            for v in vagas:
                if v["f"] == "Lateral":
                    v["rotulo"] = "Ala direito" if v.get("lado") == "D" else "Ala esquerdo" if v.get("lado") == "E" else "Ala"
        car = sorted([v for v in vagas if v["gap"] > 0 and not v.get("improvisado")], key=lambda v: -v["gap"])[:3]
        clubes.append(dict(id=t["id"], nome=t["nome"], sigla=t["sigla"], escudo=t["escudo"], vagas=vagas, esquema=form,
                           carencias=[vagas.index(v) for v in car], dados=True, pts26=t.get("pts")))
    # pontos esperados: reta que liga o nível médio do 11 aos pontos de 2026 (os 20 clubes)
    xs = [sum(v["nivel"] for v in c["vagas"]) / max(len(c["vagas"]), 1) for c in clubes]
    ys = [c["pts26"] or 0 for c in clubes]
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / max(sum((x - mx) ** 2 for x in xs), 1e-9)
    a = my - b * mx
    modelo = dict(a=round(a, 3), b=round(b, 3))
    print(f"Janela: pontos = {a:.1f} + {b:.2f} × nível médio")
    clubes = [c for c in clubes if c["nome"] not in CAEM]
    esc = escudos_promovidos()
    FIXOS = {"Novorizontino": (18127, "NOV"), "Juventude": (6270, "JUV"), "Fortaleza": (6272, "FOR"), "Vila Nova": (9973, "VIL")}
    for nome, (tid, sg) in FIXOS.items():   # escudos da ESPN (mesmos que a API devolve), caso a consulta falhe
        if not (esc.get(nome) or {}).get("escudo"):
            esc[nome] = dict(escudo=f"https://a.espncdn.com/i/teamlogos/soccer/500/{tid}.png", sigla=sg)
    for nome in SOBEM:
        vz = [dict(f=f, lado=l, rotulo=rotulo(f, l), id=None, nome=None, nivel=0, media=media[f], gap=0, fraco=None)
              for f, l in (("Goleiro", None), ("Zagueiro", None), ("Zagueiro", None), ("Lateral", "D"), ("Lateral", "E"), ("Volante", None),
                           ("Volante", None), ("Meia", None), ("Ponta", "D"), ("Ponta", "E"), ("Centroavante", None))]
        desenhar(vz, "4-2-3-1")
        clubes.append(dict(id="sobe-" + nome.lower().replace(" ", "-"), nome=nome, sigla=(esc.get(nome) or {}).get("sigla") or nome[:3].upper(),
                           escudo=(esc.get(nome) or {}).get("escudo"), vagas=vz, esquema="4-2-3-1", carencias=[], dados=False))

    # banco de candidatos: os melhores de cada função (o site filtra por idade, região e clube)
    NOME_LIGA = {lg: L["nome"] for lg, L in ligas.items()}
    NOME_LIGA["bra.1"] = "Brasil (Série A)"
    banco = {}
    for f in FUNCOES:
        g = sorted([p for p in todos if p["f"] == f and (p["s"].get("mi") or 0) >= 450], key=lambda p: -p["nivel"])[:220]
        rot = {k: r for k, _, _, r in METRICAS[f]}
        banco[f] = [dict(id=p["id"], n=p["n"], i=p.get("i"), nac=p.get("nac"), liga=p["liga"], lado=p.get("lado"), cam=p.get("cam"),
                         clube=p.get("clube"), time=p.get("time") or (times.get(p.get("clube")) or {}).get("nome"),
                         nivel=p["nivel"], est=p["est"], mi=p["s"].get("mi"), j=p["s"].get("j"),
                         fortes=[rot[k] for k, v in sorted(p["pct"].items(), key=lambda x: -x[1])[:3] if v >= 70]) for p in g]
    saida = dict(atualizado=merc.get("atualizado"), media=media, clubes=clubes, banco=banco, ligas=NOME_LIGA,
                 total=len(todos), modelo=modelo)
    fichas(todos, {p["id"] for f in banco for p in banco[f] if p["liga"] != "bra.1"})
    (D / "janela.json").write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Janela: {len(todos)} jogadores avaliados, {len(clubes)} clubes.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Erro na janela: {e.__class__.__name__}: {e}")
