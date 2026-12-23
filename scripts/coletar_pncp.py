#!/usr/bin/env python3
"""Coleta concessões ligadas a turismo e lazer na API pública de consultas do PNCP.

Uso:  python scripts/coletar_pncp.py              rotina do GitHub (editais abertos + últimos 30 dias)
      python scripts/coletar_pncp.py --dias 364   carga de histórico (limite da API: 365 dias)
Sem chave de acesso e sem dependências além do Python 3.9+.
Gera data/pncp.js, lido pela aba Concessões. O arquivo também guarda o histórico entre uma execução e outra.
"""
import argparse, json, re, socket, sys, threading, time, unicodedata, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

API = "https://pncp.gov.br/api/consulta/v1/"
DETALHE = "https://pncp.gov.br/api/pncp/v1/"  # itens e resultados de uma contratação
SAIDA = Path(__file__).resolve().parent.parent / "data" / "pncp.js"
BRT = timezone(timedelta(hours=-3))

# ---------- O que coletar (edite aqui) ----------
CIDADES = {  # nome como aparece no monitor: UF, código IBGE, outros termos que identificam a cidade no texto
    "Curitiba": ("PR", "4106902", ["atuba"]),
    "Foz do Iguaçu": ("PR", "4108304", ["parque nacional do iguacu", "cataratas do iguacu"]),
    "Gramado": ("RS", "4309100", []),
    "Porto Alegre": ("RS", "4314902", []),
    "Balneário Camboriú": ("SC", "4202008", []),
    "Florianópolis": ("SC", "4205407", []),
}
# 1 e 13 leilão, 2 diálogo competitivo, 4 e 5 concorrência, 10 manifestação de interesse, 11 pré-qualificação, 12 credenciamento
RARAS, COMUNS = (1, 2, 5, 10, 11, 13), (4, 12)
ORGAOS_FEDERAIS = {"08829974000194": "ICMBio"}  # licita por Brasília, então não aparece na busca por estado

# ---------- Filtro ----------
# Precisa ter um termo de CONCESSAO e um de TURISMO, e nenhum de FORA. Texto comparado sem acento e em minúsculas.
CONCESSAO = r"\bconcess(ao|oes)\b|\bpermiss(ao|oes) (onerosa |remunerada )?de uso|\bcessao (onerosa )?de uso|\bautorizacao de uso|parcerias? publico.privada|\bppp\b|manifestacao de interesse|\bpmi\b|exploracao (comercial|economica|turistica)|outorga|fundos? de investimento"
TURISMO = r"turis|\bparques?\b|\bmirante|\bteleferico|\bbondinho|\borla\b|\bpraia|\bpassarela|\bmarina\b|\btrapiche|\bcentro de (convencoes|eventos|exposicoes)|\bpavilhao|\barena\b|\bcentro cultural|\bmuseu|\bteatro|\bpedreira|\btrilha|\bvisitacao|\batrativo|\bparque nacional|unidade de conservacao|\bzoologico|\bjardim botanico|\baquario|\broda.gigante|\bpedalinho|\blago\b|\bmercado publico|\bgasometro|\besporte|\blazer\b|\bnatal luz|\bnativitaten|\becoturismo|\bcomplexo (cultural|turistico|esportivo)"
FORA = r"parque (gerador|de iluminacao|tecnologico|industrial|de maquinas)|iluminacao publica|transporte (coletivo|publico)|residuos|esgot|abastecimento de agua|playground|cemiteri|medicament|passagens aereas|software|agencia de viagens"


def limpo(s):
    return unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower()


# ---------- Ritmo: o PNCP limita consultas em sequência (HTTP 429) ----------
INTERVALO = 2.5          # segundos entre o início de uma consulta e o da seguinte
_trava, _livre = threading.Lock(), [0.0]


def esperar_vez():
    with _trava:
        inicio = max(time.monotonic(), _livre[0])
        _livre[0] = inicio + INTERVALO
    time.sleep(max(0, inicio - time.monotonic()))


def pausar(seg):
    """Limite atingido: segura todas as consultas, não só a que recebeu o aviso."""
    with _trava:
        _livre[0] = max(_livre[0], time.monotonic() + seg)


def chamar(caminho, tentativas=7, base=API, **q):
    url = base + caminho + ("?" + urllib.parse.urlencode(q) if q else "")
    for t in range(tentativas):
        esperar_vez()
        try:
            r = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "Mozilla/5.0 (monitor-novas-areas)"})
            with urllib.request.urlopen(r, timeout=90) as f:
                corpo = f.read()
                return json.loads(corpo) if f.status == 200 and corpo else {"data": [], "totalPaginas": 0}
        except urllib.error.HTTPError as e:
            if e.code in (400, 404, 422):
                raise RuntimeError(f"HTTP {e.code}: {e.read()[:160]!r}")
            erro = f"HTTP {e.code}"
            if e.code == 429:
                ra = e.headers.get("Retry-After") or ""
                pausar(min(int(ra), 180) if ra.isdigit() else 30 * (t + 1))
                continue
        except Exception as e:  # rede instável, tempo esgotado, resposta cortada
            erro = f"{type(e).__name__}: {getattr(e, 'reason', None) or e}"
        time.sleep(4 * (t + 1))
    raise RuntimeError(erro)


def conferir_acesso():
    """Teste rápido antes das consultas: sem conexão, para logo e diz o motivo em vez de insistir em cada uma."""
    for t in range(6):
        try:
            with socket.create_connection(("pncp.gov.br", 443), timeout=20):
                return
        except OSError as e:
            erro = f"{type(e).__name__}: {e}"
            print(f"Tentativa {t + 1}: sem conexão com pncp.gov.br ({erro})", file=sys.stderr, flush=True)
            time.sleep(45)
    sys.exit(f"O PNCP não aceitou conexão deste servidor ({erro}). O arquivo anterior foi mantido.")


def tarefa(t):
    """Lê todas as páginas de uma consulta. Devolve (consulta, registros, erro)."""
    ep, q = t
    regs, p = [], 1
    try:
        while True:
            r = chamar("contratacoes/" + ep, pagina=p, tamanhoPagina=50, **q)
            regs += r.get("data") or []
            if p >= (r.get("totalPaginas") or 0):
                return t, regs, None
            p += 1
    except RuntimeError as e:
        return t, regs, str(e)


def cidade_de(x):
    """A cidade citada no texto vale mais que a sede do órgão (o Estado licita em Curitiba ativos de outras cidades)."""
    txt = limpo(f"{x.get('objetoCompra')} {x.get('informacaoComplementar')} {x['unidadeOrgao'].get('nomeUnidade')}")
    for nome, (_, _, extra) in CIDADES.items():
        if any(re.search(r"\b" + re.escape(k) + r"\b", txt) for k in [limpo(nome)] + extra):
            return nome
    if x["orgaoEntidade"].get("esferaId") == "M":
        return next((n for n, (_, i, _) in CIDADES.items() if i == x["unidadeOrgao"].get("codigoIbge")), None)
    return None


def interessa(x):
    t = limpo(f"{x.get('objetoCompra')} {x.get('informacaoComplementar')}")
    return bool((x.get("modalidadeId") == 10 or re.search(CONCESSAO, t)) and re.search(TURISMO, t) and not re.search(FORA, t))


def resumo(x, cidade):
    cnpj, ano, seq = x["orgaoEntidade"]["cnpj"], x["anoCompra"], x["sequencialCompra"]
    return {"id": x["numeroControlePNCP"], "cidade": cidade, "objeto": re.sub(r"\s+", " ", re.sub(r"^\[Portal de Compras Públicas\] - ", "", x["objetoCompra"])).strip(),
            "orgao": x["orgaoEntidade"]["razaoSocial"], "modalidade": x["modalidadeNome"], "situacao": x["situacaoCompraNome"],
            "publicado": (x.get("dataPublicacaoPncp") or "")[:10], "abertura": x.get("dataAberturaProposta"), "encerra": x.get("dataEncerramentoProposta"),
            "valor": x.get("valorTotalEstimado"), "homologado": x.get("valorTotalHomologado"), "numero": x.get("numeroCompra"),
            "link": f"https://pncp.gov.br/app/editais/{cnpj}/{ano}/{seq}"}


def resultado(i):
    """Situação do primeiro item e vencedor, quando o órgão informou. Muitos órgãos não atualizam esse dado."""
    cnpj, ano, seq = i["link"].split("/")[-3:]
    c = f"orgaos/{cnpj}/compras/{ano}/{seq}/itens"
    try:
        it = chamar(c, tentativas=5, base=DETALHE)
        if not isinstance(it, list) or not it:
            return
        i["resultado"] = it[0].get("situacaoCompraItemNome")
        i["itens"] = len(it)
        if it[0].get("temResultado"):
            rs = chamar(f"{c}/{it[0]['numeroItem']}/resultados", tentativas=5, base=DETALHE)
            if isinstance(rs, list) and rs:
                v = rs[0]
                i["vencedor"] = v.get("nomeRazaoSocialFornecedor") if v.get("tipoPessoa") == "PJ" else "Pessoa física"
                i["proprio_orgao"] = v.get("niFornecedor") == cnpj
                i["homologado"], i["data_resultado"] = v.get("valorTotalHomologado"), v.get("dataResultado")
    except RuntimeError as e:
        return f"resultado de {i['id']}: {e}"


def sem_repetidos(itens):
    """O mesmo edital pode entrar no PNCP por dois sistemas. Fica o de maior número."""
    d = {}
    for i in sorted(itens, key=lambda i: i["id"]):
        d[(i["cidade"], limpo(i["objeto"])[:100], i["publicado"])] = i
    return list(d.values())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dias", type=int, default=30); ap.add_argument("--bruto", help="grava a resposta completa, para calibrar o filtro")
    ap.add_argument("--reusar", help="refaz a lista a partir de um arquivo gravado com --bruto, sem consultar os editais de novo")
    o = ap.parse_args()
    agora = datetime.now(BRT)
    d = lambda n: (agora + timedelta(days=n)).strftime("%Y%m%d")
    janela = dict(dataInicial=d(-min(o.dias, 364)), dataFinal=d(0))
    ufs = sorted({u for u, _, _ in CIDADES.values()})
    ts = [("proposta", dict(dataFinal=d(365), codigoModalidadeContratacao=m, uf=u)) for u in ufs for m in RARAS + COMUNS]
    ts += [("publicacao", dict(janela, codigoModalidadeContratacao=m, uf=u)) for u in ufs for m in RARAS]
    ts += [("publicacao", dict(janela, codigoModalidadeContratacao=m, uf=u, codigoMunicipioIbge=i)) for u, i, _ in CIDADES.values() for m in COMUNS]
    ts += [("publicacao", dict(janela, codigoModalidadeContratacao=m, cnpj=c)) for c in ORGAOS_FEDERAIS for m in (4, 5, 10)]

    if not o.reusar:
        conferir_acesso()
    vistos, falhas = {}, []
    if o.reusar:
        vistos, ts = {x["numeroControlePNCP"]: x for x in json.loads(Path(o.reusar).read_text(encoding="utf-8"))}, []
    with ThreadPoolExecutor(3) as ex:
        for (ep, q), regs, erro in ex.map(tarefa, ts):
            for x in regs:
                vistos[x["numeroControlePNCP"]] = x
            if erro:
                falhas.append(f"{ep} modalidade {q['codigoModalidadeContratacao']} {q.get('uf') or q.get('cnpj')}{' ' + q['codigoMunicipioIbge'] if 'codigoMunicipioIbge' in q else ''}: {erro}")
            print(("FALHA " if erro else "ok    ") + ep, q, len(regs), erro or "", file=sys.stderr, flush=True)
    if ts and len(falhas) == len(ts):
        sys.exit("O PNCP não respondeu a nenhuma consulta. O arquivo anterior foi mantido.")
    if o.bruto:
        Path(o.bruto).write_text(json.dumps(list(vistos.values()), ensure_ascii=False), encoding="utf-8")

    antes = {}
    if SAIDA.exists():
        antes = {i["id"]: i for i in json.loads(re.search(r"=(\{.*\});", SAIDA.read_text(encoding="utf-8"), re.S)[1])["itens"]}
    itens = {}
    for k, x in vistos.items():
        c = cidade_de(x)
        if c and interessa(x):
            itens[k] = resumo(x, c)
    novos = [k for k in itens if k not in antes]
    # Itens já conhecidos que não voltaram na consulta: atualiza a situação dos que mudaram há menos de 1 ano
    for k, i in antes.items():
        if k in itens or k in vistos:   # em vistos e fora de itens: deixou de passar no filtro
            continue
        itens[k] = i
        if i["publicado"] >= (agora - timedelta(days=365)).strftime("%Y-%m-%d"):
            cnpj, ano, seq = i["link"].split("/")[-3:]
            try:
                itens[k] = resumo(chamar(f"orgaos/{cnpj}/compras/{ano}/{seq}", tentativas=2), i["cidade"])
            except (RuntimeError, KeyError):
                falhas.append(f"atualização de {k}")
    lista = sem_repetidos(itens.values())
    with ThreadPoolExecutor(2) as ex:
        falhas += [e for e in ex.map(resultado, lista) if e]
    r = {"atualizado": agora.isoformat(timespec="minutes"), "consultas": len(ts), "examinados": len(vistos), "falhas": falhas,
         "itens": sorted(lista, key=lambda i: i["publicado"], reverse=True)}
    SAIDA.write_text("/* Gerado por scripts/coletar_pncp.py. Não edite à mão. */\nwindow.PNCP=" + json.dumps(r, ensure_ascii=False, indent=1) + ";\n", encoding="utf-8")
    print(f"{len(vistos)} contratações lidas, {len(lista)} na lista, {len(novos)} novas, {len(falhas)} falhas", file=sys.stderr)


if __name__ == "__main__":
    main()
