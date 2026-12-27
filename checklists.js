/* Checklists do dia: tarefas por área e por função, com "Feito" e o nome de quem fez.
   Os dados estão no Supabase (ck_ler, ck_marcar, ck_resumo, ck_aparelho).
   Um tablet sem conta usa uma autorização do aparelho, dada por uma supervisora ou por um gestor depois do PIN. */
(function () {
'use strict';
const { sb } = U, $ = i => document.getElementById(i);
const esc = s => U.esc(s).replace(/'/g, '&#39;'), toast = (t, ms) => U.toast(esc(t), ms || 3500);
const ic = (n, c) => window.CKI.svg(n, c);
const AREAS = { cozinha: 'Cozinha', sala: 'Sala', bar: 'Bar', sup: 'Supervisão' };
const SEG = [['ab', 'Início do dia'], ['sv', 'Ao longo do dia'], ['fe', 'Fecho do dia', 'ou saída do turno'], ['s', 'Semana'], ['m', 'Mês'], ['r', 'Regras']];
const MOM = { ab: 'início do dia', sv: 'ao longo do dia', fe: 'fecho do dia' };
// dentro do KDS a página abre com ?area=cozinha (ou sala, bar, sup): área fixa e sem o menu da plataforma
const AREA = (/^(cozinha|sala|bar|sup)$/.exec(new URLSearchParams(location.search).get('area') || '') || [''])[0];
const CHAVE_AP = 'cnb-ck-aparelho';
const S = { tab: AREA || decodeURIComponent(location.hash.slice(1)), d: null, cargo: '', pessoa: '', seg: '', segAuto: true, aberto: {}, res: null, dia: '', sessao: false, lido: false };

const aparelho = () => { try { const a = JSON.parse(localStorage.getItem(CHAVE_AP) || 'null'); return a && a.token ? a : null; } catch (e) { return null; } };
const token = () => (aparelho() || {}).token || null;
const entrar = () => { try { sessionStorage.setItem('cnb-ck-volta', location.search + location.hash); } catch (e) {} return U.loginUI(); };
async function rpc(fn, a) { const { data, error } = await sb.rpc(fn, a || {}); if (error) throw error; return data; }
const hm = t => t ? new Date(t).toLocaleTimeString('pt-PT', { timeZone: 'Africa/Maputo', hour: '2-digit', minute: '2-digit' }) : '';
const dm = d => { const [, m, x] = String(d).split('-'); return x + '/' + m; };
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const diaSem = d => SEMANA[new Date(d + 'T12:00:00Z').getUTCDay()];
const vazio = t => `<div class="empty">${t}</div>`;

// ---------- dados ----------
async function temSessao() { try { const { data } = await sb.auth.getSession(); return !!(data && data.session); } catch (e) { return false; } }
function areasPermitidas() { const a = (S.d && S.d.eu && S.d.eu.areas) || (aparelho() || {}).areas || []; return AREA ? [AREA] : Object.keys(AREAS).filter(k => a.includes(k)); }
async function ler(area) {
  S.d = await rpc('ck_ler', { p_area: area, p_token: token() }); S.d.estado = S.d.estado || {};
  S.d.mapaP = Object.fromEntries((S.d.pessoas || []).map(p => [p.id, p]));
  if (S.pessoa && !S.d.mapaP[S.pessoa]) S.pessoa = '';
}
async function actualizar(auto) {
  if (auto && (document.hidden || $('sheet-root').innerHTML)) return;
  try {
    S.sessao = await temSessao();
    if (!S.sessao && !token()) return semAcesso();
    let area = S.tab;
    if (area === 'resumo') {
      if (!S.d) await ler(AREA || 'cozinha');
      if (!S.d.eu.gestor) { S.tab = areasPermitidas()[0]; return actualizar(); }
      S.res = await rpc('ck_resumo', { p_dia: S.dia || null }); S.dia = S.dia || S.res.dia;
    } else {
      const ok = S.d ? areasPermitidas() : null, inicial = !S.tab;
      if (!area || (ok && !ok.includes(area))) area = S.tab = (ok && ok[0]) || 'cozinha';
      await ler(area);
      if (!areasPermitidas().includes(area)) { S.tab = areasPermitidas()[0]; return actualizar(); }
      if (inicial && !AREA && S.d.eu.gestor) { S.tab = 'resumo'; return actualizar(); }
    }
    S.lido = true; $('st').textContent = ''; render();
  } catch (e) {
    const m = e.message || '';
    if (/não está autorizado/i.test(m)) { if (token()) { try { localStorage.removeItem(CHAVE_AP); } catch (x) {} } return semAcesso(); }
    if (/não tem acesso a esta área/i.test(m)) { S.tab = ''; S.d = null; if (!auto) return actualizar(); }
    if (/JWT|expir/i.test(m)) return entrar();
    $('st').textContent = S.lido ? 'Sem ligação. O que vê pode estar desactualizado.' : 'Não foi possível abrir. Verifique a internet; a página tenta de novo sozinha.';
  }
}
function semAcesso() {
  $('tabs').innerHTML = ''; $('a-quem').textContent = ''; $('a-sair').hidden = true; $('a-pin').hidden = true; $('st').textContent = '';
  $('app').innerHTML = `<section class="ck-porta"><span class="ck-porta-ic">${ic('tablet')}</span><h2>Este aparelho ainda não está autorizado</h2>
    <p>Para a equipa usar os checklists neste aparelho sem PIN, uma supervisora ou um gestor entra uma vez com o PIN e toca em <b>Autorizar este aparelho</b>.</p>
    <p class="muted">Quem tem conta pode também entrar com o seu PIN e usar a página no telemóvel.</p>
    <button type="button" class="btn primary" id="ck-entrar">Entrar com o PIN</button></section>`;
  $('ck-entrar').onclick = entrar;
}

// ---------- cabeçalho e separadores ----------
function render() {
  const eu = S.d.eu, ap = aparelho();
  $('a-quem').textContent = S.sessao ? eu.nome : (ap ? ap.nome : eu.nome);
  $('a-sair').hidden = !S.sessao; $('a-pin').hidden = S.sessao;
  const tabs = AREA ? [] : areasPermitidas().map(k => [k, AREAS[k]]).concat(eu.gestor ? [['resumo', 'Resumo']] : []);
  $('tabs').innerHTML = tabs.map(([k, n]) => `<button type="button" data-tab="${k}" data-ic="${k === 'sup' ? 'supervisao' : k === 'sala' ? 'garcom' : k}"${S.tab === k ? ' aria-current="page"' : ''}>${n}</button>`).join('');
  $('nav').hidden = !tabs.length;
  if (S.tab === 'resumo') return renderResumo();
  renderArea();
}

// ---------- área: tarefas do dia ----------
const cargoN = id => ((S.d.cargos || []).find(c => c.id === id) || {}).nome || id;
const est = t => S.d.estado[t.id];
const feita = t => { const e = est(t); return e && e.estado && e.estado !== 'desfeito'; };
const segDe = t => t.freq === 'd' ? t.momento : t.freq;
function cargosFiltro() {
  if (S.pessoa) { const p = S.d.mapaP[S.pessoa]; return p ? p.cargos : []; }
  return S.cargo ? [S.cargo] : null;
}
function tarefasVisiveis() { const cf = cargosFiltro(); return (S.d.tarefas || []).filter(t => t.hoje && (!cf || cf.includes(t.cargo))); }
function segAutomatico(ts) {
  const h = parseInt((S.d.agora.hora || '12').slice(0, 2), 10), pref = h >= 6 && h < 10 ? 'ab' : h >= 21 || h < 6 ? 'fe' : 'sv';
  const falta = k => ts.some(t => segDe(t) === k && !feita(t));
  if (falta(pref)) return pref;
  return ['ab', 'sv', 'fe', 's', 'm'].find(falta) || pref;
}
function renderArea() {
  const ts = tarefasVisiveis(); if (S.segAuto || !S.seg) S.seg = segAutomatico(ts);
  const conta = k => { const l = ts.filter(t => segDe(t) === k); return k === 'r' ? `${l.length}` : `${l.filter(feita).length}/${l.length}`; };
  const pessoas = S.d.pessoas || [], deServ = pessoas.filter(p => p.turno && !['F', 'D', 'A'].includes(p.turno)), outros = pessoas.filter(p => !deServ.includes(p));
  const opt = p => `<option value="${esc(p.id)}"${S.pessoa === p.id ? ' selected' : ''}>${esc(p.nome)}</option>`;
  const lista = ts.filter(t => segDe(t) === S.seg).sort((a, b) => (feita(a) - feita(b)) || (b.critico - a.critico) || 0);
  const ap = aparelho(), eu = S.d.eu;
  const autor = S.sessao && eu.gestor && !ap ? `<div class="ck-autor">${ic('tablet')}<span>Este aparelho fica ${AREA ? 'na ' + AREAS[AREA].toLowerCase() : 'num posto da equipa'}? Autorize-o para a equipa marcar as tarefas sem PIN.</span><button type="button" class="btn" id="ck-autorizar">Autorizar este aparelho</button></div>` : '';
  $('app').innerHTML = `${autor}
  <div class="ck-quem">
    <div class="ck-chips" role="group" aria-label="Função">
      <button type="button" class="ck-chip" data-cargo="" aria-pressed="${!S.cargo && !S.pessoa}">${ic('todos')}Todos</button>
      ${(S.d.cargos || []).map(c => `<button type="button" class="ck-chip" data-cargo="${c.id}" aria-pressed="${S.cargo === c.id && !S.pessoa}">${ic(c.icone)}${esc(c.nome)}</button>`).join('')}
    </div>
    <label class="ck-pessoa">${ic('cliente')}<select id="ck-pessoa" aria-label="Pessoa"><option value="">Escolher pessoa</option>
      ${deServ.length ? `<optgroup label="De serviço hoje">${deServ.map(opt).join('')}</optgroup>` : ''}${outros.length ? `<optgroup label="${deServ.length ? 'Outras pessoas' : 'Pessoas'}">${outros.map(opt).join('')}</optgroup>` : ''}</select></label>
  </div>
  ${S.pessoa ? `<p class="ck-filtro">A mostrar as tarefas de <b>${esc(S.d.mapaP[S.pessoa].nome)}</b> (${S.d.mapaP[S.pessoa].cargos.map(cargoN).map(esc).join(', ')}). <button type="button" class="lnk" id="ck-limpa">Ver todos</button></p>` : ''}
  <p class="ck-mom">Momento</p><div class="ck-seg" role="tablist" aria-label="Momento">${SEG.map(([k, n, x]) => `<button type="button" role="tab" data-seg="${k}" aria-selected="${S.seg === k}"><span>${n}</span>${x ? `<small>${x}</small>` : ''}<i>${conta(k)}</i></button>`).join('')}</div>
  <div class="ck-lista">${lista.length ? lista.map(cartao).join('') : vazio(S.seg === 'r' ? 'Sem regras para esta escolha.' : 'Nada para fazer aqui. Bom trabalho.')}</div>
  ${S.seg === 'fe' && lista.length && lista.every(feita) ? '<p class="ck-fim">Fecho do dia completo.</p>' : ''}`;
}
function cartao(t) {
  const e = est(t), ok = feita(t), nn = ok && e.estado === 'nao_necessario', ab = !!S.aberto[t.id], regra = t.freq === 'r';
  const sub = [S.cargo || S.pessoa ? '' : esc(cargoN(t.cargo)), t.hora ? esc(t.hora) : '', t.freq !== 'd' && t.freq !== 'r' ? 'no ' + MOM[t.momento] : '',
    ok ? `<span class="ck-quemfez">${nn ? 'Não foi necessário' : 'Feito'}${e.pessoa ? ' por ' + esc(e.pessoa) : ''}, ${hm(e.em)}</span>` : ''].filter(Boolean).join(', ');
  const passos = (t.passos || []).filter(p => p.t);
  return `<article class="tk${ok ? (nn ? ' nn' : ' ok') : ''}${t.critico && !ok ? ' crit' : ''}${regra ? ' regra' : ''}" data-id="${t.id}">
    <button type="button" class="tk-main" data-abre="${t.id}" aria-expanded="${ab}"><span class="tk-ic">${ic(t.icone)}</span>
      <span class="tk-tx"><b>${esc(t.curto)}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="tk-mais">${ic('mais', 'cki sm')}</span></button>
    ${regra ? '' : ok ? `<span class="tk-feito" aria-label="Feito">${ic('feito')}</span>` : `<button type="button" class="tk-ok" data-feito="${t.id}">${ic('feito')}<span>Feito</span></button>`}
    ${ab ? `<div class="tk-det">
      ${t.critico ? '<p class="tk-imp">Tarefa importante</p>' : ''}
      ${t.nota ? `<p class="tk-nota">${esc(t.nota)}</p>` : ''}
      ${passos.length ? `<ol>${passos.map(p => `<li><b>${esc(p.t)}</b>${p.p ? `<span>${esc(p.p)}</span>` : ''}</li>`).join('')}</ol>` : ''}
      ${regra ? '' : `<div class="tk-acc">${ok ? `<button type="button" class="btn" data-anula="${t.id}">Anular</button>` : `<button type="button" class="btn" data-nn="${t.id}">Não foi necessário hoje</button>`}</div>`}
    </div>` : ''}
  </article>`;
}

// ---------- marcar ----------
let aMarcar = false;
async function marcar(id, estado, pessoa) {
  const t = S.d.tarefas.find(x => x.id === id); if (!t || aMarcar) return;
  const antes = S.d.estado[id], nome = pessoa ? (S.d.mapaP[pessoa] || {}).nome : null;
  if (estado === 'desfeito') delete S.d.estado[id]; else S.d.estado[id] = { estado, pessoa: nome || null, em: new Date().toISOString() };
  renderArea(); aMarcar = true;
  try { await rpc('ck_marcar', { p_tarefa: id, p_estado: estado, p_pessoa: pessoa || null, p_token: token(), p_nota: null }); if (estado === 'feito' && navigator.vibrate) navigator.vibrate(30); }
  catch (e) { if (antes) S.d.estado[id] = antes; else delete S.d.estado[id]; renderArea(); toast(/fetch|network|load failed/i.test(e.message || '') ? 'Não foi guardado. Verifique a internet e toque de novo.' : e.message, 6000); }
  finally { aMarcar = false; }
}
function quemFez(id, estado) {
  if (S.pessoa) return marcar(id, estado, S.pessoa);
  const t = S.d.tarefas.find(x => x.id === id), ps = S.d.pessoas || [];
  const serv = p => p.turno && !['F', 'D', 'A'].includes(p.turno);
  const doCargo = ps.filter(p => p.cargos.includes(t.cargo)).sort((a, b) => serv(b) - serv(a)), resto = ps.filter(p => !doCargo.includes(p));
  const bt = p => `<button type="button" class="ck-pq" data-quem="${esc(p.id)}">${esc(p.nome)}${serv(p) ? '<small>de serviço</small>' : ''}</button>`;
  U.openSheet(`<h3>Quem fez?</h3><p class="muted">${esc(t.curto)}</p>
    <div class="ck-pqs">${doCargo.map(bt).join('') || '<p class="muted">Ninguém com esta função na escala.</p>'}</div>
    ${resto.length ? `<details class="ck-outros"><summary>Outra pessoa</summary><div class="ck-pqs">${resto.map(bt).join('')}</div></details>` : ''}
    <div class="actions"><button type="button" class="btn" id="pq-n">Voltar</button></div>`, r => {
    $('pq-n').onclick = U.closeSheet;
    r.querySelectorAll('[data-quem]').forEach(b => b.onclick = () => { if (!b.dataset.quem) return; U.closeSheet(); marcar(id, estado, b.dataset.quem); });
  });
}

// ---------- autorizar o aparelho ----------
function autorizar() {
  const sel = AREA ? [AREA] : [S.tab !== 'resumo' ? S.tab : 'cozinha'];
  U.openSheet(`<h3>Autorizar este aparelho</h3><p>A equipa passa a marcar as tarefas neste aparelho sem PIN. Escolha as áreas que aparecem aqui.</p>
    <label class="lb">Nome do aparelho<input id="ap-nome" maxlength="60" value="Tablet da ${esc(AREAS[sel[0]].toLowerCase())}"></label>
    <div class="ck-areas">${Object.entries(AREAS).map(([k, n]) => `<label class="ck"><input type="checkbox" value="${k}"${sel.includes(k) ? ' checked' : ''}> ${n}</label>`).join('')}</div>
    <div class="actions"><button type="button" class="btn" id="ap-n">Voltar</button><button type="button" class="btn primary" id="ap-s">Autorizar</button></div>`, r => {
    $('ap-n').onclick = U.closeSheet;
    $('ap-s').onclick = async () => {
      const nome = $('ap-nome').value.trim(), areas = [...r.querySelectorAll('.ck-areas input:checked')].map(i => i.value);
      if (nome.length < 3) return toast('Escreva o nome do aparelho.'); if (!areas.length) return toast('Escolha pelo menos uma área.');
      try {
        const x = await rpc('ck_aparelho', { p_accao: 'criar', p_nome: nome, p_areas: areas, p_id: null });
        localStorage.setItem(CHAVE_AP, JSON.stringify({ token: x.token, nome, areas }));
        // a sessão de quem autorizou termina logo: o aparelho fica só com a autorização, sem o nome de ninguém
        U.closeSheet(); U.sess.clear(); S.sessao = false; S.d = null; if (S.tab === 'resumo') S.tab = areas[0];
        toast('Aparelho autorizado. A sua sessão terminou neste aparelho.', 5000); setTimeout(actualizar, 300);
      } catch (e) { toast(e.message, 6000); }
    };
  });
}

// ---------- resumo para supervisoras e gestores ----------
function slots(l) { const r = S.res; return (l.marcas || []).filter(m => !(r.hoje && l.freq === 'd' && l.momento === 'sv' && m.turno > r.turno)); }
const feitos = ls => ls.reduce((s, l) => s + slots(l).filter(m => m.estado).length, 0), total = ls => ls.reduce((s, l) => s + slots(l).length, 0);
const barra = (f, t) => { const p = t ? Math.round(f / t * 100) : 0; return `<span class="ck-bar ${p >= 90 ? 'b-ok' : p >= 50 ? 'b-w' : 'b-c'}"><i style="width:${p}%"></i></span><span class="ck-num">${f} de ${t}</span>`; };
function renderResumo() {
  const r = S.res, cN = Object.fromEntries((r.cargos || []).map((c, i) => [c.id, Object.assign({ ordem: i }, c)])), lin = r.linhas || [];
  const d = lin.filter(l => l.freq === 'd'), sm = lin.filter(l => l.freq !== 'd');
  const pend = d.filter(l => l.critico && slots(l).some(m => !m.estado)).sort((a, b) => ['ab', 'sv', 'fe'].indexOf(a.momento) - ['ab', 'sv', 'fe'].indexOf(b.momento));
  const fezMap = {}; d.concat(sm).forEach(l => slots(l).forEach(m => { if (m.estado && m.pessoa) fezMap[m.pessoa] = (fezMap[m.pessoa] || 0) + 1; }));
  const tp = (r.turno_pessoas || []).slice().sort((a, b) => (fezMap[a.nome] || 0) - (fezMap[b.nome] || 0));
  const area = k => { const la = d.filter(l => l.area === k), cargos = [...new Set(la.map(l => l.cargo))].sort((a, b) => (cN[a] || {}).ordem - (cN[b] || {}).ordem); if (!la.length) return '';
    const ls = sm.filter(l => l.area === k);
    return `<section class="ck-ra"><header><h3>${AREAS[k]}</h3>${barra(feitos(la), total(la))}</header>
      ${cargos.map(c => { const lc = la.filter(l => l.cargo === c), falta = lc.filter(l => slots(l).some(m => !m.estado));
        return `<details class="ck-rc"><summary>${ic((cN[c] || {}).icone)}<span>${esc((cN[c] || {}).nome || c)}</span>${barra(feitos(lc), total(lc))}</summary>
          <ul>${lc.map(l => slots(l).map(m => `<li class="${m.estado ? 'f' : l.critico ? 'c' : ''}">${ic(m.estado ? 'feito' : l.icone, 'cki sm')}<span>${esc(l.curto)}${slots(l).length > 1 ? ` (turno ${m.turno})` : ''}</span><small>${m.estado ? (m.estado === 'nao_necessario' ? 'não foi necessário, ' : '') + esc(m.pessoa || '') + ' ' + hm(m.em) : 'por fazer'}</small></li>`).join('')).join('')}</ul>
          ${falta.length ? '' : '<p class="ck-ok">Tudo feito.</p>'}</details>`; }).join('')}
      ${ls.length ? `<p class="ck-sm">Semana e mês: ${barra(feitos(ls), total(ls))}</p>` : ''}</section>`; };
  const hist = r.historico || [], dias = [...new Set(hist.map(h => h.dia))];
  $('app').innerHTML = `<div class="ck-rtop"><h2>Checklists de ${r.hoje ? 'hoje' : diaSem(r.dia) + ', ' + dm(r.dia)}</h2>
      <label class="ck-dia">Dia <input type="date" id="ck-dia" value="${esc(S.dia)}"></label>${r.hoje ? '' : '<button type="button" class="btn" id="ck-hoje">Hoje</button>'}</div>
    ${r.hoje ? `<p class="muted">Agora: ${esc(r.hora)}, turno ${r.turno === 1 ? 'da manhã' : 'da tarde'}. As tarefas do serviço contam uma vez por turno.</p>` : ''}
    <section class="ck-card"><h3>${ic('equipa', 'cki sm')} Quem está de serviço</h3>
      ${tp.length ? `<ul class="ck-tp">${tp.map(p => { const n = fezMap[p.nome] || 0, tel = String(p.tel || '').replace(/[^\d+]/g, '');
        return `<li class="${n ? '' : 'zero'}"><span><b>${esc(p.nome)}</b><small>${(p.cargos || []).map(c => esc((cN[c] || {}).nome || c)).join(', ') || 'sem função nos checklists'}${p.codigo ? ', turno ' + esc(p.codigo) : ''}</small></span>
          <span class="ck-n">${n} ${n === 1 ? 'tarefa' : 'tarefas'}</span>${tel ? `<a class="btn" href="tel:${esc(tel)}">${ic('telefone', 'cki sm')} Ligar</a>` : ''}</li>`; }).join('')}</ul>` : '<p class="muted">Não há escala para este dia.</p>'}</section>
    ${['cozinha', 'sala', 'bar', 'sup'].map(area).join('')}
    <section class="ck-card"><h3>${ic('aviso', 'cki sm')} Importantes por fazer</h3>
      ${pend.length ? `<ul class="ck-pend">${pend.slice(0, 12).map(l => `<li><b>${esc(l.curto)}</b><small>${AREAS[l.area]}, ${esc((cN[l.cargo] || {}).nome || l.cargo)}, ${MOM[l.momento]}${l.hora ? ', ' + esc(l.hora) : ''}</small></li>`).join('')}</ul>${pend.length > 12 ? `<p class="muted">E mais ${pend.length - 12}. Veja por área acima.</p>` : ''}` : '<p class="ck-ok">Nenhuma tarefa importante por fazer.</p>'}</section>
    ${dias.length ? `<section class="ck-card"><h3>${ic('relogio', 'cki sm')} Últimos 7 dias (tarefas diárias)</h3><div class="ck-hw"><table class="ck-hist"><thead><tr><th></th>${dias.map(x => `<th>${diaSem(x)}<br>${dm(x)}</th>`).join('')}</tr></thead>
      <tbody>${['cozinha', 'sala', 'bar', 'sup'].map(k => `<tr><th>${AREAS[k]}</th>${dias.map(x => { const h = hist.find(y => y.dia === x && y.area === k) || {}, p = h.total ? Math.round(h.feitas / h.total * 100) : 0; return `<td class="${p >= 90 ? 'h-ok' : p >= 50 ? 'h-w' : 'h-c'}">${p}%</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></section>` : ''}
    <section class="ck-card"><h3>${ic('tablet', 'cki sm')} Aparelhos autorizados</h3>
      ${(r.aparelhos || []).length ? `<ul class="ck-ap">${r.aparelhos.map(a => `<li><span><b>${esc(a.nome)}</b><small>${(a.areas || []).map(k => AREAS[k] || k).join(', ')}${a.ultimo_uso ? ', usado ' + new Date(a.ultimo_uso).toLocaleString('pt-PT', { timeZone: 'Africa/Maputo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ', ainda não usado'}</small></span><button type="button" class="btn" data-retira="${esc(a.id)}">Retirar</button></li>`).join('')}</ul>` : '<p class="muted">Nenhum aparelho autorizado.</p>'}
      ${aparelho() ? `<p class="muted">Este aparelho está autorizado como <b>${esc(aparelho().nome)}</b>.</p>` : `<button type="button" class="btn" id="ck-autorizar">Autorizar este aparelho</button>`}</section>`;
}

// ---------- toques ----------
document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) return;
  if (b.dataset.tab) { S.tab = b.dataset.tab; S.segAuto = true; history.replaceState(null, '', location.pathname + location.search + '#' + S.tab); $('st').textContent = 'A abrir...'; return actualizar(); }
  if ('cargo' in b.dataset) { S.cargo = b.dataset.cargo; S.pessoa = ''; return renderArea(); }
  if (b.dataset.seg) { S.seg = b.dataset.seg; S.segAuto = false; return renderArea(); }
  if (b.dataset.abre) { S.aberto[b.dataset.abre] = !S.aberto[b.dataset.abre]; return renderArea(); }
  if (b.dataset.feito) return quemFez(b.dataset.feito, 'feito');
  if (b.dataset.nn) return quemFez(b.dataset.nn, 'nao_necessario');
  if (b.dataset.anula) return marcar(b.dataset.anula, 'desfeito', S.pessoa || null);
  if (b.dataset.retira) { const id = b.dataset.retira; return U.openSheet(`<h3>Retirar a autorização?</h3><p>Esse aparelho deixa de abrir os checklists até ser autorizado de novo.</p><div class="actions"><button type="button" class="btn" id="rt-n">Voltar</button><button type="button" class="btn primary" id="rt-s">Retirar</button></div>`, () => {
    $('rt-n').onclick = U.closeSheet; $('rt-s').onclick = async () => { U.closeSheet(); try { await rpc('ck_aparelho', { p_accao: 'retirar', p_nome: null, p_areas: null, p_id: id }); toast('Autorização retirada.'); actualizar(); } catch (x) { toast(x.message, 6000); } }; }); }
  if (b.id === 'ck-autorizar') return autorizar();
  if (b.id === 'ck-limpa') { S.pessoa = ''; S.cargo = ''; return renderArea(); }
  if (b.id === 'ck-hoje') { S.dia = ''; return actualizar(); }
  if (b.id === 'a-sair') { U.sess.clear(); S.sessao = false; S.d = null; if (S.tab === 'resumo') S.tab = ''; return setTimeout(actualizar, 300); }
  if (b.id === 'a-pin') return entrar();
});
document.addEventListener('change', e => {
  if (e.target.id === 'ck-pessoa') { S.pessoa = e.target.value; S.cargo = ''; return renderArea(); }
  if (e.target.id === 'ck-dia' && e.target.value) { S.dia = e.target.value; return actualizar(); }
});
window.addEventListener('hashchange', () => { const h = decodeURIComponent(location.hash.slice(1)); if (!AREA && h && h !== S.tab) { S.tab = h; actualizar(); } });
// dentro do KDS: nenhuma ligação para fora dos checklists
if (AREA) document.querySelectorAll('.a-quem a').forEach(a => a.remove());
// aparelho autorizado no KDS: uma sessão com PIN que ficou aberta termina ao abrir a página (excepto quando se acabou de entrar
// com o PIN aqui) e depois de 2 minutos sem toques. A sessão é comum às páginas da equipa neste aparelho.
const KDS_AUT = () => !!(AREA && token());
let ultimoToque = Date.now();
['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { ultimoToque = Date.now(); }, { passive: true, capture: true }));
function terminarSessao(msg) { U.closeSheet(); U.sess.clear(); S.sessao = false; S.d = null; S.tab = AREA; if (msg) toast(msg, 5000); setTimeout(actualizar, 300); }
async function inicio() {
  if (KDS_AUT() && !window.CK_VOLTA && await temSessao()) { U.sess.clear(); await new Promise(r => setTimeout(r, 300)); }
  actualizar();
}
setInterval(() => { if (KDS_AUT() && S.sessao && Date.now() - ultimoToque > 120000) terminarSessao('A sessão terminou por estar 2 minutos sem uso.'); }, 10000);
inicio();
setInterval(() => actualizar(true), 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) actualizar(true); });
})();
