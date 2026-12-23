#!/usr/bin/env python3
"""Extrai um Caderno Regional da PNDT 2026 (PDF) para JSON, JS e CSV.

Uso:  python scripts/extrair_caderno.py "caderno.pdf" --regiao Sul
Gera: data/sul.json (completo), data/sul.js (lido pelo site) e data/sul.csv (formato longo)
Dep.: pip install pdfplumber

Regras de leitura
- Valores impressos no PDF são gravados como estão ("<1%" vira 0.5 com texto "<1%").
- Nas barras empilhadas o caderno não imprime rótulo em fatias pequenas. Nesses casos o valor é
  medido pela largura da fatia no desenho vetorial e marcado com origem = "medido".
- Células vazias do mapa de notas (0 a 10) ficam como nulas (o caderno não imprime o valor).
"""
import argparse, csv, json, re, sys, unicodedata
from pathlib import Path
import pdfplumber

PCT = re.compile(r"^(<?)\s*(\d+)\s*%$")
ITEM = re.compile(r"\s*(.+?)\s+(<?\d+)%\s*(?:·|$)")
FAIXAS_GASTO = ["R$ 0", "R$ 1 a 200", "R$ 201 a 500", "R$ 501 a 1.000", "R$ 1.001 a 2.000", "R$ 2.001 a 5.000", "Acima de R$ 5.000"]
FAIXAS_NOITE = ["1 noite", "2 noites", "3 noites", "4 noites", "5 ou mais"]
FAIXAS_NOTA = ["Negativa (0 a 4)", "Neutra (5 e 6)", "Positiva (7 a 10)"]
RENDA = ["Sem renda", "Até R$ 3.242", "R$ 3.242 a 4.863", "R$ 4.863 a 8.105", "R$ 8.105 a 9.726", "R$ 9.726 a 12.968",
         "R$ 12.968 a 16.210", "R$ 16.210 a 24.315", "R$ 24.315 a 32.420", "Acima de R$ 32.420"]
UFS = ("Acre Alagoas Amapá Amazonas Bahia Ceará Distrito_Federal Espírito_Santo Goiás Maranhão Mato_Grosso Mato_Grosso_do_Sul "
       "Minas_Gerais Pará Paraíba Paraná Pernambuco Piauí Rio_de_Janeiro Rio_Grande_do_Norte Rio_Grande_do_Sul Rondônia Roraima "
       "Santa_Catarina São_Paulo Sergipe Tocantins").replace("_", "~").split()
UFS = [u.replace("~", " ") for u in UFS]


def valor(t):
    m = PCT.match(t.strip())
    if not m:
        return None
    return {"v": 0.5 if m[1] else int(m[2]), "t": f"{m[1]}{m[2]}%"}


class Pagina:
    def __init__(self, pdf, n):
        self.n, self.p = n, pdf.pages[n - 1]
        ws = self.p.extract_words(keep_blank_chars=True, x_tolerance=2, extra_attrs=["size", "fontname"])
        self.w = [dict(x0=w["x0"], x1=w["x1"], y=w["top"], cy=(w["top"] + w["bottom"]) / 2, s=round(w["size"], 1),
                       med=bool(re.search("Medium|Bold", w["fontname"])), t=w["text"].strip()) for w in ws if w["text"].strip()]
        # Título de seção: texto médio seguido, logo abaixo e recuado, de um subtítulo ("% dos entrevistados…")
        sub = lambda t: next((w for w in self.w if not w["med"] and 8 < w["y"] - t["y"] < 20 and 8 < t["x0"] - w["x0"] < 24
                              and re.match(r"%|Base:|Gasto estimado", w["t"])), None)
        self.tit = [{**w, "sub": sub(w)["s"]} for w in self.w if w["med"] and 8 <= w["s"] <= 9.6 and w["y"] > 150 and not valor(w["t"]) and sub(w)]
        self.texto = self.p.extract_text()

    def secao(self, nome):
        """Palavras abaixo de um título, até o próximo título que divide a mesma coluna."""
        t = next((w for w in self.tit if w["t"].startswith(nome)), None)
        if not t:
            raise KeyError(f"p.{self.n}: seção '{nome}' não encontrada")
        vizinhos = [w for w in self.tit if abs(w["y"] - t["y"]) < 160 and w is not t]
        esq = t["x0"] < 200
        par = [w for w in vizinhos if (w["x0"] > 250) == esq]
        lim = 300 if par and any(abs(w["y"] - t["y"]) < 140 for w in par) else None
        x0, x1 = (0, lim or 600) if esq else (296, 600)
        fim = min([w["y"] for w in self.tit if w["y"] > t["y"] + 5 and (x0 <= w["x0"] < x1)] + [788])
        return [{**w, "sub": t["sub"]} for w in self.w if t["y"] + 5 < w["y"] < fim - 1 and x0 <= w["x0"] < x1], (x0, x1, t["y"], fim)


def barras(sec):
    """Barras horizontais: rótulo à esquerda (1+ linhas) e valor à direita."""
    ws, _ = sec
    vals = [w for w in ws if w["med"] and valor(w["t"]) and 6.8 <= w["s"] <= 10]
    labs = [w for w in ws if not w["med"] and w["s"] > w["sub"] + 0.3]
    grupos = {id(v): [] for v in vals}
    for l in labs:
        c = [v for v in vals if v["x0"] > l["x1"] - 2]
        if c:
            v = min(c, key=lambda v: abs(v["cy"] - l["cy"]))
            if abs(v["cy"] - l["cy"]) < 11:
                grupos[id(v)].append(l)
    out = []
    for v in sorted(vals, key=lambda v: v["y"]):
        g = sorted(grupos[id(v)], key=lambda l: l["y"])
        if g:
            out.append({"c": " ".join(l["t"] for l in g), **valor(v["t"]), "o": "impresso"})
    resto = " ".join(w["t"] for w in sorted((w for w in ws if not w["med"] and w["s"] < w["sub"] - 0.3), key=lambda w: (round(w["y"]), w["x0"])))
    m = re.search(r"Demais (?:estados|países|respostas): (.*)", resto)
    if m:
        for nome, val in ITEM.findall(m[1]):
            out.append({"c": nome.strip(), **valor(val + "%"), "o": "impresso"})
    return out


def colunas(sec, cats):
    """Barras verticais: valores ordenados por x, uma categoria por coluna."""
    vals = sorted((w for w in sec[0] if w["med"] and valor(w["t"]) and 6.8 <= w["s"] <= 10), key=lambda w: w["x0"])
    if len(vals) != len(cats):
        raise ValueError(f"esperava {len(cats)} colunas, achei {[v['t'] for v in vals]}")
    return [{"c": c, **valor(v["t"]), "o": "impresso"} for c, v in zip(cats, vals)]


def cor(c):
    return tuple(round(x, 2) for x in c) if isinstance(c, (tuple, list)) else None


def empilhadas(pg, sec, cats, base_txt=True):
    """Barras empilhadas: a cor da fatia dá a categoria; a largura dá o valor quando não há rótulo."""
    ws, (x0, x1, y0, y1) = sec
    # Legenda: quadradinhos na mesma linha dos nomes das categorias
    quad = [r for r in pg.p.rects + pg.p.curves if y0 < r["top"] < y1 and 3 < r["x1"] - r["x0"] < 9 and 3 < r["bottom"] - r["top"] < 9]
    leg = {}
    for c in cats:
        w = next(w for w in ws if w["t"] == c and w["s"] < 7)
        q = min((q for q in quad if q["x1"] <= w["x0"] + 1 and abs((q["top"] + q["bottom"]) / 2 - w["cy"]) < 5), key=lambda q: w["x0"] - q["x1"])
        leg[cor(q["non_stroking_color"])] = c
        ytopo = q["bottom"]
    segs = [r for r in pg.p.rects if ytopo < r["top"] < y1 and 9 < r["bottom"] - r["top"] < 22 and cor(r["non_stroking_color"]) in leg]
    linhas = {}
    for r in segs:
        linhas.setdefault(round(r["top"]), []).append(r)
    out, erro = [], 0
    for top in sorted(linhas):
        rs = sorted(linhas[top], key=lambda r: r["x0"])
        a, b = rs[0]["x0"], rs[-1]["x1"]
        cy = (rs[0]["top"] + rs[0]["bottom"]) / 2
        lab = sorted((w for w in ws if w["x1"] < a + 1 and abs(w["cy"] - cy) < 9 and not w["t"].startswith("n =")), key=lambda w: w["y"])
        nome = " ".join(w["t"] for w in lab)
        n = next((int(w["t"][4:].replace(".", "")) for w in ws if w["t"].startswith("n =") and abs(w["cy"] - cy) < 14 and w["x1"] < a + 1), None)
        tot = b - a + 0.95
        faixa = {}
        for r in rs:
            med = (r["x1"] - r["x0"] + 0.95) / tot * 100
            imp = next((valor(w["t"]) for w in ws if valor(w["t"]) and r["x0"] - 1 <= (w["x0"] + w["x1"]) / 2 <= r["x1"] + 1 and abs(w["cy"] - cy) < 6), None)
            c = leg[cor(r["non_stroking_color"])]
            if imp:
                erro = max(erro, abs(imp["v"] - med))
                faixa[c] = {**imp, "o": "impresso"}
            else:
                v = round(med)
                faixa[c] = {"v": v or 0.5, "t": f"{v}%" if v else "<1%", "o": "medido"}
        out.append({"g": nome, "n": n, "f": [{"c": c, **faixa.get(c, {"v": 0, "t": "0%", "o": "medido"})} for c in cats]})
    if erro > 1.6:
        print(f"  aviso p.{pg.n}: largura x rótulo diverge até {erro:.1f} p.p.", file=sys.stderr)
    return out


def bases(txt):
    """'(bases: hotel 223 · R$ 501 a 1.000 122 · ...)' -> dict pelo último número."""
    return {k.strip(): int(v.replace(".", "")) for k, v in re.findall(r"([^·(]+?)\s([\d.]+)(?=\s*(?:·|$))", txt)}


def procedencia(pg):
    r = {"tipo": barras(pg.secao("Procedência")), "estados": barras(pg.secao("Estados de origem")),
         "regiao": barras(pg.secao("Região de residência")), "paises": barras(pg.secao("País dos turistas"))}
    r["base_brasil"] = int(re.search(r"residentes no Brasil \(base: (\d+)", pg.texto)[1])
    r["base_exterior"] = int(re.search(r"residentes no exterior \(base: (\d+)", pg.texto)[1])
    return r


def perfil(pg):
    ws, _ = pg.secao("Faixa etária")
    vals = [w for w in ws if w["med"] and valor(w["t"])]
    faixas = [w for w in ws if re.match(r"^(65\+|\d\d–\d\d)$", w["t"])]
    idade = []
    for f in sorted(faixas, key=lambda w: -w["y"]):
        l = sorted((v for v in vals if abs(v["cy"] - f["cy"]) < 6), key=lambda v: v["x0"])
        m, h = valor(l[0]["t"]), valor(l[-1]["t"])
        idade.append({"c": f["t"], "mulheres": m["v"], "homens": h["v"], "tm": m["t"], "th": h["t"]})
    renda = [w for w in pg.secao("Renda familiar")[0] if w["x0"] < 425]
    m = re.search(r"as (\d+) entrevistas que informaram a renda \((\d+)%", pg.texto)
    return {"idade_genero": idade, "escolaridade": barras(pg.secao("Escolaridade")), "renda": colunas((renda, 0), RENDA),
            "renda_base": int(m[1]), "renda_nao_informou": int(m[2]), "estado_civil": barras(pg.secao("Estado civil")),
            "frequencia": colunas(pg.secao("Frequência com que viaja"), ["1 vez", "2 vezes", "3 vezes", "4 ou mais"])}


def viagem(pg):
    return {"motivo": barras(pg.secao("Principal motivo")), "informacao": barras(pg.secao("Meio de informação")),
            "transporte": barras(pg.secao("Meio de transporte")), "companhia": barras(pg.secao("Com quem viajou")),
            "grupo": colunas(pg.secao("Pessoas viajando juntas"), ["1", "2", "3", "4", "5", "6", "7 ou mais"])}


def hospedagem(pg):
    return {"hospedagem": barras(pg.secao("Tipo de hospedagem")), "noites": colunas(pg.secao("Noites no destino"), FAIXAS_NOITE),
            "visitas": colunas(pg.secao("Visitas ao destino"), ["1ª vez", "2ª vez", "3ª vez", "Mais de 4 vezes"]),
            "noites_por_hospedagem": empilhadas(pg, pg.secao("Noites no destino, por tipo"), FAIXAS_NOITE)}


def permanencia(pg):
    return {"noites_por_motivo": empilhadas(pg, pg.secao("Noites no destino, por motivo"), FAIXAS_NOITE),
            "noites_por_gasto": empilhadas(pg, pg.secao("Noites no destino, por faixa"), FAIXAS_NOITE)}


def gastos(pg):
    ws, _ = pg.secao("Faixa mediana")
    itens = ["hospedagem", "alimentação", "transporte interno", "atrativos e passeios", "compras"]
    med = {}
    for i, it in enumerate(itens):
        a = 39.7 + 105 * i
        med[it] = " ".join(w["t"] for w in sorted((w for w in ws if a - 1 <= w["x0"] < a + 103 and w["s"] > 9.6), key=lambda w: (round(w["y"]), w["x0"])))
    d = empilhadas(pg, pg.secao("Distribuição por faixa"), FAIXAS_GASTO)
    # A segunda figura usa a mesma legenda: reaproveita as cores da primeira
    ws2, cx = pg.secao("Gasto com hospedagem por tipo")
    wsd, cd = pg.secao("Distribuição por faixa")
    leg = [w for w in wsd if w["t"] in FAIXAS_GASTO and w["s"] < 7]
    todas = empilhadas(pg, (wsd + ws2, (0, 600, cd[2], cx[3])), FAIXAS_GASTO)
    h = todas[len(d):]
    b = bases(re.search(r"tipo de hospedagem \(bases: (.*?)\)", pg.texto.replace("\n", " "))[1])
    for g in h:
        g["n"] = b.get(g["g"].lower())
    return {"mediana": med, "distribuicao": d, "hospedagem_por_tipo": h}


def avaliacao(pg):
    sint = empilhadas(pg, pg.secao("Avaliação da qualidade"), FAIXAS_NOTA)
    txt = pg.texto.replace("\n", " ")
    b = txt[txt.index("Base de cada item"):txt.index("O questionário prevê")]
    b = b.split("”:", 1)[1]
    n, na = {}, {}
    for nome, q, p in re.findall(r"([a-zà-ú][^·:.]*?)\s(\d+) \((<?\d+)%\)", b):
        n[nome.strip()], na[nome.strip()] = int(q), p + "%"
    for nome, q in re.findall(r"(?:: |, )([a-zà-ú][a-zà-ú ]+?) \((\d+)\)", b):
        n[nome.strip()] = int(q)
    ws, (_, _, y0, y1) = pg.secao("Distribuição das notas")
    dig = [w for w in ws if re.match(r"^\d+$", w["t"])]
    topo = min(w["y"] for w in dig)
    cab = sorted((w for w in dig if w["y"] < topo + 3), key=lambda w: w["x0"])
    assert [w["t"] for w in cab] == [str(i) for i in range(11)], [w["t"] for w in cab]
    linhas = [w for w in ws if w["x1"] < cab[0]["x0"] - 6 and w["y"] > cab[0]["y"] + 3 and not w["t"].startswith("%")]
    notas = {}
    for l in linhas:
        v = [None] * 11
        for w in ws:
            if re.match(r"^\d+$", w["t"]) and abs(w["cy"] - l["cy"]) < 4 and w["x0"] > l["x1"]:
                c = (w["x0"] + w["x1"]) / 2
                v[min(range(11), key=lambda i: abs((cab[i]["x0"] + cab[i]["x1"]) / 2 - c))] = int(w["t"])
        notas[l["t"].replace(" *", "").strip("* ")] = v
    out = []
    for g in sint:
        nome = g["g"].replace("*", "").strip()
        k = nome.lower()
        out.append({"item": nome, "n": n.get(k), "nao_se_aplica": na.get(k), "f": g["f"], "notas": notas.get(nome)})
    return out


def sintese(pg):
    t = re.search(r"Turistas de (\d+) estados e (\d+) países", pg.texto)
    return {"estados": int(t[1]), "paises": int(t[2])}


def coleta(pdf):
    """Tabelas 1 e 3 do capítulo metodológico."""
    txt = "\n".join(p.extract_text() or "" for p in pdf.pages[len(pdf.pages) - 16:])
    r = {}
    for m in re.finditer(r"^([A-Z]{2}) (.+?) ([\d.]{6,}) 4,01 \d,\d", txt, re.M):
        r[m[2]] = {"uf": m[1], "demanda": int(m[3].replace(".", ""))}
    for m in re.finditer(r"^(.+?) \([A-Z]{2}\) (\d\d/\d\d) a (\d\d/\d\d/\d{4}) (\d+) (\d+) (\d+) \d+$", txt, re.M):
        r[m[1]].update(periodo=f"{m[2]} a {m[3]}", dias=int(m[4]), entrevistas=int(m[6]), pontos=[])
    atual = None
    for l in txt.splitlines():
        m = re.match(r"^(.+?) \([A-Z]{2}\) · IBGE (\d+) ·", l)
        if m:
            atual = r[m[1]]; atual["ibge"] = m[2]; continue
        m = re.match(r"^(.+?) (\d+) (<?\d+)%$", l)
        if atual is not None and m:
            atual["pontos"].append({"p": m[1], "n": int(m[2]), "t": m[3] + "%"})
        if l.startswith("Fonte: PNDT 2026") and atual is not None and atual is r[list(r)[-1]] and atual.get("pontos"):
            break
    return r


def tidy(areas):
    """Uma linha por valor: formato longo, pronto para Excel, Power BI ou pandas."""
    for a in areas:
        pre = [a["nome"], a["uf"], a["ibge"]]
        def emite(bloco, ind, lst, base, pag, grupo=""):
            for x in lst:
                yield pre + [bloco, ind, grupo, x["c"], x["v"], x["t"], base, x.get("o", "impresso"), pag]
        P, n = a["pagina"], a["entrevistas"]
        yield pre + ["Mercado", "Demanda turística municipalizada (DT)", "", "DT", a["demanda"], str(a["demanda"]), "", "impresso", a["pagina_demanda"]]
        yield pre + ["Coleta", "Entrevistas válidas", "", "Total", n, str(n), "", "impresso", a["pagina_coleta"]]
        for p in a["pontos"]:
            yield pre + ["Coleta", "Ponto de coleta (entrevistas)", "", p["p"], p["n"], p["t"], n, "impresso", a["pagina_coleta"]]
        pr = a["procedencia"]
        for k, t, b in (("tipo", "Procedência", n), ("regiao", "Região de residência", n), ("estados", "Estado de origem (residentes no Brasil)", pr["base_brasil"]),
                        ("paises", "País de origem (residentes no exterior)", pr["base_exterior"])):
            yield from emite("Procedência", t, pr[k], b, P + 1)
        pf = a["perfil"]
        for i in pf["idade_genero"]:
            for g in ("mulheres", "homens"):
                yield pre + ["Perfil", "Faixa etária e gênero", g.capitalize(), i["c"], i[g], i["t" + g[0]], n, "impresso", P + 3]
        for k, t, b in (("escolaridade", "Escolaridade", n), ("renda", "Renda familiar mensal (entre quem informou)", pf["renda_base"]), ("estado_civil", "Estado civil", n), ("frequencia", "Viagens por ano", n)):
            yield from emite("Perfil", t, pf[k], b, P + 3)
        yield pre + ["Perfil", "Renda não informada", "", "Preferiram não informar", pf["renda_nao_informou"], f"{pf['renda_nao_informou']}%", n, "impresso", P + 3]
        for k, t in (("motivo", "Principal motivo da viagem"), ("informacao", "Meio de informação na escolha"), ("transporte", "Meio de transporte para chegar"), ("companhia", "Com quem viajou (múltipla resposta)"), ("grupo", "Pessoas viajando juntas")):
            yield from emite("Viagem", t, a["viagem"][k], n, P + 4)
        for k, t in (("hospedagem", "Tipo de hospedagem"), ("noites", "Noites no destino"), ("visitas", "Visitas ao destino")):
            yield from emite("Hospedagem", t, a["estada"][k], n, P + 5)
        for g in a["estada"]["noites_por_hospedagem"]:
            yield from emite("Hospedagem", "Noites por tipo de hospedagem", g["f"], g["n"], P + 5, g["g"])
        for k, t in (("noites_por_motivo", "Noites por motivo da viagem"), ("noites_por_gasto", "Noites por faixa de gasto com hospedagem")):
            for g in a["permanencia"][k]:
                yield from emite("Permanência", t, g["f"], g["n"], P + 6, g["g"])
        for it, m in a["gastos"]["mediana"].items():
            yield pre + ["Gastos", "Faixa mediana de gasto", it, m, "", m, n, "impresso", P + 7]
        for g in a["gastos"]["distribuicao"]:
            yield from emite("Gastos", "Distribuição por faixa de gasto", g["f"], n, P + 7, g["g"])
        for g in a["gastos"]["hospedagem_por_tipo"]:
            yield from emite("Gastos", "Gasto com hospedagem por tipo", g["f"], g["n"], P + 7, g["g"])
        yield from emite("Atividades", "Atividades realizadas (múltipla resposta)", a["atividades"], n, P + 8)
        for s in a["avaliacao"]:
            yield from emite("Avaliação", "Síntese das notas", s["f"], s["n"], P + 9, s["item"])
            for i, v in enumerate(s["notas"] or []):
                if v is not None:
                    yield pre + ["Avaliação", "Distribuição das notas", s["item"], f"Nota {i}", v, f"{v}%", s["n"], "impresso", P + 9]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf"); ap.add_argument("--saida", default="data"); ap.add_argument("--regiao", default="Sul")
    o = ap.parse_args()
    pdf = pdfplumber.open(o.pdf)
    tx = [p.extract_text() or "" for p in pdf.pages]
    col = coleta(pdf)
    pdem = next(i for i, t in enumerate(tx, 1) if "Memorial de cálculo amostral" in t and re.search(r"4,01 \d,\d", t))
    areas = []
    for i, t in enumerate(tx, 1):
        if "BOLETIM MUNICIPAL" not in t:
            continue
        nome = re.match(r"(.+?) \([A-Z]{2}\)", next(l for l in tx[i].splitlines() if re.match(r".+ \([A-Z]{2}\)$", l)))[1]
        print("·", nome, file=sys.stderr)
        P = lambda k: Pagina(pdf, i + k)
        areas.append({"nome": nome, "pagina": i, **col[nome], "pagina_demanda": pdem,
                      "pagina_coleta": next(j for j, u in enumerate(tx, 1) if f"IBGE {col[nome]['ibge']}" in u),
                      "procedencia": procedencia(P(1)), "sintese": sintese(P(2)), "perfil": perfil(P(3)), "viagem": viagem(P(4)),
                      "estada": hospedagem(P(5)), "permanencia": permanencia(P(6)), "gastos": gastos(P(7)),
                      "atividades": barras(P(8).secao("Atividades realizadas")), "avaliacao": avaliacao(P(9))})
    d = {"fonte": "PNDT 2026, Caderno Regional", "regiao": o.regiao, "edicao": re.search(r"Edição (v\d+ · [\d/]+)", " ".join(tx).replace("\n", " "))[1], "areas": areas}
    s = Path(o.saida); s.mkdir(exist_ok=True)
    js = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
    slug = re.sub(r"[^a-z]+", "-", unicodedata.normalize("NFD", o.regiao).encode("ascii", "ignore").decode().lower())
    (s / f"{slug}.json").write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    (s / f"{slug}.js").write_text("(window.PNDT=window.PNDT||[]).push(" + js + ");\n", encoding="utf-8")
    linhas = list(tidy(areas))
    with open(s / f"{slug}.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow("municipio uf ibge bloco indicador grupo categoria valor texto base origem pagina_pdf".split()); w.writerows(linhas)
    print(len(areas), "áreas,", len(linhas), "linhas", file=sys.stderr)


if __name__ == "__main__":
    main()
