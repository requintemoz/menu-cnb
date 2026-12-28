/* Pedidos e compras: transferências do armazém, pedidos de compra, revisão, aprovação, compra, entrada no armazém e etiquetas.
   Os dados estão no Supabase (apr_ler, apr_artigos_lista, apr_gravar, apr_compra, apr_configurar). O Loyverse é só lido (função aprov-loyverse). */
(function () {
'use strict';
const { sb, sess, toast: tst } = U, $ = i => document.getElementById(i);
const esc = s => U.esc(s).replace(/'/g, '&#39;'), toast = (t, ms) => tst(esc(t), ms || 4000);
const PAP = { requisitante: 'Pedir', armazem: 'Armazém', aprovisionista: 'Comprar e rever', aprovador: 'Aprovar', porcionador: 'Porcionar', cozinha: 'Receber na cozinha', barman: 'Bar' };
const EST = { pedido: ['Por tratar', 'w'], revisto: ['Por aprovar', 'w'], aprovado: ['Aprovado, em compra', 'ok'], enviado: ['Enviado, por confirmar', 'w'], entregue: ['Entregue', 'ok'], concluido: ['Concluído', 'ok'], rejeitado: ['Rejeitado', 'c'], anulado: ['Anulado', 'p'] };
const S = { eu: null, config: {}, pedidos: [], artigos: [], mapa: {}, equipa: [], categorias: [], todos: null, por: { pode: false, padroes: [], lotes: [], feitos: [] } };
// Dentro do KDS a página abre com ?area=cozinha ou ?area=bar: destino fixo, pedido próprio dessa área e sem o menu da plataforma.
const AREA = (/^(cozinha|bar)$/.exec(new URLSearchParams(location.search).get('area') || '') || [''])[0], DEST = { cozinha: 'Cozinha', bar: 'Bar' }[AREA] || '';
const CHP = 'cnb-pedido' + (AREA ? '-' + AREA : ''), doHash = () => decodeURIComponent(location.hash.slice(1)).toLowerCase();
const V = { cz: '', p: {}, pb: '', tab: doHash(), r: {}, uid: {}, lotes: {}, busca: '', ver: 'abertos', cb: '', carr: { tipo: 'transferencia', destino: DEST || 'Cozinha', linhas: {} }, bb: '', bv: '', ct: { linhas: {} }, cl: '', ce: null, cj: new Set(), lim: {}, lb: '' };
try { const c = JSON.parse(localStorage.getItem(CHP) || 'null'); if (c && c.linhas) V.carr = c; } catch (e) {}
try { const c = JSON.parse(localStorage.getItem('cnb-contagem') || 'null'); if (c && c.linhas && Date.now() - (c.em || 0) < 432e5 && Object.keys(c.linhas).every(k => k.includes('|'))) V.ct = c; } catch (e) {} // contagem a meio, até 12 horas
const guardaC = () => { V.ct.em ||= Date.now(); try { localStorage.setItem('cnb-contagem', JSON.stringify(V.ct)); } catch (e) {} };
const guarda = () => { try { localStorage.setItem(CHP, JSON.stringify(V.carr)); } catch (e) {} };
const num = t => { t = String(t ?? '').trim().replace(/\s/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
const q = n => n == null ? '0' : String(Math.round(Number(n) * 1000) / 1000).replace('.', ',');
const un = l => l.peso ? 'kg' : 'un', qu = (n, l) => q(n) + ' ' + un(l), mt = U.fmt, pu = n => (Math.round(n * 100) / 100).toLocaleString('pt-PT', { maximumFractionDigits: 2 }) + ' MT';
const hojeS = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); // Maputo
const quando = t => new Date(t).toLocaleString('pt-PT', { timeZone: 'Africa/Maputo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const maisMeses = (d, m) => { const [a, b, c] = d.split('-').map(Number), u = new Date(Date.UTC(a, b - 1 + m + 1, 0)); u.setUTCDate(Math.min(c, u.getUTCDate())); return u.toISOString().slice(0, 10); };
const prazo = (d, p) => { if (!p) return ''; const n = parseInt(p, 10); return p.endsWith('m') ? maisMeses(d, n) : new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10); };
const dizP = p => { const n = parseInt(p, 10); return n + (p.endsWith('m') ? (n === 1 ? ' mês' : ' meses') : (n === 1 ? ' dia' : ' dias')); };
const chave = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const tem = p => S.eu.papeis.includes(p), arm = () => tem('armazem') || tem('aprovisionista'), uid = k => V.uid[k] ||= crypto.randomUUID();
const pid = id => S.pedidos.find(p => p.id === id), soma = (l, k) => l.reduce((s, x) => s + Number(x[k] || 0), 0);
const comprado = l => soma(l.compras, 'qtd'), falta = l => Math.max(0, Math.round((l.apr - comprado(l)) * 1000) / 1000);
const val = (k, d) => V.r[k] ?? d ?? '';
const linhasC = f => S.pedidos.flatMap(p => p.linhas.flatMap(l => l.compras.filter(c => f(c, l, p)).map(c => ({ c, l, p }))));

// a entrada da equipa só devolve o nome da página: a área e o separador ficam guardados e voltam depois do PIN (ver aprovisionamento.html)
const entrar = () => { if (AREA) try { sessionStorage.setItem('cnb-apr-volta', location.search + location.hash); } catch (e) {} return U.loginUI(); };

// No KDS o ecrã é de todos: a sessão termina sozinha ao fim de 5 minutos sem toques, também se a página tiver sido fechada entretanto.
const TOQUE = 'cnb-apr-toque', PARADO = 3e5; let avisado = false, aSair = false;
const parado = () => { try { return Date.now() - Number(localStorage.getItem(TOQUE) || 0); } catch (e) { return 0; } };
const tocou = () => { if (aSair || (parado() < 3000 && !avisado)) return; avisado = false; try { localStorage.setItem(TOQUE, Date.now()); } catch (e) {} };
async function termina() { aSair = true; sess.clear(); try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {} return entrar(); }
function vigia() { if (aSair || aGravar) return; const t = parado(); if (t >= PARADO) return termina(); if (t >= PARADO - 3e4 && !avisado) { avisado = true; toast('A sessão termina dentro de 30 segundos. Toque no ecrã para continuar.', 9000); } }

// ---------- dados ----------
async function rpc(fn, a) { const { data, error } = await sb.rpc(fn, a || {}); if (error) throw error; return data; }
async function ler() {
  const [d, por, etq] = await Promise.all([rpc('apr_ler'), rpc('apr_porcoes_ler'), rpc('apr_etiquetas_ler')]), antes = S.config.sinc; Object.assign(S, d); S.por = por; S.etq = etq; S.bar = d.eu.gestor || d.eu.sup || d.eu.papeis.includes('barman') ? await rpc('apr_bar_ler') : null; S.abertas = S.bar ? await rpc('apr_garrafas', { p_accao: 'ler' }) : []; S.equipa = d.equipa || []; S.categorias = d.categorias || [];
  if (!S.artigos.length || antes !== d.config.sinc) await lerArtigos();
  $('a-quem').textContent = S.eu.nome; $('st').textContent = d.config.sinc ? '' : 'Os artigos do Loyverse ainda não foram copiados.';
}
async function lerArtigos() { S.artigos = await rpc('apr_artigos_lista'); S.mapa = Object.fromEntries(S.artigos.map(a => [a.v, a])); S.todos = null; }
let lido = false;
async function actualizar(auto) {
  if (auto && (document.hidden || $('sheet-root').innerHTML || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName))) return;
  try { await ler(); lido = true; render(); }
  catch (e) {
    if (/JWT|sess|expir/i.test(e.message || '')) return entrar();
    if (e.code === '42501') { $('app').innerHTML = $('tabs').innerHTML = ''; $('st').textContent = 'Esta conta não tem acesso aos pedidos e compras. Fale com a gerência.'; return; }
    $('st').textContent = lido ? 'Sem ligação. O que vê pode estar desactualizado.' : 'Não foi possível abrir. Verifique a internet; a página tenta de novo sozinha.';
  }
}
// grava e volta a ler; devolve null se falhar (o que foi escrito fica no ecrã)
let aGravar = false;
async function grava(fn, accao, p, msg) {
  if (aGravar) return null; aGravar = true; document.body.style.cursor = 'progress';
  try { const r = await rpc(fn, { p_accao: accao, p }); if (msg) toast(msg); await actualizar(); return r; }
  catch (e) { toast(/fetch|network|load failed/i.test(e.message || '') ? 'Não foi guardado. Verifique a internet e tente de novo.' : e.message, 7000); return null; }
  finally { aGravar = false; document.body.style.cursor = ''; }
}
const limpa = pre => Object.keys(V.r).forEach(k => { if (k.startsWith(pre)) delete V.r[k]; });

// ---------- peças ----------
const inp = (k, d, at = '') => `<input data-k="${k}" value="${esc(val(k, d))}" ${at}>`, dec = 'inputmode="decimal" autocomplete="off"';
const stock = (s, a) => { s = s || {}; if (S.eu.sobar) return `No armazém: <b>${a.ha ? 'há' : 'não há'}</b>.`; return `Armazém: <b>${q(s['Armazém'])}</b> ${un(a)}. Restaurante: <b>${q(s.Restaurante)}</b>.${s.Loja ? ` Loja: <b>${q(s.Loja)}</b>.` : ''}`; };
const cab = p => `<header><h3>${p.tipo === 'compra' ? 'Compra' : 'Armazém para ' + esc(p.destino)} n.º ${p.num}${p.tipo === 'compra' ? ', para ' + esc(p.destino) : ''}</h3><span>${p.urgente ? '<span class="pill c">Urgente</span> ' : ''}${p.retido ? '<span class="pill c">À espera da supervisão</span>' : `<span class="pill ${EST[p.estado][1]}">${EST[p.estado][0]}</span>`}</span></header>
  <p class="sm muted">Pedido por ${esc(p.por)}, ${quando(p.em)}${p.para ? '. Para ' + Etq.dt(p.para) : ''}${p.rev ? '. Revisto por ' + esc(p.rev) : ''}${p.dec ? (p.estado === 'rejeitado' ? '. Rejeitado por ' : '. Aprovado por ') + esc(p.dec) + ', ' + quando(p.dec_em) : ''}${['enviado', 'entregue'].includes(p.estado) ? '. Enviado por ' + esc(p.fec) + ', ' + quando(p.fec_em) : ''}${p.rec ? '. Recebido por ' + esc(p.rec) + ', ' + quando(p.rec_em) : ''}</p>
  ${p.nota ? `<p>${esc(p.nota)}</p>` : ''}${p.rev_nota ? `<p>Nota da aprovisionista: ${esc(p.rev_nota)}</p>` : ''}${p.rec_nota ? `<p>Diferença na recepção: ${esc(p.rec_nota)}</p>` : ''}${p.dec_nota ? `<p>${p.estado === 'rejeitado' ? 'Motivo' : 'Nota'}: ${esc(p.dec_nota)}</p>` : ''}`;
const espera = p => { const m = Math.floor((Date.now() - Date.parse(p.fec_em)) / 6e4); return `<span class="pill ${m > 45 ? 'c' : 'w'}">Há ${m < 60 ? m + ' min' : m < 2880 ? Math.floor(m / 60) + ' h' : Math.floor(m / 1440) + ' dias'}</span>`; };
const codC = c => c.split(' ')[0]; // código da categoria (o U.esc muda os travessões do nome)
const catN = c => c.replace(/^\S+\s/, '').replace(/\s+—\s+/, ': ');
const vazio = t => `<div class="empty">${t}</div>`;
function pergunta(t, x, sim, fn, campo) {
  U.openSheet(`<h3>${esc(t)}</h3><p>${esc(x)}</p>${campo ? `<label class="lb" style="margin-top:10px">${esc(campo)}<input id="pg" maxlength="300"></label>` : ''}<div class="actions"><button type="button" class="btn" id="pn">Voltar</button><button type="button" class="btn primary" id="ps">${esc(sim)}</button></div>`, () => {
    $('pn').onclick = U.closeSheet; if (campo) $('pg').focus();
    $('ps').onclick = () => { const v = campo ? $('pg').value.trim() : ''; if (campo && v.length < 3) { $('pg').focus(); return toast('Escreva o motivo.'); } U.closeSheet(); fn(v); }; });
}
const wa = t => 'https://wa.me/?text=' + encodeURIComponent(t);

// ---------- separadores ----------
const fila = {
  rever: () => S.pedidos.filter(p => p.tipo === 'compra' && p.estado === 'pedido'),
  aprovar: () => S.pedidos.filter(p => p.tipo === 'compra' && ['pedido', 'revisto'].includes(p.estado)),
  visto: () => linhasC((c, l, p) => c.acima && !c.visto && !p.bloq),
  comprar: () => S.pedidos.filter(p => p.tipo === 'compra' && p.estado === 'aprovado').flatMap(p => p.linhas.filter(l => !l.fechada && falta(l) > 0).map(l => ({ l, p }))),
  receber: () => S.pedidos.filter(p => p.prec && (!DEST || p.destino === DEST)), transito: () => S.pedidos.filter(p => p.estado === 'enviado'),
  entregar: () => S.pedidos.filter(p => p.tipo === 'transferencia' && p.estado === 'pedido' && !p.retido), retidos: () => S.pedidos.filter(p => p.retido), alertas: () => S.pedidos.filter(p => p.lib),
  entrar: () => linhasC(c => !c.entrada), minimo: () => (S.bar ? S.bar.itens : []).filter(x => x.baixo)
};
const comBar = () => !!S.bar && AREA !== 'cozinha';
const TABS = [
  ['alertas', 'Alertas', () => comBar() && S.bar.ver, () => fila.alertas().length, 'avisos'],
  ['receber', 'Receber', () => fila.receber().length || tem('cozinha') || tem('barman') || !!AREA, () => fila.receber().length, 'presencas'],
  ['bar', 'Bar', comBar, () => tem('barman') ? fila.minimo().length : 0, 'bar'], ['limites', 'Mínimos e locais', () => comBar() && S.bar.ver, null, 'stock'],
  ['abertas', 'Garrafas abertas', comBar, () => S.abertas.filter(x => x.pode).length, 'bar'],
  ['contagem', 'Contagem do bar', comBar, null, 'registo'],
  ['pedir', 'Pedir', () => tem('requisitante') || tem('cozinha') || tem('barman') || arm() || S.eu.gestor], ['rever', 'Rever pedidos', () => tem('aprovisionista'), () => fila.rever().length],
  ['aprovar', 'Aprovar', () => tem('aprovador'), () => fila.aprovar().filter(p => p.estado === 'revisto' && !p.bloq).length + fila.visto().length],
  ['comprar', 'Comprar', () => tem('aprovisionista'), () => fila.comprar().length], ['armazem', 'Armazém', arm, () => fila.entregar().length + fila.entrar().length],
  ['porcoes', 'Porções', () => S.por.pode && (S.por.padroes.length || S.eu.gestor || tem('porcionador')), null, 'produtos'], ['pedidos', 'Pedidos', () => true], ['entradas', 'Entradas e etiquetas', () => arm() || S.eu.gestor], ['definicoes', 'Definições', () => S.eu.gestor]];
const visiveis = () => TABS.filter(t => t[2]());
function render() {
  const T = visiveis(); if (!T.some(t => t[0] === V.tab)) V.tab = (T.find(t => t[3] && t[3]()) || T.find(t => t[0] !== 'receber') || T[0])[0];
  let tot = 0; $('tabs').innerHTML = T.map(([k, t, , n, ic]) => { const c = n ? n() : 0; tot += c; return `<button type="button" data-tab="${k}"${ic ? ` data-ic="${ic}"` : ''}${k === V.tab ? ' aria-current="page"' : ''}>${t}${c ? `<i>${c}</i>` : ''}</button>`; }).join('');
  document.title = (tot ? '(' + tot + ') ' : '') + 'CNB | Pedidos e compras';
  $('app').innerHTML = VISTA[V.tab](); if (V.tab === 'pedir') resultados(); if (V.tab === 'definicoes') { resultadosDef(); resultadosPad(); } if (V.tab === 'limites') resultadosLim(); if (V.tab === 'porcoes') contaP(); if (V.tab === 'comprar') document.querySelectorAll('[data-compra]').forEach(conta);
}

const VISTA = {
  pedir() {
    const c = V.carr, sob = S.eu.sobar; if (DEST && !podeArea()) return `<section><h2>Novo pedido</h2>${vazio(`A sua conta não pode fazer pedidos para ${DEST === 'Bar' ? 'o bar' : 'a cozinha'}. Fale com a gerência.`)}</section>`;
    if (sob) { c.tipo = 'transferencia'; c.destino = 'Bar'; } if (DEST) c.destino = DEST; prepara(); const pb = pedeBar(), coz = AREA === 'cozinha' || pb; const L = Object.entries(c.linhas), tipo = (k, t) => `<button type="button" class="btn" data-tipo="${k}" aria-pressed="${c.tipo === k}">${t}</button>`;
    return `<section><h2>Novo pedido</h2>${sob ? '' : `<div class="seg">${tipo('transferencia', 'Tirar do armazém')}${tipo('compra', 'Comprar')}</div>`}
      <p class="sm muted">${c.tipo === 'compra' ? 'A aprovisionista revê o pedido e a gestora aprova.' : 'Não precisa de aprovação. O armazém prepara e envia; quem recebe confirma na página.'}</p>
      <div class="cp">${DEST ? `<div class="lb">Para onde<b class="dest">${DEST}</b></div>` : `<label>Para onde<select id="c-dest">${(sob ? ['Bar'] : c.tipo === 'compra' ? ['Cozinha', 'Bar', 'Armazém', 'Loja'] : ['Cozinha', 'Bar', 'Loja']).map(d => `<option${d === c.destino ? ' selected' : ''}>${d}</option>`).join('')}</select></label>`}
      <label>Para quando (se houver data)<input type="date" id="c-para" min="${hojeS()}" value="${esc(c.para || '')}"></label><label class="ck"><input type="checkbox" id="c-urg"${c.urgente ? ' checked' : ''}>Urgente</label></div></section>
      <section><h2>Artigos</h2><div class="cp"><label>${pb ? 'Procurar bebida' : coz ? 'Procurar na lista ou outro artigo' : 'Procurar por nome ou SKU'}<input type="search" id="busca" value="${esc(V.busca)}" autocomplete="off" placeholder="Por exemplo, ${pb ? 'Corona' : 'camarão'}"></label></div>
      <div class="row" style="margin-top:8px"><span class="sm muted">${sob ? '' : `Stock do Loyverse${S.config.sinc ? ' às ' + U.hhmm(S.config.sinc) + ' de ' + Etq.dt(S.config.sinc.slice(0, 10)) : ''}`}</span><button type="button" class="btn ghost sm" data-sinc>Actualizar stock</button></div>${pb ? '<p class="muted">Já estão escritas as quantidades recomendadas. Veja se há algum número estranho, mude o que for preciso e carregue em Requisitar.</p>' : coz ? '<p class="muted">Escreva a quantidade nos artigos de que precisa.</p>' : ''}<div id="res"></div></section>
      <section><h2>No pedido</h2>${coz ? `<div id="noped">${noPedido()}</div>` : L.length ? L.map(([v, x]) => { const a = S.mapa[v]; return a ? `<div class="ln ed"><div><b>${esc(a.nome)}</b><br><span class="sm muted">${stock(a.s, a)}${a.curso ? ` Já pedido ou em compra: ${qu(a.curso, a)}.` : ''}</span>${!sob && c.tipo === 'transferencia' && num(x.q) > Number((a.s || {})['Armazém'] || 0) ? '<br><span class="sm av">Mais do que o stock do armazém no Loyverse.</span>' : ''}</div>
        <div class="cx"><label class="lb">Quantidade (${un(a)})<input data-cq="${esc(v)}" value="${esc(x.q)}" ${dec}></label><button type="button" class="btn" data-tira="${esc(v)}">Tirar</button></div></div>` : ''; }).join('') : '<p class="muted">Procure um artigo e toque nele para o juntar.</p>'}
      <label class="lb" style="margin-top:12px">Nota (se for preciso)<textarea id="c-nota" rows="2" maxlength="500">${esc(c.nota || '')}</textarea></label></section>
      <div class="fixo"><span id="c-tot">${L.length === 1 ? '1 artigo' : L.length + ' artigos'}</span><button type="button" class="btn primary" data-enviar${L.length ? '' : ' disabled'}>${pb ? 'Requisitar' : 'Enviar pedido'}</button></div>`;
  },
  rever() {
    const P = fila.rever(), R = S.pedidos.filter(p => p.tipo === 'compra' && p.estado === 'revisto');
    return `<section><h2>Pedidos de compra por rever</h2><p class="muted">Veja se o pedido faz sentido. Pode propor outra quantidade; quem aprova vê as duas.</p>${P.length ? P.map(revisao).join('') : vazio('Não há pedidos por rever.')}</section>
      ${R.length ? `<section><h2>À espera de aprovação</h2>${R.map(p => `<div class="pd">${cab(p)}${p.linhas.map(l => `<div class="ln"><div>${esc(l.nome)}</div><div class="n">Pedido <b>${qu(l.ped, l)}</b>, proposta <b>${qu(l.prop, l)}</b></div></div>`).join('')}</div>`).join('')}</section>` : ''}`;
  },
  aprovar() {
    const P = fila.aprovar(), X = fila.visto(), R = P.filter(p => p.estado === 'revisto'), N = P.filter(p => p.estado === 'pedido');
    return `${X.length ? `<section><h2>Compras que passaram o aprovado</h2>${X.map(({ c, l, p }) => `<div class="pd"><h3>${esc(l.nome)}</h3><p class="n">Aprovado <b>${qu(l.apr, l)}</b>, comprado <b>${qu(comprado(l), l)}</b>, valor desta compra <b>${mt(c.valor)}</b>. Compra n.º ${p.num}, por ${esc(c.por)}.</p><p>Motivo: ${esc(c.motivo)}</p><div class="actions"><button type="button" class="btn primary" data-visto="${c.id}">Aceitar a diferença</button></div></div>`).join('')}</section>` : ''}
      <section><h2>Por aprovar</h2>${R.length ? R.map(aprovacao).join('') : vazio('Não há pedidos por aprovar.')}</section>
      ${N.length ? `<section><h2>Ainda sem a revisão da aprovisionista</h2><p class="muted">Se for urgente, pode aprovar já.</p>${N.map(aprovacao).join('')}</section>` : ''}`;
  },
  comprar() {
    const L = fila.comprar(); if (!L.length) return `<section><h2>Lista de compras</h2>${vazio('Não há compras aprovadas por fazer.')}</section>`;
    const G = {}; L.forEach(x => (G[(S.mapa[x.l.v] || {}).cat || 'Outros'] ||= []).push(x));
    return `<section><h2>Lista de compras</h2><p class="muted">Quantidades aprovadas. Preencha só o que comprou nesta factura e registe.</p>
      <div class="row" style="margin-top:8px"><a class="btn" target="_blank" rel="noopener" href="${wa(listaTexto(L))}">Enviar a lista por WhatsApp</a></div>
      <div class="cp"><label>Fornecedor${inp('co.forn', '', 'maxlength="120" list="forn"')}</label><label>Número da factura${inp('co.fact', '', 'maxlength="60"')}</label></div>
      <datalist id="forn">${[...new Set(S.artigos.map(a => a.forn).filter(Boolean))].sort().map(f => `<option value="${esc(f)}">`).join('')}</datalist>
      ${Object.entries(G).sort().map(([g, X]) => `<div class="pd"><h3>${esc(g.replace(/^\S+\s/, ''))}</h3>${X.map(({ l, p }) => `<div class="ln ed" data-compra="${l.id}"><div><b>${esc(l.nome)}</b>${p.urgente ? ' <span class="pill c">Urgente</span>' : ''}<br><span class="sm n">Comprar <b>${qu(falta(l), l)}</b>${comprado(l) ? ` (de ${qu(l.apr, l)} aprovados)` : ''}. Pedido n.º ${p.num}, ${esc(p.destino)}${p.para ? ', para ' + Etq.dt(p.para) : ''}.</span><br><span class="sm muted" data-conta></span></div>
        <div class="cx"><label class="lb">Comprado (${un(l)})${inp('cq.' + l.id, '', dec)}</label><label class="lb">Total pago (MT)${inp('cv.' + l.id, '', dec)}</label><button type="button" class="btn" data-fechar="${l.id}">Não comprar</button></div>
        <label class="lb lg" data-mot hidden>Passa o que foi aprovado. Motivo${inp('cm.' + l.id, '', 'maxlength="300"')}</label></div>`).join('')}</div>`).join('')}</section>
      <div class="fixo"><span id="co-tot"></span><button type="button" class="btn primary" data-comprar>Registar compra</button></div>`;
  },
  armazem() {
    const T = fila.entregar(), E = fila.entrar();
    return `<section><div class="row"><h2>Entregar à cozinha, ao bar e à loja</h2>${S.etq.pode ? '<button type="button" class="btn" data-lerq="">Ver uma etiqueta</button>' : ''}</div>${T.length ? T.map(p => `<div class="pd">${cab(p)}${p.linhas.map(l => `<div class="ln ed"><div><b>${esc(l.nome)}</b><br><span class="sm">Pedido: <b>${qu(l.ped, l)}</b>. <span class="muted">${stock(l.s, l)}</span></span>${lidasL(l)}</div><div class="cx"><label class="lb">Enviar (${un(l)})${inp('en.' + l.id, q(l.ped), dec)}</label></div></div>`).join('')}
        <label class="lb">Nota (se for preciso)${inp('enn.' + p.id, '', 'maxlength="300"')}</label><div class="actions">${S.etq.pode ? `<button type="button" class="btn" data-lerq="${p.id}">Ler etiquetas</button>` : ''}<button type="button" class="btn primary" data-entregar="${p.id}">Enviar</button>${p.linhas.some(l => Number((l.s || {})['Armazém'] || 0) < l.ped) ? `<button type="button" class="btn" data-falta="${p.id}">Pedir a compra do que falta</button>` : ''}</div></div>`).join('') : vazio('Não há pedidos ao armazém.')}</section>
    ${fila.retidos().length ? `<section><h2>À espera da supervisão</h2><p class="muted">Têm quantidades fora do normal. Só se preparam depois de confirmados.</p>${fila.retidos().map(p => `<div class="ln"><div><b>${esc(p.destino)}, pedido n.º ${p.num}</b><br><span class="sm muted">Por ${esc(p.por)}, ${quando(p.em)}</span></div></div>`).join('')}</section>` : ''}
    ${fila.transito().length ? `<section><h2>Enviado, à espera de quem recebe</h2>${fila.transito().map(p => `<div class="ln"><div><b>${esc(p.destino)}, pedido n.º ${p.num}</b><br><span class="sm muted">${p.linhas.filter(l => l.ent > 0).map(l => esc(l.nome) + ' ' + qu(l.ent, l)).join('; ')}</span></div><div>${espera(p)}</div></div>`).join('')}</section>` : ''}
      <section><h2>Confirmar a entrada das compras</h2>${E.length ? E.map(entrada).join('') : vazio('Não há compras por dar entrada.')}</section>`;
  },
  receber() {
    const P = fila.receber(); return `<section><h2>Confirmar o que chegou</h2><p class="muted">Conte ou pese antes de confirmar. Se chegou uma quantidade diferente, corrija e escreva o motivo.</p>${P.length ? P.map(p => `<div class="pd">${cab(p)}${p.linhas.filter(l => l.ent > 0).map(l => `<div class="ln ed"><div><b>${esc(l.nome)}</b><br><span class="sm">Enviado: <b>${qu(l.ent, l)}</b></span></div><div class="cx"><label class="lb">Chegou (${un(l)})${inp('rc.' + l.id, q(l.ent), dec)}</label></div></div>`).join('')}
      <label class="lb">Motivo, se houver diferença${inp('rcn.' + p.id, '', 'maxlength="300"')}</label><div class="actions"><button type="button" class="btn primary" data-receber="${p.id}">Confirmar a recepção</button></div></div>`).join('') : vazio('Não há entregas por confirmar.')}</section>`;
  },
  bar() {
    if (!S.bar.ver) { const F = fila.minimo(); return `<section><h2>Sugestões para o bar</h2><p class="muted">Artigos que convém pedir ao armazém e a quantidade sugerida. Pode mudar as quantidades antes de enviar.</p>${F.length ? `${F.map(x => `<div class="ln"><div><b>${esc(x.nome)}</b><br><span class="sm muted">No armazém: ${x.ha ? 'há' : 'não há'}.</span></div><div class="n" style="text-align:right"><span class="sm muted">Sugestão</span><br><b>${qu(x.sug, x)}</b></div></div>`).join('')}<div class="actions"><button type="button" class="btn primary" data-repor>Preparar pedido ao armazém</button></div>` : vazio('De momento não há sugestões.')}</section>`; }
    const B = S.bar.itens, F = fila.minimo(), so = V.bv === 'min', b = chave(V.bb).split(/\s+/).filter(Boolean), L = (so ? F : B).filter(x => b.every(k => chave(x.nome).includes(k))), G = {}, na = F.filter(x => x.ha).length; L.forEach(x => (G[x.cat] ||= []).push(x));
    return `<section><h2>Saldos do bar</h2><p class="muted">Última contagem do bar, menos o que se vendeu e mais o que se recebeu desde então. Sem contagem nos últimos 7 dias, vale o saldo do Loyverse. Cada venda abate em cerca de meia hora.</p>
    ${F.length ? `<div class="pd"><h3>${F.length === 1 ? '1 artigo abaixo' : F.length + ' artigos abaixo'} do mínimo</h3><p>${na ? (na === 1 ? 'Há 1 no armazém.' : 'Há ' + na + ' no armazém.') : 'O armazém não tem nenhum.'}</p><div class="actions"><button type="button" class="btn primary" data-repor>Preparar pedido ao armazém</button></div></div>` : ''}
    <div class="seg"><button type="button" class="btn" data-bver="" aria-pressed="${!so}">Todos (${B.length})</button><button type="button" class="btn" data-bver="min" aria-pressed="${so}">Abaixo do mínimo (${F.length})</button></div>
    <div class="cp"><label>Procurar<input type="search" id="buscaBar" value="${esc(V.bb)}" autocomplete="off"></label></div>
    ${Object.entries(G).map(([g, X]) => `<h3 style="margin-top:18px">${esc(catN(g))}</h3>${X.map(x => `<div class="ln"><div><b>${esc(x.nome)}</b><br><span class="sm muted">${x.min > 0 ? `Mínimo ${qu(x.min, x)}, ideal ${q(x.ideal)}. ` : ''}No armazém: ${x.ha ? 'há' : 'não há'}.${x.pend > 0 ? ` A caminho: ${qu(x.pend, x)}.` : ''}<br>${x.cem ? `Contado em ${quando(x.cem)}${x.onde ? ': ' + x.onde.map(o => esc(nomeLoc(o.l)) + ' ' + q(o.q)).join(', ') : ''}.` : 'Ainda sem contagem recente.'}</span></div><div class="n" style="text-align:right">${x.atual < 0 ? '<span class="pill c">Saldo por acertar</span>' : `<b>${qu(x.atual, x)}</b>${x.baixo ? '<br><span class="pill w">Repor</span>' : ''}`}</div></div>`).join('')}`).join('') || vazio('Nenhum artigo.')}</section>`;
  },
  abertas() {
    const G = {}, P = S.abertas.filter(x => x.pode), D = {}, us = { cocktails: 'Cocktails', copo: 'Copo, cálice ou shot', ambos: 'Cocktails e copo' }; const jl = new Set(S.bar.itens.map(x => x.v)); [...S.bar.itens, ...S.artigos.filter(x => x.bar && x.ha && !jl.has(x.v))].filter(x => /^(3L|1B-08|1B-09|1B-10|9Z-01)/.test(x.cat)).sort((a, b) => a.cat < b.cat ? -1 : a.cat > b.cat ? 1 : a.nome.localeCompare(b.nome)).forEach(x => (G[x.cat] ||= []).push(x)); S.abertas.forEach(x => (D[x.dia] ||= []).push(x));
    const est = x => ({ registada: '<span class="pill w">Por confirmar</span>', confirmada: `<span class="pill ok">Confirmada por ${esc(x.visto)}</span>`, recusada: `<span class="pill c">Recusada por ${esc(x.visto)}</span>` }[x.estado]), li = (x, b) => `<div class="ln"><div><b>${x.qtd} x ${esc(x.nome)}</b><br><span class="sm muted">${us[x.uso]}. Por ${esc(x.por)}, ${quando(x.em)}.${x.nota ? ' Motivo: ' + esc(x.nota) : ''}</span></div><div class="cx">${b}</div></div>`;
    return `${P.length ? `<section><h2>Por confirmar</h2><p class="muted">Veja as garrafas no bar antes de confirmar.</p>${P.map(x => li(x, `<button type="button" class="btn primary" data-gconf="${x.id}">Confirmar</button><button type="button" class="btn" data-grec="${x.id}">Recusar</button>`)).join('')}</section>` : ''}
    <section><h2>Registar garrafa aberta</h2><p class="muted">Registe no momento em que abre a garrafa. A supervisora do turno confirma.</p><div class="cp"><label>Garrafa<select id="g-v"><option value="">Escolher</option>${Object.entries(G).map(([g, X]) => `<optgroup label="${esc(catN(g))}">${X.map(x => `<option value="${esc(x.v)}"${V.r['g.v'] === x.v ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <label>Quantas${inp('g.n', '1', 'inputmode="numeric" autocomplete="off"')}</label><label>Para quê<select id="g-u">${Object.entries({ '': 'Escolher', ...us }).map(([k, t]) => `<option value="${k}"${(V.r['g.u'] || '') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div><div class="actions"><button type="button" class="btn primary" data-gabre>Registar</button></div></section>
    <section><h2>Registos dos últimos dias</h2>${Object.keys(D).length ? Object.entries(D).sort((a, b) => a[0] < b[0] ? 1 : -1).map(([d, X]) => `<div class="pd"><header><h3>${Etq.dt(d)}</h3><span class="sm muted">${soma(X.filter(x => x.estado !== 'recusada'), 'qtd') === 1 ? '1 garrafa' : soma(X.filter(x => x.estado !== 'recusada'), 'qtd') + ' garrafas'}</span></header>${X.map(x => li(x, est(x) + (x.meu && x.estado === 'registada' ? `<button type="button" class="btn sm" data-ganula="${x.id}">Anular</button>` : ''))).join('')}</div>`).join('') : vazio('Ainda não há garrafas registadas.')}</section>`;
  },
  contagem() {
    const C = V.ct, B = S.bar.itens, mo = (k, t) => `<button type="button" class="btn" data-mom="${k}" aria-pressed="${C.m === k}">${t}</button>`, H = S.bar.contagens;
    if (C.m && V.cl) { const g = gruposC().find(x => x.k === V.cl); if (g) return V.ce ? escolheBeb(g) : dentroDe(g); V.cl = ''; V.ce = null; }
    const G = gruposC(), sem = G.find(g => g.k === '_'), zona = z => { const X = G.filter(g => g.zona === z); return X.length ? `<div class="sala"><h3>${z}</h3><div class="moveis">${X.map(movel).join('')}</div></div>` : ''; };
    return `<section><h2>Contagem física do bar</h2><p class="muted">Todos os dias, na abertura e no fecho. Toque em cada geleira ou prateleira e conte o que está lá dentro; a página soma. Pode parar e continuar no mesmo aparelho.</p><div class="seg">${mo('abertura', 'Abertura')}${mo('fecho', 'Fecho')}</div>
    ${C.m ? zona('Bar') + zona('Sala VIP') + (sem ? `<div class="pd"><header><h3>${sem.X.length === 1 ? '1 bebida ainda sem local' : sem.X.length + ' bebidas ainda sem local'}</h3><span class="sm muted">${contadosG(sem)}</span></header><p>Abra a geleira ou a prateleira onde estão e escolha-as lá. Só é preciso uma vez.</p><div class="actions"><button type="button" class="btn" data-abre="_">Ver a lista</button></div></div>` : '') + `<label class="lb" style="margin-top:12px">Nota (se for preciso)<input id="ct-nota" maxlength="300" value="${esc(C.nota || '')}"></label>` : vazio('Escolha Abertura ou Fecho para começar.')}</section>
    <section><h2>Contagens feitas</h2>${H.length ? H.map(c => `<div class="pd"><header><h3>${c.momento === 'abertura' ? 'Abertura' : 'Fecho'} de ${Etq.dt(c.dia)}</h3><span class="sm muted">${esc(c.por)}, ${quando(c.em)}</span></header><p class="sm">${c.n} de ${c.previstos} artigos contados.${c.nota ? ' ' + esc(c.nota) : ''}</p>
      ${c.dif ? c.dif.length ? `<details><summary>${c.dif.length === 1 ? '1 diferença' : c.dif.length + ' diferenças'} face ao Loyverse, ${mt(soma(c.dif, 'valor'))}</summary>${c.dif.map(d => `<div class="ln"><div>${esc(d.nome)}<br><span class="sm muted">Contado ${qu(d.contado, d)}, no Loyverse ${qu(d.esperado, d)}</span></div><div class="n ${d.contado < d.esperado ? 'cr' : ''}" style="text-align:right"><b>${d.contado > d.esperado ? '+' : ''}${qu(d.contado - d.esperado, d)}</b><br><span class="sm">${mt(d.valor)}</span></div></div>`).join('')}</details>` : '<p>Sem diferenças face ao Loyverse.</p>' : ''}</div>`).join('') : vazio('Ainda não há contagens.')}</section>
    ${C.m ? `<div class="fixo"><span id="ct-tot">${contados(B)}</span><button type="button" class="btn primary" data-contar>Guardar contagem</button></div>` : ''}`;
  },
  alertas() {
    const P = fila.alertas(), O = S.pedidos.filter(p => p.alerta && !p.lib).slice(0, 10);
    return `<section><h2>Pedidos do bar fora do normal</h2><p class="muted">Só seguem para o armazém depois de confirmados aqui. Pode corrigir as quantidades.</p>${P.length ? P.map(p => `<div class="pd">${cab(p)}${[...p.linhas].sort((a, b) => (b.alerta ? 1 : 0) - (a.alerta ? 1 : 0)).map(l => `<div class="ln ed"><div><b>${esc(l.nome)}</b>${l.alerta ? `<br><span class="sm av">${esc(l.alerta)}.</span>` : ''}<br><span class="sm muted">Recomendado: ${qu(l.sug, l)}. ${stock(l.s, l)}</span></div><div class="cx"><label class="lb">Pedir (${un(l)})${inp('al.' + l.id, q(l.ped), dec)}</label></div></div>`).join('')}<div class="actions"><button type="button" class="btn primary" data-liberta="${p.id}">Confirmar e enviar ao armazém</button><button type="button" class="btn" data-recusa="${p.id}">Recusar</button></div></div>`).join('') : vazio('Não há pedidos à espera.')}</section>
    ${O.length ? `<section><h2>Alertas anteriores</h2>${O.map(p => `<details class="pd"><summary><b>Pedido n.º ${p.num}</b> <span class="sm muted">${esc(p.por)}, ${quando(p.em)}. ${p.retido ? 'À espera de outra pessoa' : p.estado === 'rejeitado' ? 'Recusado por ' + esc(p.al_por) : 'Confirmado por ' + esc(p.al_por)}</span></summary>${p.linhas.filter(l => l.alerta).map(l => `<div class="ln"><div>${esc(l.nome)}<br><span class="sm muted">${esc(l.alerta)}.</span></div><div class="n"><b>${qu(l.ped, l)}</b></div></div>`).join('')}</details>`).join('')}</section>` : ''}`;
  },
  limites() {
    const f = S.bar.fortes, n = Object.keys(V.lim).length;
    return `<section><h2>Mínimo e ideal de cada bebida</h2><p class="muted">Abaixo do mínimo, a bebida entra sozinha no pedido do bar, com a quantidade que falta para o ideal. O ideal tem de caber nas geleiras.</p>
      <p class="sm muted">Os valores com a marca Proposta saem das vendas dos últimos 28 dias, já com baldes, cocktails e doses, e acompanham as vendas. Os que escrever aqui ficam fixos.</p>
      <div class="cp"><label>Procurar<input type="search" id="buscaLim" value="${esc(V.lb)}" autocomplete="off"></label></div><div id="resLim"></div></section>
      <section><h2>Como se calcula a proposta</h2><p class="muted">Dia forte: o consumo que só um em cada dez dias ultrapassa.</p><div class="cp"><label>Mínimo (dias fortes)<input id="f-min" value="${q(f.min)}" ${dec}></label><label>Ideal (dias fortes)<input id="f-ideal" value="${q(f.ideal)}" ${dec}></label><button type="button" class="btn" data-fortes>Guardar</button></div></section>
      <section><h2>Locais do bar e da sala VIP</h2><p class="muted">Aparecem na contagem, por esta ordem. O desenho sai do nome: geleira, prateleira, congelador, underbar ou vinho.</p>${[...S.bar.locais, { id: '', nome: '', zona: 'Bar', activo: true }].map(l => `<div class="ln ed" data-loc="${esc(l.id)}"><label class="lb">${l.id ? 'Nome' : 'Novo local'}<input data-ln maxlength="50" value="${esc(l.nome)}" style="width:100%;text-align:left"></label><div class="cx"><label class="lb">Zona<select data-lz>${['Bar', 'Sala VIP'].map(z => `<option${z === l.zona ? ' selected' : ''}>${z}</option>`).join('')}</select></label>${l.id ? `<label class="ck"><input type="checkbox" data-la${l.activo ? ' checked' : ''}>Em uso</label>` : ''}<button type="button" class="btn" data-lgrava>${l.id ? 'Guardar' : 'Juntar'}</button></div></div>`).join('')}</section>
      <div class="fixo"><span id="lim-n">${n === 1 ? '1 alteração' : n + ' alterações'}</span><button type="button" class="btn primary" data-lgua${n ? '' : ' disabled'}>Guardar mínimos e ideais</button></div>`;
  },
  porcoes() {
    const o = S.por, P = V.p, A1 = {}; o.padroes.forEach(x => A1[x.v] = x); const a = A1[P.v], lote = o.lotes.find(l => String(l.id) === String(P.lote || '')), L = o.padroes.filter(x => x.v === P.v), hoje = hojeS();
    const nLote = l => `${A1[l.v].artigo}: ${qu(l.resta, A1[l.v])}, entrada de ${Etq.dt(l.entrada)}${l.validade ? ', validade ' + Etq.dt(l.validade) : ''}`, bons = o.lotes.filter(l => A1[l.v] && !(l.validade && l.validade < hoje));
    return `<section><h2>Fazer porções</h2>${!o.padroes.length ? vazio('Ainda não há porções definidas. ' + (S.eu.gestor ? 'Defina-as em Definições, Padrões das porções.' : 'A gerência define-as em Definições.')) : `
      <label class="lb">O que vai porcionar<select id="p-src"><option value="">Escolher</option>${bons.length ? `<optgroup label="Entradas no armazém">${bons.map(l => `<option value="l:${l.id}"${lote === l ? ' selected' : ''}>${esc(nLote(l))}</option>`).join('')}</optgroup>` : ''}<optgroup label="Outro stock, sem entrada registada">${Object.values(A1).map(x => `<option value="v:${esc(x.v)}"${!lote && P.v === x.v ? ' selected' : ''}>${esc(x.artigo)}</option>`).join('')}</optgroup></select></label>
      ${a ? `<div class="pd" id="p-form"><h3>${esc(a.artigo)}</h3><p class="sm muted">${lote ? 'Restam ' + qu(lote.resta, a) + ' desta entrada.' : stock(a.s, a)}</p>
        <div class="cp">${a.peso ? '' : `<label>Unidades usadas<input data-p="qtd" value="${esc(P.qtd || '')}" ${dec}></label>`}<label>Peso bruto, antes de porcionar (kg)<input data-p="bruto" value="${esc(P.bruto || '')}" ${dec}></label></div>
        ${L.map(x => { const y = (P.L ||= {})[x.id] || {}; return `<div class="ln ed" data-pad="${x.id}"><div><b>${esc(x.nome)}</b><br><span class="sm muted">${q(x.g)} g cada. Desperdício até ${q(x.max)}%.</span></div>
          <div class="cx"><label class="lb">Porções<input data-pl="d" inputmode="numeric" autocomplete="off" value="${esc(y.d || '')}"></label><label class="lb">Peso total (kg)<input data-pl="kg" value="${esc(y.kg || '')}" ${dec}></label><label class="lb">Vão para<select data-pl="s">${x.val && x.frio ? '<option value="">Escolher</option>' : ''}${x.val ? `<option value="c"${y.s === 'c' ? ' selected' : ''}>Congelador (${dizP(x.val)})</option>` : ''}${x.frio ? `<option value="r"${y.s === 'r' ? ' selected' : ''}>Frigorífico (${dizP(x.frio)})</option>` : ''}</select></label><label class="lb">Validade<input type="date" class="dt" data-pl="v" min="${hoje}" value="${esc(y.v || '')}"></label></div></div>`; }).join('')}
        <div class="cp"><label>Aproveitado para outro uso (kg), como ossos ou aparas<input data-p="aprov" value="${esc(P.aprov || '')}" ${dec}></label></div>
        <div id="p-conta"></div><label class="ck"><input type="checkbox" id="p-conf"${P.conf ? ' checked' : ''}><span id="p-conft"></span></label>
        <label class="lb" id="p-mot" hidden>Passa o desperdício máximo. Motivo<input data-p="motivo" maxlength="300" value="${esc(P.motivo || '')}"></label>
        <div class="actions"><button type="button" class="btn primary" data-porcionar>Guardar e imprimir etiquetas</button><button type="button" class="btn" data-plimpa>Limpar</button></div></div>` : ''}`}</section>
      ${o.feitos.length ? `<section><h2>Porções dos últimos 45 dias</h2>${o.feitos.map(f => `<div class="pd"><header><h3>${esc(f.nome)}</h3><span class="sm muted">n.º ${f.num}, ${quando(f.em)}, ${esc(f.por)}</span></header>
        <p class="n sm">Bruto <b>${q(f.bruto)} kg</b>${f.peso ? '' : ` (${q(f.qtd)} un)`}, porcionado <b>${q(f.porc)} kg</b>${f.aprov ? `, aproveitado <b>${q(f.aprov)} kg</b>` : ''}, desperdício <b class="${f.acima ? 'av' : ''}">${q(f.desp)} kg (${pc(f.desp, f.bruto)})</b>.${f.motivo ? ' Motivo: ' + esc(f.motivo) : ''}</p>
        ${f.porcoes.map(x => `<div class="ln"><div><b>${x.doses} x ${esc(x.nome)}</b><br><span class="sm muted">${q(x.kg)} kg, ${x.cons === 'c' ? 'congelador' : 'frigorífico'}, validade ${Etq.dt(x.validade)}${f.custo ? `. Cerca de ${pu(f.custo * x.kg / f.porc / x.doses)} por porção` : ''}</span></div><div class="cx"><button type="button" class="btn" data-petq="${f.id}|${x.id}">Etiquetas</button></div></div>`).join('')}
        ${(f.meu || S.eu.gestor) && !f.lv ? `<div class="actions"><button type="button" class="btn" data-panula="${f.id}">Anular registo</button></div>` : ''}</div>`).join('')}</section>` : ''}`;
  },
  pedidos() {
    const F = { abertos: 'Em curso', fechados: 'Terminados' }, P = S.pedidos.filter(p => ['pedido', 'revisto', 'aprovado', 'enviado'].includes(p.estado) === (V.ver === 'abertos'));
    return `<section><h2>Pedidos</h2><div class="seg">${Object.entries(F).map(([k, t]) => `<button type="button" class="btn" data-ver="${k}" aria-pressed="${V.ver === k}">${t}</button>`).join('')}</div>${V.ver === 'fechados' ? '<p class="sm muted">Dos últimos 45 dias.</p>' : ''}
      ${P.length ? P.map(p => `<div class="pd">${cab(p)}${p.linhas.map(l => `<div class="ln"><div>${esc(l.nome)}${l.prop_nota ? `<br><span class="sm muted">${esc(l.prop_nota)}</span>` : ''}${l.fecho ? `<br><span class="sm muted">${esc(l.fecho)}</span>` : ''}</div><div class="n sm" style="text-align:right">${situacao(l, p)}</div></div>`).join('')}
        ${['pedido', 'revisto'].includes(p.estado) && (p.meu || S.eu.gestor) ? `<div class="actions"><button type="button" class="btn" data-anular="${p.id}">Anular pedido</button></div>` : ''}</div>`).join('') : vazio(V.ver === 'abertos' ? 'Não há pedidos em curso.' : 'Ainda não há pedidos terminados.')}</section>`;
  },
  entradas() {
    const E = linhasC(c => c.entrada).flatMap(x => x.c.lotes.filter(o => o.qtd > 0).map(o => ({ ...x, o }))).sort((a, b) => b.o.id - a.o.id), T = S.pedidos.filter(p => p.estado === 'entregue' && !p.lv);
    const porL = E.filter(x => !x.o.lv), D = S.por.feitos.filter(f => f.peso && f.desp > 0 && !f.lv);
    return `<section><h2>Impressora de etiquetas</h2><p id="imp">${impressora()}</p></section>
      ${porL.length || T.length || D.length ? `<section><h2>Por lançar no Loyverse</h2><p class="muted">Esta página ainda não escreve no Loyverse. Lance lá cada movimento e marque aqui, para o stock bater certo.</p>
      ${porL.map(x => `<div class="ln"><div><b>${esc(x.l.nome)}</b><br><span class="sm muted">Entrada de ${Etq.dt(x.o.entrada)}, compra n.º ${x.p.num}. SKU ${esc(x.l.sku)}</span></div><div class="cx"><span class="n"><b>+${qu(x.o.qtd, x.l)}</b></span><button type="button" class="btn" data-lv="${x.o.id}">Lançado</button></div></div>`).join('')}
      ${T.map(p => `<div class="ln"><div><b>Armazém para ${esc(p.destino)} n.º ${p.num}</b><br><span class="sm muted">${p.linhas.filter(l => l.ent > 0).map(l => esc(l.nome) + ': saiu ' + qu(l.ent, l) + (l.receb != null && l.receb !== l.ent ? ', chegou ' + qu(l.receb, l) : '')).join('; ')}</span></div><div class="cx"><button type="button" class="btn" data-lvp="${p.id}">Lançado</button></div></div>`).join('')}
      ${D.map(f => `<div class="ln"><div><b>${esc(f.nome)}</b><br><span class="sm muted">Desperdício do porcionamento n.º ${f.num}, ${Etq.dt(f.dia)}. SKU ${esc(f.sku)}</span></div><div class="cx"><span class="n"><b>-${q(f.desp)} kg</b></span><button type="button" class="btn" data-lvd="${f.id}">Lançado</button></div></div>`).join('')}</section>` : ''}
      <section><h2>Entradas dos últimos 45 dias</h2>${E.length ? E.map(x => `<div class="ln"><div><b>${esc(x.l.nome)}</b><br><span class="sm muted">${qu(x.o.qtd, x.l)}, entrada ${Etq.dt(x.o.entrada)}, ${x.o.validade ? 'validade ' + Etq.dt(x.o.validade) : 'sem validade'}${x.c.ent_por ? ', registada por ' + esc(x.c.ent_por) : ''}${x.c.nota ? '. ' + esc(x.c.nota) : ''}</span></div><div class="cx"><button type="button" class="btn" data-reimp="${x.o.id}">Etiqueta</button></div></div>`).join('') : vazio('Ainda não há entradas.')}</section>`;
  },
  definicoes() {
    const G = S.equipa.filter(p => p.papeis.length), O = S.equipa.filter(p => !p.papeis.length), cx = (id, l) => Object.entries(PAP).map(([k, t]) => `<label class="ck"><input type="checkbox" data-pap="${id}" value="${k}"${l.includes(k) ? ' checked' : ''}>${t}</label>`).join('');
    return `<section><h2>Quem usa esta página</h2><p class="muted">Quem já está na equipa entra com o nome e o PIN de sempre. A gerência acede a tudo, mas só aprova quem tiver essa marca.</p>
      ${G.map(p => `<div class="ln ed"><div><b>${esc(p.nome)}</b><div class="row" style="gap:0 18px">${cx(p.id, p.papeis)}</div>${p.papeis.includes('requisitante') ? `<label class="lb" style="max-width:260px">Quem aprova os pedidos<select data-so="${p.id}"><option value="">Maria ou Dulce</option>${S.equipa.filter(o => o.id !== p.id && o.papeis.includes('aprovador')).map(o => `<option value="${o.id}"${o.id === p.so ? ' selected' : ''}>Só ${esc(o.nome)}</option>`).join('')}</select></label>` : ''}</div><div class="cx">${p.so_aqui ? `<label class="lb">Mudar o PIN<input type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" data-pin="${p.id}"></label>` : ''}<button type="button" class="btn" data-pessoa="${p.id}">Guardar</button></div></div>`).join('')}
      <div class="pd"><h3>Juntar uma pessoa</h3><div class="cp"><label>Quem<select id="np-id"><option value="">Pessoa nova</option>${(S.escala || []).length ? `<optgroup label="Da escala, ainda sem conta">${S.escala.map(p => `<option value="e:${esc(p.id)}">${esc(p.nome)} (${esc(p.funcao)})</option>`).join('')}</optgroup>` : ''}<optgroup label="Já com conta">${O.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</optgroup></select></label><label data-novo>Nome<input id="np-nome" maxlength="40" autocomplete="off"></label><label data-novo>PIN<input id="np-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></label></div>
      <div class="row" style="gap:0 18px;margin-top:6px">${cx('novo', ['requisitante'])}</div><p class="sm muted">PIN de 4 a 6 algarismos para quem só pede, de 6 para quem compra, trabalha no armazém ou aprova.</p><div class="actions"><button type="button" class="btn primary" data-pessoa="novo">Juntar</button></div></div></section>
      <section><h2>Etiquetas</h2><div class="cp"><label>Largura (mm)<input id="e-l" type="number" min="20" max="50" value="${S.config.etq_larg}"></label><label>Altura (mm)<input id="e-a" type="number" min="15" max="100" value="${S.config.etq_alt}"></label><button type="button" class="btn" data-etq>Guardar tamanho</button></div><div id="amostra"></div></section>
    <section><h2>Categorias</h2><p class="muted">O que se pode pedir, o que leva etiqueta e a validade proposta ao dar entrada.</p>${S.categorias.map((c, i) => linhaDef('cat', i, c.nome, c, `<label class="ck"><input type="checkbox" data-b${c.bar ? ' checked' : ''}>Controla-se no bar</label>`)).join('')}</section>
      <section><h2>Padrões das porções</h2><p class="muted">Para cada produto que se porciona: nome da porção, peso, desperdício máximo e validade. Só a gerência os muda.</p>
      ${S.por.padroes.map(x => `<div class="ln"><div><b>${esc(x.nome)}</b><br><span class="sm muted">${esc(x.artigo)}. ${q(x.g)} g, desperdício até ${q(x.max)}%${x.emb > 1 ? `, ${x.emb} por embalagem` : ''}. ${[x.val && 'Congelador ' + dizP(x.val), x.frio && 'frigorífico ' + dizP(x.frio)].filter(Boolean).join(', ')}</span></div><div class="cx"><button type="button" class="btn" data-pedita="${x.id}">Mudar</button><button type="button" class="btn" data-ptira="${x.id}">Tirar</button></div></div>`).join('')}
      <div class="cp"><label>Juntar porção: procurar o produto de origem<input type="search" id="buscaPad" value="${esc(V.pb)}" autocomplete="off" placeholder="Por exemplo, lombo"></label></div><div id="resPad"></div></section>
      <section><h2>Excepções por artigo</h2><p class="muted">Procure um artigo para o tratar de forma diferente da sua categoria ou para mudar o nome que sai na etiqueta.</p><div class="cp"><label>Nome ou SKU<input type="search" id="buscaDef" value="${esc(V.cb)}" autocomplete="off"></label></div><div id="resDef"></div></section>`;
  }
};
const linhaDef = (t, k, nome, c, extra) => `<div class="gr" data-def="${t}" data-id="${esc(k)}"><div>${esc(nome)}${extra || ''}</div><label class="ck"><input type="checkbox" data-c${c.compravel ? ' checked' : ''}>Compra-se</label><label class="ck"><input type="checkbox" data-e${c.etiqueta ? ' checked' : ''}>Etiqueta</label>${campoP('m', 'Congelado ou seco', c.validade)}${campoP('f', 'Refrigerado', c.frio)}</div>`;
const campoP = (k, t, p) => `<label class="lb">${t}<span class="pz"><input type="number" min="1" max="999" data-${k} value="${p ? parseInt(p, 10) : ''}"><select data-${k}u aria-label="Unidade"><option value="m">meses</option><option value="d"${p && p.endsWith('d') ? ' selected' : ''}>dias</option></select></span></label>`;
// ---------- lista da cozinha (KDS): tudo o que entra nos pratos, já à vista, com a quantidade ao lado ----------
const podeArea = () => S.eu.gestor || tem('requisitante') || arm() || tem(AREA === 'bar' ? 'barman' : 'cozinha');
const GCZ = [['carnes', 'Carnes', /^(9Z-03|2R-07)/], ['aves', 'Aves', /^(9Z-05|2R-08)/], ['peixe', 'Peixe e mariscos', /^(9Z-04|2R-09)/], ['queijos', 'Queijos e charcutaria', /^3L-0[78]/], ['fruta', 'Fruta e outros do bar', /^9Z-01/], ['bebidas', 'Bebidas para cozinhar', /^(1B-|3L-0[1-6])/], ['resto', 'Legumes, mercearia e outros', /./]];
const nomeCz = a => { const t = a.nome.replace(/^\s*stock\s+(de\s+)?/i, '').trim() || a.nome; return t.charAt(0).toUpperCase() + t.slice(1); };
const grupoCz = a => GCZ.find(g => g[2].test(a.cat))[0], ordCz = (a, b) => nomeCz(a).localeCompare(nomeCz(b), 'pt');
// ---------- pedido do bar: recomendado = ideal menos o que há (a conta é feita na base) ----------
const pedeBar = () => !!S.bar && V.carr.destino === 'Bar' && V.carr.tipo === 'transferencia', itBar = v => (S.bar ? S.bar.itens : []).find(x => x.v === v);
function semAuto() { const L = V.carr.linhas; Object.keys(L).forEach(v => { if (L[v].auto) delete L[v]; }); }
function prepara() { // junta sozinho o que está abaixo do mínimo; o que a pessoa mudou ou tirou não volta atrás
  const c = V.carr; if (!pedeBar()) return semAuto(); if (!c.tem || Date.now() - c.tem > 216e5) { c.tem = Date.now(); c.tirou = {}; } semAuto();
  fila.minimo().forEach(x => { if (x.sug > 0 && S.mapa[x.v] && !c.linhas[x.v] && !(c.tirou || {})[x.v]) c.linhas[x.v] = { q: q(x.sug), auto: 1 }; }); guarda();
}
const muito = (x, n) => x && n > Math.max((x.sug || 0) * 1.5, (x.sug || 0) + (/^1B-0[127] /.test(x.cat) ? 6 : 2));
function resultadosBar(b) {
  const B = S.bar.itens.filter(x => S.mapa[x.v]), F = B.filter(x => x.baixo), so = V.cz !== 'todas' && !b.length, L = b.length ? B.filter(x => b.every(k => chave(x.nome).includes(k))) : so ? F : B, G = {}; L.forEach(x => (G[x.cat] ||= []).push(x));
  const linha = x => { const c = V.carr.linhas[x.v] || {}; return `<div class="ln"><div><b>${esc(x.nome)}</b><br><span class="sm muted">No armazém: ${x.ha ? 'há' : 'não há'}.${S.bar.ver ? ` No bar: ${qu(x.atual, x)}${x.pend > 0 ? ', a caminho ' + qu(x.pend, x) : ''}. Mínimo ${q(x.min)}, ideal ${q(x.ideal)}.` : ''}</span></div><div class="cx"><div class="rec sm muted">Recomendado<b>${x.sug ? qu(x.sug, x) : '0'}</b></div><label class="lb">Pedir<input data-czq="${esc(x.v)}" aria-label="Quantidade de ${esc(x.nome)}" value="${esc(c.q || '')}" ${dec}></label></div></div>`; };
  return `${b.length ? '' : `<div class="seg"><button type="button" class="btn" data-cz="" aria-pressed="${so}">Abaixo do mínimo (${F.length})</button><button type="button" class="btn" data-cz="todas" aria-pressed="${!so}">Todas as bebidas (${B.length})</button></div>`}${L.length ? Object.entries(G).map(([g, X]) => `<h3 class="gcz">${esc(catN(g))}</h3><div class="cz">${X.map(linha).join('')}</div>`).join('') : vazio(b.length ? 'Nenhuma bebida com esse nome.' : 'Nada está abaixo do mínimo. Se precisar de alguma bebida, veja em Todas as bebidas.')}`;
}
const noPedido = () => { const L = Object.entries(V.carr.linhas).filter(([v]) => S.mapa[v]); return L.length ? L.map(([v, x]) => { const a = S.mapa[v], n = num(x.q); return `<div class="ln"><div><b>${esc(nomeCz(a))}</b>${!S.eu.sobar && V.carr.tipo === 'transferencia' && n > Number((a.s || {})['Armazém'] || 0) ? '<br><span class="sm av">Mais do que o stock do armazém no Loyverse.</span>' : ''}${pedeBar() && muito(itBar(v), n) ? `<br><span class="sm av">Muito acima do recomendado (${q(itBar(v).sug || 0)}).${S.bar.ver ? '' : ' A supervisora confirma antes de seguir para o armazém.'}</span>` : ''}</div><div class="cx"><b>${n > 0 ? qu(n, a) : 'Quantidade inválida'}</b><button type="button" class="btn" data-tira="${esc(v)}">Tirar</button></div></div>`; }).join('') : '<p class="muted">Ainda não escolheu artigos.</p>'; };
function resultadosCz(b) {
  const linha = a => `<div class="ln"><div><b>${esc(nomeCz(a))}</b><br><span class="sm muted">${stock(a.s, a)}${a.curso ? ` Já em compra: ${qu(a.curso, a)}.` : ''}</span></div><div class="cx"><label class="lb">${a.peso ? 'Quilos' : 'Unidades'}<input data-czq="${esc(a.v)}" aria-label="Quantidade de ${esc(nomeCz(a))}" value="${esc((V.carr.linhas[a.v] || {}).q || '')}" ${dec}></label></div></div>`, C = S.artigos.filter(a => a.coz).sort(ordCz);
  if (b.length) { const R = S.artigos.filter(a => { const n = chave(a.nome + ' ' + a.sku); return b.every(x => n.includes(x)); }).sort((x, y) => (y.coz ? 1 : 0) - (x.coz ? 1 : 0) || ordCz(x, y)); return R.length ? `<div class="cz">${R.slice(0, 60).map(linha).join('')}</div>${R.length > 60 ? `<p class="sm muted">Há mais ${R.length - 60}. Escreva mais letras.</p>` : ''}` : '<p class="muted" style="margin-top:10px">Nenhum artigo com esse nome. Os pratos não se podem pedir.</p>'; }
  if (!C.length) return vazio('A lista da cozinha ainda não foi copiada do Loyverse. Procure o artigo pelo nome.');
  const G = GCZ.map(([k, t]) => [k, t, C.filter(a => grupoCz(a) === k)]).filter(g => g[2].length), bt = (k, t, n) => `<button type="button" class="btn" data-cz="${k}" aria-pressed="${V.cz === k}">${t} (${n})</button>`;
  return `<div class="seg">${bt('', 'Todos', C.length)}${G.map(([k, t, X]) => bt(k, t, X.length)).join('')}</div>${G.filter(g => !V.cz || g[0] === V.cz).map(([, t, X]) => `<h3 class="gcz">${t}</h3><div class="cz">${X.map(linha).join('')}</div>`).join('')}`;
}
function resultados() {
  const b = chave(V.busca).split(/\s+/).filter(Boolean), el = $('res'); if (!el) return; if (pedeBar()) { el.innerHTML = resultadosBar(b); return; } if (AREA === 'cozinha') { el.innerHTML = resultadosCz(b); return; } if (!b.length) { el.innerHTML = ''; return; }
  const R = S.artigos.filter(a => { if (AREA === 'bar' && !a.bar) return false; const n = chave(a.nome + ' ' + a.sku); return b.every(x => n.includes(x)); });
  el.innerHTML = R.length ? R.slice(0, 30).map(a => `<div class="ln"><div><b>${esc(a.nome)}</b><br><span class="sm muted">${stock(a.s, a)}${a.curso ? ` Já pedido ou em compra: ${qu(a.curso, a)}.` : ''}</span></div><div class="cx"><button type="button" class="btn" data-junta="${esc(a.v)}"${V.carr.linhas[a.v] ? ' disabled' : ''}>${V.carr.linhas[a.v] ? 'No pedido' : 'Juntar'}</button></div></div>`).join('') + (R.length > 30 ? `<p class="sm muted">Há mais ${R.length - 30}. Escreva mais letras.</p>` : '')
    : '<p class="muted" style="margin-top:10px">Nenhum artigo com esse nome. Os pratos e outros artigos compostos não se podem pedir.</p>';
}
async function resultadosDef() {
  const c = $('amostra'); if (c) { c.innerHTML = ''; const x = Etq.desenha({ nome: 'Lombo de vaca', g: 850, por: S.eu.nome, entrada: hojeS(), validade: prazo(hojeS(), '6m'), cod: 'CNBEEXEMPLO' }, S.config.etq_larg, S.config.etq_alt, 8); x.className = 'etq'; c.appendChild(x); }
  const b = chave(V.cb).split(/\s+/).filter(Boolean); if (!b.length) { $('resDef').innerHTML = ''; return; }
  if (!S.todos) try { S.todos = await rpc('apr_artigos_lista', { p_todos: true }); } catch (e) { return toast(e.message); }
  if (!$('resDef')) return;
  $('resDef').innerHTML = S.todos.filter(a => { const n = chave(a.nome + ' ' + a.sku); return b.every(x => n.includes(x)); }).slice(0, 20).map(a => linhaDef('art', a.v, a.nome, { compravel: a.compra, etiqueta: a.etq, validade: a.val, frio: a.frio }, `<br><span class="sm muted">${esc(a.cat)}${a.proprio ? `. Tratado à parte. <button type="button" class="btn sm ghost" data-segue="${esc(a.v)}">Seguir a categoria</button>` : ''}</span>`) + `<div class="ln ed" style="border:0;padding-top:0"><label class="lb lg" style="grid-column:auto">Nome na etiqueta<input maxlength="60" value="${esc(a.etn || '')}" placeholder="${esc(Etq.limpo(a.nome))}"></label><div class="cx"><label class="ck"><input type="checkbox" data-xb${a.bar ? ' checked' : ''}>Bar</label><label class="lb">Mínimo no bar<input data-xm value="${a.bmin == null ? '' : q(a.bmin)}" ${dec} placeholder="Automático"></label><button type="button" class="btn" data-etnome="${esc(a.v)}">Guardar</button></div></div>`).join('') || '<p class="muted">Nenhum artigo com esse nome.</p>';
}
const pc = (a, b) => b > 0 ? String(Math.round(a / b * 1000) / 10).replace('.', ',') + '%' : '0%';
// contas do porcionamento: bruto, porções, aproveitado e o que sobra como desperdício
function contasP() {
  const P = V.p, L = S.por.padroes.filter(x => x.v === P.v), b = num(P.bruto), ap = P.aprov ? num(P.aprov) : 0, U = L.map(x => ({ x, y: (P.L || {})[x.id] || {} })).filter(z => z.y.d || z.y.kg);
  const kg = U.reduce((s, z) => s + (num(z.y.kg) || 0), 0), d = Math.round((b - kg - ap) * 1000) / 1000, max = Math.max(0, ...U.map(z => z.x.max)); return { b, ap, U, kg, d, max, ok: b > 0 && kg > 0 && !isNaN(ap) && d >= 0, passa: b > 0 && d / b * 100 > max };
}
function contaP() {
  if (!$('p-conta')) return; const c = contasP(), cf = $('p-conf'), mau = c.b > 0 && c.kg > 0 && !c.ok;
  $('p-conta').innerHTML = c.b > 0 && c.kg > 0 ? `<div class="tot"><span>Desperdício</span><span class="${mau || c.passa ? 'cr' : ''}">${mau ? 'Os pesos não batem certo' : q(c.d) + ' kg (' + pc(c.d, c.b) + ')'}</span></div><p class="sm muted">${mau ? 'As porções e o aproveitado pesam mais do que o bruto.' : `Bruto ${q(c.b)} kg, porções ${q(c.kg)} kg${c.ap ? `, aproveitado ${q(c.ap)} kg` : ''}. Máximo definido: ${q(c.max)}%.`}</p>` : '<p class="sm muted">Preencha o peso bruto e as porções para ver o desperdício.</p>';
  if (!c.ok || V.p.conf !== c.d) { V.p.conf = false; cf.checked = false; } cf.disabled = !c.ok; $('p-conft').textContent = c.ok ? 'Confirmo o desperdício de ' + q(c.d) + ' kg' : 'Confirmar o desperdício'; $('p-mot').hidden = !(c.ok && c.passa);
}
const valP = (x, s) => { const l = S.por.lotes.find(o => String(o.id) === String(V.p.lote || '')); let d = prazo(hojeS(), s === 'c' ? x.val : s === 'r' ? x.frio : ''); if (d && l && l.validade && l.validade < d && (s === 'r' || l.cons === 'c')) d = l.validade; return d; };
function escolheP(v, lote) { V.p = { v, lote: lote || '', L: {} }; S.por.padroes.filter(x => x.v === v).forEach(x => { const s = x.val && x.frio ? '' : x.val ? 'c' : 'r'; V.p.L[x.id] = { s, v: s ? valP(x, s) : '' }; }); }
const etqP = (f, L) => { const E = L.map(x => ({ porc: x.id, nome: Etq.limpo(x.nome), g: Math.round(x.kg * 1000 / x.doses * (x.emb || 1)), rotulo: 'Porção', por: f.por || S.eu.nome, entrada: f.dia, validade: x.validade, copias: Math.min(200, Math.ceil(x.doses / (x.emb || 1))) })); return E; };
async function resultadosPad() {
  const b = chave(V.pb).split(/\s+/).filter(Boolean), el = $('resPad'); if (!b.length) { el.innerHTML = ''; return; }
  if (!S.todos) try { S.todos = await rpc('apr_artigos_lista', { p_todos: true }); } catch (e) { return toast(e.message); } if (!$('resPad')) return;
  $('resPad').innerHTML = S.todos.filter(a => { const n = chave(a.nome + ' ' + a.sku); return b.every(x => n.includes(x)); }).slice(0, 15).map(a => `<div class="ln"><div><b>${esc(a.nome)}</b><br><span class="sm muted">${esc(a.cat)}</span></div><div class="cx"><button type="button" class="btn" data-pnovo="${esc(a.v)}">Definir porção</button></div></div>`).join('') || '<p class="muted">Nenhum artigo com esse nome.</p>';
}
function fichaPad(x) {
  U.openSheet(`<h3>${x.id ? 'Mudar a porção' : 'Nova porção'}</h3><p class="muted">${esc(x.artigo)}</p><div class="cp"><label style="grid-column:1/-1">Nome da porção, como sai na etiqueta<input id="pd-n" maxlength="60" value="${esc(x.nome || '')}" placeholder="Por exemplo, Bife de lombo 200 g"></label><label>Peso de cada porção (g)<input id="pd-g" ${dec} value="${x.g ? q(x.g) : ''}"></label><label>Desperdício máximo (%)<input id="pd-x" ${dec} value="${x.max != null ? q(x.max) : ''}"></label><label>Porções por embalagem<input id="pd-e" inputmode="numeric" value="${x.emb || 1}"></label></div>
    <p class="sm muted">Sai uma etiqueta por embalagem.</p><div class="cp" id="pd-v">${campoP('m', 'Validade no congelador', x.val)}${campoP('f', 'Validade no frigorífico', x.frio)}</div><div class="actions"><button type="button" class="btn" id="pd-c">Voltar</button><button type="button" class="btn primary" id="pd-ok">Guardar</button></div>`, () => {
    $('pd-c').onclick = U.closeSheet;
    $('pd-ok').onclick = async () => { const lp = k => { const n = parseInt($('pd-v').querySelector(`[data-${k}]`).value, 10); return n > 0 ? n + $('pd-v').querySelector(`[data-${k}u]`).value : ''; }, g = num($('pd-g').value), m = num($('pd-x').value), e = parseInt($('pd-e').value, 10);
      if (!(g > 0)) return toast('Indique o peso de cada porção, em gramas.'); if (isNaN(m)) return toast('Indique o desperdício máximo, em percentagem.');
      if (await grava('apr_porcionar', 'padrao', { id: x.id || '', v: x.v, nome: $('pd-n').value, g, max: m, emb: e > 0 ? e : 1, val: lp('m'), frio: lp('f') }, 'Porção guardada.')) { U.closeSheet(); V.pb = ''; render(); } };
  });
}
const revisao = p => `<div class="pd">${cab(p)}${p.linhas.map(l => `<div class="ln ed"><div><b>${esc(l.nome)}</b><br><span class="sm">Pedido: <b>${qu(l.ped, l)}</b>. <span class="muted">${stock(l.s, l)}${porLancar(l)}</span></span></div><div class="cx"><label class="lb">Proposta (${un(l)})${inp('rq.' + l.id, q(l.prop ?? l.ped), dec)}</label><label class="lb">Porquê, se mudar${inp('rn.' + l.id, l.prop_nota, 'maxlength="200" style="width:200px;text-align:left"')}</label></div></div>`).join('')}
  <label class="lb">Nota para quem aprova${inp('rnn.' + p.id, p.rev_nota, 'maxlength="500"')}</label><div class="actions"><button type="button" class="btn primary" data-rever="${p.id}">Enviar para aprovação</button></div></div>`;
const porLancar = l => { const n = linhasC((c, m) => m.v === l.v && c.entrada).flatMap(x => x.c.lotes).filter(o => !o.lv).reduce((s, o) => s + Number(o.qtd), 0); return n ? ` Entrado e por lançar no Loyverse: ${qu(n, l)}.` : ''; };
function aprovacao(p) {
  const prop = l => l.prop ?? l.ped, v = l => (num(val('aq.' + l.id, q(prop(l)))) || 0) * l.custo;
  return `<div class="pd" data-aprov="${p.id}">${cab(p)}${p.ded ? '<p class="av">Pedido reservado à sua aprovação.</p>' : ''}${p.linhas.map(l => { const outros = S.pedidos.filter(o => o.id !== p.id && o.tipo === 'compra' && ['pedido', 'revisto', 'aprovado'].includes(o.estado) && o.linhas.some(m => m.v === l.v && !m.fechada)).map(o => 'n.º ' + o.num);
    return `<div class="ln ed"><div><b>${esc(l.nome)}</b><br><span class="sm n">Pedido <b>${qu(l.ped, l)}</b>${l.prop != null ? `, proposta da aprovisionista <b class="${l.prop !== l.ped ? 'av' : ''}">${qu(l.prop, l)}</b>` : ''}${l.prop_nota ? ' (' + esc(l.prop_nota) + ')' : ''}.</span><br><span class="sm n">${stock(l.s, l)}${porLancar(l)}</span>${outros.length ? `<br><span class="sm av">Também na compra ${outros.join(', ')}.</span>` : ''}<br><span class="sm muted" data-vl="${l.id}">${l.custo ? `${pu(l.custo)} por ${un(l)}, cerca de ${mt(v(l))}` : 'Sem custo no Loyverse'}</span></div>
      <div class="cx"><label class="lb">Aprovar (${un(l)})${inp('aq.' + l.id, q(prop(l)), dec)}</label></div></div>`; }).join('')}
    <div class="tot"><span>Total estimado</span><span data-tot>${mt(p.linhas.reduce((s, l) => s + v(l), 0))}</span></div><label class="lb" style="margin-top:10px">Nota (se for preciso)${inp('an.' + p.id, '', 'maxlength="500"')}</label>
    <div class="actions">${p.bloq ? `<p class="av">${esc(p.bloq)}</p>` : `<button type="button" class="btn primary" data-aprova="${p.id}">Aprovar</button><button type="button" class="btn" data-rejeita="${p.id}">Rejeitar</button>`}</div></div>`;
}
function entrada({ c, l, p }) {
  const a = S.mapa[l.v] || {}, L = V.lotes[c.id] ||= [{ q: q(c.qtd), v: a.val && a.frio ? '' : prazo(hojeS(), a.val || a.frio) }];
  return `<div class="pd" data-ent="${c.id}"><header><h3>${esc(l.nome)}</h3><span class="sm muted">Compra n.º ${p.num}</span></header><p class="sm n">Comprado: <b>${qu(c.qtd, l)}</b>${c.forn ? ' em ' + esc(c.forn) : ''}${c.fact ? ', factura ' + esc(c.fact) : ''}, por ${esc(c.por)}, ${quando(c.em)}.</p>
    ${L.map((x, i) => `<div class="cp"><label>Entrou (${un(l)})<input data-lq="${i}" value="${esc(x.q)}" ${dec}></label>${a.val && a.frio ? `<label>Vai para<select data-ls="${i}"><option value="">Escolher</option><option value="c"${x.s === 'c' ? ' selected' : ''}>Congelador (${dizP(a.val)})</option><option value="r"${x.s === 'r' ? ' selected' : ''}>Frigorífico (${dizP(a.frio)})</option></select></label>` : ''}<label>Validade<input type="date" data-lv-d="${i}" min="${hojeS()}" value="${esc(x.v)}"></label><label>Etiquetas a imprimir<input type="number" min="0" max="200" data-le="${i}" value="${esc(x.n ?? (a.etq ? 1 : 0))}"></label>${i ? `<button type="button" class="btn" data-ltira="${i}">Tirar esta data</button>` : ''}</div>`).join('')}
    <p class="sm muted">Se a embalagem trouxer data do fabricante, vale a que acabar primeiro.</p>
    <label class="lb" style="margin-top:8px">Se entrou uma quantidade diferente, porquê${inp('ne.' + c.id, '', 'maxlength="300"')}</label>
    <div class="actions"><button type="button" class="btn primary" data-entrada="${c.id}">Confirmar a entrada</button>${S.por.padroes.some(x => x.v === l.v) ? `<button type="button" class="btn" data-entporc="${c.id}">Confirmar e porcionar</button>` : ''}<button type="button" class="btn" data-lmais="${c.id}">Outra data de validade</button><button type="button" class="btn" data-anc="${c.id}">Corrigir a compra</button></div></div>`;
}
function situacao(l, p) {
  if (p.tipo === 'transferencia') return `Pedido <b>${qu(l.ped, l)}</b>${l.ent != null ? `, enviado <b class="${l.ent !== l.ped ? 'av' : ''}">${qu(l.ent, l)}</b>` : ''}${l.receb != null ? `, recebido <b class="${l.receb !== l.ent ? 'av' : ''}">${qu(l.receb, l)}</b>` : ''}`;
  const e = l.compras.flatMap(c => c.lotes).reduce((s, o) => s + Number(o.qtd), 0);
  return [`Pedido <b>${qu(l.ped, l)}</b>`, l.prop != null && l.prop !== l.ped ? `proposta <b>${qu(l.prop, l)}</b>` : '', l.apr != null ? `aprovado <b>${qu(l.apr, l)}</b>` : '', l.compras.length ? `comprado <b>${qu(comprado(l), l)}</b>${S.eu.precos ? ' por ' + mt(soma(l.compras, 'valor')) : ''}` : '', e ? `entrou <b>${qu(e, l)}</b>` : ''].filter(Boolean).join('<br>');
}
const listaTexto = L => 'Lista de compras do Clube Náutico, ' + Etq.dt(hojeS()) + '\n\n' + L.map(({ l, p }) => `${l.nome}: ${qu(falta(l), l)}${p.urgente ? ' (urgente)' : ''}`).join('\n');
// conta de cada linha da compra: preço unitário, comparação com o custo do Loyverse e aviso quando passa o aprovado
function conta(el) {
  const x = fila.comprar().find(o => String(o.l.id) === el.dataset.compra); if (!x) return; const l = x.l, n = num(val('cq.' + l.id)), v = num(val('cv.' + l.id)), lim = S.config.limite_linha || 80000;
  const u = n > 0 && v >= 0 ? v / n : 0, sobe = u && l.custo ? u / l.custo - 1 : 0, passa = n > 0 && (comprado(l) + n > l.apr || (v > 0 && soma(l.compras, 'valor') + v > lim && l.apr * l.custo <= lim));
  const c = el.querySelector('[data-conta]'); c.textContent = u ? `${pu(u)} por ${un(l)}${l.custo ? `. No Loyverse, ${pu(l.custo)}${sobe > .1 ? ': subiu ' + Math.round(sobe * 100) + '%' : ''}` : ''}` : ''; c.className = 'sm ' + (sobe > .1 ? 'av' : 'muted'); el.querySelector('[data-mot]').hidden = !passa;
  const t = Object.keys(V.r).filter(k => k.startsWith('cv.')).reduce((s, k) => s + (num(V.r[k]) || 0), 0); $('co-tot').innerHTML = t ? 'Total: <b>' + mt(t) + '</b>' : 'Nada preenchido';
}

// ---------- etiquetas ----------
const impressora = () => !Etq.suporta() ? 'Neste aparelho a página não liga à impressora por Bluetooth. Use o Chrome no Android ou no computador, ou guarde a etiqueta como imagem.' : Etq.ligada() ? '<span class="pill ok">Ligada</span> Pronta a imprimir.' : 'Desligada. <button type="button" class="btn" data-ligar>Ligar a Niimbot B21</button>';
const mudouImp = () => { if ($('imp')) $('imp').innerHTML = impressora(); };
const gramas = t => { t = String(t ?? '').trim(); return num(/^\d{1,3}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g, '') : t); }; // 1.250 ou 1,250 são mil duzentos e cinquenta gramas
const nomeEtq = l => (S.mapa[l.v] || {}).etn || Etq.limpo(l.nome);
// l = [{ nome, entrada, validade, rotulo, copias, g, por }]. Antes de imprimir mostra-se sempre a etiqueta, para pôr o peso (e, se for preciso, várias embalagens com pesos diferentes)
function etiquetas(l) {
  l = l.filter(e => e.copias > 0).map(e => ({ ...e, P: [{ g: e.g ? q(e.g) : '', n: e.copias, k: 0 }] })); if (!l.length) return; const { etq_larg: w, etq_alt: h } = S.config;
  const folha = crypto.randomUUID(); let kk = 0;
  // cada etiqueta de papel leva um código só seu, criado na base antes de imprimir; imprimir outra vez a mesma folha mantém os códigos
  const comCod = async R => { const f = R.filter(x => x.fixo), N = R.filter(x => !x.fixo).flatMap(x => Array.from({ length: x.copias }, (_, c) => ({ ...x, copias: 1, pos: x.i + '.' + x.k + '.' + c }))); if (!N.length) return f;
    const r = await rpc('apr_etiquetar', { p_accao: 'criar', p: { folha, etiquetas: N.map(x => ({ pos: x.pos, ent: x.ent || '', porc: x.porc || '', nome: x.nome, g: x.g || 0 })) } }); return f.concat(N.map(x => ({ ...x, cod: r.codigos[x.pos] }))); };
  const faz = async (b, fn, antes) => { const R = lista(); if (!R) return; b.disabled = true; let feito = false; try { await antes; const C = await comCod(R); feito = true; await fn(C); } catch (e) { if (feito) rpc('apr_etiquetar', { p_accao: 'cancelar', p: { folha } }).catch(() => {}); // não saiu no papel: não conta; repetir volta a activá-las
    toast(/fetch|network|load failed/i.test(e.message || '') ? 'Sem ligação. A etiqueta precisa da internet para receber o seu código.' : e.message, 7000); if ($('em')) $('em').textContent = e.message; } if (b.isConnected) b.disabled = false; };
  const conta = () => l.reduce((s, e) => s + e.P.reduce((t, p) => t + p.n, 0), 0), et = (e, p) => ({ nome: e.nome, entrada: e.entrada, validade: e.validade, rotulo: e.rotulo, por: e.por, g: gramas(p.g) || 0, copias: p.n, ent: e.ent, porc: e.porc, k: p.k, cod: e.cod || 'CNBEEXEMPLO' }), titulo = () => { const n = conta(); $('et').textContent = n === 1 ? 'Imprimir 1 etiqueta' : 'Imprimir ' + n + ' etiquetas'; };
  const ver = i => { const c = Etq.desenha(et(l[i], l[i].P[l[i].u || 0] || l[i].P[0]), w, h, 8), k = $('ex' + i); c.className = 'etq'; k.innerHTML = ''; k.appendChild(c); };
  const linhas = i => l[i].P.map((p, j) => `<div class="cp ep"><label>Peso (gramas)<input data-eg="${i},${j}" value="${esc(p.g)}" ${dec} placeholder="Por exemplo, 850"></label><label>Etiquetas<input type="number" min="0" max="200" data-en="${i},${j}" value="${p.n}"></label>${j ? `<button type="button" class="btn" data-ex="${i},${j}">Tirar</button>` : ''}</div>`).join('');
  const lista = () => { const L = l.flatMap(e => e.P.map(p => ({ e, p }))); for (const { e, p } of L) if (p.n > 0 && String(p.g).trim() && !(gramas(p.g) > 0 && gramas(p.g) <= 100000)) { $('em').textContent = 'O peso de ' + e.nome + ' não é válido. Escreva só o número, em gramas.'; return null; }
    if (l.some(e => e.nome.trim().length < 2)) { $('em').textContent = 'Falta o nome na etiqueta.'; return null; } const R = L.filter(x => x.p.n > 0).map(x => ({ ...et(x.e, x.p), i: l.indexOf(x.e), fixo: !!x.e.cod })); if (!R.length) { $('em').textContent = 'Indique quantas etiquetas quer.'; return null; } $('em').textContent = ''; return R; };
  U.openSheet(`<div id="etqf"><h3 id="et"></h3>${l.map((e, i) => `<div class="eb"><div class="ev" id="ex${i}"></div>${e.cod ? '<p class="sm muted">Sai com o mesmo código. Deite fora a etiqueta estragada.</p>' : `<label class="lb">Nome na etiqueta<input data-et="${i}" maxlength="60" value="${esc(e.nome)}"></label><div id="ep${i}">${linhas(i)}</div><button type="button" class="btn sm ghost" data-ea="${i}">Outra embalagem com outro peso</button>`}</div>`).join('')}
    <p id="em" class="cr" role="alert"></p><div class="actions">${Etq.suporta() ? `<button type="button" class="btn primary" id="e1">${Etq.ligada() ? 'Imprimir' : 'Ligar a B21 e imprimir'}</button>` : ''}<button type="button" class="btn" id="e2">Janela de impressão</button><button type="button" class="btn" id="e3">Guardar imagem</button><button type="button" class="btn" id="e4">Fechar</button></div></div>`, () => {
    titulo(); l.forEach((e, i) => ver(i)); const F = $('etqf'), par = t => t.split(',').map(Number);
    F.oninput = ev => { const d = ev.target.dataset; if (d.et) { l[d.et].nome = ev.target.value; ver(+d.et); } else if (d.eg) { const [i, j] = par(d.eg); l[i].P[j].g = ev.target.value; l[i].u = j; ver(i); } else if (d.en) { const [i, j] = par(d.en); l[i].P[j].n = Math.min(200, Math.max(0, Math.round(Number(ev.target.value)) || 0)); titulo(); } };
    F.onclick = ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.ea) { const i = +b.dataset.ea; l[i].P.push({ g: '', n: 1, k: ++kk }); $('ep' + i).innerHTML = linhas(i); titulo(); const x = $('ep' + i).querySelectorAll('[data-eg]'); x[x.length - 1].focus(); } else if (b.dataset.ex) { const [i, j] = par(b.dataset.ex); l[i].P.splice(j, 1); l[i].u = 0; $('ep' + i).innerHTML = linhas(i); ver(i); titulo(); } };
    if ($('e1')) $('e1').onclick = () => { if (!lista()) return; const liga = Etq.ligar(mudouImp); liga.catch(() => {}); faz($('e1'), async R => { toast('A imprimir...', 30000); await Etq.imprimir(R, w, h); toast('Impressão terminada.'); U.closeSheet(); }, liga); };
    $('e2').onclick = () => faz($('e2'), R => Etq.janela(R, w, h)); $('e4').onclick = U.closeSheet;
    $('e3').onclick = () => faz($('e3'), R => R.forEach((e, i) => { const a = document.createElement('a'); a.href = Etq.desenha(e, w, h, 12).toDataURL('image/png'); a.download = 'etiqueta_' + chave(e.nome).replace(/[^a-z0-9]+/g, '_') + (i ? '_' + (i + 1) : '') + '.png'; a.click(); }));
  });
}

// ---------- leitura das etiquetas (QR) ----------
const lidasP = l => S.etq.lidas.filter(e => e.linha === l.id), kgL = L => L.every(e => e.g > 0) ? Math.round(soma(L, 'g')) / 1000 : 0, nEtq = n => n === 1 ? '1 etiqueta' : n + ' etiquetas';
const lidasL = l => { const L = lidasP(l), kg = l.peso && kgL(L); return L.length ? `<br><span class="sm"><span class="pill ok">${nEtq(L.length)} ${L.length === 1 ? 'lida' : 'lidas'}${kg ? ', ' + q(kg) + ' kg' : ''}</span>${kg && kg !== num(val('en.' + l.id, q(l.ped))) ? ` <button type="button" class="btn sm" data-usa="${l.id}|${kg}">Enviar ${q(kg)} kg</button>` : ''}${L.some(e => e.antiga) ? ' <span class="av">Havia igual mais antigo.</span>' : ''}</span>` : S.etq.ha[l.v] ? `<br><span class="sm muted">${nEtq(S.etq.ha[l.v])} no armazém.</span>` : ''; };
const dizE = e => `<b>${esc(e.nome)}</b>${e.g ? ', ' + Etq.peso(Number(e.g)) : ''}<br><span class="sm">${e.porcao ? 'Porção de' : 'Entrada de'} ${Etq.dt(e.entrada)}, ${e.validade ? 'validade ' + Etq.dt(e.validade) : 'sem validade'}</span>`;
const script = src => new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = mal; document.head.appendChild(s); });
// câmara: usa o leitor do próprio Chrome quando existe; senão, a biblioteca jsQR. Pára sozinha quando a folha se fecha
async function camara(v, aoLer, pausa) {
  let st; try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }); } catch (e) { return 'Não foi possível abrir a câmara. Autorize a câmara no navegador ou escreva o código que está por baixo do QR.'; }
  const fim = () => st.getTracks().forEach(t => t.stop()); if (!v.isConnected) return fim(); v.srcObject = st; await v.play().catch(() => {});
  let det = null; try { if (window.BarcodeDetector && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) det = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) {} if (!det && !window.jsQR) try { await script('lib/jsqr.js?v=1.4.0'); } catch (e) { fim(); return 'Não foi possível carregar o leitor. Verifique a internet.'; }
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  (async function ciclo() { if (!v.isConnected) return fim(); if (!pausa() && v.videoWidth) { let t = ''; try { if (det) t = ((await det.detect(v))[0] || {}).rawValue || ''; else { const k = Math.min(1, 800 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k; g.drawImage(v, 0, 0, c.width, c.height); t = (window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height) || {}).data || ''; } } catch (e) {} if (t && v.isConnected) await aoLer(t); } setTimeout(ciclo, 160); })();
  return '';
}
// com pedido: junta a etiqueta ao pedido e avisa se houver igual mais antigo (só avisa, não impede). Sem pedido: mostra a etiqueta e deixa dar baixa
function leitor(ped) {
  const p = ped && pid(ped); let ult = '', em = 0, ocupado = false, parou = false, mudou = false;
  const acaba = () => { U.closeSheet(); if (mudou) actualizar(); }, api = (a, d) => rpc('apr_etiquetar', { p_accao: a, p: d });
  const lista = async () => { if (!p) return; try { S.etq = await rpc('apr_etiquetas_ler'); } catch (e) {} if ($('ql')) $('ql').innerHTML = p.linhas.map(l => { const L = lidasP(l); return `<div class="ln"><div><b>${esc(l.nome)}</b><br><span class="sm">Pedido: ${qu(l.ped, l)}. ${L.length ? `Lido: ${nEtq(L.length)}${l.peso && kgL(L) ? ', ' + q(kgL(L)) + ' kg' : ''}.` : S.etq.ha[l.v] ? 'Falta ler.' : 'Sem etiquetas no armazém.'}</span>${L.map(e => `<div class="ql1 sm"><span>${esc(e.codigo.slice(4))}, ${Etq.dt(e.entrada)}${e.g ? ', ' + Etq.peso(Number(e.g)) : ''}</span><button type="button" class="btn sm ghost" data-qt="${e.codigo}">Tirar</button></div>`).join('')}</div></div>`; }).join(''); };
  const mostra = (cls, h) => { const x = $('qm'); if (x) { x.className = 'qm ' + cls; x.innerHTML = h; } };
  const antigas = A => `<ul>${A.map(a => `<li>${nEtq(a.n)}: entrada de ${Etq.dt(a.entrada)}${a.validade ? ', validade ' + Etq.dt(a.validade) : ''} (${a.codigos.slice(0, 3).map(c => esc(c.slice(4))).join(', ')}${a.codigos.length > 3 ? '...' : ''})</li>`).join('')}</ul>`;
  async function ler(t) {
    const c = String(t || '').trim(); if (!c || ocupado || (c === ult && Date.now() - em < 3000)) return; ocupado = true; ult = c; em = Date.now();
    try {
      const r = await api('ler', { codigo: c, pedido: ped || '' }), e = r.etiqueta, A = r.antigas || []; if (navigator.vibrate) navigator.vibrate(r.ok && !A.length ? 80 : [120, 80, 120]);
      const onde = e && (e.saida ? `Saiu em ${quando(e.saida)}, pedido n.º ${e.pedido}, ${esc(e.destino)}.` : e.baixa ? `Baixa em ${quando(e.baixa)}: ${esc(e.motivo)}.` : e.linha ? `Separada para o pedido n.º ${e.pedido}.` : 'Está no armazém.'), fora = e && e.fora ? '<p class="cr">A validade já passou.</p>' : '';
      if (!r.ok) mostra('mau', `<p><b>${esc(r.erro)}</b></p>${e ? `<p>${dizE(e)}</p><p class="sm">${onde}</p>` : ''}`);
      else if (!p) { const d = !e.saida && !e.baixa; mostra(e.fora ? 'mau' : d && A.length ? 'avisa' : 'bom', `<p>${dizE(e)}</p><p class="sm">${onde}</p>${fora}${d && A.length ? `<p><b>Há igual mais antigo, que deve sair primeiro:</b></p>${antigas(A)}` : ''}${d ? `<div class="actions"><button type="button" class="btn" data-qb='${JSON.stringify([e.codigo])}'>Dar baixa</button></div>` : e.baixa ? `<div class="actions"><button type="button" class="btn" data-qr="${e.codigo}">Voltar a pôr no armazém</button></div>` : ''}`); }
      else { mudou = true; if (A.length && !r.repetida) { parou = true; mostra('avisa', `<p><b>Atenção: há igual mais antigo no armazém.</b></p><p>Leu: ${dizE(e)}</p>${fora}<p>Deve sair primeiro:</p>${antigas(A)}<div class="actions"><button type="button" class="btn primary" data-qt="${e.codigo}">Trocar pelo mais antigo</button><button type="button" class="btn" data-qs>Levar este na mesma</button><button type="button" class="btn" data-qb='${JSON.stringify(A.flatMap(a => a.codigos))}'>O mais antigo já não existe</button></div>`); } else mostra(e.fora ? 'mau' : 'bom', `<p>${r.repetida ? 'Já estava lida: ' : 'Lida: '}${dizE(e)}</p>${fora}`); await lista(); }
    } catch (x) { ult = ''; mostra('mau', `<p><b>${esc(/fetch|network|load failed/i.test(x.message || '') ? 'Sem ligação. Tente de novo.' : x.message)}</b></p>`); }
    ocupado = false;
  }
  U.openSheet(`<div id="qf"><h3>${p ? `Etiquetas do pedido n.º ${p.num}, ${esc(p.destino)}` : 'Ver uma etiqueta'}</h3><video id="qv" playsinline muted></video><div id="qm" class="qm" role="status"><p>Aponte a câmara ao QR da etiqueta.</p></div><form id="qc" class="cp"><label>Ou escreva o código por baixo do QR<input id="qi" autocomplete="off" autocapitalize="characters" maxlength="14"></label><button class="btn">Ler código</button></form><div id="ql"></div><div class="actions"><button type="button" class="btn primary" data-qx>${p ? 'Acabei de ler' : 'Fechar'}</button></div></div>`, () => {
    lista(); camara($('qv'), ler, () => parou || ocupado).then(m => { if (m) { if ($('qv')) $('qv').hidden = true; mostra('', `<p>${m}</p>`); } });
    $('qc').onsubmit = ev => { ev.preventDefault(); const v = $('qi').value; $('qi').value = ''; ult = ''; parou = false; ler(v); };
    $('qf').onclick = async ev => { const b = ev.target.closest('button'), d = b && b.dataset; if (!d) return; try {
      if ('qx' in d) acaba(); else if ('qs' in d) { parou = false; mostra('bom', '<p>Fica no pedido. Leia a etiqueta seguinte.</p>'); }
      else if (d.qt) { await api('tirar', { codigo: d.qt }); mudou = true; parou = false; ult = ''; mostra('', '<p>Etiqueta tirada do pedido. Leia a que vai sair.</p>'); await lista(); }
      else if (d.qr) { await api('repor', { codigo: d.qr }); mudou = true; mostra('bom', '<p>A etiqueta voltou a contar no armazém.</p>'); }
      else if (d.qb) mostra('avisa', `<label class="lb">O que aconteceu? (${nEtq(JSON.parse(d.qb).length)})<input id="qw" maxlength="200" placeholder="Por exemplo, estragou-se ou já tinha saído"></label><div class="actions"><button type="button" class="btn primary" data-qz='${esc(d.qb)}'>Confirmar a baixa</button><button type="button" class="btn" data-qs>Voltar</button></div>`), parou = true;
      else if (d.qz) { const m = $('qw').value.trim(); if (m.length < 3) return toast('Escreva o que aconteceu.'); await api('baixa', { codigos: JSON.parse(d.qz), motivo: m }); mudou = true; parou = false; mostra('bom', '<p>Baixa registada. Deixa de contar no armazém.</p>'); await lista(); }
    } catch (x) { toast(x.message, 6000); } };
  });
}
// etiquetas já feitas de uma entrada ou de uma porção: imprimir de novo a mesma (igual código) ou fazer outra
async function reEtq(k, base) {
  let r; try { r = await rpc('apr_etiquetar', { p_accao: 'lote', p: k }); } catch (e) { return toast(e.message, 6000); } const L = r.etiquetas; if (!L.length) return etiquetas([base]);
  const est = e => e.saida ? 'saiu, pedido n.º ' + e.pedido : e.baixa ? 'baixa: ' + e.motivo : 'no armazém';
  U.openSheet(`<div id="rf"><h3>Etiquetas de ${esc(base.nome)}</h3>${L.map((e, i) => `<div class="ln"><div><b>${esc(e.codigo.slice(4))}</b>${e.g ? ', ' + Etq.peso(Number(e.g)) : ''}<br><span class="sm muted">${esc(est(e))}</span></div><div class="cx"><button type="button" class="btn" data-ri="${i}">Imprimir de novo</button></div></div>`).join('')}<div class="actions"><button type="button" class="btn" data-ri="n">Fazer outra etiqueta</button><button type="button" class="btn" data-ri="x">Fechar</button></div></div>`, () => {
    $('rf').onclick = ev => { const b = ev.target.closest('[data-ri]'); if (!b) return; const i = b.dataset.ri; if (i === 'x') return U.closeSheet(); if (i === 'n') return etiquetas([{ ...base, copias: 1 }]); const e = L[i]; etiquetas([{ ...base, nome: e.nome, g: Number(e.g) || 0, por: e.por, cod: e.codigo, copias: 1 }]); }; });
}

// ---------- acções ----------
const leQtd = (P, pre, d) => { const o = []; for (const l of P) { const n = num(val(pre + l.id, q(d(l)))); if (isNaN(n)) { toast('Quantidade inválida em ' + l.nome + '.'); return null; } o.push({ id: l.id, qtd: n }); } return o; };
const garrafa = x => /^(3L|1B-08|1B-09|1B-10)/.test(x.cat), nomeLoc = id => { const l = S.bar.locais.find(k => k.id === id); return l ? (l.zona === 'Sala VIP' ? 'VIP ' : '') + l.nome : ''; };
// uma bebida pode estar em vários locais; a chave de cada quantidade é local|bebida ("_" enquanto não tiver local)
const locsDe = x => { const L = (x.loc || []).filter(id => S.bar.locais.some(l => l.id === id && l.activo)); return L.length ? L : ['_']; };
const gruposC = () => { const B = S.bar.itens, G = S.bar.locais.filter(l => l.activo).map(l => ({ k: l.id, loc: l.id, nome: l.nome, zona: l.zona, pronto: l.pronto, X: B.filter(x => locsDe(x).includes(l.id)) })), X = B.filter(x => locsDe(x)[0] === '_'); return X.length ? [...G, { k: '_', loc: '_', nome: 'Bebidas sem local', zona: '', pronto: true, X }] : G; };
const contadoL = k => { const y = V.ct.linhas[k]; if (!y || (!String(y.n || '').trim() && !y.a)) return null; return (String(y.n || '').trim() ? num(y.n) : 0) + (y.a || 0) / 10; };
const contado = x => { const L = locsDe(x).map(l => contadoL(l + '|' + x.v)).filter(n => n != null); return L.length ? L.reduce((a, b) => a + b, 0) : null; };
const contados = X => X.filter(x => contado(x) != null).length + ' de ' + X.length + ' contados', contadosG = g => !g.X.length ? 'sem bebidas' : g.X.filter(x => contadoL(g.loc + '|' + x.v) != null).length + ' de ' + g.X.length + ' contados';
const contaC = () => { const g = gruposC().find(k => k.k === V.cl), e = $('ct-tot'); if (g && e) e.textContent = contadosG(g); };
// desenho de cada sítio: a forma e a cor saem do nome, por isso um local novo ganha logo o seu desenho
const formaDe = n => { n = chave(n); return /prateleira|estante/.test(n) ? 'prateleira' : /congelador|arca/.test(n) ? 'arca' : /underbar|balcao/.test(n) ? 'under' : /vinho/.test(n) ? 'vinho' : 'geleira'; };
const corDe = n => { n = chave(n); return (([[/heineken/, '#1f7a3d'], [/corona/, '#c99a1a'], [/vumba/, '#1f77b4'], [/txilar/, '#c2571a'], [/vinho/, '#7a1f3a'], [/prateleira|estante/, '#7a5230'], [/congelador|arca/, '#3c7f99']].find(x => x[0].test(n))) || [0, '#2c3e50'])[1]; };
function desenho(nome) {
  const f = formaDe(nome), c = corDe(nome), t = nome.replace(/^geleira\s+(de\s+)?/i, ''), T = t.charAt(0).toUpperCase() + t.slice(1), fs = Math.min(15, 150 / Math.max(T.length, 1));
  const bt = (x, y, h = 20, k = c) => `<path d="M${x + 2.6} ${y - h}h2.8v${h * .28}q2.6 1.6 2.6 5v${h * .72 - 5}h-8v-${h * .72 - 5}q0-3.4 2.6-5z" fill="${k}"/>`, fila = (y, n, x0, p, h, K) => Array.from({ length: n }, (_, i) => bt(x0 + i * p, y, h, K ? K[i % K.length] : c)).join('');
  const placa = `<rect x="6" y="3" width="108" height="24" rx="4" fill="${c}"/><text x="60" y="15.5" text-anchor="middle" dominant-baseline="central" font-size="${fs}" font-weight="700" fill="#fff" font-family="inherit">${esc(T)}</text>`, garr = ['#5b3a1e', '#1f5c3a', '#b8893a', '#7a1f3a', '#46627a'];
  if (f === 'prateleira') return `<svg viewBox="0 0 120 160" aria-hidden="true">${placa}<rect x="8" y="30" width="5" height="124" fill="#5b3d22"/><rect x="107" y="30" width="5" height="124" fill="#5b3d22"/>${[68, 108, 148].map((y, i) => fila(y, 8, 17, 11.3, 28, [...garr.slice(i), ...garr.slice(0, i)]) + `<rect x="8" y="${y}" width="104" height="5" rx="1" fill="#8a6238"/>`).join('')}</svg>`;
  if (f === 'arca') return `<svg viewBox="0 0 120 160" aria-hidden="true">${placa}<rect x="8" y="68" width="104" height="78" rx="6" fill="#eef4f7" stroke="#9fb4bf" stroke-width="2"/><path d="M8 82h104" stroke="#9fb4bf" stroke-width="2"/><rect x="48" y="75" width="24" height="4" rx="2" fill="#7f97a3"/><g stroke="${c}" stroke-width="3" stroke-linecap="round"><path d="M60 95v38M43.5 104.500l33 19M43.500 123.500l33-19"/></g><rect x="16" y="146" width="10" height="6" fill="#7f97a3"/><rect x="94" y="146" width="10" height="6" fill="#7f97a3"/></svg>`;
  if (f === 'under') return `<svg viewBox="0 0 120 160" aria-hidden="true">${placa}<rect x="3" y="62" width="114" height="8" rx="2" fill="#8a6238"/><rect x="8" y="70" width="104" height="76" rx="3" fill="#3a4753"/>${[12, 62].map(x => `<rect x="${x}" y="76" width="46" height="64" rx="2" fill="#e3f0f5"/>${fila(105, 4, x + 3, 10.5, 22, garr)}<path d="M${x} 106h46" stroke="#9fb4bf" stroke-width="2"/>${fila(137, 4, x + 3, 10.5, 22, garr.slice(1))}`).join('')}<path d="M57 96v22M63 96v22" stroke="#cfd8dd" stroke-width="2.500" stroke-linecap="round"/></svg>`;
  const vin = f === 'vinho', pr = [62, 90, 118, 145];
  return `<svg viewBox="0 0 120 160" aria-hidden="true"><rect x="6" y="3" width="108" height="150" rx="6" fill="#27323c"/>${placa}<rect x="13" y="32" width="94" height="114" rx="3" fill="#e3f0f5"/>${pr.map(y => (vin ? Array.from({ length: 6 }, (_, i) => `<circle cx="${23 + i * 14.8}" cy="${y - 8}" r="6" fill="${c}"/><circle cx="${23 + i * 14.8}" cy="${y - 8}" r="2.200" fill="#d8b46a"/>`).join('') : fila(y, 8, 16, 11.2, 21)) + `<path d="M13 ${y}h94" stroke="#9fb4bf" stroke-width="2"/>`).join('')}<path d="M20 38l22 0-24 60z" fill="#fff" opacity=".35"/><rect x="101" y="76" width="4" height="32" rx="2" fill="#27323c"/><rect x="14" y="153" width="10" height="5" fill="#27323c"/><rect x="96" y="153" width="10" height="5" fill="#27323c"/></svg>`;
}
function movel(g) { const n = g.X.filter(x => contadoL(g.loc + '|' + x.v) != null).length, tudo = g.pronto && n === g.X.length;
  return `<button type="button" class="movel${tudo ? ' feito' : ''}" data-abre="${esc(g.k)}">${desenho(g.nome)}<b>${esc(g.nome)}</b><small>${!g.pronto ? 'Escolher as bebidas' : !g.X.length ? 'Sem bebidas' : tudo ? 'Contado' : n + ' de ' + g.X.length + ' contados'}</small></button>`; }
const cimo = (g, t) => `<div class="mv-cimo">${g.loc === '_' ? '' : `<div class="mv-ic">${desenho(g.nome)}</div>`}<div><h2>${esc(g.nome)}</h2><p class="muted">${t}</p></div></div>`;
function dentroDe(g) {
  const linha = x => { const k = g.loc + '|' + x.v, y = V.ct.linhas[k] || {}, ab = garrafa(x) && !x.peso; return `<div class="ln"><div><b>${esc(x.nome)}</b></div><div class="cx"><label class="lb">${x.peso ? 'Peso (kg)' : ab ? 'Fechadas' : 'Unidades'}<input data-ct="${esc(k)}" value="${esc(y.n || '')}" ${dec}></label>${ab ? `<label class="lb">Aberta<select data-ca="${esc(k)}">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<option value="${n}"${Number(y.a || 0) === n ? ' selected' : ''}>${n ? n + (n === 1 ? ' décimo' : ' décimos') : 'Não há'}</option>`).join('')}</select></label>` : ''}</div></div>`; };
  const L = gruposC().filter(x => x.loc !== '_'), i = L.findIndex(x => x.k === g.k), sg = i >= 0 ? L[i + 1] : null;
  return `<section><button type="button" class="btn" data-abre="">Voltar ao bar</button>${cimo(g, g.loc === '_' ? 'Para as arrumar, abra a geleira ou a prateleira onde estão e escolha-as lá.' : 'Escreva quantas há aqui dentro. Se uma bebida acabou, escreva 0.')}
    ${g.X.length ? `<div class="cz">${g.X.map(linha).join('')}</div>` : vazio('Este local não tem bebidas escolhidas.')}${g.loc === '_' ? '' : '<div class="actions"><button type="button" class="btn" data-mudabeb>Mudar as bebidas deste local</button></div>'}</section>
    <div class="fixo"><span id="ct-tot">${contadosG(g)}</span><button type="button" class="btn primary" data-abre="${sg ? esc(sg.k) : ''}">${sg ? 'Seguinte: ' + esc(sg.nome) : 'Terminar e voltar'}</button></div>`;
}
// escolher as bebidas de um local: botões que se ligam e desligam, com as do próprio local em primeiro lugar
function escolheBeb(g) {
  return `<section><button type="button" class="btn" data-abre="">Voltar ao bar</button>${cimo(g, 'Toque nas bebidas que ficam aqui. Da próxima vez já aparecem sozinhas na contagem.')}
    <div class="cp"><label>Procurar bebida<input type="search" id="buscaBeb" value="" autocomplete="off" placeholder="Por exemplo, Corona"></label></div><div id="resBeb">${listaBeb(g)}</div></section>
    <div class="fixo"><span id="be-n">${nBeb()}</span><button type="button" class="btn primary" data-guardabeb>Guardar bebidas</button></div>`;
}
const nBeb = () => V.ce.size === 1 ? '1 bebida escolhida' : V.ce.size + ' bebidas escolhidas';
function listaBeb(g, t = '') {
  const b = chave(t).split(/\s+/).filter(Boolean), G = {}, bo = x => { const o = locsDe(x).filter(l => l !== '_' && l !== g.loc); return `<button type="button" class="beb" data-beb="${esc(x.v)}" aria-pressed="${V.ce.has(x.v)}">${esc(x.nome)}${o.length ? `<small>${o.map(l => esc(nomeLoc(l))).join(', ')}</small>` : ''}</button>`; }, L = S.bar.itens.filter(x => b.every(k => chave(x.nome).includes(k)));
  const ja = b.length ? [] : L.filter(x => V.cj.has(x.v)); L.filter(x => !ja.includes(x)).forEach(x => (G[x.cat] ||= []).push(x));
  return (ja.length ? `<h3 class="gcz">Já escolhidas</h3><div class="bebs">${ja.map(bo).join('')}</div>` : '') + Object.entries(G).map(([c, X]) => `<h3 class="gcz">${esc(catN(c))}</h3><div class="bebs">${X.map(bo).join('')}</div>`).join('') || vazio('Nenhuma bebida com esse nome.');
}
function resultadosLim() {
  const b = chave(V.lb).split(/\s+/).filter(Boolean), G = {}; S.bar.itens.filter(x => b.every(k => chave(x.nome).includes(k))).sort((a, c) => a.cat < c.cat ? -1 : a.cat > c.cat ? 1 : c.dia - a.dia || a.nome.localeCompare(c.nome)).forEach(x => (G[x.cat] ||= []).push(x));
  $('resLim').innerHTML = Object.entries(G).map(([g, X]) => `<h3 class="gcz">${esc(catN(g))}</h3>${X.map(x => { const e = V.lim[x.v] || {}, tm = x.ideal > 0; return `<div class="ln ed" data-lim="${esc(x.v)}"><div><b>${esc(x.nome)}</b> ${x.def ? '<span class="pill ok">Definido</span>' : tm ? '<span class="pill w">Proposta</span>' : ''}<br><span class="sm muted">${x.dia > 0 ? `${x.forte > 0 ? `Num dia forte saem ${q(x.forte)}` : 'Sai menos de 1 em cada dia'}. ` : 'Sem vendas em 28 dias. '}No bar: ${qu(x.atual, x)}.${x.def && x.pideal ? ` Proposta: ${q(x.pmin)} e ${q(x.pideal)}. <button type="button" class="btn sm ghost" data-lprop="${esc(x.v)}">Voltar à proposta</button>` : ''}</span></div><div class="cx"><label class="lb">Mínimo<input data-lm value="${esc(e.min ?? (tm ? q(x.min) : ''))}" ${dec}></label><label class="lb">Ideal<input data-li value="${esc(e.ideal ?? (tm ? q(x.ideal) : ''))}" ${dec}></label></div></div>`; }).join('')}`).join('') || vazio('Nenhuma bebida com esse nome.');
}
const A = {
  async receber(id) { const p = pid(id), E = p.linhas.filter(l => l.ent > 0), L = leQtd(E, 'rc.', l => l.ent); if (!L) return; p.linhas.forEach(l => { if (!(l.ent > 0)) L.push({ id: l.id, qtd: 0 }); });
    if (L.some(x => x.qtd !== p.linhas.find(l => l.id === x.id).ent) && val('rcn.' + id).trim().length < 3) return toast('Chegou uma quantidade diferente da enviada. Escreva o motivo.');
    if (await grava('apr_movimento', 'receber', { id, nota: val('rcn.' + id), linhas: L }, 'Recepção confirmada.')) p.linhas.forEach(l => delete V.r['rc.' + l.id]); },
  falta(id) { const p = pid(id), c = V.carr = { tipo: 'compra', destino: 'Armazém', linhas: {}, nota: 'Para o pedido n.º ' + p.num + ' (' + p.destino + ')' }; p.linhas.forEach(l => { const f = l.ped - Math.max(0, Number((l.s || {})['Armazém'] || 0)); if (f > 0 && S.mapa[l.v]) c.linhas[l.v] = { q: q(f) }; }); guarda(); V.tab = 'pedir'; render(); scrollTo(0, 0); },
  bver(k) { V.bv = k; render(); }, cz(k) { V.cz = k; resultados(); },
  repor() { V.carr = { tipo: 'transferencia', destino: 'Bar', linhas: {} }; V.cz = ''; V.tab = 'pedir'; render(); scrollTo(0, 0); toast('Confira as quantidades antes de requisitar.'); },
  liberta(id) { const p = pid(id), L = leQtd(p.linhas, 'al.', l => l.ped); if (L) grava('apr_bar_gravar', 'libertar', { id, linhas: L }, 'Pedido confirmado. Seguiu para o armazém.').then(r => { if (r) limpa('al.'); }); },
  recusa(id) { pergunta('Recusar o pedido n.º ' + pid(id).num + '?', 'Quem pediu vê o motivo.', 'Recusar', m => grava('apr_bar_gravar', 'recusar', { id, nota: m }, 'Pedido recusado.'), 'Motivo'); },
  abre(k) { const g = gruposC().find(x => x.k === k); V.cl = g ? k : ''; V.ce = null; if (g && !g.pronto) A.mudabeb(); else render(); scrollTo(0, 0); },
  mudabeb() { const g = gruposC().find(x => x.k === V.cl); V.ce = new Set(g.X.map(x => x.v)); V.cj = new Set(V.ce); render(); scrollTo(0, 0); },
  beb(v, b) { V.ce.has(v) ? V.ce.delete(v) : V.ce.add(v); b.setAttribute('aria-pressed', V.ce.has(v)); $('be-n').textContent = nBeb(); },
  async guardabeb() { const local = V.cl, vs = [...V.ce], C = V.ct.linhas, grav = async () => { if (!await grava('apr_bar_gravar', 'lugares', { local, vs }, 'Bebidas guardadas.')) return;
      vs.forEach(v => { const y = C['_|' + v]; if (y) { C[local + '|' + v] ||= y; delete C['_|' + v]; } }); Object.keys(C).forEach(k => { const [l, v] = k.split('|'); if (l === local && !vs.includes(v)) delete C[k]; }); guardaC(); V.ce = null; render(); scrollTo(0, 0); };
    if (vs.length) grav(); else pergunta('Deixar este local sem bebidas?', 'Pode escolhê-las mais tarde.', 'Deixar vazio', grav); },
  lprop(v) { grava('apr_bar_gravar', 'limites', { linhas: [{ v, min: '', ideal: '' }] }, 'Voltou à proposta.').then(r => { if (r) { delete V.lim[v]; render(); } }); },
  async lgua() { const L = []; for (const [v, e] of Object.entries(V.lim)) { const x = itBar(v); if (!x) continue; const a = String(e.min ?? (x.ideal > 0 ? q(x.min) : '')).trim(), b = String(e.ideal ?? (x.ideal > 0 ? q(x.ideal) : '')).trim(), m = num(a), i = num(b); if (isNaN(m) || isNaN(i)) return toast('Escreva o mínimo e o ideal de ' + x.nome + '.'); if (i < m) return toast('Em ' + x.nome + ', o ideal não pode ser menor do que o mínimo.'); L.push({ v, min: m, ideal: i }); }
    if (L.length && await grava('apr_bar_gravar', 'limites', { linhas: L }, 'Mínimos e ideais guardados.')) { V.lim = {}; render(); } },
  fortes() { const m = num($('f-min').value), i = num($('f-ideal').value); if (isNaN(m) || isNaN(i)) return toast('Escreva os dois números.'); grava('apr_bar_gravar', 'fortes', { min: m, ideal: i }, 'Guardado. As propostas foram refeitas.'); },
  lgrava(_, b) { const e = b.closest('[data-loc]'), a = e.querySelector('[data-la]'); grava('apr_bar_gravar', 'local', { id: e.dataset.loc, nome: e.querySelector('[data-ln]').value, zona: e.querySelector('[data-lz]').value, activo: a ? a.checked : true }, 'Local guardado.'); },
  mom(k) { V.ct.m = k; guardaC(); render(); },
  contar() {
    const C = V.ct, L = []; for (const x of S.bar.itens) { const n = contado(x); if (n == null) continue; if (isNaN(n)) return toast('A quantidade de ' + x.nome + ' não é válida.'); L.push({ v: x.v, qtd: Math.round(n * 1000) / 1000, locais: locsDe(x).filter(l => l !== '_' && contadoL(l + '|' + x.v) != null).map(l => ({ l, qtd: Math.round(contadoL(l + '|' + x.v) * 1000) / 1000 })) }); } if (!L.length) return toast('Ainda não contou nenhum artigo.');
    const grav = async () => { try { await sb.functions.invoke('aprov-loyverse', { body: {} }); } catch (e) {} if (await grava('apr_movimento', 'contar', { id: C.id ||= crypto.randomUUID(), momento: C.m, nota: C.nota || '', linhas: L }, 'Contagem guardada.')) { V.ct = { linhas: {} }; V.cl = ''; try { localStorage.removeItem('cnb-contagem'); } catch (e) {} render(); scrollTo(0, 0); } }, f = S.bar.itens.length - L.length;
    if (f) pergunta(f === 1 ? 'Falta 1 artigo' : 'Faltam ' + f + ' artigos', 'O que não contou fica marcado como não contado, e não como zero. Para um artigo que acabou, escreva 0.', 'Guardar assim', grav); else grav();
  },
  async gabre() { const v = V.r['g.v'], n = val('g.n', '1').trim(), uso = V.r['g.u']; if (!v) return toast('Escolha a garrafa.'); if (!/^[1-9]\d?$/.test(n)) return toast('Escreva quantas garrafas abriu.'); if (!uso) return toast('Escolha para que é a garrafa.'); if (await grava('apr_garrafas', 'abrir', { id: uid('garrafa'), v, qtd: Number(n), uso }, 'Garrafa registada. Falta a confirmação da supervisora.')) { delete V.uid.garrafa; limpa('g.'); render(); } },
  gconf(id) { grava('apr_garrafas', 'confirmar', { id }, 'Confirmado.'); },
  grec(id) { pergunta('Recusar este registo?', 'O barman vê o motivo.', 'Recusar', m => grava('apr_garrafas', 'recusar', { id, nota: m }, 'Registo recusado.'), 'Motivo'); },
  ganula(id) { grava('apr_garrafas', 'anular', { id }, 'Registo anulado.'); },
  tab(k) { V.tab = k; V.cl = ''; V.ce = null; render(); scrollTo(0, 0); }, ver(k) { V.ver = k; render(); },
  tipo(k) { V.carr.tipo = k; V.cz = ''; if (k === 'transferencia' && V.carr.destino === 'Armazém') V.carr.destino = 'Cozinha'; guarda(); render(); },
  junta(v) { V.carr.linhas[v] = { q: '' }; V.busca = ''; guarda(); render(); const i = [...document.querySelectorAll('[data-cq]')].find(x => x.dataset.cq === v); if (i) i.focus(); },
  tira(v) { delete V.carr.linhas[v]; (V.carr.tirou ||= {})[v] = 1; guarda(); render(); },
  async sinc(_, b) { b.disabled = true; b.textContent = 'A actualizar...'; try { const { data, error } = await sb.functions.invoke('aprov-loyverse', { body: {} }); if (error || !data.ok) throw 0; toast(data.recente ? 'O stock foi actualizado há menos de 3 minutos.' : 'Stock actualizado.'); } catch (e) { toast('Não foi possível ler o Loyverse agora. Tente daqui a pouco.'); } await actualizar(); },
  async enviar() {
    const c = V.carr, L = []; for (const [v, x] of Object.entries(c.linhas)) { if (!S.mapa[v]) continue; const n = num(x.q); if (!(n > 0)) return toast('Falta a quantidade de ' + S.mapa[v].nome + '.'); L.push({ v, qtd: n }); }
    if (!L.length) return; const r = await grava('apr_gravar', 'pedir', { id: c.id ||= crypto.randomUUID(), tipo: c.tipo, destino: c.destino, para: c.para || '', urgente: !!c.urgente, nota: c.nota || '', linhas: L });
    if (r) { V.carr = { tipo: c.tipo, destino: c.destino, linhas: {}, tem: Date.now(), tirou: Object.fromEntries(L.map(x => [x.v, 1])) }; guarda(); toast(r.alerta ? 'Pedido n.º ' + r.numero + ' guardado. Há quantidades fora do normal: a supervisora confirma antes de seguir para o armazém.' : 'Pedido n.º ' + r.numero + ' enviado ao ' + (c.tipo === 'compra' ? 'circuito de compras.' : 'armazém.'), r.alerta ? 9000 : 4000); V.tab = 'pedidos'; V.ver = 'abertos'; render(); scrollTo(0, 0); } else guarda();
  },
  anular(id) { pergunta('Anular o pedido n.º ' + pid(id).num + '?', 'O pedido deixa de contar e fica no histórico.', 'Anular pedido', () => grava('apr_gravar', 'anular', { id }, 'Pedido anulado.')); },
  async rever(id) { const p = pid(id), L = leQtd(p.linhas, 'rq.', l => l.prop ?? l.ped); if (L && await grava('apr_gravar', 'rever', { id, nota: val('rnn.' + id, p.rev_nota), linhas: L.map(x => ({ ...x, nota: val('rn.' + x.id, p.linhas.find(l => l.id === x.id).prop_nota) })) }, 'Enviado para aprovação.')) { p.linhas.forEach(l => { delete V.r['rq.' + l.id]; delete V.r['rn.' + l.id]; }); } },
  async aprova(id) {
    const p = pid(id), L = leQtd(p.linhas, 'aq.', l => l.prop ?? l.ped); if (!L) return;
    if (await grava('apr_gravar', 'decidir', { id, aprova: true, nota: val('an.' + id), linhas: L }, 'Pedido aprovado.')) { p.linhas.forEach(l => delete V.r['aq.' + l.id]);
      const t = 'Olá! O pedido de compra n.º ' + p.num + ' foi aprovado.\n\n' + L.filter(x => x.qtd > 0).map(x => { const l = p.linhas.find(m => m.id === x.id); return l.nome + ': ' + qu(x.qtd, l); }).join('\n') + '\n\nA lista está na página Pedidos e compras.';
      U.openSheet(`<h3>Pedido aprovado</h3><p>A lista já aparece à aprovisionista, no separador Comprar. Se quiser, avise-a também por WhatsApp.</p><div class="actions"><a class="btn primary" target="_blank" rel="noopener" href="${wa(t)}">Avisar por WhatsApp</a><button type="button" class="btn" onclick="U.closeSheet()">Fechar</button></div>`); }
  },
  rejeita(id) { pergunta('Rejeitar o pedido n.º ' + pid(id).num + '?', 'Quem pediu vê o motivo.', 'Rejeitar', m => grava('apr_gravar', 'decidir', { id, aprova: false, nota: m }, 'Pedido rejeitado.'), 'Motivo'); },
  visto(id) { grava('apr_compra', 'visto', { compra: id }, 'Diferença aceite.'); },
  lerq(id) { leitor(id); }, usa(k) { const [i, n] = k.split('|'); V.r['en.' + i] = q(Number(n)); render(); },
  async entregar(id, _, sim) { const p = pid(id), L = leQtd(p.linhas, 'en.', l => l.ped); if (!L) return; const F = sim ? [] : p.linhas.filter(l => S.etq.ha[l.v] && !lidasP(l).length && L.find(x => x.id === l.id).qtd > 0);
    if (F.length) return pergunta('Enviar sem ler as etiquetas?', 'Há etiquetas no armazém de ' + F.map(l => Etq.limpo(l.nome)).join(', ') + '. Se não as ler, continuam a contar como se lá estivessem.', 'Enviar na mesma', () => A.entregar(id, _, true));
    if (await grava('apr_gravar', 'entregar', { id, nota: val('enn.' + id), linhas: L }, 'Enviado. Falta a confirmação de quem recebe.')) p.linhas.forEach(l => delete V.r['en.' + l.id]); },
  fechar(id) { const { l } = fila.comprar().find(x => String(x.l.id) === id); pergunta('Não comprar mais ' + l.nome + '?', comprado(l) ? 'Fica só com o que já foi comprado.' : 'O artigo sai da lista de compras.', 'Tirar da lista', m => grava('apr_compra', 'fechar_linha', { linha: l.id, nota: m }, 'Artigo tirado da lista.'), 'Motivo'); },
  async comprar() {
    const L = []; for (const { l } of fila.comprar()) { const a = val('cq.' + l.id), b = val('cv.' + l.id); if (!a && !b) continue; const n = num(a), v = num(b); if (!(n > 0)) return toast('Falta a quantidade comprada de ' + l.nome + '.'); if (isNaN(v)) return toast('Falta o total pago de ' + l.nome + '.'); L.push({ id: uid('c' + l.id), linha: l.id, qtd: n, valor: v, motivo: val('cm.' + l.id) }); }
    if (!L.length) return toast('Preencha a quantidade e o total pago do que comprou.');
    if (await grava('apr_compra', 'comprar', { fornecedor: val('co.forn'), factura: val('co.fact'), compras: L }, 'Compra registada. Confirme a entrada no separador Armazém.')) { ['cq.', 'cv.', 'cm.', 'co.'].forEach(limpa); L.forEach(x => delete V.uid['c' + x.linha]); render(); }
  },
  lmais(id) { V.lotes[id].push({ q: '', v: '' }); render(); }, ltira(i, b) { V.lotes[b.closest('[data-ent]').dataset.ent].splice(Number(i), 1); render(); },
  async entrada(id, _, porc) {
    const { l } = fila.entrar().find(x => x.c.id === id), a = S.mapa[l.v] || {}, F = V.lotes[id], L = []; for (const x of F) { const n = num(x.q); if (isNaN(n)) return toast('Escreva a quantidade que entrou.'); if (a.val && a.frio && n > 0 && !x.v) return toast('Escolha se vai para o congelador ou para o frigorífico, ou escreva a validade.'); L.push({ qtd: n, validade: x.v || '', cons: x.s || (!x.v ? '' : a.val && !a.frio ? 'c' : a.frio && !a.val ? 'r' : '') }); }
    const r = await grava('apr_compra', 'entrada', { compra: id, nota: val('ne.' + id), lotes: L }, 'Entrada confirmada.'); if (!r) return;
    delete V.lotes[id]; delete V.r['ne.' + id];
    if (porc) { const o = r.lotes.find(k => k.qtd > 0); if (o) { escolheP(l.v, o.id); V.tab = 'porcoes'; render(); scrollTo(0, 0); } return; }
    etiquetas(r.lotes.map((o, i) => { const n = o.qtd > 0 ? Math.min(200, Math.max(0, Math.round(Number(F[i].n ?? (a.etq ? 1 : 0)) || 0))) : 0; return { ent: o.id, nome: nomeEtq(l), g: l.peso && n === 1 ? o.qtd * 1000 : 0, por: S.eu.nome, entrada: o.entrada, validade: o.validade, copias: n }; }));
  },
  entporc(id, b) { return A.entrada(id, b, true); },
  async porcionar() {
    const P = V.p, c = contasP(), a = S.por.padroes.find(x => x.v === P.v); if (!(c.b > 0)) return toast('Escreva o peso bruto, em kg.'); if (!a.peso && !(num(P.qtd) > 0)) return toast('Escreva quantas unidades usou.');
    if (!c.U.length) return toast('Escreva quantas porções fez.'); if (isNaN(c.ap)) return toast('O peso aproveitado não é válido.');
    for (const { x, y } of c.U) { if (!/^[1-9]\d*$/.test(String(y.d || '').trim())) return toast('Falta o número de porções de ' + x.nome + '.'); if (!(num(y.kg) > 0)) return toast('Falta o peso das porções de ' + x.nome + '.'); if (!y.s) return toast('Escolha congelador ou frigorífico em ' + x.nome + '.'); if (!y.v) return toast('Falta a validade de ' + x.nome + '.'); }
    if (!c.ok) return toast('As porções e o aproveitado pesam mais do que o bruto. Confira os pesos.'); if (V.p.conf !== c.d) return toast('Confirme o desperdício de ' + q(c.d) + ' kg.'); if (c.passa && String(P.motivo || '').trim().length < 3) return toast('O desperdício passa o máximo. Escreva o motivo.');
    const r = await grava('apr_porcionar', 'porcionar', { id: P.id ||= crypto.randomUUID(), v: P.v, lote: P.lote || '', qtd: a.peso ? c.b : num(P.qtd), bruto: c.b, aproveitado: c.ap, desperdicio: c.d, motivo: c.passa ? P.motivo : '', porcoes: c.U.map(({ x, y }) => ({ padrao: x.id, doses: Number(y.d), kg: num(y.kg), cons: y.s, validade: y.v })) }, 'Porções guardadas.');
    if (r) { const f = S.por.feitos.find(x => x.id === P.id); V.p = {}; render(); if (f) etiquetas(etqP(f, f.porcoes)); }
  },
  plimpa() { V.p = {}; render(); },
  petq(k) { const [i, j] = k.split('|'), f = S.por.feitos.find(x => x.id === i); reEtq({ porc: j }, etqP(f, f.porcoes.filter(x => String(x.id) === j))[0]); },
  panula(id) { const f = S.por.feitos.find(x => x.id === id); pergunta('Anular o porcionamento n.º ' + f.num + '?', 'A quantidade volta a ficar disponível para porcionar. Deite fora as etiquetas já impressas.', 'Anular', () => grava('apr_porcionar', 'anular', { id }, 'Registo anulado.')); },
  lvd(id) { grava('apr_porcionar', 'loyverse', { id }, 'Marcado como lançado.'); },
  pnovo(v) { const a = S.todos.find(x => x.v === v); fichaPad({ v, artigo: a.nome, val: a.val, frio: a.frio }); }, pedita(id) { fichaPad(S.por.padroes.find(x => x.id === id)); },
  ptira(id) { const x = S.por.padroes.find(k => k.id === id); pergunta('Tirar a porção ' + x.nome + '?', 'Deixa de se poder escolher. O que já foi feito fica no histórico.', 'Tirar', () => grava('apr_porcionar', 'tirar_padrao', { id }, 'Porção tirada.')); },
  anc(id) { pergunta('Corrigir esta compra?', 'O registo é apagado e o artigo volta à lista de compras, para o escrever de novo.', 'Corrigir', () => grava('apr_compra', 'anular_compra', { compra: id }, 'O artigo voltou à lista de compras.')); },
  lv(id) { grava('apr_compra', 'loyverse', { feito: true, entradas: [id] }, 'Marcado como lançado.'); }, lvp(id) { grava('apr_compra', 'loyverse', { feito: true, pedidos: [id] }, 'Marcado como lançado.'); },
  reimp(id) { const x = linhasC(c => c.lotes.some(o => String(o.id) === id))[0], o = x.c.lotes.find(k => String(k.id) === id); reEtq({ ent: id }, { ent: o.id, nome: nomeEtq(x.l), g: x.l.peso ? o.qtd * 1000 : 0, por: x.c.ent_por, entrada: o.entrada, validade: o.validade, copias: 1 }); },
  async etnome(v, b) { const l = b.closest('.ln'), m = l.querySelector('[data-xm]').value.trim(); if (m && isNaN(num(m))) return toast('O mínimo não é válido.'); if (await grava('apr_configurar', 'nome_etiqueta', { v, nome: l.querySelector('input').value, bar: l.querySelector('[data-xb]').checked, bmin: m ? num(m) : '' }, 'Guardado.')) { await lerArtigos(); render(); } },
  async ligar(_, b) { b.disabled = true; try { await Etq.ligar(mudouImp); toast('Impressora ligada.'); } catch (e) { toast(e.message, 6000); } mudouImp(); },
  async pessoa(id) {
    const pap = [...document.querySelectorAll(`[data-pap="${id}"]:checked`)].map(x => x.value), novo = id === 'novo', ni = novo ? $('np-id').value : '', esca = ni.startsWith('e:'), p = novo ? { id: esca ? '' : ni, escala: esca ? ni.slice(2) : '', nome: $('np-nome').value, pin: ni && !esca ? '' : $('np-pin').value, papeis: pap } : { id, pin: (document.querySelector(`[data-pin="${id}"]`) || {}).value || '', papeis: pap }; const so = document.querySelector(`[data-so="${id}"]`); if (so) p.so = so.value;
    grava('apr_configurar', 'pessoa', p, novo ? 'Pessoa junta.' : 'Guardado.');
  },
  etq() { grava('apr_configurar', 'etiqueta', { larg: Math.round($('e-l').value), alt: Math.round($('e-a').value) }, 'Tamanho guardado.'); },
  async segue(v) { if (await grava('apr_configurar', 'artigo', { v, compravel: null, etiqueta: null, validade: null, frio: null }, 'O artigo volta a seguir a categoria.')) { await lerArtigos(); render(); } }
};
document.addEventListener('click', e => { const b = e.target.closest('#apr button, #nav button'); if (!b || b.disabled) return; for (const k in b.dataset) if (A[k]) { A[k](b.dataset[k], b); return; } });
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.k) { V.r[d.k] = t.value; const c = t.closest('[data-compra]'); if (c) conta(c); const p = t.closest('[data-aprov]'); if (p) { let s = 0; pid(p.dataset.aprov).linhas.forEach(l => { const v = (num(val('aq.' + l.id, q(l.prop ?? l.ped))) || 0) * l.custo; s += v; if (l.custo) p.querySelector(`[data-vl="${l.id}"]`).textContent = `${pu(l.custo)} por ${un(l)}, cerca de ${mt(v)}`; }); p.querySelector('[data-tot]').textContent = mt(s); } }
  else if (d.czq) { if (t.value.trim()) V.carr.linhas[d.czq] = { q: t.value }; else { delete V.carr.linhas[d.czq]; (V.carr.tirou ||= {})[d.czq] = 1; } guarda(); const n = Object.keys(V.carr.linhas).length; $('noped').innerHTML = noPedido(); $('c-tot').textContent = n === 1 ? '1 artigo' : n + ' artigos'; document.querySelector('[data-enviar]').disabled = !n; }
  else if (d.cq) { V.carr.linhas[d.cq].q = t.value; guarda(); }
  else if ('lq' in d || 'lvD' in d || 'le' in d) { const x = V.lotes[t.closest('[data-ent]').dataset.ent][Number(d.lq ?? d.lvD ?? d.le)]; x['lq' in d ? 'q' : 'lvD' in d ? 'v' : 'n'] = t.value; }
  else if (d.p) { V.p[d.p] = t.value; contaP(); }
  else if (d.pl && d.pl !== 's') { const id = t.closest('[data-pad]').dataset.pad, y = (V.p.L ||= {})[id] ||= {}; y[d.pl] = t.value; if (d.pl === 'kg') y.m = !!t.value; // peso escrito à mão: deixa de seguir o número de porções
    if (d.pl === 'd' && !y.m) { const n = num(t.value), x = S.por.padroes.find(k => k.id === id); y.kg = n > 0 ? q(n * x.g / 1000) : ''; t.closest('[data-pad]').querySelector('[data-pl="kg"]').value = y.kg; } contaP(); }
  else if (d.ct) { (V.ct.linhas[d.ct] ||= {}).n = t.value; guardaC(); contaC(t); }
  else if ('lm' in d || 'li' in d) { const v = t.closest('[data-lim]').dataset.lim; (V.lim[v] ||= {})['lm' in d ? 'min' : 'ideal'] = t.value; const n = Object.keys(V.lim).length; $('lim-n').textContent = n === 1 ? '1 alteração' : n + ' alterações'; document.querySelector('[data-lgua]').disabled = false; }
  else if (t.id === 'buscaBeb') { $('resBeb').innerHTML = listaBeb(gruposC().find(x => x.k === V.cl), t.value); }
  else if (t.id === 'buscaLim') { V.lb = t.value; resultadosLim(); }
  else if (t.id === 'ct-nota') { V.ct.nota = t.value; guardaC(); }
  else if (t.id === 'buscaBar') { V.bb = t.value; render(); const i = $('buscaBar'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  else if (t.id === 'buscaPad') { V.pb = t.value; resultadosPad(); }
  else if (t.id === 'busca') { V.busca = t.value; resultados(); } else if (t.id === 'buscaDef') { V.cb = t.value; resultadosDef(); }
  else if (t.id === 'c-nota') { V.carr.nota = t.value; guarda(); }
});
document.addEventListener('change', async e => {
  const t = e.target, g = t.closest('[data-def]');
  if (t.id === 'c-dest') { V.carr.destino = t.value; V.cz = ''; guarda(); return render(); } else if (t.id === 'c-para') V.carr.para = t.value; else if (t.id === 'c-urg') V.carr.urgente = t.checked;
  else if (t.dataset.ls) { const e = t.closest('[data-ent]').dataset.ent, x = V.lotes[e][Number(t.dataset.ls)], a = S.mapa[fila.entrar().find(o => o.c.id === e).l.v]; x.s = t.value; x.v = t.value ? prazo(hojeS(), t.value === 'c' ? a.val : a.frio) : ''; return render(); }
  else if (t.id === 'p-src') { const [k, x] = [t.value[0], t.value.slice(2)]; if (!k) V.p = {}; else if (k === 'l') escolheP(S.por.lotes.find(l => String(l.id) === x).v, x); else escolheP(x); return render(); }
  else if (t.id === 'p-conf') { V.p.conf = t.checked ? contasP().d : false; return; }
  else if (t.dataset.pl === 's') { const e = t.closest('[data-pad]'), x = S.por.padroes.find(k => k.id === e.dataset.pad), y = (V.p.L ||= {})[x.id] ||= {}; y.s = t.value; y.v = valP(x, y.s); e.querySelector('[data-pl="v"]').value = y.v; return; }
  else if (t.id === 'np-id') { const p = (S.escala || []).find(x => 'e:' + x.id === t.value); document.querySelectorAll('[data-novo]').forEach(x => x.hidden = !!t.value && !p); $('np-nome').value = p ? p.nome : ''; if (p) document.querySelectorAll('[data-pap="novo"]').forEach(x => x.checked = p.equipa === 'bar' ? x.value === 'barman' : /^Cozinheir/.test(p.funcao) ? ['requisitante', 'cozinha'].includes(x.value) : x.value === 'requisitante'); return; }
  else if (t.id === 'g-v' || t.id === 'g-u') { V.r['g.' + t.id[2]] = t.value; return; }
  else if (t.dataset.ca) { (V.ct.linhas[t.dataset.ca] ||= {}).a = Number(t.value); guardaC(); return contaC(t); }
  else if (g) { const lp = k => { const n = parseInt(g.querySelector(`[data-${k}]`).value, 10); return n > 0 ? n + g.querySelector(`[data-${k}u]`).value : null; }, p = { compravel: g.querySelector('[data-c]').checked, etiqueta: g.querySelector('[data-e]').checked, validade: lp('m'), frio: lp('f') }, cat = g.dataset.def === 'cat'; if (cat) p.bar = g.querySelector('[data-b]').checked;
    if (await grava('apr_configurar', cat ? 'categoria' : 'artigo', { ...p, ...(cat ? { nome: S.categorias[g.dataset.id].nome } : { v: g.dataset.id }) }, 'Guardado.')) { await lerArtigos(); if (!cat) render(); } return; }
  else return; guarda();
});
$('a-sair').addEventListener('click', async () => { sess.clear(); try { await sb.auth.signOut(); } catch (e) {} if (AREA) entrar(); else location.replace('entrar.html'); });
addEventListener('hashchange', () => { if (!lido || !doHash()) return; V.tab = doHash(); render(); scrollTo(0, 0); });
(async () => {
  try { const { data } = await sb.auth.getSession(); if (!data || !data.session) return entrar(); } catch (e) { return entrar(); }
  if (AREA) { if (parado() >= PARADO) return termina(); tocou(); ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove'].forEach(k => document.addEventListener(k, tocou, { passive: true, capture: true })); setInterval(vigia, 5000); document.addEventListener('visibilitychange', () => { if (!document.hidden) vigia(); }); }
  await actualizar(); setInterval(() => actualizar(true), 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) actualizar(true); });
})();
})();
