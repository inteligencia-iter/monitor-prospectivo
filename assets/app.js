"use strict";
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nf = new Intl.NumberFormat("pt-BR"), rs = v => "R$ " + nf.format(Math.round(v));
const slug = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
const A = (window.PNDT || []).flatMap(d => d.areas.map(a => ({...a, regiao: d.regiao, id: slug(a.nome)})));
const get = (l, c) => l.find(x => x.c === c);
const val = (l, c) => get(l, c)?.v ?? 0;
const soma = l => l.reduce((s, x) => s + x.v, 0);
const curto = n => n.replace("Balneário Camboriú", "Baln. Camboriú");

/* ---------- Critérios do índice ---------- */
const DTM = Math.max(...A.map(a => a.demanda));
const atr = a => a.gastos.distribuicao.find(g => g.g === "Atrativos e passeios").f;
const pos = (a, i) => a.avaliacao.find(x => x.item === i).f[2].v;
const AMB = ["Preços", "Segurança", "Sinalização turística", "Acessibilidade", "Conectividade (rede móvel e WI-FI)"];
const DIM = [
  {k: "gasto", t: "Gasto em atrativos", d: "Gastam mais de R$ 200 com atrativos e passeios", p: 25, f: a => soma(atr(a).slice(2))},
  {k: "escala", t: "Demanda", d: "Demanda turística estimada (DT) em relação à maior área", p: 20, f: a => a.demanda / DTM * 100},
  {k: "lazer", t: "Lazer", d: "Viajam principalmente a lazer", p: 20, f: a => val(a.viagem.motivo, "Lazer")},
  {k: "perm", t: "Permanência", d: "Ficam 3 noites ou mais", p: 15, f: a => soma(a.estada.noites.slice(2))},
  {k: "renda", t: "Renda", d: "Renda familiar acima de R$ 8.105, entre quem informou", p: 10, f: a => soma(a.perfil.renda.slice(4))},
  {k: "amb", t: "Ambiente", d: "Média das avaliações positivas de preços, segurança, sinalização, acessibilidade e conectividade", p: 10, f: a => AMB.reduce((s, i) => s + pos(a, i), 0) / AMB.length},
];
A.forEach(a => a.dim = DIM.map(d => d.f(a)));
const PAD = DIM.map(d => d.p);
const indice = (a, w) => { const t = w.reduce((x, y) => x + y, 0) || 1; return a.dim.reduce((s, v, i) => s + v * w[i], 0) / t; };
const ordem = w => A.map(a => ({a, s: indice(a, w)})).sort((x, y) => y.s - x.s);

/* ---------- Peças de gráfico ---------- */
const lum = p => p > 64 ? "#fff" : "#233744";
const cel = (v, t, max = 100, tip = "", top = false) => { const p = Math.min(100, v / max * 100); return `<td class="c${top ? " top" : ""}" style="background:color-mix(in srgb,#4b4f9e ${(p * .92).toFixed(0)}%,#f3f5f8);color:${lum(p)}"${tip ? ` data-tip="${esc(tip)}"` : ""}>${esc(t)}</td>`; };
const barras = (l, max, cor) => { const m = max || Math.max(...l.map(x => x.v), 1); return l.map(x => `<div class="bar" data-tip="${esc(x.tip || x.c + ": " + x.t)}"><span>${esc(x.c)}</span><span class="tr"><i style="width:${(x.v / m * 100).toFixed(1)}%${cor ? ";background:" + cor : ""}"></i><b>${esc(x.t)}</b></span></div>`).join(""); };
const NOITE = ["#cdeceb", "#98d3d0", "#62bab6", "#2f8f8b", "#1b5f5c"], GASTO = ["#dbe3e7", "#d3d4ea", "#abadd6", "#8488c2", "#5f63ad", "#424690", "#2a2d66"], NOTA = ["#eb4a75", "#dbe3e7", "#62bab6"];
const claro = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 > 135; };
const legenda = (cs, cor) => `<div class="leg">${cs.map((c, i) => `<span><i style="background:${cor[i]}"></i>${esc(c)}</span>`).join("")}</div>`;
const pilha = (ls, cor) => ls.map(g => `<div class="st"><span>${esc(g.g)}${g.n ? `<small>n = ${g.n}</small>` : ""}</span><div>${g.f.map((x, i) => x.v ? `<i style="flex-grow:${x.v};background:${cor[i]};color:${claro(cor[i]) ? "#233744" : "#fff"}" data-tip="${esc(`${g.g} · ${x.c}: ${x.t}${x.o === "medido" ? " (medido na barra)" : ""}`)}">${x.v >= 7 ? esc(x.t) : ""}</i>` : "").join("")}</div></div>`).join("");
const colunas = l => { const m = Math.max(...l.map(x => x.v)); return `<div class="scroll"><div class="cols${l.length > 7 ? " muitas" : ""}">${l.map(x => `<div data-tip="${esc(x.c + ": " + x.t)}"><b>${esc(x.t)}</b><i style="height:${x.v / m * 115}px"></i><span>${esc(x.c)}</span></div>`).join("")}</div></div>`; };
const cab = (ex) => `<thead><tr><th></th>${A.map(a => `<th class="n">${esc(curto(a.nome))}${ex ? `<small>${esc(ex(a))}</small>` : ""}</th>`).join("")}</tr></thead>`;

/* ---------- Visão geral ---------- */
const R0 = ordem(PAD);
$("heroTit").textContent = `${R0[0].a.nome} lidera a triagem. ${R0[1].a.nome} e ${R0[2].a.nome} vêm em seguida.`;
$("heroTxt").textContent = `${A.length} áreas, ${nf.format(A.reduce((s, a) => s + a.entrevistas, 0))} entrevistas com turistas e seis critérios de atratividade para um novo negócio.`;
$("heroRank").innerHTML = R0.map(({a, s}) => `<li><a href="#area-${a.id}"><span>${esc(a.nome)}</span><i style="width:${s}%"></i><b>${s.toFixed(0)}</b></a></li>`).join("");
{
  const M = window.MAPAS, [w, h] = M.sulBox, lado = {"Foz do Iguaçu": -1, "Gramado": -1, "Porto Alegre": -1};
  const raio = a => 34 * Math.sqrt(a.demanda / DTM);
  $("mapaSul").setAttribute("viewBox", `-20 -12 ${w + 235} ${h + 24}`);
  $("mapaSul").innerHTML = M.sul.map(p => `<path d="${p}" fill="#5f63ad" stroke="#4b4f9e" stroke-width="3"/>`).join("") +
    A.filter(a => M.pontos[a.nome]).sort((x, y) => y.demanda - x.demanda).map(a => {
      const [x, y] = M.pontos[a.nome], r = raio(a), e = a.nome === "Foz do Iguaçu" ? 1 : (lado[a.nome] || 1), dy = {"Curitiba": -4, "Balneário Camboriú": -10, "Florianópolis": 16, "Gramado": -10, "Porto Alegre": 14}[a.nome] || 0;
      return `<a href="#area-${a.id}" data-tip="${esc(`${a.nome}: demanda estimada ${nf.format(a.demanda)}`)}"><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="#62bab6" fill-opacity=".88" stroke="#fff" stroke-width="2"/><text x="${x + e * (r + 8)}" y="${y + 7 + dy}" fill="#fff" font-size="21" font-weight="500" text-anchor="${e < 0 ? "end" : "start"}">${esc(a.nome)}</text></a>`;
    }).join("");
}
$("tabDim").innerHTML = `<thead><tr><th>Área</th>${DIM.map(d => `<th class="n" data-tip="${esc(d.d)}">${d.t}<small>peso ${d.p}%</small></th>`).join("")}<th class="n">Índice</th></tr></thead><tbody>` +
  R0.map(({a, s}) => `<tr><td><a href="#area-${a.id}">${esc(a.nome)}</a></td>${a.dim.map((v, i) => cel(v, v.toFixed(0), 100, `${a.nome} · ${DIM[i].d}: ${v.toFixed(0)}${DIM[i].k === "escala" ? ` (${nf.format(a.demanda)})` : "%"}`)).join("")}<td class="n"><b>${s.toFixed(0)}</b></td></tr>`).join("") + "</tbody>";

function dispersao() {
  const svg = $("disp"), W = svg.clientWidth, H = 380; if (!W) return;
  const m = {l: 44, r: 20, t: 16, b: 46}, X = v => m.l + v / 100 * (W - m.l - m.r), y0 = 50, Y = v => H - m.b - (v - y0) / (100 - y0) * (H - m.t - m.b);
  let s = "";
  for (const t of [0, 25, 50, 75, 100]) s += `<text x="${X(t)}" y="${H - 26}" font-size="12" fill="#4d6e81" text-anchor="middle">${t}%</text><line x1="${X(t)}" x2="${X(t)}" y1="${m.t}" y2="${H - m.b}" stroke="#e8eef0"/>`;
  for (const t of [50, 60, 70, 80, 90, 100]) s += `<text x="${m.l - 8}" y="${Y(t) + 4}" font-size="12" fill="#4d6e81" text-anchor="end">${t}%</text><line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="#e8eef0"/>`;
  s += `<text x="${W - m.r}" y="${H - 6}" font-size="13" fill="#233744" text-anchor="end">Gastam mais de R$ 200 com atrativos</text><text x="${m.l + 4}" y="${m.t + 10}" font-size="13" fill="#233744">Ficam 3 noites ou mais</text>`;
  for (const a of [...A].sort((x, y) => y.demanda - x.demanda)) {
    const x = X(a.dim[0]), y = Y(a.dim[3]), r = 24 * Math.sqrt(a.demanda / DTM), acima = a.nome === "Balneário Camboriú" || a.nome === "Foz do Iguaçu";
    s += `<g data-tip="${esc(`${a.nome}: ${a.dim[0].toFixed(0)}% gastam mais de R$ 200 com atrativos; ${a.dim[3]}% ficam 3 noites ou mais; demanda ${nf.format(a.demanda)}`)}"><circle cx="${x}" cy="${y}" r="${r}" fill="#62bab6" fill-opacity=".85" stroke="#fff" stroke-width="2"/><text x="${x}" y="${acima ? y - r - 6 : y + r + 15}" font-size="13" font-weight="500" fill="#233744" text-anchor="middle">${esc(curto(a.nome))}</text></g>`;
  }
  svg.innerHTML = s;
}
new ResizeObserver(dispersao).observe($("disp"));
const FG = atr(A[0]).map(x => x.c);
$("gastoAtr").innerHTML = legenda(FG, GASTO) + pilha([...A].sort((x, y) => y.dim[0] - x.dim[0]).map(a => ({g: a.nome, f: atr(a)})), GASTO);
$("leituras").innerHTML = R0.map(({a}) => { const l = (window.LEITURAS || {})[a.nome]; return l ? `<article><h3><a href="#area-${a.id}">${esc(a.nome)}</a></h3><p class="t">${esc(l.tese)}</p><dl><dt>Oportunidade</dt><dd>${esc(l.oportunidade)}</dd><dt class="r">Risco</dt><dd>${esc(l.risco)}</dd><dt class="q">A validar</dt><dd>${esc(l.validar)}</dd></dl></article>` : ""; }).join("");
$("avisos").innerHTML = [
  ["O local da coleta molda o resultado.", "Em Foz, 98% das entrevistas foram em rodoviária e aeroporto. Em Curitiba, 78% no Jardim Botânico. Parte das diferenças entre áreas vem daí."],
  ["É uma única janela do ano.", "A coleta foi de 14/09 a 07/10/2026. Destinos de praia e o inverno de Gramado não estão representados."],
  ["O caderno não mede a oferta.", "Concorrência, licenciamento, terrenos, concessões e custos não estão no relatório e precisam entrar antes de qualquer estudo de viabilidade."],
  ["Diferenças pequenas não contam.", "Com cerca de 450 entrevistas por área, distâncias abaixo de 6 a 7 pontos entre duas áreas podem ser só variação da amostra."],
].map(([t, x]) => `<p><b>${t}</b> ${x}</p>`).join("");

/* ---------- Viabilidade ---------- */
const PRE = {"Padrão": PAD, "Pesos iguais": [1, 1, 1, 1, 1, 1].map(() => 20), "Ticket alto": [40, 5, 15, 15, 20, 5], "Volume": [15, 45, 20, 10, 5, 5], "Família e lazer longo": [20, 10, 35, 30, 0, 5]};
let W = [...PAD];
try { const s = JSON.parse(localStorage.getItem("pesos")); if (Array.isArray(s) && s.length === 6 && s.every(Number.isFinite)) W = s; } catch {}
$("presets").innerHTML = Object.keys(PRE).map(k => `<button type="button" data-p="${k}">${k}</button>`).join("");
$("sliders").innerHTML = DIM.map((d, i) => `<label class="sl" for="w${i}"><b>${d.t}</b><output id="wo${i}"></output><small>${d.d}</small><input type="range" id="w${i}" min="0" max="50" step="5"></label>`).join("");
function rank() {
  const t = W.reduce((a, b) => a + b, 0);
  DIM.forEach((_, i) => { $("w" + i).value = W[i]; $("wo" + i).textContent = (t ? W[i] / t * 100 : 0).toFixed(0) + "%"; });
  document.querySelectorAll("#presets button").forEach(b => b.setAttribute("aria-pressed", PRE[b.dataset.p].every((v, i) => v === W[i])));
  $("rank").innerHTML = t ? `<div class="big">${barras(ordem(W).map(({a, s}) => ({c: a.nome, v: s, t: s.toFixed(0), tip: DIM.map((d, i) => `${d.t}: ${a.dim[i].toFixed(0)}`).join(" · ")})), 100)}</div>` : "<p>Dê peso a pelo menos um critério.</p>";
  try { localStorage.setItem("pesos", JSON.stringify(W)); } catch {}
}
$("presets").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { W = [...PRE[b.dataset.p]]; rank(); } });
$("sliders").addEventListener("input", e => { W[+e.target.id.slice(1)] = +e.target.value; rank(); });
rank();
{ // Pesos aleatórios uniformes no simplex, com semente fixa para o resultado ser reproduzível
  let s = 20261113; const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const N = 5000, c = Object.fromEntries(A.map(a => [a.nome, {p1: 0, p3: 0, sp: 0}]));
  for (let i = 0; i < N; i++) ordem(DIM.map(() => -Math.log(1 - rnd()))).forEach(({a}, j) => { const x = c[a.nome]; x.sp += j + 1; if (!j) x.p1++; if (j < 3) x.p3++; });
  const pc = v => { const p = v / N * 100; return p > 0 && p < 1 ? "<1%" : p > 99 && p < 100 ? ">99%" : p.toFixed(0) + "%"; };
  $("robust").innerHTML = `<thead><tr><th>Área</th><th class="n">Em 1º lugar</th><th class="n">Entre as 3 primeiras</th><th class="n">Posição média</th></tr></thead><tbody>${A.map(a => ({a, ...c[a.nome]})).sort((x, y) => x.sp - y.sp).map(x => `<tr><td>${esc(x.a.nome)}</td><td class="n">${esc(pc(x.p1))}</td><td class="n">${esc(pc(x.p3))}</td><td class="n">${(x.sp / N).toFixed(1).replace(".", ",")}</td></tr>`).join("")}</tbody>`;
}
function simular() {
  const c = +$("cap").value, t = Math.max(0, +$("tic").value || 0);
  $("capO").textContent = String(c).replace(".", ",") + "%";
  $("sim").innerHTML = `<thead><tr><th>Área</th><th class="n">Demanda (DT)</th><th class="n">Gastam com atrativos</th><th class="n">Público potencial</th><th class="n">Público captado</th><th class="n">Receita potencial</th></tr></thead><tbody>${A.map(a => { const z = 100 - atr(a)[0].v, p = a.demanda * z / 100; return {a, z, p, q: p * c / 100}; }).sort((x, y) => y.q - x.q).map(x => `<tr><td>${esc(x.a.nome)}</td><td class="n">${nf.format(x.a.demanda)}</td><td class="n">${x.z}%</td><td class="n">${nf.format(Math.round(x.p))}</td><td class="n">${nf.format(Math.round(x.q))}</td><td class="n"><b>${rs(x.q * t)}</b></td></tr>`).join("")}</tbody>`;
}
$("cap").addEventListener("input", simular); $("tic").addEventListener("input", simular); simular();

/* ---------- Ficha por área ---------- */
const semOrd = l => l; // o caderno já ordena; mantém a mesma ordem para conferência
const UFN = Object.keys(window.MAPAS.brasil);
function mapaBR(a) {
  const e = a.procedencia.estados, m = Math.max(...e.map(x => x.v));
  return `<svg viewBox="-4 -4 556 556" style="width:100%;max-height:420px" role="img" aria-label="Estado de residência dos turistas brasileiros">${UFN.map(u => { const x = get(e, u), p = x ? 12 + x.v / m * 85 : 0; return `<path d="${window.MAPAS.brasil[u]}" fill="${x ? `color-mix(in srgb,#4b4f9e ${p.toFixed(0)}%,#fff)` : "#eef2f3"}" stroke="#fff" stroke-width="1.5" data-tip="${esc(u + ": " + (x ? x.t : "sem turistas"))}"/>`; }).join("")}</svg>`;
}
const bloco = (t, s, h, full) => `<div${full ? ' class="full"' : ""}><h3>${t}</h3><p class="sub">${s}</p>${h}</div>`;
const secao = (t, p, h) => `<div class="sec2"><h2 style="margin:0">${t} <span class="nota">p. ${p} do PDF</span></h2><div class="bl">${h}</div></div>`;
function ficha(a) {
  const P = a.pagina, n = a.entrevistas, l = (window.LEITURAS || {})[a.nome], pr = a.procedencia, pf = a.perfil, pe = "% dos entrevistados";
  document.querySelectorAll("#areaSel a,#areaSel button").forEach(b => b.setAttribute("aria-pressed", b.dataset.a === a.id));
  const mi = Math.max(...pf.idade_genero.flatMap(i => [i.mulheres, i.homens]));
  const r = ordem(PAD).findIndex(x => x.a === a) + 1;
  $("ficha").innerHTML = `<div class="fhead"><div><h1>${esc(a.nome)} (${a.uf})</h1>${l ? `<p><b>${esc(l.tese)}</b></p><p>${esc(l.oportunidade)}</p><p>${esc(l.risco)}</p>` : ""}</div>
   <div class="kp">${[[r + "º", `no índice padrão (${indice(a, PAD).toFixed(0)} de 100)`], [nf.format(a.demanda), "demanda turística estimada"], [n, "entrevistas válidas"], [val(a.viagem.motivo, "Lazer") + "%", "vieram a lazer"], [100 - atr(a)[0].v + "%", "gastam com atrativos"], [get(a.estada.noites, "5 ou mais").t, "ficam 5 noites ou mais"], [get(a.estada.visitas, "1ª vez").t, "na primeira visita"], [get(pr.tipo, "Exterior").t, "moram no exterior"], [pos(a, "Serviços nos atrativos") + "%", "aprovam os atrativos"]].map(([b, s]) => `<div><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join("")}</div></div>` +
  secao("Quanto gastam", P + 7,
    bloco("Faixa mediana de gasto por item", "Gasto estimado na viagem; metade gasta até essa faixa.", `<div class="med">${Object.entries(a.gastos.mediana).map(([k, v]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join("")}</div>`, 1) +
    bloco("Distribuição por faixa de gasto", pe, legenda(FG, GASTO) + pilha(a.gastos.distribuicao, GASTO)) +
    bloco("Gasto com hospedagem por tipo", "% de cada grupo", legenda(FG, GASTO) + pilha(a.gastos.hospedagem_por_tipo, GASTO))) +
  secao("O que fazem", P + 8, bloco("Atividades realizadas", pe + ", múltipla resposta", `<div style="columns:2 340px;column-gap:48px;--lw:13em">${barras(semOrd(a.atividades), 100)}</div>`, 1)) +
  secao("De onde vêm", P + 1,
    bloco("Estado de residência", `% dos residentes no Brasil (base: ${pr.base_brasil})`, mapaBR(a)) +
    bloco("Todos os estados de origem", `Turistas de ${a.sintese.estados} estados`, `<div style="columns:2 190px;--lw:9em">${barras(pr.estados)}</div>`) +
    bloco("Procedência e região", pe, barras(pr.tipo, 100) + "<br>" + barras(pr.regiao, 100)) +
    bloco("País dos turistas estrangeiros", `% dos residentes no exterior (base: ${pr.base_exterior}${pr.base_exterior < 30 ? ", reduzida" : ""})`, `<div style="columns:2 190px;--lw:8em">${barras(pr.paises.map(x => ({...x, c: x.c.replace(/ \(menos.*/, "")})))}</div>`)) +
  secao("Quem são", P + 3,
    bloco("Faixa etária e gênero", pe, `<div class="pir"><b>Mulheres</b><span></span><b>Homens</b>${[...pf.idade_genero].reverse().map(i => `<div>${esc(i.tm)}<i style="width:${i.mulheres / mi * 75}%"></i></div><span>${i.c}</span><div class="h"><i style="width:${i.homens / mi * 75}%"></i>${esc(i.th)}</div>`).join("")}</div>`) +
    bloco("Escolaridade", pe, `<div style="--lw:15em">${barras(pf.escolaridade, 100)}</div>`) +
    bloco("Renda familiar mensal", `Base: ${pf.renda_base} que informaram; ${pf.renda_nao_informou}% preferiram não informar`, colunas(pf.renda), 1) +
    bloco("Viagens por ano", pe, colunas(pf.frequencia)) + bloco("Estado civil", pe, barras(pf.estado_civil, 100))) +
  secao("Como viajam", P + 4,
    bloco("Principal motivo", pe, barras(a.viagem.motivo, 100)) + bloco("Meio de informação mais importante", pe, `<div style="--lw:16em">${barras(a.viagem.informacao, 100)}</div>`) +
    bloco("Transporte para chegar", pe, barras(a.viagem.transporte, 100)) + bloco("Com quem viajou", pe + ", múltipla resposta", `<div style="--lw:15em">${barras(a.viagem.companhia, 100)}</div>`) +
    bloco("Pessoas viajando juntas", pe, colunas(a.viagem.grupo), 1)) +
  secao("A estada", `${P + 5} e ${P + 6}`,
    bloco("Tipo de hospedagem", pe, barras(a.estada.hospedagem, 100)) + bloco("Noites no destino", pe, colunas(a.estada.noites)) + bloco("Visitas ao destino", pe + ", incluindo a atual", colunas(a.estada.visitas)) +
    [["Noites por motivo da viagem", a.permanencia.noites_por_motivo], ["Noites por tipo de hospedagem", a.estada.noites_por_hospedagem], ["Noites por gasto com hospedagem", a.permanencia.noites_por_gasto]].map(([t, x]) => bloco(t, "% de cada grupo; grupos com menos de 20 entrevistas não são detalhados", legenda(x[0].f.map(f => f.c), NOITE) + pilha(x, NOITE))).join("")) +
  secao("Como avaliam", P + 9,
    bloco("Qualidade dos serviços e da infraestrutura", "% das avaliações de cada item", legenda(a.avaliacao[0].f.map(f => f.c), NOTA) + `<div style="--lw:14em">${pilha(a.avaliacao.map(x => ({g: x.item + (x.n < 30 ? " (base reduzida)" : ""), n: x.n, f: x.f})), NOTA)}</div>`, 1) +
    bloco("Distribuição das notas de 0 a 10", "% das avaliações; célula vazia não tem valor impresso no caderno", `<div class="scroll"><table class="heat"><thead><tr><th></th>${[...Array(11).keys()].map(i => `<th class="n">${i}</th>`).join("")}</tr></thead><tbody>${a.avaliacao.map(x => `<tr><td>${esc(x.item)}</td>${(x.notas || []).map(v => v == null ? "<td class='c'></td>" : cel(v, v, 90)).join("")}</tr>`).join("")}</tbody></table></div>`, 1)) +
  secao("Onde a pesquisa foi feita", a.pagina_coleta, bloco(`${a.pontos.length} pontos de coleta`, `${a.periodo}, ${a.dias} dias com coleta`, `<div style="--lw:min(24em,45%)">${barras(a.pontos.map(p => ({c: p.p, v: p.n, t: `${p.n} (${p.t})`})), Math.max(...a.pontos.map(p => p.n)) * 1.15)}</div>`, 1));
}
$("areaSel").innerHTML = A.map(a => `<button type="button" data-a="${a.id}">${esc(a.nome)}</button>`).join("");
$("areaSel").addEventListener("click", e => { const b = e.target.closest("button"); if (b) location.hash = "area-" + b.dataset.a; });

/* ---------- Comparar ---------- */
const B = a => a.entrevistas;
const IND = [
  ["Atividades realizadas", a => a.atividades, B], ["Principal motivo da viagem", a => a.viagem.motivo, B],
  ["Gasto com atrativos e passeios", a => atr(a), B], ...["Hospedagem", "Alimentação", "Transporte interno", "Compras"].map(g => ["Gasto com " + g.toLowerCase(), a => a.gastos.distribuicao.find(x => x.g === g).f, B]),
  ["Noites no destino", a => a.estada.noites, B], ["Visitas ao destino", a => a.estada.visitas, B], ["Tipo de hospedagem", a => a.estada.hospedagem, B],
  ["Meio de informação na escolha", a => a.viagem.informacao, B], ["Meio de transporte para chegar", a => a.viagem.transporte, B], ["Com quem viajou", a => a.viagem.companhia, B], ["Pessoas viajando juntas", a => a.viagem.grupo, B],
  ["Renda familiar mensal", a => a.perfil.renda, a => a.perfil.renda_base], ["Escolaridade", a => a.perfil.escolaridade, B], ["Faixa etária", a => a.perfil.idade_genero.map(i => ({c: i.c, v: i.mulheres + i.homens, t: i.mulheres + i.homens + "%"})), B], ["Estado civil", a => a.perfil.estado_civil, B], ["Viagens por ano", a => a.perfil.frequencia, B],
  ["Região de residência", a => a.procedencia.regiao, B], ["Estado de origem", a => a.procedencia.estados, a => a.procedencia.base_brasil], ["País de origem", a => a.procedencia.paises, a => a.procedencia.base_exterior],
  ["Avaliações positivas (7 a 10)", a => a.avaliacao.map(x => ({c: x.item, v: x.f[2].v, t: x.f[2].t, n: x.n})), null], ["Avaliações negativas (0 a 4)", a => a.avaliacao.map(x => ({c: x.item, v: x.f[0].v, t: x.f[0].t, n: x.n})), null],
];
const FIXA = /^(Gasto|Noites|Visitas|Pessoas|Renda|Faixa|Viagens|Escolaridade)/;
function matriz(el, f, base, {min = 0, fixa = false, max} = {}) {
  const L = A.map(f), cats = [...new Set(L.flat().map(x => x.c))].filter(c => !/^Outros países/.test(c));
  let li = cats.map(c => ({c, x: L.map(l => get(l, c))})).filter(r => Math.max(...r.x.map(x => x?.v ?? 0)) >= min);
  if (!fixa) li.sort((p, q) => /^(Outros|Não real|Fora)/.test(p.c) - /^(Outros|Não real|Fora)/.test(q.c) || q.x.reduce((s, x) => s + (x?.v ?? 0), 0) - p.x.reduce((s, x) => s + (x?.v ?? 0), 0));
  const mx = max || Math.max(...li.flatMap(r => r.x.map(x => x?.v ?? 0)));
  el.innerHTML = cab(base ? a => "n = " + base(a) : null) + `<tbody>${li.map(r => {
    const N = r.x.map((x, i) => x?.n ?? (base ? base(A[i]) : 0)), ok = r.x.map((x, i) => x && N[i] >= 30);
    const i0 = r.x.reduce((m, x, i) => ok[i] && (m < 0 || x.v > r.x[m].v) ? i : m, -1), va = (x, n) => { const p = Math.min(.99, Math.max(.01, x.v / 100)); return p * (1 - p) / n; };
    return `<tr><td>${esc(r.c)}</td>${r.x.map((x, i) => {
      if (!x) return `<td class="c" data-tip="${esc(A[i].nome + " · " + r.c + ": sem registro")}">–</td>`;
      const emp = ok[i] && i0 >= 0 && r.x[i0].v >= 3 && r.x[i0].v - x.v <= 196 * Math.sqrt(va(x, N[i]) + va(r.x[i0], N[i0]));
      return cel(x.v, x.t + (N[i] && N[i] < 30 ? "*" : ""), mx, `${A[i].nome} · ${r.c}: ${x.t}${N[i] ? ` (n = ${N[i]}, ±${(196 * Math.sqrt(va(x, N[i]))).toFixed(1).replace(".", ",")} p.p.)` : ""}`, emp && !r.x.every((y, j) => y && y.v === x.v));
    }).join("")}</tr>`;
  }).join("")}</tbody>`;
}
$("ind").innerHTML = IND.map((x, i) => `<option value="${i}">${esc(x[0])}</option>`).join("");
const comparar = () => { const [t, f, b] = IND[$("ind").value]; $("indNota").textContent = (b ? "% dos entrevistados na base indicada em cada coluna." : "% das avaliações de cada item.") + (/^(País|Aval)/.test(t) ? " Asterisco: base com menos de 30 respostas." : ""); matriz($("cmp"), f, b, {fixa: FIXA.test(t)}); };
$("ind").addEventListener("change", comparar); comparar();

/* ---------- Tendências ---------- */
const nEst = a => a.perfil.idade_genero.filter(i => /^(18|25)/.test(i.c)).reduce((s, i) => s + i.mulheres + i.homens, 0);
const digital = ["Redes sociais em geral", "Google ou Tripadvisor", "Influenciadores digitais", "Agência de viagem online (Booking, Hoteis.com, Decolar)", "Amigos e parentes (indicação ou visualização de conteúdos online)"];
const SIN = [
  ["Descoberta digital", "Redes sociais, buscadores, influenciadores, agências online e indicação online.", a => digital.reduce((s, c) => s + val(a.viagem.informacao, c), 0)],
  ["Público novo", "Estão no destino pela primeira vez.", a => val(a.estada.visitas, "1ª vez")],
  ["Público fiel", "Já visitaram mais de 4 vezes, base para passes e recorrência.", a => val(a.estada.visitas, "Mais de 4 vezes")],
  ["Turista internacional", "Moram no exterior.", a => val(a.procedencia.tipo, "Exterior")],
  ["Família com crianças", "Viajam com crianças.", a => val(a.viagem.companhia, "Família com criança(s)")],
  ["Até 34 anos", "Têm de 18 a 34 anos.", nEst],
];
$("sinais").innerHTML = SIN.map(([t, d, f]) => `<div><h3>${t}</h3><p>${d}</p>${barras(A.map(a => ({c: a.nome, v: f(a), t: f(a).toFixed(0) + "%"})).sort((x, y) => y.v - x.v), 100)}</div>`).join("");
matriz($("tAtv"), a => a.atividades, B); matriz($("tInf"), a => a.viagem.informacao, B);
matriz($("tEst"), a => a.procedencia.estados, a => a.procedencia.base_brasil, {min: 5}); matriz($("tPai"), a => a.procedencia.paises, a => a.procedencia.base_exterior, {min: 7});

/* ---------- Base de dados ---------- */
const L = [];
for (const a of A) {
  const P = a.pagina, n = a.entrevistas, add = (b, ind, l, base, pg, g = "") => l.forEach(x => L.push([a.nome, b, ind, g, x.c, x.t, base ?? "", x.o === "medido" ? "medido" : "impresso", pg]));
  add("Mercado", "Demanda turística municipalizada (DT)", [{c: "DT", t: nf.format(a.demanda)}], "", a.pagina_demanda);
  add("Coleta", "Entrevistas válidas", [{c: "Total", t: String(n)}], "", a.pagina_coleta);
  add("Coleta", "Ponto de coleta", a.pontos.map(p => ({c: p.p, t: `${p.n} (${p.t})`})), n, a.pagina_coleta);
  add("Procedência", "Procedência", a.procedencia.tipo, n, P + 1); add("Procedência", "Região de residência", a.procedencia.regiao, n, P + 1);
  add("Procedência", "Estado de origem", a.procedencia.estados, a.procedencia.base_brasil, P + 1); add("Procedência", "País de origem", a.procedencia.paises, a.procedencia.base_exterior, P + 1);
  a.perfil.idade_genero.forEach(i => add("Perfil", "Faixa etária e gênero", [{c: i.c + ", mulheres", t: i.tm}, {c: i.c + ", homens", t: i.th}], n, P + 3));
  add("Perfil", "Escolaridade", a.perfil.escolaridade, n, P + 3); add("Perfil", "Renda familiar mensal", a.perfil.renda, a.perfil.renda_base, P + 3);
  add("Perfil", "Renda não informada", [{c: "Preferiram não informar", t: a.perfil.renda_nao_informou + "%"}], n, P + 3);
  add("Perfil", "Estado civil", a.perfil.estado_civil, n, P + 3); add("Perfil", "Viagens por ano", a.perfil.frequencia, n, P + 3);
  [["Principal motivo da viagem", "motivo"], ["Meio de informação na escolha", "informacao"], ["Meio de transporte para chegar", "transporte"], ["Com quem viajou", "companhia"], ["Pessoas viajando juntas", "grupo"]].forEach(([t, k]) => add("Viagem", t, a.viagem[k], n, P + 4));
  [["Tipo de hospedagem", "hospedagem"], ["Noites no destino", "noites"], ["Visitas ao destino", "visitas"]].forEach(([t, k]) => add("Hospedagem", t, a.estada[k], n, P + 5));
  a.estada.noites_por_hospedagem.forEach(g => add("Permanência", "Noites por tipo de hospedagem", g.f, g.n, P + 5, g.g));
  a.permanencia.noites_por_motivo.forEach(g => add("Permanência", "Noites por motivo da viagem", g.f, g.n, P + 6, g.g));
  a.permanencia.noites_por_gasto.forEach(g => add("Permanência", "Noites por gasto com hospedagem", g.f, g.n, P + 6, g.g));
  add("Gastos", "Faixa mediana de gasto", Object.entries(a.gastos.mediana).map(([c, t]) => ({c, t})), n, P + 7);
  a.gastos.distribuicao.forEach(g => add("Gastos", "Distribuição por faixa de gasto", g.f, n, P + 7, g.g));
  a.gastos.hospedagem_por_tipo.forEach(g => add("Gastos", "Gasto com hospedagem por tipo", g.f, g.n, P + 7, g.g));
  add("Atividades", "Atividades realizadas", a.atividades, n, P + 8);
  a.avaliacao.forEach(x => { add("Avaliação", "Síntese das notas", x.f, x.n, P + 9, x.item); add("Avaliação", "Distribuição das notas", (x.notas || []).map((v, i) => ({c: "Nota " + i, t: v + "%", v})).filter(y => y.v != null), x.n, P + 9, x.item); });
}
const COL = ["Área", "Bloco", "Indicador", "Grupo", "Categoria", "Valor", "Base", "Origem", "Pág."], norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const T = L.map(r => norm(r.join(" "))), op = l => `<option value="">Todos</option>` + l.map(x => `<option>${esc(x)}</option>`).join("");
$("fA").innerHTML = op(A.map(a => a.nome)).replace("Todos", "Todas"); $("fB").innerHTML = op([...new Set(L.map(r => r[1]))]);
let lim = 60, sel = [];
function base() {
  const a = $("fA").value, b = $("fB").value, q = norm($("fT").value).split(/\s+/).filter(Boolean);
  sel = L.filter((r, i) => (!a || r[0] === a) && (!b || r[1] === b) && q.every(w => T[i].includes(w)));
  $("cont").textContent = `${nf.format(sel.length)} de ${nf.format(L.length)} registros`;
  $("base").innerHTML = `<thead><tr>${COL.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${sel.slice(0, lim).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody>`;
  $("mais").hidden = sel.length <= lim;
}
["fA", "fB", "fT"].forEach(i => $(i).addEventListener("input", () => { lim = 60; base(); }));
$("mais").addEventListener("click", () => { lim += 200; base(); });
$("copiar").addEventListener("click", async e => { const csv = [COL, ...sel].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n"); const b = e.currentTarget; try { await navigator.clipboard.writeText(csv); b.textContent = "Copiado"; } catch { b.textContent = "O navegador bloqueou a cópia"; } setTimeout(() => b.textContent = "Copiar seleção (CSV)", 2000); });
if (self === top) $("baixar").innerHTML = (window.PNDT || []).map(d => `<a href="data/${slug(d.regiao)}.csv" download>Baixar base completa (CSV)</a>`).join(" ");
base();
$("metodo").innerHTML = [
  ["Leitura do PDF.", "Os valores impressos foram extraídos do texto do caderno. Fatias pequenas das barras empilhadas não têm rótulo no PDF: nelas, o valor foi medido pela largura da fatia e aparece com origem \"medido\"."],
  ["Valores abaixo de 0,5%.", "Aparecem como <1%, igual ao caderno, e entram nas somas como 0,5."],
  ["Índice.", "Média ponderada de seis critérios na escala original de 0 a 100, sem normalização entre áreas, para não ampliar diferenças pequenas. " + DIM.map(d => `${d.t} (${d.p}%): ${d.d.toLowerCase().replace("r$", "R$")}`).join("; ") + "."],
  ["Limite do índice.", "A PNDT afirma que os resultados não formam ranking, porque cada destino tem público, base e contexto próprios. Use o índice para decidir onde aprofundar o estudo, não onde investir."],
  ["Margem de erro.", "Calculada para amostra aleatória simples com 95% de confiança. Como a abordagem foi feita em pontos de circulação, a incerteza real é maior."],
  ["Público pesquisado.", "Turistas de 18 anos ou mais, não residentes, com pelo menos um pernoite no destino. Quem só passa o dia não está nos dados."],
].map(([t, x]) => `<p><b>${t}</b> ${esc(x)}</p>`).join("");

/* ---------- Navegação e dica ---------- */
let atual = null;
function rota() {
  let h = location.hash.slice(1) || "visao", v = h;
  if (h.startsWith("area-") || h === "areas") { const a = A.find(a => "area-" + a.id === h) || atual || R0[0].a; atual = a; ficha(a); v = "areas"; }
  if (!$("v-" + v)) v = "visao";
  document.querySelectorAll(".view").forEach(s => s.classList.toggle("on", s.id === "v-" + v));
  document.querySelectorAll("#nav a").forEach(x => x.hash === "#" + v ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current"));
  scrollTo(0, 0);
}
addEventListener("hashchange", rota); rota();
const tip = $("tip");
addEventListener("pointermove", e => { const t = e.target.closest?.("[data-tip]"); if (!t) { tip.style.opacity = 0; return; } tip.textContent = t.dataset.tip; tip.style.opacity = 1; const r = tip.getBoundingClientRect(); tip.style.transform = `translate(${Math.max(6, Math.min(innerWidth - r.width - 6, e.clientX + 14))}px,${e.clientY + r.height + 24 > innerHeight ? e.clientY - r.height - 12 : e.clientY + 16}px)`; });
}
