/* Página da supervisão: escala, presenças, histórico do mês, mensagens e avisos aos garçons.
   As regras estão em supervisao-regras.js. Os dados estão no Supabase (sup_ler, sup_gravar). */
(function () {
'use strict';
const { sb, sess, toast: tst, copiar } = U, E = Eng, $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), toast = (t, ms) => tst(esc(t), ms || 4000);
// "Hoje" é o dia de trabalho: até às 5h ainda conta o dia anterior (fecho às 2h)
const hoje = () => E.fd(new Date(Date.now() - 5 * 3600e3));
const S = { staff: {}, days: {}, pres: {}, vendas: {}, avisos: {}, regras: {}, notas: [], eu: null, equipa: null, acessos: [], artigos: null, de: '', ate: '' };
const V = { eq: 'sala', tab: 'hoje', seg: E.monday(hoje()), dia: '', pd: hoje(), mes: hoje().slice(0, 7), pin: 'M', dr: {}, ar: {} };
let undo = null, pend = false, lido = false, ocupado = 0;
const cfg = () => ({ ...E.CFG, ...S.regras }), get = d => S.days[d], dia = d => S.days[d] || E.novoDia(d), ds = () => E.week(V.seg);
const TP = { e: 'Efectivo', a: 'Eventual com acordo', d: 'Contratado ao dia' }, n1 = x => String(Math.round(x * 10) / 10).replace('.', ',');
const ordem = (a, b) => a[1].ordem - b[1].ordem || a[1].nome.localeCompare(b[1].nome);
const eqDe = p => E.eqDe(p), naEq = (p, q) => q === 'todos' || eqDe(p) === (q || 'sala') || (p.outras || []).includes(q || 'sala');
const eqD = (y, id) => E.eqDia(y, id, S.staff), varias = id => !!(S.staff[id] && (S.staff[id].outras || []).length);
const ppl = (t, q) => Object.entries(S.staff).filter(([, p]) => p.tipo === t && naEq(p, q)).sort(ordem);
const todos = (q, D) => Object.entries(S.staff).filter(([id, p]) => naEq(p, q) && (p.activo || D.some(d => (get(d)?.as || {})[id] || (S.pres[d] || {})[id]?.e))).sort(ordem);
const chips = (todosT) => `<div class="row s-seg" style="margin-top:10px">${Object.entries({ ...E.EQ, ...(todosT ? { todos: 'Todos' } : {}) }).map(([k, t]) => `<button type="button" class="btn" data-eq="${k}" aria-pressed="${V.eq === k}">${t}</button>`).join('')}</div>`;
const lin = (y, k, id) => E.linha(y, k, E.pDia(y, id, S.staff[id]), cfg());
const visiveis = (t, D, q) => ppl(t, q).filter(([id, p]) => p.activo || D.some(d => (get(d)?.as || {})[id] || (S.pres[d] || {})[id]?.e));
const alertas = D => E.alertas(D, get, S.staff, cfg()).filter(a => !a.d || a.d >= hoje()); // os dias passados já não têm remédio
const cheio = d => Object.values(get(d)?.as || {}).some(c => E.SH[c]);
const diasMes = m => { const [y, k] = m.split('-').map(Number), n = new Date(y, k, 0).getDate(); return Array.from({ length: n }, (_, i) => m + '-' + String(i + 1).padStart(2, '0')); };

// ---------- ler ----------
const precisa = () => { const M = diasMes(V.mes), a = [E.add(V.seg, -14), M[0], V.pd, hoje()].sort()[0], b = [E.add(V.seg, 13), M[M.length - 1], hoje()].sort().pop(); return [a, b]; };
async function ler() {
  let [a, b] = precisa(); if ((E.pd(b) - E.pd(a)) / 864e5 > 125) { a = E.add(V.seg, -14); b = E.add(V.seg, 40); if (V.tab === 'mes') { const M = diasMes(V.mes); a = E.add(M[0], -7); b = E.add(M[0], 40); } }
  const marca = ocupado, { data, error } = await sb.rpc('sup_ler', { p_de: a, p_ate: b });
  if (error) throw error;
  if (marca !== ocupado || fila) return; // houve gravações entretanto: a próxima leitura traz o estado certo
  const days = {}, pres = {}, vendas = {}, avisos = {};
  for (const d in data.dias) days[d] = { ...data.dias[d], as: {}, eq: {} };
  data.turnos.forEach(([d, p, c, e, i, o, n, q]) => { const y = days[d] ||= { ...E.novoDia(d), eq: {} }; y.as[p] = c; if (q) (y.eq ||= {})[p] = q; if (e || i || o || n) (pres[d] ||= {})[p] = { e, i, o, n }; });
  data.vendas.forEach(([d, p, x, y]) => (vendas[d] ||= {})[p] = [x, y]);
  data.enviados.forEach(([s, p, l]) => (avisos[s] ||= {})[p] = { d: l });
  Object.assign(S, { staff: data.pessoas, days, pres, vendas, avisos, regras: data.regras || {}, notas: data.avisos, eu: data.eu, equipa: data.equipa, de: a, ate: b }); lido = true;
  $('s-quem').textContent = data.eu.nome; $('st').textContent = '';
}
async function actualizar(mostra) {
  try { await ler(); render(mostra); }
  catch (e) {
    if (/JWT|sess|expir/i.test(e.message || '')) return U.loginUI();
    if (e.code === '42501' || /permiss/i.test(e.message || '')) { $('app').innerHTML = ''; $('st').textContent = 'Esta conta não gere a página da supervisão. Fale com a gerência.'; return; }
    $('st').textContent = lido ? 'Sem ligação. O que vê pode estar desactualizado.' : 'Não foi possível abrir. Verifique a internet; a página tenta de novo sozinha.';
  }
}
const garante = async () => { const [a, b] = precisa(); if (a < S.de || b > S.ate) { $('st').textContent = 'A carregar...'; await actualizar(true); } };

// ---------- gravar: uma chamada de cada vez, pela ordem em que foram feitas ----------
let fila = null;
function grava(p) {
  ocupado++;
  const eu = (fila || Promise.resolve()).then(async () => { const { data, error } = await sb.rpc('sup_gravar', { p }); if (error) throw error; return data; })
    .catch(e => { toast(/permiss/i.test(e.message || '') ? 'Não foi guardado: sem permissão.' : 'Não foi guardado. Verifique a internet e tente de novo.', 6000); setTimeout(() => actualizar(true), 300); return null; })
    .finally(() => { if (fila === eu) fila = null; });
  return fila = eu;
}
const meta = (d, y) => ({ data: d, tipo: y.tipo, nome: y.nome, abre: y.abre, fecha: y.fecha, h: y.h, nec: y.nec });
function mudaDia(d, fn) { const y = structuredClone(dia(d)); fn(y); S.days[d] = y; render(true); return grava({ dias: [meta(d, y)] }); }
// aplica várias alterações de turnos: [{data, pessoa, codigo?, estado?, entrada?, saida?, nota?}]
const CP = { estado: 'e', entrada: 'i', saida: 'o', nota: 'n' };
function mudaTurnos(l, dias) {
  const antes = l.map(x => { const p = (S.pres[x.data] || {})[x.pessoa] || {}; return { data: x.data, pessoa: x.pessoa, codigo: (get(x.data)?.as || {})[x.pessoa] || '', ...('equipa' in x ? { equipa: (get(x.data)?.eq || {})[x.pessoa] || '' } : {}), estado: p.e || '', entrada: p.i || '', saida: p.o || '', nota: p.n || '' }; });
  (dias || []).forEach(y => S.days[y.data] = { ...(({ data, ...r }) => r)(structuredClone(y)), as: { ...(get(y.data)?.as || {}) }, eq: { ...(get(y.data)?.eq || {}) } });
  l.forEach(x => { const y = S.days[x.data] ||= E.novoDia(x.data); if ('codigo' in x) y.as[x.pessoa] = x.codigo; if ('equipa' in x) (y.eq ||= {})[x.pessoa] = x.equipa; for (const k in CP) if (k in x) ((S.pres[x.data] ||= {})[x.pessoa] ||= {})[CP[k]] = x[k]; });
  render(true); grava({ turnos: l, dias: dias || [] }); return antes;
}
function mudaPessoa(id, parte) { S.staff[id] = { nome: '', tipo: 'd', tel: '', activo: true, ordem: 60 + Object.keys(S.staff).length, equipa: 'sala', funcao: '', turno: '', hi: '', hf: '', outras: [], ...S.staff[id], ...parte }; render(true); return grava({ pessoas: [{ id, ...S.staff[id] }] }); }
function pergunta(t, x, sim, fn) { $('dt').textContent = t; $('dx').textContent = x; $('ds').textContent = sim; $('ds').onclick = () => { $('dlg').close(); fn(); }; $('dlg').showModal(); }
$('dn').onclick = () => $('dlg').close();

// ---------- peças ----------
const sel = (id, o, v, at = '') => `<select id="${id}" ${at}>` + Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${k === (v ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('') + '</select>';
const inp = (id, tipo, v, at = '') => `<input id="${id}" type="${tipo}" value="${esc(v)}" ${at}>`;
const semana = () => { const D = ds(), p = E.pd(D[0]), u = E.pd(D[6]); return `<div class="sem"><button type="button" class="btn" data-seg="-7">Anterior</button><b>${p.getDate()} ${E.MN[p.getMonth()].slice(0, 3)} a ${u.getDate()} ${E.MN[u.getMonth()].slice(0, 3)} ${u.getFullYear()}</b><button type="button" class="btn" data-seg="7">Seguinte</button></div>`; };
const EST = { P: 'Presente', AT: 'Atraso', F: 'Falta', J: 'Falta justificada' };
function presencas(d) {
  const y = get(d), P = S.pres[d] || {}, l = y ? Object.entries(y.as).filter(([id, c]) => E.SH[c] && S.staff[id]) : [];
  if (!l.length) return '<p class="muted">Ainda não há turnos marcados neste dia. Preencha a escala, ou use a página do mês para dias passados.</p><div class="row" style="margin-top:8px"><button type="button" class="btn" data-tab="escala">Abrir a escala</button><button type="button" class="btn" data-tab="mes">Abrir o mês</button></div>';
  const q = { P: 0, AT: 0, F: 0, J: 0 }; l.forEach(([id]) => { if (P[id]?.e) q[P[id].e]++; }); const falta = l.length - q.P - q.AT - q.F - q.J;
  return `<p>Presentes: ${q.P + q.AT}. Com atraso: ${q.AT}. Faltas: ${q.F + q.J}. Por registar: ${falta}.</p>${falta && d <= hoje() ? `<div class="row" style="margin-top:8px"><button type="button" class="btn" data-todos="${d}">Marcar os ${falta} em falta como presentes</button></div>` : ''}
  <div class="ls">${['M', 'D', 'T', 'N'].map(k => l.filter(x => x[1] === k).sort((a, b) => ordem([0, S.staff[a[0]]], [0, S.staff[b[0]]])).map(([id]) => { const r = P[id] || {}; return `<div><div><b>${esc(S.staff[id].nome)}</b><br><span class="sm muted"><i class="cor c${k}"></i>${E.SH[k]}, ${lin(y, k, id)}${varias(id) ? '<br>' + esc(E.EQ[eqD(y, id)]) : eqDe(S.staff[id]) !== 'sala' || S.staff[id].funcao ? '<br>' + esc(S.staff[id].funcao || E.EQ[eqDe(S.staff[id])]) : ''}</span></div><div class="row s-seg">${Object.entries(EST).map(([e, t]) => `<button type="button" class="btn" id="p_${id}_${e}" data-p="${d}|${id}|${e}" aria-pressed="${r.e === e}">${t}</button>`).join('')}${r.e === 'P' || r.e === 'AT' ? `<label>Entrou ${inp('pi_' + id, 'time', r.i, `data-pt="${d}|${id}|entrada"`)}</label><label>Saiu ${inp('po_' + id, 'time', r.o, `data-pt="${d}|${id}|saida"`)}</label>` : ''}${r.e === 'F' || r.e === 'J' ? `<label>Motivo ou substituto ${inp('pn_' + id, 'text', r.n, `maxlength="300" data-pt="${d}|${id}|nota"`)}</label>` : ''}</div></div>`; }).join('')).join('')}</div>`;
}
const TA = { esgotado: 'Não temos', promocao: 'Promoção', evento: 'Evento', informacao: 'Informação', urgente: 'Urgente' }, CA = { esgotado: 'crit', promocao: 'ok', evento: 'sea', informacao: 'grey', urgente: 'crit' };
const vivo = a => a.activo && (!a.fim || new Date(a.fim) > new Date());
const ate = a => !a.fim ? 'até ser retirado' : 'até ' + new Date(a.fim).toLocaleString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function formAviso() {
  const a = V.ar, t = a.tipo || 'esgotado';
  return `<div class="f" style="display:grid;gap:10px;margin-top:10px"><label>Tipo${sel('a_tipo', TA, t, 'data-ar="tipo"')}</label><label>${t === 'esgotado' ? 'Prato ou bebida' : 'Título'}<input id="a_titulo" data-ar="titulo" maxlength="80" autocomplete="off" value="${esc(a.titulo)}" ${t === 'esgotado' ? 'list="artigos"' : ''}></label><label>Pormenor (opcional)<input id="a_texto" data-ar="texto" maxlength="240" autocomplete="off" value="${esc(a.texto)}"></label>
  <label>Mostrar${sel('a_fim', { hoje: 'Hoje, até ao fecho', amanha: 'Até ao fim de amanhã', semana: 'Durante 7 dias', sempre: 'Até ser retirado', data: 'Até uma data' }, a.fim || 'hoje', 'data-ar="fim"')}</label>${a.fim === 'data' ? `<label>Último dia${inp('a_data', 'date', a.data || hoje(), 'data-ar="data"')}</label>` : ''}<div><button type="button" class="btn primary" id="a_go">Mostrar no televisor</button></div></div>
  <datalist id="artigos">${(S.artigos || []).map(n => `<option value="${esc(n)}">`).join('')}</datalist>`;
}
const listaAvisos = l => l.length ? l.map(a => `<div class="av"><div><span class="pill ${CA[a.tipo]}">${TA[a.tipo]}</span><b>${esc(a.titulo)}</b>${a.texto ? `<br>${esc(a.texto)}` : ''}<br><span class="sm muted">${vivo(a) ? 'No televisor ' + ate(a) : 'Fora do televisor'}${a.por ? '. ' + esc(a.por) : ''}</span></div><button type="button" class="btn" data-av="${a.id}">${vivo(a) ? 'Retirar' : 'Repor hoje'}</button></div>`).join('') : '<p class="muted">Nenhum aviso.</p>';

// ---------- páginas ----------
function vHoje() {
  const h = hoje(), al = alertas(E.week(E.monday(h))).filter(a => a.nv === 2 || a.d === h), at = S.notas.filter(vivo), dt = E.pd(h);
  return `<section><h2>${['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][dt.getDay()]}, ${dt.getDate()} de ${E.MN[dt.getMonth()]}</h2></section>
  <div class="duo"><section style="margin-top:0"><h2>Equipa de hoje</h2>${presencas(h)}</section>
  <div><section style="margin-top:0"><h2>Avisos no televisor</h2>${listaAvisos(at)}<h3 style="margin-top:16px">Novo aviso</h3>${formAviso()}</section>
  <section><h2>A resolver nesta semana</h2><ul class="al">${al.length ? al.map(a => `<li class="${a.nv === 2 ? 'v' : ''}">${esc(a.tx)}</li>`).join('') : '<li>Nada a resolver.</li>'}</ul></section>
  <section><h2>Outras páginas</h2><div class="pags">${S.acessos.filter(a => a.id !== 'supervisao').map((a, i) => `<a class="btn" href="${esc(destino(a.url))}">${esc(a.titulo)}</a>`).join('')}</div></section></div></div>`;
}
function vEscala() { return (V.eq === 'sala' || V.eq === 'todos' ? vEscalaSala() : vEscalaEq()).replace('<section>', '<section>' + chips()); }
const CODE = { M: 'Manhã', T: 'Tarde', N: 'Até ao fecho', D: 'Dia inteiro', F: 'Folga', FE: 'Férias', A: 'Ausente' }, DIA = q => ['cozinha', 'bar', 'armazem'].includes(q);
const codigos = q => DIA(q) ? CODE : Object.fromEntries(Object.entries(CODE).filter(([k]) => k !== 'D'));
// quem tem mais de um papel e nesse dia trabalha noutra equipa: a célula mostra onde está; escolher um turno aqui passa-a para esta equipa
const outra = (id, d) => { const y = get(d), x = (y?.as || {})[id] || ''; if (V.eq === 'todos' || !varias(id) || !E.SH[x] || eqD(y, id) === V.eq) return '';
  return `<td>${sel(`c_${id}_${d}`, { '': `${E.EQ[eqD(y, id)]}: ${CODE[x] || x}`, ...codigos(V.eq) }, '', `class="c${x} outra" data-c="${id}|${d}" title="Neste dia está em ${esc(E.EQ[eqD(y, id)])}" aria-label="${esc(S.staff[id].nome)}, ${E.dl(d)}, em ${esc(E.EQ[eqD(y, id)])}"`)}</td>`; };
function vEscalaEq() {
  const D = ds(), c = cfg(), q = E.teq(c, V.eq), temAnt = E.week(E.add(V.seg, -7)).some(d => Object.entries(get(d)?.as || {}).some(([i, x]) => S.staff[i] && eqD(get(d), i) === V.eq && x));
  const L = todos(V.eq, D), fs = [...new Set(L.map(([, p]) => p.funcao || ''))];
  const cel = (id, d) => { const x = (get(d)?.as || {})[id] || '', o = outra(id, d); if (o) return o; return `<td>${sel(`c_${id}_${d}`, { '': ' ', ...codigos(V.eq) }, x, `class="c${x}" data-c="${id}|${d}" aria-label="${esc(S.staff[id].nome)}, ${E.dl(d)}"`)}</td>`; };
  const cob = D.map(d => { const l = Object.entries(get(d)?.as || {}).filter(([i, x]) => S.staff[i] && eqD(get(d), i) === V.eq && E.SH[x]), m = l.filter(x => x[1] === 'M' || x[1] === 'D').length, t = l.filter(x => x[1] !== 'M').length; return !l.length ? '<td class="muted">sem turnos</td>' : `<td><span class="${m < q.mM ? 'f' : ''}">${m} de ${q.mM} manhã</span><br><span class="${t < q.mT ? 'f' : ''}">${t} de ${q.mT} tarde</span></td>`; }).join('');
  const al = alertas(D).filter(a => a.tx.includes(E.EQ[V.eq].toLowerCase()) || L.some(([, p]) => a.tx.startsWith(p.nome + ':')));
  return `<section>${semana()}<p class="sm muted" style="margin-top:8px">Manhã: ${E.ht(q.Mi)} às ${E.ht(q.Mf)}. Tarde: ${E.ht(q.Ti)} às ${E.ht(q.Tf)}.${DIA(V.eq) ? ` Dia inteiro: ${E.ht(q.Mi)} às ${E.ht(q.Tf)}, conta na manhã e na tarde.` : ''}${V.eq === 'armazem' ? ' No armazém o turno normal é o Dia inteiro, com uma folga por semana a rodar; a supervisora pode pôr alguém só de manhã ou só à tarde. As horas são provisórias e o mínimo só avisa, não impede.' : ''}${V.eq === 'cozinha' ? ' Na cozinha, "Preencher com o turno habitual" alterna os dois grupos: num dia normal um grupo trabalha o dia inteiro e o outro descansa; nos dias de pico trabalham os dois, o grupo 1 (turno habitual Manhã) de manhã e o grupo 2 (Tarde) à tarde.' : ''} "Até ao fecho" vai da entrada da tarde ao fecho do dia. Quem tem horário próprio (por exemplo, das 18h ao fecho) aparece com ele nas mensagens. As horas mudam-se em Equipa e regras.</p>
  <div class="row" style="margin-top:10px"><button type="button" id="copiar" class="btn primary"${temAnt ? '' : ' disabled'}>Copiar semana anterior</button><button type="button" class="btn" id="proporEq">Preencher com o turno habitual</button><button type="button" class="btn" id="undo"${undo ? '' : ' disabled'}>Anular</button></div>
  <div class="scroll" style="margin-top:12px" id="gs"><table id="g"><thead><tr><th class="n"></th>${D.map(d => { const y = dia(d); return `<th><span class="hd ${y.tipo}" style="display:block"><b style="display:block">${E.dl(d)}</b><span style="display:block">${esc(y.nome || (y.tipo === 'pico' ? 'Dia de pico' : 'Dia normal'))}</span></span></th>`; }).join('')}</tr></thead>
  <tbody><tr class="cb"><th class="n">Pessoas</th>${cob}</tr>${fs.map(f => `<tr class="gr"><th colspan="8">${esc(f || 'Sem função indicada')}</th></tr>` + L.filter(([, p]) => (p.funcao || '') === f).map(([id, p]) => `<tr><th class="n">${esc(p.nome)}${p.tipo !== 'e' ? `<br><span class="sm muted">${TP[p.tipo]}</span>` : ''}</th>${D.map(d => cel(id, d)).join('')}</tr>`).join('')).join('') || '<tr><td colspan="8" class="muted">Ninguém registado. Acrescente em Equipa e regras.</td></tr>'}</tbody></table></div></section>
  <section><h2>Alertas</h2><ul class="al">${al.length ? al.map(a => `<li class="${a.nv === 2 ? 'v' : ''}">${esc(a.tx)}</li>`).join('') : '<li>Sem alertas nesta semana.</li>'}</ul></section>`;
}
function vEscalaSala() {
  const D = ds(), c = cfg(), temAnt = E.week(E.add(V.seg, -7)).some(cheio), v = V.dia, js = [...E.week(E.add(V.seg, -7)), ...D];
  const cel = (id, d) => { const x = (get(d)?.as || {})[id] || '', o = outra(id, d); if (o) return o; return `<td>${sel(`c_${id}_${d}`, { '': ' ', ...E.COD }, x, `class="c${x}" data-c="${id}|${d}" aria-label="${esc(S.staff[id].nome)}, ${E.dl(d)}"`)}</td>`; };
  const grupo = (t, tit) => { const l = visiveis(t, D, 'sala'); return `<tr class="gr"><th colspan="8">${tit}</th></tr>` + (l.length ? l.map(([id, p]) => `<tr><th class="n">${esc(p.nome)}</th>${D.map(d => cel(id, d)).join('')}</tr>`).join('') : '<tr><td colspan="8" class="muted">Ninguém registado. Acrescente em Equipa e regras.</td></tr>'); };
  const cob = k => `<tr class="cb"><th class="n">${E.SH[k]}</th>` + D.map(d => { const y = dia(d), ok = cheio(d), n = y.nec[k], q = E.conta(y, S.staff)[k], r = q.a + q.d, m = n.a + n.d; return !n.e && !m && !q.e && !r ? '<td class="muted">sem turno</td>' : `<td><span class="${ok && q.e < n.e ? 'f' : ''}">${q.e} de ${n.e} garçons</span><br><span class="${ok && r < m ? 'f' : ''}">${r} de ${m} runners</span></td>`; }).join('') + '</tr>';
  const al = alertas(D).filter(a => !Object.values(E.EQ).slice(1).some(n => a.tx.includes(n.toLowerCase())) && !Object.values(S.staff).some(p => eqDe(p) !== 'sala' && a.tx.startsWith(p.nome + ':'))), J = E.justica(js, get, S.staff, c), vag = D.reduce((s, d) => { if (!cheio(d) || d < hoje()) return s; const y = get(d), q = E.conta(y, S.staff); return s + ['M', 'T', 'N'].reduce((a, k) => a + Math.max(0, y.nec[k].a + y.nec[k].d - q[k].a - q[k].d), 0); }, 0);
  return `<section>${semana()}<div class="row" style="margin-top:10px"><button type="button" id="copiar" class="btn primary"${temAnt ? '' : ' disabled'}>Copiar semana anterior</button><button type="button" class="btn" id="propor">Propor escala justa</button><button type="button" class="btn" id="undo"${undo ? '' : ' disabled'}>Anular</button><span class="sm muted">Toque num dia para definir horas e número de pessoas.</span></div>
  ${v && D.includes(v) ? vDia(v, c) : ''}<div class="scroll" style="margin-top:12px" id="gs"><table id="g"><thead><tr><th class="n"></th>${D.map(d => { const y = dia(d); return `<th><button type="button" class="hd ${y.tipo}" data-dia="${d}" aria-pressed="${d === v}"><b>${E.dl(d)}</b><span>${E.ht(y.abre)} às ${E.ht(y.fecha)}</span><span>${esc(y.nome || (y.tipo === 'pico' ? 'Dia de pico' : 'Dia normal'))}</span></button></th>`; }).join('')}</tr></thead>
  <tbody>${['M', 'T', 'N'].map(cob).join('')}${grupo('e', 'Garçons efectivos')}${grupo('a', 'Runners eventuais com acordo')}${grupo('d', 'Runners contratados ao dia')}</tbody></table></div></section>
  <div class="duo"><section><h2>${al.some(a => a.nv === 2) ? 'Alertas a resolver' : 'Alertas'}</h2>${vag ? `<p class="muted">${vag} ${vag === 1 ? 'turno de runner por preencher' : 'turnos de runner por preencher'} a partir de hoje.</p>` : ''}<ul class="al">${al.length ? al.map(a => `<li class="${a.nv === 2 ? 'v' : ''}">${esc(a.tx)}</li>`).join('') : '<li>Sem alertas nesta semana.</li>'}</ul></section>
  <section><h2>Justiça entre efectivos</h2><p class="muted">Turnos nesta semana e na anterior. À direita, os dias de pico.</p><div class="j">${J.map(r => `<span>${esc(r.nome)}</span><div>${['M', 'T', 'N'].map(k => r[k] ? `<i class="c${k}" style="width:${r[k] / 12 * 100}%" title="${E.SH[k]}: ${r[k]}">${r[k]}</i>` : '').join('')}</div><span>${r.pico} ${r.pico === 1 ? 'dia' : 'dias'}</span>`).join('')}</div><p class="sm muted">Amarelo: manhã. Laranja: tarde. Azul: fecho.</p></section></div>`;
}
function vDia(d, c) {
  const y = dia(d), cb = E.cobertura(y, S.staff, c).filter(r => r.t % 60 === 0), mx = Math.max(6, ...cb.map(r => Math.max(r.G, r.R)));
  const bar = (r, g) => `<span><i class="${r[g] < r.min[g] ? 'x' : ''}" style="width:${r[g] / mx * 70}%"></i>${r[g]}${r[g] < r.min[g] ? ' de ' + r.min[g] : ''}</span>`, k = (i, l, v) => `<label>${l}${inp('k_' + i, 'time', v, `data-k="${i}"`)}</label>`;
  return `<div class="dia"><div><h3>${E.dl(d)}: horas</h3><div class="g2">${k('abre', 'Abertura e entrada da manhã', y.abre)}${k('fecha', 'Fecho previsto', y.fecha)}${k('Mf', 'Saída da manhã', y.h.Mf)}${k('Ni', 'Entrada do turno de fecho', y.h.Ni)}${k('Ti', 'Entrada da tarde', y.h.Ti)}${k('Tf', 'Saída da tarde', y.h.Tf)}</div><label style="margin-top:10px">Tipo de dia${sel('k_tipo', { normal: 'Normal', pico: 'Pico' }, y.tipo, 'data-k="tipo"')}</label></div>
  <div><h3>Pessoas que quero</h3><div class="nec"><span></span><span>Efectivos</span><span>Eventuais com acordo</span><span>Ao dia</span>${['M', 'T', 'N'].map(s => `<b>${E.SH[s]}</b>` + ['e', 'a', 'd'].map(t => inp(`n_${s}${t}`, 'number', y.nec[s][t], `min="0" max="60" data-n="${s}${t}" aria-label="${E.SH[s]}, ${TP[t]}"`)).join('')).join('')}</div><p class="sm muted">Pode ficar abaixo do mínimo. O sistema avisa, mas não impede.</p></div>
  <div><h3>Presentes por hora</h3><div class="hr"><span></span><span>Garçons</span><span>Runners</span>${cb.map(r => `<span>${E.hh(r.t)}</span>${bar(r, 'G')}${bar(r, 'R')}`).join('')}</div></div></div>`;
}
function vPres() {
  const D = ds(); if (!D.includes(V.pd)) V.pd = D.includes(hoje()) ? hoje() : D[0];
  return `<section>${semana()}<div class="row s-seg" style="margin-top:12px">${D.map(d => `<button type="button" class="btn" data-pd="${d}" aria-pressed="${d === V.pd}">${E.dl(d)}</button>`).join('')}</div>${presencas(V.pd)}</section>`;
}
// ---------- mês: histórico rápido e números para a folha ----------
const PIN = { M: ['M', 'Manhã'], T: ['T', 'Tarde'], N: ['N', 'Fecho'], D: ['D', 'Dia inteiro'], X: ['FI', 'Falta'], J: ['FJ', 'Falta justificada'], F: ['F', 'Folga'], FE: ['FE', 'Férias'], '': ['', 'Limpar'] };
const pinta = (d, id, k) => {
  const c = (get(d)?.as || {})[id] || '', e = (S.pres[d] || {})[id]?.e || '', z = { data: d, pessoa: id };
  if (k === 'X' || k === 'J') return { ...z, codigo: E.SH[c] ? c : 'A', estado: k === 'X' ? 'F' : 'J' };
  if (E.SH[k]) return { ...z, codigo: k, estado: d <= hoje() ? (e === 'AT' ? 'AT' : 'P') : '' };
  return { ...z, codigo: k, estado: '', entrada: '', saida: '' };
};
const vazio = (d, id) => !(get(d)?.as || {})[id] && !(S.pres[d] || {})[id]?.e;
function vMes() {
  const D = diasMes(V.mes), h = hoje(), [y, m] = V.mes.split('-').map(Number), L = todos(V.eq, D);
  const cel = (id, d) => { const c = (get(d)?.as || {})[id] || '', x = (S.pres[d] || {})[id]?.e || '', v = (S.vendas[d] || {})[id], q = E.SH[c] && !x && d <= h; let cl = 'c' + c, t = c, r = '';
    if (x === 'F') { cl = 'cX'; t = 'FI'; } else if (x === 'J') { cl = 'cJ'; t = 'FJ'; } else if (!c && v) { cl = 'v'; t = v[0].slice(0, 2) + 'h<br>' + v[1].slice(0, 2) + 'h'; r = ', vendeu das ' + v[0] + ' às ' + v[1]; }
    return `<td><button type="button" id="m_${id}_${d}" class="${cl}${q ? ' q' : ''}" data-m="${id}|${d}" aria-label="${esc(S.staff[id].nome)}, dia ${+d.slice(8)}${r}">${t}</button></td>`; };
  const R = E.mes(D.filter(d => d <= h), get, S.pres, S.staff, cfg()).filter(r => r.dias + r.faltas + r.just + r.folgas + r.ferias + r.aus + r.porConf).sort((a, b) => ordem([0, S.staff[a.id]], [0, S.staff[b.id]])), pc = R.reduce((s, r) => s + r.porConf, 0);
  return `<section><div class="sem"><button type="button" class="btn" data-mes="-1">Anterior</button><b>${E.MN[m - 1]} de ${y}</b><button type="button" class="btn" data-mes="1">Seguinte</button><button type="button" class="btn" id="undo"${undo ? '' : ' disabled'}>Anular</button></div>
  ${chips(true)}<p style="margin-top:12px">Escolha um código e toque nos dias. Tocar no nome preenche os dias vazios dessa pessoa até hoje; tocar no dia preenche quem está vazio.</p>
  <div class="pal">${Object.entries(PIN).map(([k, [c, t]]) => `<button type="button" class="btn c${k}" data-pin="${k}" aria-pressed="${V.pin === k}">${c ? `<b>${c}</b>&nbsp;` : ''}${t}</button>`).join('')}</div>
  <div class="scroll" id="gs"><table id="m"><thead><tr><th class="n"></th>${D.map(d => `<th class="${E.pd(d).getDay() === 0 || E.nFer(d) ? 'do' : ''}"><button type="button" data-md="${d}" aria-label="Preencher dia ${+d.slice(8)}">${E.DN[E.pd(d).getDay()][0]}<br>${+d.slice(8)}</button></th>`).join('')}</tr></thead><tbody>${L.map(([id, p]) => `<tr><th class="n"><button type="button" data-mp="${id}">${esc(p.nome)}</button></th>${D.map(d => cel(id, d)).join('')}</tr>`).join('')}</tbody></table></div>
  <p class="sm muted">As horas a azul mostram quando a pessoa vendeu no Loyverse nesse dia. São uma pista, não contam como presença. Contorno a pontilhado: turno marcado, presença por confirmar.</p></section>
  <section><div class="row" style="justify-content:space-between"><h2>Números para a folha de salários</h2><button type="button" class="btn primary" id="csv"${R.length ? '' : ' disabled'}>Transferir para Excel</button></div>
  ${pc ? `<p>${pc} ${pc === 1 ? 'turno ainda sem presença confirmada. Não conta nas horas.' : 'turnos ainda sem presença confirmada. Não contam nas horas.'}</p>` : ''}
  ${R.length ? `<div class="scroll"><table class="s-tb"><thead><tr>${CAB.map(x => `<th>${x[0]}</th>`).join('')}</tr></thead><tbody>${R.map(r => `<tr>${CAB.map(x => `<td>${esc(typeof r[x[1]] === 'number' ? n1(r[x[1]]) : r[x[1]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="sm muted">Até hoje. As horas usam a entrada e a saída registadas; sem elas, usam o horário do turno. Horas nocturnas: depois das 20h.</p>` : '<p class="muted">Ainda não há presenças neste mês.</p>'}</section>`;
}
const CAB = [['Nome', 'nome'], ['Equipa', 'equipa'], ['Dias', 'dias'], ['Horas', 'h'], ['Nocturnas', 'noite'], ['Atrasos', 'atrasos'], ['Faltas', 'faltas'], ['Justificadas', 'just'], ['Folgas', 'folgas'], ['Férias', 'ferias'], ['Domingos', 'dom'], ['Feriados', 'fer'], ['Por confirmar', 'porConf']];
function csv() {
  const D = diasMes(V.mes).filter(d => d <= hoje()), R = E.mes(D, get, S.pres, S.staff, cfg()).filter(r => r.dias + r.faltas + r.just + r.folgas + r.ferias + r.aus + r.porConf).sort((a, b) => ordem([0, S.staff[a.id]], [0, S.staff[b.id]]));
  const L = [['Presenças de ' + V.mes, 'até ' + D[D.length - 1]], [], [...CAB.map(x => x[0]), 'Tipo'], ...R.map(r => [...CAB.map(x => typeof r[x[1]] === 'number' ? n1(r[x[1]]) : r[x[1]]), TP[r.tipo]]), [], ['Pormenor'], ['Data', 'Nome', 'Turno', 'Estado', 'Entrada', 'Saída', 'Nota']];
  D.forEach(d => Object.keys(S.staff).forEach(id => { const c = (get(d)?.as || {})[id] || '', x = (S.pres[d] || {})[id] || {}; if (c || x.e) L.push([d, S.staff[id].nome, E.COD[c] || '', EST[x.e] || (E.SH[c] ? 'Por confirmar' : ''), x.i || '', x.o || '', x.n || '']); }));
  const seg = v => { v = String(v ?? ''); return '"' + (/^[=+\-@\t]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"'; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + L.map(l => l.map(seg).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = 'presencas_' + V.mes + '.csv'; document.body.appendChild(a); a.click(); a.remove();
}
// ---------- mensagens ----------
const msgs = () => Object.entries(S.staff).sort(ordem).map(([id, p]) => ({ id, p, m: E.mensagem(p, id, ds(), get, hoje(), (S.avisos[V.seg] || {})[id], cfg()) })).filter(x => x.m);
const fone = t => { let n = String(t || '').replace(/\D/g, ''); if (n.startsWith('00')) n = n.slice(2); return n.length === 9 ? '258' + n : n.length >= 11 ? n : ''; };
function vMsg() {
  const l = msgs(), f = l.filter(x => !x.m.igual), sem = f.filter(x => !fone(x.p.tel)).length;
  return `<section>${semana()}</section><section><h2>${f.length ? `${f.length} ${f.length === 1 ? 'pessoa por avisar' : 'pessoas por avisar'}` : l.length ? 'Todos avisados' : 'Sem escala para comunicar'}</h2><p class="muted" style="max-width:70ch">Cada botão abre o WhatsApp com a mensagem escrita; falta só tocar em enviar. Se a escala mudar depois, a pessoa volta a esta lista com a alteração.${sem ? ` Faltam ${sem} números de telefone, a preencher em Equipa e regras.` : ''}</p>
  <div class="row" style="margin-top:10px"><button type="button" class="btn" id="grupo">Copiar escala para o grupo</button></div>
  <div class="ls">${f.map(({ id, p, m }) => { const t = fone(p.tel); return `<div style="align-items:start"><div><b>${esc(p.nome)}</b><br><span class="sm muted">${m.novo ? 'Escala nova' : 'Alteração'}</span><div style="display:grid;gap:6px;margin-top:8px">${t ? `<a class="btn primary" target="_blank" rel="noopener" href="https://wa.me/${t}?text=${encodeURIComponent(m.tx)}" data-wa="${id}">Abrir WhatsApp</a>` : ''}<button type="button" class="btn" data-cp="${id}">Copiar texto</button><button type="button" class="btn" data-ok="${id}">Já avisei</button></div></div><pre>${esc(m.tx)}</pre></div>`; }).join('')}</div>
  ${l.length > f.length ? `<h3 style="margin-top:22px">Avisados</h3><p>${l.filter(x => x.m.igual).map(x => esc(x.p.nome)).join(', ')}</p>` : ''}</section>`;
}
function vAvisos() {
  const a = S.notas.filter(vivo), b = S.notas.filter(x => !vivo(x)).slice(0, 20);
  return `<div class="duo"><section><h2>No televisor dos garçons</h2>${listaAvisos(a)}<div class="row" style="margin-top:12px"><a class="btn" href="avisos-tv.html" target="_blank" rel="noopener">Ver como aparece</a><button type="button" class="btn" id="avgrupo"${a.length ? '' : ' disabled'}>Copiar para o grupo</button></div></section>
  <section><h2>Novo aviso</h2><p class="muted">O televisor actualiza em menos de um minuto. Não escreva dados pessoais nem assuntos internos: o ecrã está à vista.</p>${formAviso()}</section></div>
  ${b.length ? `<section><h2>Avisos anteriores</h2>${listaAvisos(b)}</section>` : ''}`;
}
const TU = { '': 'Sem turno habitual', M: 'Manhã', T: 'Tarde', N: 'Até ao fecho', D: 'Dia inteiro' }, tus = q => DIA(q) ? TU : Object.fromEntries(Object.entries(TU).filter(([k]) => k !== 'D'));
function vEquipa() {
  const c = cfg(), r = (k, t) => `<label>${t}${inp('r_' + k, 'number', c[k], `min="0" max="200" data-r="${k}"`)}</label>`, n = V.dr, q = V.eq === 'todos' ? 'sala' : V.eq, sala = q === 'sala';
  const lin = ([id, p]) => `<div class="eq f"><input id="e_${id}_nome" maxlength="60" value="${esc(p.nome)}" data-e="${id}|nome" aria-label="Nome">${sala ? '' : `<input id="e_${id}_funcao" maxlength="40" placeholder="Função" value="${esc(p.funcao)}" data-e="${id}|funcao" aria-label="Função de ${esc(p.nome)}">`}${sel(`e_${id}_tipo`, TP, p.tipo, `data-e="${id}|tipo" aria-label="Tipo"`)}${sel(`e_${id}_equipa`, E.EQ, eqDe(p), `data-e="${id}|equipa" aria-label="Equipa principal de ${esc(p.nome)}"`)}<span class="sm outras">Também trabalha em: ${Object.entries(E.EQ).filter(([k]) => k !== eqDe(p)).map(([k, t]) => `<label><input type="checkbox" data-out="${id}|${k}"${(p.outras || []).includes(k) ? ' checked' : ''}> ${esc(t)}</label>`).join(' ')}</span>${sala ? '' : sel(`e_${id}_turno`, tus(q), p.turno || '', `data-e="${id}|turno" aria-label="Turno habitual de ${esc(p.nome)}"`)}<label class="sm">Horário próprio, entrada${inp(`e_${id}_hi`, 'time', p.hi || '', `data-e="${id}|hi"`)}</label><label class="sm">Saída (vazio: até ao fecho)${inp(`e_${id}_hf`, 'time', p.hf || '', `data-e="${id}|hf"`)}</label><input id="e_${id}_tel" type="tel" maxlength="30" placeholder="Telefone WhatsApp" value="${esc(p.tel)}" data-e="${id}|tel" aria-label="Telefone de ${esc(p.nome)}"><button type="button" class="btn" data-arq="${id}">${p.activo ? 'Arquivar' : 'Reactivar'}</button></div>`;
  const tq = E.teq(c, q), rq = (k, t, tp) => `<label>${t}${inp('q_' + k, tp, tq[k], `${tp === 'number' ? 'min="0" max="60" ' : ''}data-q="${q}|${k}"`)}</label>`;
  const tit = sala ? { e: 'Garçons efectivos', a: 'Eventuais com acordo (runners)', d: 'Contratados ao dia' } : { e: 'Efectivos', a: 'Eventuais com acordo', d: 'Contratados ao dia' };
  return `<section>${chips()}<h2 style="margin-top:14px">Acrescentar pessoa: ${esc(E.EQ[q])}</h2><div class="eq f"><input id="x_nome" data-dr="nome" maxlength="60" placeholder="Nome" aria-label="Nome" value="${esc(n.nome)}">${sala ? '' : `<input id="x_funcao" data-dr="funcao" maxlength="40" placeholder="Função (por exemplo, Copeiro)" aria-label="Função" value="${esc(n.funcao)}">`}${sel('x_tipo', TP, n.tipo || 'd', 'data-dr="tipo" aria-label="Tipo"')}<input id="x_tel" data-dr="tel" type="tel" maxlength="30" placeholder="Telefone WhatsApp" aria-label="Telefone" value="${esc(n.tel)}"><button type="button" id="novo" class="btn primary">Acrescentar</button></div>
  <p class="sm muted" style="margin-top:8px">O horário próprio só se preenche para quem entra ou sai fora das horas da equipa (por exemplo, das 18h até ao fecho).${sala ? '' : ' O turno habitual serve para o botão "Preencher com o turno habitual" na escala.'}</p></section>
  ${['e', 'a', 'd'].map(t => `<section><h2>${tit[t]}</h2>${ppl(t, q).filter(x => x[1].activo).map(lin).join('') || '<p class="muted">Ninguém registado.</p>'}</section>`).join('')}
  ${Object.entries(S.staff).some(([, p]) => !p.activo && naEq(p, q)) ? `<section><h2>Arquivados</h2>${Object.entries(S.staff).filter(x => !x[1].activo && naEq(x[1], q)).map(lin).join('')}</section>` : ''}
  ${sala ? `<section class="f"><h2>Regras e mínimos da sala</h2><p class="muted">Servem para os alertas. Os efectivos tiram pedidos; os eventuais são runners.</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:10px;align-items:end">${r('picoG', 'Pico: garçons')}${r('picoR', 'Pico: runners')}${r('picoIni', 'Pico: das (hora)')}${r('picoFim', 'Pico: às (hora)')}${r('manhaG', 'Dia normal, até às 16h: garçons')}${r('manhaR', 'Dia normal, até às 16h: runners')}${r('tardeG', 'Dia normal, depois das 16h: garçons')}${r('tardeR', 'Dia normal, depois das 16h: runners')}</div></section>`
    : `<section class="f"><h2>Horas e mínimos: ${esc(E.EQ[q])}</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-top:10px;align-items:end">${rq('Mi', 'Manhã: entrada', 'time')}${rq('Mf', 'Manhã: saída', 'time')}${rq('Ti', 'Tarde: entrada', 'time')}${rq('Tf', 'Tarde: saída', 'time')}${rq('mM', 'Mínimo de pessoas de manhã', 'number')}${rq('mT', 'Mínimo de pessoas à tarde', 'number')}</div></section>`}
  <section class="f"><h2>Regras para todos</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:10px;align-items:end">${r('hSem', 'Horas por semana')}${r('descanso', 'Descanso entre turnos (h)')}${r('maxSeg', 'Dias seguidos, no máximo')}${r('pausa', 'Pausa de refeição (h)')}${r('pausaDe', 'Descontar pausa em turnos a partir de (h)')}</div></section>
  ${S.equipa ? `<section><h2>Quem gere esta página</h2><p class="muted">Só a gerência vê esta lista. Os gerentes entram sempre.</p><div class="row" style="margin-top:10px">${S.equipa.map(x => `<button type="button" class="btn${x.sempre || x.supervisao ? ' sea' : ''}" ${x.sempre ? 'disabled' : `data-ger="${x.id}" aria-pressed="${x.supervisao}"`} ${x.sempre || x.supervisao ? 'style="color:#fff"' : ''}>${esc(x.nome)}</button>`).join('')}</div></section>` : ''}`;
}
const PG = { hoje: vHoje, escala: vEscala, presencas: vPres, mes: vMes, mensagens: vMsg, avisos: vAvisos, equipa: vEquipa };
function render(ja) {
  const a = document.activeElement;
  if (!ja && a && $('app').contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) { pend = true; return; }
  pend = false; document.querySelectorAll('#nav button').forEach(b => b.dataset.tab === V.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (!lido) return;
  const id = a && a.id, sx = $('gs')?.scrollLeft; $('app').innerHTML = PG[V.tab]();
  if ($('gs')) { if (sx != null) $('gs').scrollLeft = sx; else if (V.tab === 'mes' && V.mes === hoje().slice(0, 7)) $('gs').scrollLeft = Math.max(0, (+hoje().slice(8) - 9) * 40); }
  if (id && $(id)) $(id).focus({ preventScroll: true });
}
document.addEventListener('focusout', () => setTimeout(() => pend && render(), 80));
const ir = t => { V.tab = t; history.replaceState(null, '', '#' + t); if ($('gs')) $('app').innerHTML = ''; render(true); };

// ---------- acções ----------
const guardaAviso = id => { const x = msgs().find(y => y.id === id); if (!x) return; const w = S.avisos[V.seg] ||= {}; w[id] = { d: { ...w[id]?.d, ...x.m.dd } }; render(true); grava({ enviados: [{ semana: V.seg, pessoa: id, linhas: x.m.dd }] }); };
const copia = async t => toast(await copiar(t) ? 'Texto copiado.' : 'Não foi possível copiar.');
const temTurnos = () => ds().some(d => d >= hoje() && cheio(d));
function trocaSemana(novos) { // novos: {data: dia completo}
  const dias = [], l = [], old = []; for (const d in novos) { old.push(meta(d, dia(d))); dias.push(meta(d, novos[d])); new Set([...Object.keys(dia(d).as), ...Object.keys(novos[d].as)]).forEach(p => l.push({ data: d, pessoa: p, codigo: novos[d].as[p] || '', equipa: novos[d].eq && p in novos[d].eq ? novos[d].eq[p] : (dia(d).eq || {})[p] || '' })); }
  const antes = mudaTurnos(l, dias); undo = { l: antes.map(({ data, pessoa, codigo, equipa }) => ({ data, pessoa, codigo, equipa: equipa || '' })), dias: old }; render(true);
}
function fazCopia() {
  const q = V.eq === 'todos' ? 'sala' : V.eq, o = {}, h = hoje();
  ds().forEach(d => { if (d < h) return; const a = dia(d), n = E.copiar(get(E.add(d, -7)), d, S.staff, q), fora = Object.fromEntries(Object.entries(a.as || {}).filter(([i]) => !S.staff[i] || eqD(a, i) !== q));
    o[d] = q === 'sala' ? { ...n, as: { ...fora, ...n.as } } : { ...structuredClone(a), as: { ...fora, ...n.as } }; if (a.nome && !o[d].nome) o[d].nome = a.nome; });
  if (!Object.keys(o).length) return toast('Esta semana já passou.'); trocaSemana(o); toast('Semana copiada. Veja os alertas e ajuste.');
}
function fazPropostaEq() {
  const h = hoje(), l = [...E.week(E.add(V.seg, -7)).map(d => ({ date: d, day: dia(d), livre: false })), ...ds().map(d => ({ date: d, day: dia(d), livre: d >= h && !Object.values(S.pres[d] || {}).some(x => x.e) }))];
  if (!l.some(x => x.livre)) return toast('Esta semana já passou.');
  const r = E.proporEq(l, S.staff, V.eq, Date.now() % 1e6), o = {}; for (const d in r) { const y = structuredClone(dia(d)); y.as = { ...y.as, ...r[d] }; y.eq = { ...(y.eq || {}) }; Object.keys(r[d]).forEach(i => y.eq[i] = ''); o[d] = y; }
  if (!Object.values(r).some(x => Object.keys(x).length)) return toast('Ninguém desta equipa tem turno habitual. Indique-o em Equipa e regras.');
  trocaSemana(o); toast(V.eq === 'cozinha' ? 'Grupos alternados preenchidos. Ajuste o que for preciso.' : 'Turnos habituais preenchidos, com uma folga por semana. Ajuste o que for preciso.');
}
async function fazProposta() {
  const h = hoje(), l = [...E.week(E.add(V.seg, -7)).map(d => ({ date: d, day: dia(d), livre: false })), ...ds().map(d => ({ date: d, day: dia(d), livre: d >= h && !Object.values(S.pres[d] || {}).some(x => x.e) }))];
  if (!l.some(x => x.livre)) return toast('Esta semana já passou.'); toast('A calcular a proposta.'); await new Promise(r => setTimeout(r, 60));
  const r = E.propor(l, S.staff, cfg(), Date.now() % 1e6), o = {}; for (const d in r) { const y = structuredClone(dia(d)); y.as = { ...y.as, ...r[d] }; o[d] = y; }
  trocaSemana(o); toast('Proposta pronta. Os runners não foram alterados.');
}
const fimDe = a => { const f = a.fim || 'hoje', h = hoje(), dd = { hoje: 1, amanha: 2, semana: 8 }[f]; if (f === 'sempre') return null; const d = E.pd(f === 'data' ? E.add(a.data || h, 1) : E.add(h, dd)); d.setHours(4); return d.toISOString(); };
async function novoAviso() {
  const a = V.ar, t = (a.titulo || '').trim(); if (t.length < 2) return toast(a.tipo && a.tipo !== 'esgotado' ? 'Escreva o título.' : 'Escreva o prato ou a bebida.');
  const n = { tipo: a.tipo || 'esgotado', titulo: t, texto: (a.texto || '').trim(), fim: fimDe(a) }; if (n.fim && new Date(n.fim) < new Date()) return toast('A data já passou.');
  V.ar = { tipo: a.tipo, fim: a.fim, data: a.data }; const prov = { ...n, id: 'prov', activo: true, por: S.eu.nome }; S.notas.unshift(prov); render(true);
  const r = await grava({ avisos: [n] }); if (r) { prov.id = r.avisos[0]; render(); toast('Aviso no televisor.'); }
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button,a'); if (!b) return; const x = b.dataset;
  if (x.tab) { ir(x.tab); garante(); }
  else if (x.seg) { V.seg = E.add(V.seg, +x.seg); V.dia = ''; undo = null; render(true); garante(); }
  else if (x.mes) { const [y, m] = V.mes.split('-').map(Number); V.mes = E.fd(new Date(y, m - 1 + +x.mes, 1)).slice(0, 7); undo = null; $('app').innerHTML = ''; render(true); garante(); }
  else if (x.dia) { V.dia = V.dia === x.dia ? '' : x.dia; render(true); }
  else if (b.id === 'copiar') temTurnos() ? pergunta('Substituir esta semana?', 'A escala da semana anterior substitui os turnos de hoje em diante. Pode anular logo a seguir.', 'Copiar', fazCopia) : fazCopia();
  else if ('eq' in x) { V.eq = x.eq; V.dia = ''; undo = null; if ($('gs')) $('app').innerHTML = ''; render(true); }
  else if (b.id === 'proporEq') { const tem = ds().some(d => d >= hoje() && Object.entries(get(d)?.as || {}).some(([i, c]) => S.staff[i] && eqD(get(d), i) === V.eq && c)); tem ? pergunta('Substituir os turnos desta equipa?', 'Quem tem turno habitual fica nesse turno, com uma folga por semana, de hoje em diante. Férias e ausências ficam como estão. Pode anular logo a seguir.', 'Preencher', fazPropostaEq) : fazPropostaEq(); }
  else if (b.id === 'propor') temTurnos() ? pergunta('Substituir os turnos dos efectivos?', 'O sistema refaz os turnos de hoje em diante, com uma folga por semana e fechos repartidos. Férias, ausências e dias com presenças ficam como estão.', 'Propor', fazProposta) : fazProposta();
  else if (b.id === 'undo' && undo) { const u = undo; undo = null; mudaTurnos(u.l, u.dias); toast('Anulado.'); }
  else if (x.pd) { V.pd = x.pd; render(true); }
  else if (x.p) { const [d, id, s] = x.p.split('|'), ac = (S.pres[d] || {})[id]?.e === s; if (d > hoje() && !ac && (s === 'P' || s === 'AT')) return toast('Este dia ainda não chegou.'); mudaTurnos([{ data: d, pessoa: id, estado: ac ? '' : s }]); }
  else if (x.todos) mudaTurnos(Object.entries(get(x.todos).as).filter(([id, c]) => E.SH[c] && S.staff[id] && !(S.pres[x.todos] || {})[id]?.e).map(([id]) => ({ data: x.todos, pessoa: id, estado: 'P' })));
  else if ('pin' in x) { V.pin = x.pin; render(true); }
  else if (x.m) { const [id, d] = x.m.split('|'); if (d > hoje() && (V.pin === 'X')) return toast('Este dia ainda não chegou.'); undo = { l: mudaTurnos([pinta(d, id, V.pin)]) }; render(true); }
  else if (x.md || x.mp) {
    if (!V.pin) return toast('Para limpar, toque dia a dia.');
    const l = x.md ? todos(V.eq, diasMes(V.mes)).map(([id]) => [x.md, id]) : diasMes(V.mes).map(d => [d, x.mp]), f = l.filter(([d, id]) => d <= hoje() && vazio(d, id));
    if (!f.length) return toast('Não há dias vazios até hoje.');
    const faz = () => { undo = { l: mudaTurnos(f.map(([d, id]) => pinta(d, id, V.pin))) }; render(true); toast(f.length + (f.length === 1 ? ' dia preenchido.' : ' dias preenchidos.')); };
    f.length > 5 ? pergunta('Preencher ' + f.length + ' dias vazios?', `Ficam com o código ${PIN[V.pin][1]}. Pode anular logo a seguir.`, 'Preencher', faz) : faz();
  }
  else if (b.id === 'csv') csv();
  else if (x.wa) setTimeout(() => guardaAviso(x.wa), 300);
  else if (x.ok) guardaAviso(x.ok);
  else if (x.cp) copia(msgs().find(y => y.id === x.cp).m.tx);
  else if (b.id === 'grupo') { const D = ds().filter(d => d >= hoje() && cheio(d)); if (!D.length) return toast('Sem dias por comunicar.'); copia(D.map(d => { const y = get(d); return `*${E.dl(d)}*\n` + Object.keys(E.EQ).map(q => { const l = ['M', 'D', 'T', 'N'].map(k => { const n = Object.entries(y.as).filter(([i, c]) => c === k && S.staff[i] && eqD(y, i) === q).map(([i]) => S.staff[i].nome); return n.length ? `${E.SH[k]} (${E.linha(y, k, { equipa: q }, cfg())}): ${n.join(', ')}` : ''; }).filter(Boolean); return l.length ? `_${E.EQ[q]}_\n` + l.join('\n') : ''; }).filter(Boolean).join('\n'); }).join('\n\n')); }
  else if (b.id === 'avgrupo') copia(Object.keys(TA).map(t => { const l = S.notas.filter(a => vivo(a) && a.tipo === t); return l.length ? `*${TA[t]}*\n` + l.map(a => a.titulo + (a.texto ? ': ' + a.texto : '')).join('\n') : ''; }).filter(Boolean).join('\n\n'));
  else if (b.id === 'a_go') novoAviso();
  else if (x.av) { const a = S.notas.find(n => n.id === x.av); if (!a || a.id === 'prov') return; if (vivo(a)) { a.activo = false; grava({ avisos: [{ id: a.id, activo: false }] }); } else { a.activo = true; a.fim = fimDe({}); grava({ avisos: [{ id: a.id, activo: true, fim: a.fim }] }); } render(true); }
  else if (x.arq) mudaPessoa(x.arq, { activo: !S.staff[x.arq].activo });
  else if (b.id === 'novo') { const n = (V.dr.nome || '').trim(); if (n.length < 2) return toast('Escreva o nome.'); if (Object.values(S.staff).some(p => p.nome.toLowerCase() === n.toLowerCase() && p.activo)) return toast('Já existe uma pessoa com esse nome.'); const t = V.dr.tipo || 'd', tel = V.dr.tel || '', q = V.eq === 'todos' ? 'sala' : V.eq, f = (V.dr.funcao || '').trim(); V.dr = { tipo: t };
    mudaPessoa('p' + Date.now().toString(36), { nome: n, tipo: t, tel, equipa: q, funcao: f, turno: q === 'armazem' ? 'D' : '', hi: '', hf: '', ordem: { sala: 50, caixa: 150, cozinha: 250, bar: 350, limpeza: 450, armazem: 550 }[q] + Object.keys(S.staff).length }); }
  else if (x.ger) { const p = S.equipa.find(q => q.id === x.ger), v = !p.supervisao; const { error } = await sb.rpc('sup_acesso', { p_staff: p.id, p_pode: v }); if (error) return toast('Não foi possível alterar.'); p.supervisao = v; render(true); toast(p.nome + (v ? ' passa a gerir esta página.' : ' deixa de gerir esta página.')); }
});
document.addEventListener('input', e => { const x = e.target.dataset; if (x.dr) V.dr[x.dr] = e.target.value; if (x.ar && e.target.tagName === 'INPUT') V.ar[x.ar] = e.target.value; });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target.id === 'a_titulo' || e.target.id === 'a_texto')) novoAviso(); });
document.addEventListener('change', e => {
  const t = e.target, x = t.dataset, v = t.value;
  if (x.c) { const [id, d] = x.c.split('|'); if (t.classList.contains('outra') && !v) return; mudaTurnos([{ data: d, pessoa: id, codigo: v, ...(E.SH[v] ? {} : { estado: '' }), ...(varias(id) && V.eq !== 'todos' ? { equipa: E.SH[v] && V.eq !== eqDe(S.staff[id]) ? V.eq : '' } : {}) }]); }
  else if (x.out) { const [id, q] = x.out.split('|'), o = new Set(S.staff[id].outras || []); t.checked ? o.add(q) : o.delete(q); mudaPessoa(id, { outras: [...o].filter(k => k !== eqDe(S.staff[id])) }); }
  else if (x.k) { if (!v) return render(true); mudaDia(V.dia, y => { if (x.k === 'tipo') { y.tipo = v; y.nec = E.nec(v === 'pico'); } else if (x.k === 'abre' || x.k === 'fecha') y[x.k] = v; else y.h[x.k] = v; }); }
  else if (x.n) mudaDia(V.dia, y => y.nec[x.n[0]][x.n[1]] = Math.min(60, Math.max(0, Math.round(+v) || 0)));
  else if (x.pt) { const [d, id, k] = x.pt.split('|'); mudaTurnos([{ data: d, pessoa: id, [k]: v }]); }
  else if (x.e) { const [id, k] = x.e.split('|'); if (k === 'nome' && v.trim().length < 2) return render(true); mudaPessoa(id, { [k]: v.trim() }); }
  else if (x.ar && t.tagName === 'SELECT') { V.ar[x.ar] = v; render(true); }
  else if (x.q) { const [q, k] = x.q.split('|'); if (v === '') return render(true); const eq = structuredClone(S.regras.eq || {}); eq[q] = { ...E.teq(cfg(), q), ...(eq[q] || {}), [k]: /^m/.test(k) ? Math.max(0, Math.round(+v) || 0) : v }; S.regras = { ...S.regras, eq }; render(true); grava({ regras: { eq } }); }
  else if (x.r && v !== '' && +v >= 0) { S.regras = { ...S.regras, [x.r]: +v }; render(true); grava({ regras: { [x.r]: +v } }); }
});

// ---------- arranque ----------
const destino = url => url.indexOf('/menu-cnb/') === 0 ? new URL(url.slice(10), location.href).href : /^\//.test(url) ? new URL(url, location.origin).href : '#';
$('s-sair').addEventListener('click', async () => { if (fila) await fila; sess.clear(); try { await sb.auth.signOut(); } catch (e) {} location.replace('entrar.html'); });
window.addEventListener('beforeunload', e => { if (fila) e.preventDefault(); });
(async function () {
  if (PG[location.hash.slice(1)]) V.tab = location.hash.slice(1); render();
  let s = null; try { s = (await sb.auth.getSession()).data.session; } catch (e) {}
  if (!s) return U.loginUI();
  sb.rpc('fn_meus_acessos').then(({ data }) => { S.acessos = data?.acessos || []; render(); });
  sb.rpc('sup_artigos').then(({ data }) => { S.artigos = data || []; render(); });
  await actualizar(true);
  setInterval(() => { if (!document.hidden && !fila) actualizar(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !fila) actualizar(); });
})();
})();
