"use strict";
{
const D = window.CONCESSOES, q = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const CID = (window.PNDT || []).flatMap(d => d.areas.map(a => a.nome));
const GR = [
  ["aberto", "Edital aberto", "Recebendo propostas."],
  ["caminho", "A caminho", "Ainda sem edital: é a melhor hora para se aproximar."],
  ["definir", "Situação indefinida", "Já licitadas, com desfecho a confirmar ou em disputa."],
  ["concedida", "Já concedidas", "Mostram quem opera, por quanto e até quando."],
];
let cid = "";
/* ---------- Dados automáticos do PNCP (data/pncp.js) ---------- */
const P = window.PNCP || null, br = d => d ? d.slice(0, 10).split("-").reverse().join("/") : "–";
const real = v => v >= 1000 ? "R$ " + Math.round(v).toLocaleString("pt-BR") : "Ver edital"; // alguns órgãos registram valores simbólicos
const finda = i => i.encerra && new Date(i.encerra + "-03:00") < new Date();
function situ(i) { // [texto, detalhe, classe]
  if (/revog|anul|suspens/i.test(i.situacao)) return [i.situacao, "", "definir"];
  if (i.proprio_orgao) return ["Resultado a confirmar", `Homologado em ${br(i.data_resultado)}, com o próprio órgão no lugar do vencedor`, "definir"];
  if (i.resultado && i.resultado !== "Em andamento") return [i.resultado, i.vencedor ? `${i.vencedor}, ${br(i.data_resultado)}` : "", "concedida"];
  if (!finda(i)) return ["Recebendo propostas", i.encerra ? prazo(i.encerra.slice(0, 10)) : "", "aberto"];
  return ["Prazo encerrado", "Sem resultado informado no PNCP", "concedida"];
}
function pintaPncp() {
  if (!P) { q("pnBox").hidden = true; return; }
  const l = P.itens.filter(i => !cid || i.cidade === cid), ab = l.filter(i => situ(i)[2] === "aberto");
  l.sort((a, b) => (situ(b)[2] === "aberto") - (situ(a)[2] === "aberto") || b.publicado.localeCompare(a.publicado));
  q("pnRes").textContent = `No PNCP: ${l.length} ${l.length === 1 ? "licitação" : "licitações"}, ${ab.length || "nenhuma"} recebendo propostas agora.`;
  q("pnTab").innerHTML = l.length ? `<thead><tr><th>Objeto</th><th>Cidade</th><th>Publicado</th><th>Prazo</th><th class="n">Valor estimado</th><th>Situação</th></tr></thead><tbody>${l.map(i => { const [t, d, c] = situ(i); return `<tr><td><a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.objeto.length > 170 ? i.objeto.slice(0, 167) + "…" : i.objeto)}</a><small>${esc(i.orgao)} · ${esc(i.modalidade)}</small></td><td>${esc(i.cidade)}</td><td>${br(i.publicado)}</td><td>${br(i.encerra)}</td><td class="n">${real(i.valor)}</td><td><span class="cc-t cc-${c}">${esc(t)}</span>${d ? `<small>${esc(d)}</small>` : ""}</td></tr>`; }).join("")}</tbody>` : "<tbody><tr><td>Nenhuma licitação encontrada para esta cidade.</td></tr></tbody>";
}
const conta = c => D.itens.filter(i => !c || i.cidade === c).length;
const prazo = p => { // dias até a data limite, pela data local
  const [a, m, d] = p.split("-").map(Number), h = new Date(), n = Math.round((new Date(a, m - 1, d) - new Date(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5);
  return n > 1 ? `Faltam ${n} dias` : n === 1 ? "Falta 1 dia" : n === 0 ? "Termina hoje" : "Prazo encerrado: confira o resultado";
};
const cartao = i => `<article class="cc-i"><p class="cc-m"><b>${esc(i.cidade)}</b> · ${esc(i.tipo)}</p><h3>${esc(i.nome)}</h3>
  <p class="cc-e cc-${i.grupo}">${esc(i.etapa)}${i.prazo ? ` · ${prazo(i.prazo)}` : ""}</p>
  ${i.resumo ? `<p>${esc(i.resumo)}</p>` : ""}<dl class="cc-f">${i.fatos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
  <p><b>Leitura:</b> ${esc(i.leitura)}</p><p class="cc-s">Fontes: ${i.fontes.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(" · ")}</p></article>`;
function pinta() {
  q("ccCid").innerHTML = ["", ...CID].map(c => `<button type="button" data-c="${esc(c)}" aria-pressed="${c === cid}">${esc(c || "Todas")} (${conta(c)})</button>`).join("");
  q("ccLista").innerHTML = GR.map(([g, t, s]) => { const l = D.itens.filter(i => i.grupo === g && (!cid || i.cidade === cid)); return l.length ? `<h2>${t} (${l.length})</h2><p class="sub">${s}</p><div class="cc-g">${l.map(cartao).join("")}</div>` : ""; }).join("");
  const n = D.itens.filter(i => i.grupo !== "concedida" && (!cid || i.cidade === cid)).length;
  q("ccRes").textContent = `${conta(cid)} ${conta(cid) === 1 ? "projeto" : "projetos"}${cid ? " em " + cid : " nas seis cidades"}, ${n} sem concessionário confirmado.`;
  pintaPncp();
}
q("ccCid").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; cid = b.dataset.c; pinta(); [...q("ccCid").children].find(x => x.dataset.c === cid)?.focus(); });
q("ccData").textContent = D.levantado;
if (P) {
  const h = Math.floor((Date.now() - new Date(P.atualizado)) / 864e5);
  q("pnData").textContent = `Consultado em ${br(P.atualizado)}, às ${P.atualizado.slice(11, 16)}: ${P.examinados.toLocaleString("pt-BR")} contratações lidas${P.falhas.length ? `, com ${P.falhas.length} ${P.falhas.length === 1 ? "consulta que falhou" : "consultas que falharam"}` : ""}.${h > 4 ? ` Atenção: os dados têm ${h} dias. Verifique a rotina de atualização.` : ""}`;
  q("pnIr").addEventListener("click", () => q("pnBox").scrollIntoView({behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth"}));
}
pinta();
}
