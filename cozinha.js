/* Página da cozinha: tempos do KDS (amarelo e vermelho por categoria, com ajuste por produto),
   nomes lidos nos talões por associar e registo das alterações. Dados no Supabase (cz_ler, cz_gravar). */
(function () {
'use strict';
const { sb, toast: tst } = U, $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), toast = (t, ms) => tst(esc(t), ms || 4000);
const S = { cats: [], prods: [], nomes: [], kds: [], registo: [], padrao: null, eu: null };
const V = { tab: 'tempos', aberta: {}, mud: {}, busca: '' };
let lido = false;

const semCodigo = n => String(n || '').replace(/^\w{2}-\d{2}\s+/, '');
const quando = t => { if (!t) return 'nunca'; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'agora mesmo' : m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.round(m / 60) + ' h' : new Date(t).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };

// ---------- ler ----------
async function ler() {
  const { data, error } = await sb.rpc('cz_ler');
  if (error) throw error;
  Object.assign(S, { cats: data.categorias, prods: data.produtos, nomes: data.nomes, kds: data.kds, registo: data.registo, padrao: data.padrao, eu: data.eu });
  lido = true; $('s-quem').textContent = data.eu.nome; $('st').textContent = '';
}
async function actualizar() {
  try { await ler(); render(); }
  catch (e) {
    if (/JWT|sess|expir/i.test(e.message || '')) return U.loginUI();
    if (e.code === '42501' || /permiss/i.test(e.message || '')) { $('app').innerHTML = ''; $('st').textContent = 'Esta conta não tem acesso à página da cozinha. Fale com a gerência.'; return; }
    $('st').textContent = lido ? 'Sem ligação. O que vê pode estar desactualizado.' : 'Não foi possível abrir. Verifique a internet; a página tenta de novo sozinha.';
  }
}
async function gravar(p, ok) {
  const { error } = await sb.rpc('cz_gravar', { p });
  if (error) { toast(/permiss/i.test(error.message || '') ? 'Não foi guardado: sem permissão.' : 'Não foi guardado: ' + (error.message || 'verifique a internet.'), 6000); return false; }
  toast(ok || 'Guardado. O KDS recebe os novos tempos dentro de 1 minuto.'); await actualizar(); return true;
}

// ---------- validação ----------
const valida = (a, v) => {
  if (!Number.isInteger(a) || !Number.isInteger(v)) return 'Escreva os minutos em números inteiros.';
  if (a < 1) return 'O amarelo tem de ser pelo menos 1 minuto.';
  if (v <= a) return 'O vermelho tem de ser maior do que o amarelo.';
  if (v > 300) return 'O vermelho não pode passar de 300 minutos.';
  return '';
};
const num = id => { const el = $(id); return el ? Number(el.value) : NaN; };

// ---------- peças ----------
const barra = (a, v) => { const t = Math.max(v * 1.3, v + 5); return `<div class="cz-barra" aria-hidden="true"><b style="width:${a / t * 100}%"></b><i style="width:${(v - a) / t * 100}%"></i><u></u></div><div class="cz-leg">Verde até ${a} min, amarelo de ${a} a ${v} min, vermelho a partir de ${v} min.</div>`; };
const campos = (pref, a, v) => `<div class="cz-num"><label>Amarelo a partir de<input id="${pref}_a" type="number" inputmode="numeric" min="1" max="240" value="${a}" data-mud="${pref}"></label><label>Vermelho a partir de<input id="${pref}_v" type="number" inputmode="numeric" min="2" max="300" value="${v}" data-mud="${pref}"></label><span class="sm muted" style="padding-bottom:12px">minutos</span></div>`;

function estadoKds() {
  if (!S.kds.length) return '<p class="cz-kds"><i class="x"></i>Nenhum KDS registado.</p>';
  return S.kds.map(k => { const m = k.ultimo ? (Date.now() - new Date(k.ultimo)) / 60000 : 1e9; return `<p class="cz-kds"><i class="${m > 10 ? 'x' : ''}"></i><span><b>${esc(k.nome)}</b>: recebeu os tempos ${esc(quando(k.ultimo))}${m > 10 ? '. Está sem internet ou desligado; continua a trabalhar com os últimos tempos que recebeu.' : '.'}</span></p>`; }).join('');
}

function cartaoCat(c) {
  const ps = S.prods.filter(p => p.cat === c.id), prop = ps.filter(p => p.amarelo != null), ab = V.aberta[c.id] || V.busca;
  const lista = V.busca ? ps.filter(p => p.nome.toLowerCase().includes(V.busca.toLowerCase())) : ps;
  if (V.busca && !lista.length) return '';
  return `<div class="cz-cat" id="cat_${esc(c.id)}"><div class="cz-cab"><div><h3>${esc(semCodigo(c.nome))}</h3><span class="sm">${ps.length} ${ps.length === 1 ? 'produto' : 'produtos'}${prop.length ? `, ${prop.length} com tempo próprio` : ''}</span></div>${campos('c_' + c.id, c.amarelo, c.vermelho)}</div>
  ${barra(c.amarelo, c.vermelho)}<div class="cz-err" id="e_c_${esc(c.id)}"></div>
  <div class="cz-acc"><button type="button" class="btn primary" data-gcat="${esc(c.id)}">Guardar</button>${ps.length ? `<button type="button" class="btn" data-abrir="${esc(c.id)}" aria-expanded="${!!ab}">${ab ? 'Esconder os produtos' : 'Ajustar produtos'}</button>` : ''}</div>
  ${ab && lista.length ? `<div class="cz-prods">${lista.map(p => prodLinha(p, c)).join('')}</div>` : ''}</div>`;
}
function prodLinha(p, c) {
  const proprio = p.amarelo != null || V.mud['p_' + p.id];
  return `<div class="cz-prod"><div class="nm">${esc(p.nome)}<small>${p.amarelo != null ? `Tempo próprio: ${p.amarelo} e ${p.vermelho} min` : `Usa o tempo da categoria (${c.amarelo} e ${c.vermelho} min)`}</small></div>
  <div><label class="chk"><input type="checkbox" data-proprio="${esc(p.id)}"${proprio ? ' checked' : ''}> Tempo próprio</label>
  ${proprio ? campos('p_' + p.id, p.amarelo ?? c.amarelo, p.vermelho ?? c.vermelho) + `<div class="cz-err" id="e_p_${esc(p.id)}"></div><div class="cz-acc" style="margin-top:6px"><button type="button" class="btn primary" data-gprod="${esc(p.id)}">Guardar</button>${p.amarelo != null ? `<button type="button" class="btn" data-rprod="${esc(p.id)}">Usar o da categoria</button>` : ''}</div>` : ''}</div></div>`;
}

// ---------- páginas ----------
function vTempos() {
  const pd = S.padrao || { amarelo: 15, vermelho: 25 };
  return `<section><h2>Tempos dos pratos no KDS</h2><p class="muted">Cada prato fica verde no ecrã da cozinha até ao primeiro número, amarelo até ao segundo e vermelho a partir daí. O cartão da mesa toma a cor do prato mais atrasado. Os produtos usam o tempo da sua categoria, salvo os que têm tempo próprio.</p>
  ${estadoKds()}
  <div class="row" style="margin-top:12px"><input id="busca" type="search" placeholder="Procurar um prato" value="${esc(V.busca)}" style="flex:1;min-width:220px" aria-label="Procurar um prato"></div></section>
  <div class="cz-cats">${S.cats.map(cartaoCat).join('') || '<p class="muted">Nenhum prato encontrado.</p>'}
  ${V.busca ? '' : `<div class="cz-cat"><div class="cz-cab"><div><h3>Padrão</h3><span class="sm">Pratos que o KDS não consegue associar a nenhum produto do Loyverse</span></div>${campos('c_*', pd.amarelo, pd.vermelho)}</div>${barra(pd.amarelo, pd.vermelho)}<div class="cz-err" id="e_c_*"></div><div class="cz-acc"><button type="button" class="btn primary" data-gcat="*">Guardar</button></div></div>`}</div>`;
}
function vNomes() {
  const por = S.nomes.filter(n => !n.item && !n.ignorar), feitos = S.nomes.filter(n => n.item || n.ignorar);
  const nomeDe = id => (S.prods.find(p => p.id === id) || {}).nome || '';
  return `<section><h2>Nomes por associar</h2><p class="muted">São nomes de pratos lidos nos talões que não correspondem exactamente a nenhum produto do Loyverse, por exemplo por um erro de leitura. Escolha o produto certo uma vez e o KDS passa a usar o tempo desse produto. Enquanto não for associado, o prato usa o tempo padrão.</p>
  ${por.length ? por.map(n => `<div class="cz-nome"><div><b>${esc(n.nome)}</b><br><span class="sm muted">Lido ${n.vezes} ${n.vezes === 1 ? 'vez' : 'vezes'}, a última ${esc(quando(n.ultimo))}</span></div><input list="cz-prods" id="n_${esc(btoa(unescape(encodeURIComponent(n.nome))))}" placeholder="Escolher o produto" aria-label="Produto para ${esc(n.nome)}"><div class="row"><button type="button" class="btn primary" data-assoc="${esc(n.nome)}">Associar</button><button type="button" class="btn" data-ignorar="${esc(n.nome)}">Ignorar</button></div></div>`).join('') : '<p style="margin-top:12px">Não há nomes por associar.</p>'}
  <datalist id="cz-prods">${S.prods.map(p => `<option value="${esc(p.nome)}">`).join('')}</datalist></section>
  ${feitos.length ? `<section><h2>Já tratados</h2>${feitos.map(n => `<div class="cz-nome"><div><b>${esc(n.nome)}</b></div><div>${n.ignorar ? '<span class="muted">Ignorado</span>' : esc(nomeDe(n.item))}</div><div class="row"><button type="button" class="btn" data-desfazer="${esc(n.nome)}">Desfazer</button></div></div>`).join('')}</section>` : ''}`;
}
function vRegisto() {
  return `<section><h2>Registo das alterações</h2><p class="muted">As últimas 30 alterações, com a hora e quem as fez.</p><ul class="cz-reg">${S.registo.map(r => `<li>${esc(r.accao)}<time>${esc(new Date(r.em).toLocaleString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}${r.por ? ', ' + esc(r.por) : ''}</time></li>`).join('') || '<li>Ainda não há alterações.</li>'}</ul></section>`;
}
function render() {
  document.querySelectorAll('#nav button').forEach(b => b.toggleAttribute('aria-current', b.dataset.tab === V.tab));
  const por = S.nomes.filter(n => !n.item && !n.ignorar).length, bn = document.querySelector('#nav [data-tab=nomes]');
  if (bn) bn.textContent = 'Nomes por associar' + (por ? ` (${por})` : '');
  const foco = document.activeElement && document.activeElement.id, pos = foco && document.activeElement.selectionStart;
  $('app').innerHTML = V.tab === 'nomes' ? vNomes() : V.tab === 'registo' ? vRegisto() : vTempos();
  if (foco && $(foco)) { $(foco).focus(); try { $(foco).setSelectionRange(pos, pos); } catch (e) {} }
}

// ---------- acções ----------
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 's-sair') { U.sess.clear(); location.replace('entrar.html'); return; }
  if (b.dataset.tab) { V.tab = b.dataset.tab; render(); window.scrollTo(0, 0); return; }
  if (b.dataset.abrir) { V.aberta[b.dataset.abrir] = !V.aberta[b.dataset.abrir]; render(); return; }
  if (b.dataset.gcat) {
    const id = b.dataset.gcat, a = num('c_' + id + '_a'), v = num('c_' + id + '_v'), er = valida(a, v);
    if (er) { $('e_c_' + id).textContent = er; return; }
    b.disabled = true; await gravar({ categorias: [{ id, amarelo: a, vermelho: v }] }); return;
  }
  if (b.dataset.gprod) {
    const id = b.dataset.gprod, a = num('p_' + id + '_a'), v = num('p_' + id + '_v'), er = valida(a, v);
    if (er) { $('e_p_' + id).textContent = er; return; }
    b.disabled = true; delete V.mud['p_' + id]; await gravar({ produtos: [{ id, amarelo: a, vermelho: v }] }); return;
  }
  if (b.dataset.rprod) { b.disabled = true; delete V.mud['p_' + b.dataset.rprod]; await gravar({ produtos: [{ id: b.dataset.rprod, remover: true }] }, 'Guardado. O produto volta a usar o tempo da categoria.'); return; }
  if (b.dataset.assoc) {
    const nome = b.dataset.assoc, inp = $('n_' + btoa(unescape(encodeURIComponent(nome)))), txt = (inp && inp.value || '').trim();
    const p = S.prods.find(x => x.nome === txt) || S.prods.find(x => x.nome.toLowerCase() === txt.toLowerCase());
    if (!p) { toast('Escolha um produto da lista.'); if (inp) inp.focus(); return; }
    b.disabled = true; await gravar({ nomes: [{ nome, item: p.id, ignorar: false }] }, 'Associado. O KDS passa a usar o tempo de ' + p.nome + '.'); return;
  }
  if (b.dataset.ignorar) { b.disabled = true; await gravar({ nomes: [{ nome: b.dataset.ignorar, item: null, ignorar: true }] }, 'Ignorado. Este nome usa o tempo padrão.'); return; }
  if (b.dataset.desfazer) { b.disabled = true; await gravar({ nomes: [{ nome: b.dataset.desfazer, item: null, ignorar: false }] }, 'Voltou à lista por associar.'); return; }
});
document.addEventListener('change', e => {
  const c = e.target.closest('[data-proprio]'); if (!c) return;
  const id = c.dataset.proprio, p = S.prods.find(x => x.id === id);
  if (c.checked) { V.mud['p_' + id] = true; render(); }
  else { delete V.mud['p_' + id]; if (p && p.amarelo != null) gravar({ produtos: [{ id, remover: true }] }, 'Guardado. O produto volta a usar o tempo da categoria.'); else render(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'busca') { V.busca = e.target.value; render(); return; }
  const m = e.target.dataset && e.target.dataset.mud; if (!m) return;
  const a = num(m + '_a'), v = num(m + '_v'), er = $('e_' + m); if (er) er.textContent = valida(a, v);
  const cx = e.target.closest('.cz-cat,.cz-prod'); if (cx) cx.classList.add('cz-mud');
});

if (!U.sess.get()) { U.loginUI(); return; }
actualizar();
setInterval(() => { if (!document.hidden && !document.querySelector('.cz-mud') && document.activeElement?.tagName !== 'INPUT') actualizar(); }, 60000);
})();
