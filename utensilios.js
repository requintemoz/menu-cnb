/* Utensílios e equipamentos: contagem por local, catálogo por família, grupo, tipo e modelo, e registo de equipamentos.
   Cada item do catálogo é um modelo (A, B, C) de um tipo, com a sua fotografia. Os desenhos dos tipos vêm de utensilios-formas.js.
   Cada copo mostra os cocktails da carta que nele se servem (lidos do menu; a ligação é acertada em "Cocktails e copos").
   Os dados estão no Supabase (ut_ler, ut_gravar) e as fotografias no espaço "utensilios". Nada é escrito no Loyverse. */
(function () {
'use strict';
const { sb, sess, toast: tst, openSheet, closeSheet } = U, $ = i => document.getElementById(i);
const esc = s => U.esc(s).replace(/'/g, '&#39;'), toast = (t, ms) => tst(esc(t), ms || 3500);
const S = { eu: null, locais: [], familias: [], tipos: [], itens: [], contagens: [], equip: [], equipa: null, cocktails: [] };
const V = { tab: 'contagem', local: '', fam: '', cfam: '', busca: '', eloc: '', fila: [], aEnviar: false };
const DONO = { requinte: 'Requinte', clube: 'Clube Náutico', fornecedor: 'Fornecedor (comodato)', alugado: 'Alugado' };
const ESTADO = { uso: 'Em uso', reparacao: 'Em reparação', avariado: 'Avariado', reserva: 'De reserva', localizar: 'Por localizar', abatido: 'Abatido' };
const DONOS = ['Corona', 'Heineken', 'Vumba', 'Torrier', 'Clube Náutico da Beira'];
try { V.fila = JSON.parse(localStorage.getItem('cnb-ut-fila') || '[]'); } catch (e) {}
const guardaFila = () => { try { localStorage.setItem('cnb-ut-fila', JSON.stringify(V.fila)); } catch (e) {} };
const chave = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const mini = u => u ? u.replace(/\.jpg$/, '-mini.jpg') : '';
const quando = t => new Date(t).toLocaleString('pt-PT', { timeZone: 'Africa/Maputo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const inteiro = t => { t = String(t ?? '').trim(); return /^\d{1,6}$/.test(t) ? Number(t) : NaN; };
const item = id => S.itens.find(i => i.id === id), tipo = id => S.tipos.find(t => t.id === id) || {}, lugar = id => S.locais.find(l => l.id === id) || {};
const aberta = l => S.contagens.find(c => c.local === l && c.estado === 'aberta'), fechadas = l => S.contagens.filter(c => c.local === l && c.estado === 'fechada');
const pecas = c => c ? c.linhas.reduce((s, l) => s + Number(l.qtd || 0), 0) : 0;
const FM = window.UT_FORMAS || { svg: () => '' };
const FGEN = { copos: 'copo-agua', talheres: 'garfo', louca: 'prato-raso', mesa: 'galheteiro', bar: 'cocteleira', cozinha: 'tacho', equip: 'caixa-eq' };
const fam = id => S.familias.find(f => f.id === id) || {};
const desenho = (t, g) => FM.svg((t && (t.forma || FGEN[t.f])) || '', g ? 'ut-forma g' : 'ut-forma');
const rot = i => [i.var, i.mod ? 'Modelo ' + i.mod : '', i.det].filter(Boolean).join(', ');  // o que distingue um modelo dos outros do mesmo tipo
const foto = (u, cls, tp) => u ? `<img class="${cls}" loading="lazy" alt="" src="${esc(mini(u))}">` : `<span class="${cls} ut-sf">${tp ? desenho(tipo(tp)) : ''}<small>Sem fotografia</small></span>`;
const ckDe = t => (S.cocktails || []).filter(c => c.tipo === t).map(c => c.nome);  // cocktails da carta que se servem num tipo de copo
const ckTxt = (t, n) => { const L = ckDe(t); return L.length ? L.slice(0, n).join(', ') + (L.length > n ? ' e mais ' + (L.length - n) : '') : ''; };
const procura = i => { const t = tipo(i.tipo); return chave([i.nome, i.cod, i.det, i.var, t.nome, t.g, t.usos, ckDe(i.tipo).join(' ')].join(' ')); };
const grupos = L => { const m = new Map(); L.forEach(t => { if (!m.has(t.g)) m.set(t.g, []); m.get(t.g).push(t); }); return [...m]; };
const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
const opcoes = (lista, sel) => lista.map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');

// ---------- dados ----------
async function rpc(fn, a) { const { data, error } = await sb.rpc(fn, a || {}); if (error) throw error; return data; }
const semRede = e => !e.code && /fetch|network|failed|load|ligação/i.test(e.message || '');
async function gravar(accao, p, okMsg) {
  try { const r = await rpc('ut_gravar', { p_accao: accao, p }); if (okMsg) toast(okMsg); return r || {}; }
  catch (e) { if (/JWT|expir/i.test(e.message || '')) { U.loginUI(); return null; } toast(semRede(e) ? 'Sem ligação. Tente de novo dentro de momentos.' : (e.message || 'Não foi possível guardar.'), 5000); return null; }
}
let lido = false;
async function actualizar(auto) {
  if (auto && (document.hidden || $('sheet-root').innerHTML || V.fila.length || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName))) return;
  try { Object.assign(S, await rpc('ut_ler')); lido = true; $('a-quem').textContent = S.eu.nome; $('st').textContent = ''; render(); }
  catch (e) {
    if (/JWT|sess|expir/i.test(e.message || '')) return U.loginUI();
    if (e.code === '42501') { $('app').innerHTML = $('tabs').innerHTML = ''; $('st').textContent = 'Esta conta não tem acesso aos utensílios e equipamentos. Fale com a gerência.'; return; }
    $('st').textContent = lido ? 'Sem ligação. O que vê pode estar desactualizado.' : 'Não foi possível abrir. Verifique a internet e actualize a página.';
  }
}

// ---------- contagem: cada quantidade fica logo guardada; sem rede, espera numa fila e segue quando a ligação voltar ----------
function contarLocal(l, id, qtd, abater) {
  let c = aberta(l); if (!c) { c = { id: 'local', local: l, estado: 'aberta', tipo: fechadas(l).length ? 'semanal' : 'inicial', por: S.eu.nome, em: new Date().toISOString(), linhas: [] }; S.contagens.unshift(c); }
  const ln = c.linhas.find(x => x.item === id); if (ln) { ln.qtd = qtd; ln.abater = abater; } else c.linhas.unshift({ item: id, qtd, abater, por: S.eu.nome, em: new Date().toISOString() });
}
function contar(l, id, qtd, abater) {
  contarLocal(l, id, qtd, abater || 0);
  V.fila = V.fila.filter(f => !(f.local === l && f.item === id)); V.fila.push({ local: l, item: id, qtd, abater: abater || 0 }); guardaFila(); enviarFila();
}
async function enviarFila() {
  if (V.aEnviar) return; V.aEnviar = true;
  while (V.fila.length) {
    const f = V.fila[0];
    try { await rpc('ut_gravar', { p_accao: 'contar', p: f }); V.fila = V.fila.filter(x => x !== f); guardaFila(); }
    catch (e) { if (semRede(e)) break; V.fila = V.fila.filter(x => x !== f); guardaFila(); toast(e.message || 'Uma quantidade não ficou guardada.', 6000); }
  }
  V.aEnviar = false; estadoFila();
}
function estadoFila() { const el = $('ut-fila'); if (el) el.textContent = V.fila.length ? V.fila.length + (V.fila.length === 1 ? ' quantidade por enviar. Segue sozinha quando houver ligação.' : ' quantidades por enviar. Seguem sozinhas quando houver ligação.') : ''; }

// ---------- fotografias: reduzidas no telemóvel antes de enviar (até 1200 px e miniatura até 400 px) ----------
function carregarImagem(ficheiro) { return new Promise((ok, falha) => { const url = URL.createObjectURL(ficheiro), img = new Image(); img.onload = () => { URL.revokeObjectURL(url); ok(img); }; img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não foi possível abrir esta fotografia. Tire outra.')); }; img.src = url; }); }
function reduzir(img, max, q) { return new Promise((ok, falha) => { const w0 = img.naturalWidth, h0 = img.naturalHeight, f = Math.min(1, max / Math.max(w0, h0)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w0 * f)); c.height = Math.max(1, Math.round(h0 * f)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => b ? ok(b) : falha(new Error('Não foi possível preparar a fotografia.')), 'image/jpeg', q); }); }
async function enviarFoto(ficheiro, pasta, id) {
  const img = await carregarImagem(ficheiro), grande = await reduzir(img, 1200, 0.82), peq = await reduzir(img, 400, 0.78);
  const st = sb.storage.from('utensilios'), base = pasta + '/' + id + '-' + Date.now().toString(36), op = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false };
  const erro = e => new Error(/security|policy|row-level|Unauthorized|403/i.test((e && (e.message || e.error)) || '') ? 'Sem permissão para enviar fotografias. Entre de novo com o PIN.' : 'Não foi possível enviar a fotografia. Verifique a internet e tente de novo.');
  let r = await st.upload(base + '-mini.jpg', peq, op); if (r.error) throw erro(r.error);
  r = await st.upload(base + '.jpg', grande, op); if (r.error) throw erro(r.error);
  return st.getPublicUrl(base + '.jpg').data.publicUrl;
}
const campoFoto = p => `<div class="f-fonte"><label class="btn primary f-file">Tirar fotografia<input type="file" accept="image/*" capture="environment" data-foto="${p}"></label><label class="btn f-file">Escolher da galeria<input type="file" accept="image/*" data-foto="${p}"></label></div><img id="${p}-prev" class="ut-prev" alt="" hidden>`;
let fotoEscolhida = null;

// ---------- separadores ----------
const TABS = [['contagem', 'Contagem', 'controlo'], ['catalogo', 'Catálogo', 'produtos'], ['equip', 'Equipamentos', 'sistema'], ['def', 'Definições', 'gestao', () => S.eu.gestor]];
function render() {
  const T = TABS.filter(t => !t[3] || t[3]()); if (!T.some(t => t[0] === V.tab)) V.tab = 'contagem';
  $('tabs').innerHTML = T.map(([k, t, ic]) => `<button type="button" data-tab="${k}" data-ic="${ic}"${k === V.tab ? ' aria-current="page"' : ''}>${t}</button>`).join('');
  $('app').innerHTML = ({ contagem: vContagem, catalogo: vCatalogo, equip: vEquip, def: vDef })[V.tab](); estadoFila();
}

function vContagem() {
  if (!V.local || !lugar(V.local).id) return `<section><h2>Contagem por local</h2><p class="muted">Escolha o local. Cada quantidade fica guardada logo que a escreve, por isso pode parar e continuar mais tarde, hoje ou amanhã. Confira sempre a fotografia de cada item antes de escrever a quantidade.</p><p class="av sm" id="ut-fila"></p>
    <div class="ut-locais">${S.locais.filter(l => l.activo).map(l => { const c = aberta(l.id), f = fechadas(l.id)[0];
      return `<button type="button" class="pd ut-local" data-local="${esc(l.id)}"><b>${esc(l.nome)}</b><span class="muted sm">${esc(l.resp)}${l.reserva ? ', reserva' : ''}</span>${c ? `<span class="pill w">A contar: ${c.linhas.length} ${c.linhas.length === 1 ? 'item' : 'itens'}, ${pecas(c)} peças</span>` : f ? `<span class="pill ok">Contado a ${quando(f.fec_em)}</span>` : '<span class="pill p">Por contar</span>'}</button>`; }).join('')}</div></section>`;
  const l = lugar(V.local), c = aberta(l.id), linhas = c ? c.linhas : [], fs = fechadas(l.id);
  return `<section><p><button type="button" class="btn ghost" data-voltar data-ic="voltar">Locais</button></p><h2>${esc(l.nome)}</h2>
    <p class="muted">${c ? `Contagem aberta por ${esc(c.por)} a ${quando(c.em)}.` : 'Sem contagem aberta. Abre-se sozinha quando juntar o primeiro item.'}</p><p class="av sm" id="ut-fila"></p>
    <div class="seg"><button type="button" class="btn primary" data-novo="contagem">Item novo</button><button type="button" class="btn" data-juntar>Juntar do catálogo</button></div>
    ${linhas.map(x => { const i = item(x.item) || { nome: 'Item', cod: '', tipo: '' };
      return `<div class="ln ut-ln" data-item="${esc(x.item)}"><div class="ut-it"><button type="button" class="ut-fb" data-ver="${esc(x.item)}" aria-label="Ver a fotografia em grande">${foto(i.foto, 'ut-mini g', i.tipo)}</button><div><b>${esc(i.nome)}</b>${rot(i) ? `<br><span class="sm">${esc(rot(i))}</span>` : ''}<br><span class="muted sm">${esc(i.cod)}</span>${ckTxt(i.tipo, 4) ? `<br><span class="sm ut-ck">Serve: ${esc(ckTxt(i.tipo, 4))}</span>` : ''}</div></div>
        <div class="cx"><label class="lb">Em bom estado<input type="number" inputmode="numeric" min="0" max="100000" data-q value="${x.qtd}"></label><label class="lb">A abater<input type="number" inputmode="numeric" min="0" max="100000" data-ab value="${x.abater || 0}"></label><button type="button" class="btn ghost sm" data-tirar>Tirar</button></div></div>`; }).join('')}
    ${linhas.length ? `<div class="tot"><span>${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'}</span><span>${pecas(c)} peças em bom estado</span></div>` : ''}
    ${c && linhas.length ? (S.eu.sup ? '<p><button type="button" class="btn sea" data-fechar>Fechar a contagem deste local</button></p>' : '<p class="muted sm">A contagem é fechada por uma supervisora ou pela gerência.</p>') : ''}
    ${fs.length ? `<details><summary>Contagens fechadas (${fs.length})</summary>${fs.map(f => `<p class="sm">${quando(f.fec_em)}, por ${esc(f.fec || '')}: ${f.linhas.length} itens, ${pecas(f)} peças${f.nota ? '. ' + esc(f.nota) : ''}</p>`).join('')}</details>` : ''}</section>`;
}

function vCatalogo() {
  const b = chave(V.busca), sf = S.itens.filter(i => !i.foto).length, g = S.eu.gestor;
  const L = S.itens.filter(i => (V.cfam === 'semfoto' ? !i.foto : !V.cfam || tipo(i.tipo).f === V.cfam) && (!b || procura(i).includes(b)));
  const tot = i => i.saldos ? Object.values(i.saldos).reduce((s, n) => s + n, 0) : null, soma = A => A.reduce((s, i) => s + (tot(i) || 0), 0);
  const conta = A => plural(A.length, 'modelo', 'modelos') + (g ? ', ' + plural(soma(A), 'peça', 'peças') : '');
  const abertas = g ? S.locais.filter(l => aberta(l.id)).map(l => l.nome) : [];
  let h = '';
  for (const f of S.familias.filter(f => !f.eq)) {  // família > grupo > tipo > modelos
    const If = L.filter(i => tipo(i.tipo).f === f.id); if (!If.length) continue;
    h += `<div class="ut-fam"><h3>${esc(f.nome)}</h3><span>${conta(If)}</span></div>`;
    for (const [gr, ts] of grupos(S.tipos.filter(t => t.f === f.id))) {
      const Ig = If.filter(i => tipo(i.tipo).g === gr); if (!Ig.length) continue;
      h += `<div class="ut-grp"><b>${esc(gr)}</b><span>${conta(Ig)}</span></div>`;
      for (const t of ts) {
        const It = Ig.filter(i => i.tipo === t.id); if (!It.length) continue;
        h += `<div class="ut-tb" data-tipo="${esc(t.id)}"><div class="ut-th">${desenho(t)}<div><b>${esc(t.nome)}</b><br><span class="muted sm">${conta(It)}</span>${ckTxt(t.id, 6) ? `<br><span class="sm ut-ck">Serve: ${esc(ckTxt(t.id, 6))}</span>` : ''}</div></div><div class="ut-grid">${It.map(i => `<button type="button" class="ut-card" data-ver="${esc(i.id)}">${foto(i.foto, 'ut-foto', i.tipo)}<b>${esc(i.nome)}</b>${rot(i) ? `<span class="sm">${esc(rot(i))}</span>` : ''}<span class="muted sm">${esc(i.cod)}${tot(i) != null ? ', ' + plural(tot(i), 'peça', 'peças') : ''}${i.critico ? ', crítico' : ''}</span></button>`).join('')}</div></div>`;
      }
    }
  }
  return `<section><h2>Catálogo</h2><p class="muted">${plural(S.itens.length, 'modelo', 'modelos')}${sf ? `, ${sf} sem fotografia` : ''}. Está arrumado por família, grupo e tipo; cada tipo pode ter vários modelos.${g ? ' Os totais contam as contagens fechadas.' : ''}</p>
    ${abertas.length ? `<p class="av sm">Contagens ainda abertas, que só entram nos totais depois de fechadas: ${esc(abertas.join(', '))}.</p>` : ''}
    <div class="seg">${[['', 'Todos'], ...S.familias.filter(f => !f.eq).map(f => [f.id, f.nome]), ...(sf ? [['semfoto', 'Sem fotografia']] : [])].map(([k, t]) => `<button type="button" class="btn sm" data-cfam="${k}" aria-pressed="${V.cfam === k}">${esc(t)}</button>`).join('')}</div>
    <p><input type="search" id="c-busca" placeholder="Procurar por nome, tipo, cocktail ou código" value="${esc(V.busca)}" style="width:100%"></p>
    <p><button type="button" class="btn sm" data-ck>Cocktails e copos</button></p>
    ${h || '<p class="muted">Nada para mostrar.</p>'}
    <p><button type="button" class="btn" data-novo="catalogo">Item novo</button></p></section>`;
}

function vEquip() {
  const L = S.equip.filter(e => !V.eloc || e.local === V.eloc);
  return `<section><h2>Equipamentos</h2><p class="muted">${S.equip.length} ${S.equip.length === 1 ? 'equipamento registado' : 'equipamentos registados'}. Registe também os que não são da Requinte, com o dono indicado.</p>
    <div class="seg">${[['', 'Todos'], ...S.locais.filter(l => l.activo).map(l => [l.id, l.nome])].map(([k, t]) => `<button type="button" class="btn sm" data-eloc="${esc(k)}" aria-pressed="${V.eloc === k}">${esc(t)}</button>`).join('')}</div>
    <p><button type="button" class="btn primary" data-eq="">Novo equipamento</button></p>
    ${L.map(e => `<button type="button" class="pd ut-eq" data-eq="${esc(e.id)}">${foto(e.foto, 'ut-mini', e.tipo)}<span><b>${esc(e.cod)} ${esc(e.nome)}</b><br><span class="muted sm">${esc([e.marca, e.modelo].filter(Boolean).join(' ') || tipo(e.tipo).nome || '')}, ${esc(lugar(e.local).nome || '')}</span><br>${e.dono !== 'requinte' ? `<span class="pill w">${esc(e.dono_nome || DONO[e.dono])}</span> ` : ''}${e.estado !== 'uso' ? `<span class="pill c">${ESTADO[e.estado]}</span>` : ''}</span></button>`).join('') || '<p class="muted">Ainda sem equipamentos neste local.</p>'}</section>`;
}

function vDef() {
  return `<section><h2>Quem pode contar</h2><p class="muted">A gerência e as supervisoras entram sempre. Marque aqui os chefes de sala e outras pessoas que também fazem contagens.</p>
    ${(S.equipa || []).map(p => `<label class="ck"><input type="checkbox" data-papel="${esc(p.id)}"${p.inv || p.auto ? ' checked' : ''}${p.auto ? ' disabled' : ''}>${esc(p.nome)}${p.auto ? ' <span class="muted sm">(supervisão ou gerência)</span>' : ''}</label>`).join('')}</section>
    <section><h2>Locais</h2><p class="muted">Toque num local para mudar o nome ou o responsável.</p>
    ${S.locais.map(l => `<button type="button" class="pd ut-local" data-ed-local="${esc(l.id)}"><b>${esc(l.nome)}</b><span class="muted sm">${esc(l.resp)}${l.reserva ? ', reserva' : ''}${l.activo ? '' : ', desactivado'}</span></button>`).join('')}
    <p><button type="button" class="btn" data-ed-local="">Juntar um local</button></p></section>`;
}

// ---------- folhas ----------
function tiposHtml(f, b, sel) {  // tipos de uma família, por grupos; com procura, vê-se em todas as famílias
  const L = S.tipos.filter(t => !fam(t.f).eq && (b ? chave([t.nome, t.usos, t.g, (t.var || []).join(' '), ckDe(t.id).join(' ')].join(' ')).includes(b) : t.f === f));
  if (!L.length) return '<p class="muted">Nenhum tipo com esse nome. Experimente outra palavra.</p>';
  const F = b ? S.familias.filter(x => !x.eq).map(x => [x, L.filter(t => t.f === x.id)]).filter(x => x[1].length) : [[fam(f), L]];
  return F.map(([x, ts]) => grupos(ts).map(([g, tg]) => `<h4 class="ut-gh">${b ? esc(x.nome) + ': ' : ''}${esc(g)}</h4><div class="ut-tipos">${tg.map(t => `<button type="button" class="ut-tp" data-tp="${esc(t.id)}" aria-pressed="${t.id === sel}">${desenho(t, true)}<b>${esc(t.nome)}</b>${t.usos ? `<small>${esc(t.usos)}</small>` : ''}${ckTxt(t.id, 3) ? `<small class="ut-ck">${esc(ckTxt(t.id, 3))}</small>` : ''}</button>`).join('')}</div>`).join('')).join('');
}

function folhaItem(ctx, id) {  // ctx: 'contagem' (com quantidade) ou 'catalogo'; id: item a alterar
  const i = id ? item(id) : null; fotoEscolhida = null; if (!fam(V.fam).id || fam(V.fam).eq) V.fam = 'copos';
  let tp = '', vr = i ? (i.var || '') : '', usar = '', auto = '', semFoto = false;
  openSheet(`<h3>${i ? 'Alterar o item' : 'Item novo'}</h3>${i ? `<p class="muted sm">${esc(i.cod)}${i.mod ? ', modelo ' + esc(i.mod) : ''}</p>` : ''}
    <div id="ni-p1"${i ? ' hidden' : ''}><p class="muted sm">Escolha o tipo pelo desenho. Pode procurar pelo nome do tipo ou do cocktail da carta.</p>
      <div class="seg" id="ni-fam">${S.familias.filter(f => !f.eq).map(f => `<button type="button" class="btn sm" data-f="${f.id}" aria-pressed="${f.id === V.fam}">${esc(f.nome)}</button>`).join('')}</div>
      <p><input type="search" id="ni-tbusca" placeholder="Procurar: sopa, martini, sex on the beach" style="width:100%" autocomplete="off"></p>
      <div id="ni-tipos"></div>
      ${S.eu.sup ? '<details class="ut-tn"><summary>Não encontro o tipo</summary><div class="cp"><label>Nome do tipo novo<input id="tn-nome" maxlength="50" autocomplete="off"></label><label>Grupo<select id="tn-grupo"></select></label></div><p class="av sm" id="tn-msg"></p><p><button type="button" class="btn sm" id="tn-ok">Juntar este tipo</button></p></details>' : ''}
      <div class="seg"><button type="button" class="btn ghost" data-fechar-folha>Cancelar</button></div></div>
    <div id="ni-p2"${i ? '' : ' hidden'}><div class="ut-tsel" id="ni-tsel"></div><div id="ni-mods"></div>
      <div id="ni-form"><div id="ni-vb" hidden><span class="lbv">De que tipo?</span><div class="seg" id="ni-vars"></div></div>
        <div class="cp"><label>Nome<input id="ni-nome" maxlength="80" value="${esc(i ? i.nome : '')}" autocomplete="off"></label>
          <label>O que distingue este modelo (desenho, tamanho, marca)<input id="ni-det" maxlength="120" value="${esc(i ? i.det : '')}" autocomplete="off"></label>
          ${ctx === 'contagem' ? '<label>Quantidade em bom estado<input id="ni-q" type="number" inputmode="numeric" min="0" max="100000"></label>' : ''}</div>
        ${i && i.foto ? `<img class="ut-prev" alt="" src="${esc(i.foto)}">` : ''}${campoFoto('ni')}
        ${i && S.eu.gestor ? `<label class="ck"><input type="checkbox" id="ni-crit"${i.critico ? ' checked' : ''}>Item crítico (contado em cada passagem de turno)</label>` : ''}
        <p class="av sm" id="ni-msg"></p><div class="seg"><button type="button" class="btn primary" id="ni-ok">Guardar</button><button type="button" class="btn ghost" data-fechar-folha>Cancelar</button>${i && S.eu.sup ? '<button type="button" class="btn ghost" id="ni-arq">Tirar do catálogo</button>' : ''}</div></div></div>`, r => {
    const nome = $('ni-nome'), p1 = $('ni-p1'), p2 = $('ni-p2');
    const pintaTipos = () => { $('ni-tipos').innerHTML = tiposHtml(V.fam, chave($('ni-tbusca').value), tp); if ($('tn-grupo')) $('tn-grupo').innerHTML = opcoes(grupos(S.tipos.filter(t => t.f === V.fam)).map(([g]) => [g, g]), ''); };
    const pintaVars = () => { const vs = tipo(tp).var || []; $('ni-vb').hidden = !vs.length; $('ni-vars').innerHTML = vs.map(v => `<button type="button" class="btn sm" data-var="${esc(v)}" aria-pressed="${v === vr}">${esc(v)}</button>`).join(''); };
    const escolhe = t0 => {  // tipo escolhido: mostra os modelos que já existem (para não se criar um repetido) e, se for novo, o resto da ficha
      tp = t0; const t = tipo(tp), ms = i ? [] : S.itens.filter(x => x.tipo === tp); usar = '';
      if (!(t.var || []).includes(vr) && !(i && i.tipo === tp)) vr = '';
      $('ni-tsel').innerHTML = `${desenho(t, true)}<div><b>${esc(t.nome)}</b>${t.usos ? `<br><span class="muted sm">${esc(t.usos)}</span>` : ''}${ckDe(tp).length ? `<br><span class="sm ut-ck">Na carta: ${esc(ckDe(tp).join(', '))}</span>` : ''}</div><button type="button" class="btn ghost sm" id="ni-mudar">Mudar o tipo</button>`;
      if (!nome.value.trim() || nome.value === auto) { nome.value = t.nome; auto = t.nome; }
      pintaVars();
      $('ni-mods').innerHTML = ms.length ? `<p class="ut-ja"><b>${ms.length === 1 ? 'Já há 1 modelo' : 'Já há ' + ms.length + ' modelos'} de ${esc(t.nome)}.</b> Se for ${ms.length === 1 ? 'este' : 'um destes'}, toque na fotografia. Se for diferente, é um modelo novo.</p>
        <div class="ut-grid">${ms.map(m => `<button type="button" class="ut-card" data-usar="${esc(m.id)}" aria-pressed="false">${foto(m.foto, 'ut-foto', m.tipo)}<b>Modelo ${esc(m.mod || '')}</b><span class="muted sm">${esc([m.var, m.det].filter(Boolean).join(', ') || m.nome)}</span></button>`).join('')}</div><div id="ni-usar"></div><p><button type="button" class="btn" id="ni-novo-mod">É um modelo novo</button></p>` : '';
      $('ni-form').hidden = !!ms.length; p1.hidden = true; p2.hidden = false;
    };
    $('ni-tbusca').addEventListener('input', pintaTipos);
    r.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.f) { V.fam = b.dataset.f; r.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('ni-tbusca').value = ''; return pintaTipos(); }
      if (b.dataset.tp) return escolhe(b.dataset.tp);
      if (b.id === 'ni-mudar') { p2.hidden = true; p1.hidden = false; V.fam = tipo(tp).f || V.fam; r.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x.dataset.f === V.fam)); return pintaTipos(); }
      if (b.dataset.var != null) { vr = vr === b.dataset.var ? '' : b.dataset.var; return pintaVars(); }
      if (b.id === 'ni-novo-mod') { usar = ''; $('ni-usar').innerHTML = ''; r.querySelectorAll('[data-usar]').forEach(x => x.setAttribute('aria-pressed', 'false')); $('ni-form').hidden = false; return nome.scrollIntoView({ block: 'center' }); }
      if (b.dataset.usar) {
        const m = item(b.dataset.usar); if (!m) return;
        if (ctx !== 'contagem') { closeSheet(); return folhaVer(m.id); }
        const c = aberta(V.local); if (c && c.linhas.some(l => l.item === m.id)) { closeSheet(); return toast('Este modelo já está nesta contagem. Mude a quantidade na lista.', 5000); }
        usar = m.id; r.querySelectorAll('[data-usar]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('ni-form').hidden = true;
        $('ni-usar').innerHTML = `<div class="cp"><label>Quantidade em bom estado do modelo ${esc(m.mod || '')}<input id="ni-uq" type="number" inputmode="numeric" min="0" max="100000"></label></div><p><button type="button" class="btn primary" id="ni-uok">Juntar à contagem</button></p>`;
        return $('ni-uq').focus();
      }
      if (b.id === 'ni-uok') { const q = inteiro($('ni-uq').value); if (isNaN(q)) return toast('Escreva a quantidade.'); contar(V.local, usar, q, 0); closeSheet(); render(); return toast('Juntado à contagem.', 1500); }
      if (b.id === 'tn-ok') {
        const n = $('tn-nome').value.trim(); if (n.length < 2) return $('tn-msg').textContent = 'Escreva o nome do tipo.';
        b.disabled = true; const x = await gravar('tipo', { familia: V.fam, nome: n, grupo: $('tn-grupo').value }); b.disabled = false; if (!x || !x.tipo) return;
        try { Object.assign(S, await rpc('ut_ler')); } catch (err) {}
        return tipo(x.tipo).id ? escolhe(x.tipo) : pintaTipos();
      }
    });
    if (i) escolhe(i.tipo); else pintaTipos();
    $('ni-ok').addEventListener('click', async e => {
      const msg = $('ni-msg'), q = ctx === 'contagem' ? inteiro($('ni-q').value) : 0;
      if (!tp) return msg.textContent = 'Escolha o tipo.'; if (nome.value.trim().length < 2) return msg.textContent = 'Escreva o nome do item.';
      if (ctx === 'contagem' && isNaN(q)) return msg.textContent = 'Escreva a quantidade em bom estado (pode ser 0).';
      if (!fotoEscolhida && !(i && i.foto) && !semFoto) { semFoto = true; return msg.textContent = 'Falta a fotografia. Tire-a agora, ou toque outra vez em Guardar para a pôr mais tarde.'; }
      e.target.disabled = true; msg.textContent = fotoEscolhida ? 'A enviar a fotografia...' : 'A guardar...';
      const novo = { id: i ? i.id : crypto.randomUUID(), tipo: tp, nome: nome.value.trim(), det: $('ni-det').value.trim(), var: vr, foto: '' };
      try { if (fotoEscolhida) novo.foto = await enviarFoto(fotoEscolhida, 'itens', novo.id); }
      catch (err) { e.target.disabled = false; semFoto = true; fotoEscolhida = null; $('ni-prev').hidden = true; return msg.textContent = err.message + ' Pode tirar outra, ou tocar em Guardar para ficar sem fotografia e pô-la mais tarde.'; }
      if ($('ni-crit')) novo.critico = $('ni-crit').checked;
      const ok = ctx === 'contagem' ? await gravar('contar', { local: V.local, qtd: q, novo }) : await gravar('item', novo);
      if (!ok) { e.target.disabled = false; msg.textContent = ''; return; }
      closeSheet(); toast(i ? 'Item alterado.' : 'Item guardado.'); await actualizar();
    });
    if ($('ni-arq')) $('ni-arq').addEventListener('click', async () => { if (await gravar('arquivar', { item: i.id }, 'Item tirado do catálogo.')) { closeSheet(); await actualizar(); } });
  });
}

function folhaJuntar() {
  const c = aberta(V.local), ja = new Set(c ? c.linhas.map(l => l.item) : []); let b = '';
  const lista = () => S.itens.filter(i => !ja.has(i.id) && (!b || procura(i).includes(b))).slice(0, 60).map(i => `<div class="ln ut-ln" data-item="${esc(i.id)}"><div class="ut-it">${foto(i.foto, 'ut-mini g', i.tipo)}<div><b>${esc(i.nome)}</b>${rot(i) ? `<br><span class="sm">${esc(rot(i))}</span>` : ''}<br><span class="muted sm">${esc(i.cod)}</span></div></div><div class="cx"><label class="lb">Em bom estado<input type="number" inputmode="numeric" min="0" max="100000" data-jq></label><button type="button" class="btn primary sm" data-jok>Juntar</button></div></div>`).join('') || '<p class="muted">Não há mais itens no catálogo. Use "Item novo".</p>';
  openSheet(`<h3>Juntar do catálogo</h3><p class="muted sm">Itens que já existem noutro local. Escreva a quantidade deste local e toque em Juntar.</p><p><input type="search" id="j-busca" placeholder="Procurar por nome ou tipo" style="width:100%"></p><div id="j-lista">${lista()}</div><div class="seg"><button type="button" class="btn ghost" data-fechar-folha>Fechar</button></div>`, () => {
    $('j-busca').addEventListener('input', e => { b = chave(e.target.value); $('j-lista').innerHTML = lista(); });
    $('j-lista').addEventListener('click', e => { const bt = e.target.closest('[data-jok]'); if (!bt) return; const ln = bt.closest('[data-item]'), q = inteiro(ln.querySelector('[data-jq]').value); if (isNaN(q)) return toast('Escreva a quantidade.'); contar(V.local, ln.dataset.item, q, 0); ja.add(ln.dataset.item); $('j-lista').innerHTML = lista(); render(); toast('Juntado.', 1200); });
  });
}

function folhaVer(id) {
  const i = item(id); if (!i) return; const t = tipo(i.tipo), irm = S.itens.filter(x => x.tipo === i.tipo && x.id !== i.id);
  openSheet(`<h3>${esc(i.nome)}</h3><div class="ut-tsel">${desenho(t, true)}<div><b>${esc(t.nome || '')}</b><br><span class="muted sm">${esc([fam(t.f).nome, t.g].filter(Boolean).join(', '))}</span></div></div>
    <p>${esc([rot(i), i.cod].filter(Boolean).join(', '))}${i.critico ? ', item crítico' : ''}</p>${i.foto ? `<img class="ut-prev g" alt="" src="${esc(i.foto)}">` : '<p class="av">Sem fotografia. Toque em Alterar para a tirar.</p>'}
    ${ckDe(i.tipo).length ? `<p class="sm ut-ck">Cocktails servidos neste copo: ${esc(ckDe(i.tipo).join(', '))}.</p>` : ''}
    ${irm.length ? `<p class="muted sm">Outros modelos deste tipo: ${esc(irm.map(x => x.mod || x.cod).join(', '))}.</p>` : ''}
    ${i.saldos ? `<h3 style="font-size:16px">Existência por local</h3>${S.locais.filter(l => i.saldos[l.id]).map(l => `<div class="tot" style="border-top:1px solid var(--line);font-weight:400"><span>${esc(l.nome)}</span><b>${i.saldos[l.id]}</b></div>`).join('') || '<p class="muted sm">Ainda sem contagens fechadas.</p>'}` : ''}
    <div class="seg"><button type="button" class="btn primary" id="v-ed">Alterar</button><button type="button" class="btn ghost" data-fechar-folha>Fechar</button></div>`, () => $('v-ed').addEventListener('click', () => folhaItem('catalogo', id)));
}

function folhaCocktails() {  // cada cocktail da carta e o copo em que se serve; a supervisão e a gerência escolhem o copo
  const copos = grupos(S.tipos.filter(t => t.f === 'copos')), sup = S.eu.sup, L = S.cocktails || [], sem = L.filter(c => !c.tipo).length;
  const linha = c => `<div class="ut-ckl" data-ck-item="${esc(c.id)}"><span>${esc(c.nome)}</span>${sup ? `<select aria-label="Copo de ${esc(c.nome)}"><option value="">Sem copo</option>${copos.map(([g, ts]) => `<optgroup label="${esc(g)}">${opcoes(ts.map(t => [t.id, t.nome]), c.tipo || '')}</optgroup>`).join('')}</select>` : `<b>${esc(c.tipo ? (tipo(c.tipo).nome || '') : 'Sem copo')}</b>`}</div>`;
  openSheet(`<h3>Cocktails e copos</h3><p class="muted sm">Os cocktails são os que estão activos na carta. ${sup ? 'Escolha o copo em que cada um se serve; fica logo guardado.' : 'O copo de cada um é definido pela supervisão ou pela gerência.'}</p>
    ${L.length ? '' : '<p class="av">Não foi possível ler os cocktails da carta. Tente mais tarde.</p>'}<p class="av sm" id="ck-sem">${sem ? plural(sem, 'cocktail sem copo', 'cocktails sem copo') + '.' : ''}</p>
    ${[...new Set(L.map(c => c.cat))].map(k => `<h4 class="ut-gh">${esc(k)}</h4>${L.filter(c => c.cat === k).map(linha).join('')}`).join('')}
    <div class="seg"><button type="button" class="btn ghost" data-fechar-folha>Fechar</button></div>`, r => {
    r.addEventListener('change', async e => {
      const sel = e.target.closest('select'), ln = sel && sel.closest('[data-ck-item]'), c = ln && L.find(x => x.id === ln.dataset.ckItem); if (!c) return;
      if (await gravar('cocktail', { item: c.id, tipo: sel.value }, 'Guardado.')) { c.tipo = sel.value || null; const n = L.filter(x => !x.tipo).length; $('ck-sem').textContent = n ? plural(n, 'cocktail sem copo', 'cocktails sem copo') + '.' : ''; render(); }
      else sel.value = c.tipo || '';
    });
  });
}

function folhaEquip(id) {
  const e = id ? S.equip.find(x => x.id === id) : null, v = k => esc(e ? (e[k] ?? '') : ''); fotoEscolhida = null;
  const tipos = grupos(S.tipos.filter(t => fam(t.f).eq)).map(([g, ts]) => `<optgroup label="${esc(g)}">${opcoes(ts.map(t => [t.id, t.nome]), e ? e.tipo : '')}</optgroup>`).join('');
  openSheet(`<h3>${e ? esc(e.cod) : 'Novo equipamento'}</h3>
    <div class="cp"><label>Tipo<select id="eq-tipo">${tipos}</select></label><label>Nome<input id="eq-nome" maxlength="80" value="${v('nome')}" autocomplete="off"></label>
      <label>Local<select id="eq-local">${opcoes(S.locais.filter(l => l.activo).map(l => [l.id, l.nome]), e ? e.local : V.eloc)}</select></label>
      <label>De quem é<select id="eq-dono">${opcoes(Object.entries(DONO), e ? e.dono : 'requinte')}</select></label>
      <label id="eq-dn"${!e || e.dono === 'requinte' ? ' hidden' : ''}>Nome do dono<input id="eq-dono-nome" maxlength="60" list="eq-donos" value="${v('dono_nome')}" autocomplete="off"><datalist id="eq-donos">${DONOS.map(d => `<option value="${esc(d)}">`).join('')}</datalist></label>
      <label>Marca<input id="eq-marca" maxlength="60" value="${v('marca')}" autocomplete="off"></label><label>Modelo<input id="eq-modelo" maxlength="60" value="${v('modelo')}" autocomplete="off"></label>
      <label>Número de série ou IMEI<input id="eq-serie" maxlength="60" value="${v('serie')}" autocomplete="off"></label>
      <label>Estado<select id="eq-estado">${opcoes(Object.entries(ESTADO).filter(([k]) => k !== 'abatido' || S.eu.gestor), e ? e.estado : 'uso')}</select></label>
      ${S.eu.gestor ? `<label>Valor (MT)<input id="eq-valor" type="number" inputmode="numeric" min="0" value="${v('valor')}"></label>` : ''}
      <label>Data de compra<input id="eq-comprado" type="date" class="dt" value="${v('comprado')}"></label><label>Garantia até<input id="eq-garantia" type="date" class="dt" value="${v('garantia')}"></label></div>
    <label class="lb" style="margin-top:10px">Nota<input id="eq-nota" maxlength="300" value="${v('nota')}" autocomplete="off"></label>
    ${e && e.foto ? `<img class="ut-prev" alt="" src="${esc(e.foto)}">` : ''}${campoFoto('eq')}
    <p class="av sm" id="eq-msg"></p><div class="seg"><button type="button" class="btn primary" id="eq-ok">Guardar</button><button type="button" class="btn ghost" data-fechar-folha>Cancelar</button></div>`, () => {
    const nome = $('eq-nome'), sel = $('eq-tipo'); let auto = e ? '' : (nome.value = sel.selectedOptions[0] ? sel.selectedOptions[0].text : '');
    sel.addEventListener('change', () => { const t = sel.selectedOptions[0].text; if (!nome.value.trim() || nome.value === auto) { nome.value = t; auto = t; } });
    $('eq-dono').addEventListener('change', x => { $('eq-dn').hidden = x.target.value === 'requinte'; });
    $('eq-ok').addEventListener('click', async x => {
      const msg = $('eq-msg'); if (nome.value.trim().length < 2) return msg.textContent = 'Escreva o nome do equipamento.';
      if ($('eq-dono').value !== 'requinte' && !$('eq-dono-nome').value.trim()) return msg.textContent = 'Escreva o nome do dono.';
      x.target.disabled = true; msg.textContent = fotoEscolhida ? 'A enviar a fotografia...' : 'A guardar...';
      const p = { id: e ? e.id : crypto.randomUUID(), tipo: sel.value, nome: nome.value.trim(), local: $('eq-local').value, dono: $('eq-dono').value, dono_nome: $('eq-dono').value === 'requinte' ? '' : $('eq-dono-nome').value.trim(),
        marca: $('eq-marca').value, modelo: $('eq-modelo').value, serie: $('eq-serie').value, estado: $('eq-estado').value, comprado: $('eq-comprado').value, garantia: $('eq-garantia').value, nota: $('eq-nota').value, foto: '' };
      if ($('eq-valor')) p.valor = $('eq-valor').value;
      try { if (fotoEscolhida) p.foto = await enviarFoto(fotoEscolhida, 'equip', p.id); } catch (err) { x.target.disabled = false; return msg.textContent = err.message; }
      const r = await gravar('equip', p); if (!r) { x.target.disabled = false; msg.textContent = ''; return; }
      closeSheet(); toast((r.cod || 'Equipamento') + ' guardado.'); await actualizar();
    });
  });
}

function folhaLocal(id) {
  const l = id ? lugar(id) : null;
  openSheet(`<h3>${l ? 'Alterar o local' : 'Juntar um local'}</h3><div class="cp"><label>Nome<input id="lo-nome" maxlength="40" value="${esc(l ? l.nome : '')}"></label><label>Responsável<input id="lo-resp" maxlength="60" value="${esc(l ? l.resp : '')}"></label></div>
    <label class="ck"><input type="checkbox" id="lo-res"${l && l.reserva ? ' checked' : ''}>É a reserva (stock de reposição)</label>${l ? `<label class="ck"><input type="checkbox" id="lo-act"${l.activo ? ' checked' : ''}>Local em uso</label>` : ''}
    <div class="seg"><button type="button" class="btn primary" id="lo-ok">Guardar</button><button type="button" class="btn ghost" data-fechar-folha>Cancelar</button></div>`, () =>
    $('lo-ok').addEventListener('click', async () => { if (await gravar('local', { id: l ? l.id : '', nome: $('lo-nome').value, resp: $('lo-resp').value, reserva: $('lo-res').checked, activo: $('lo-act') ? $('lo-act').checked : true }, 'Guardado.')) { closeSheet(); await actualizar(); } }));
}

// ---------- acções ----------
document.addEventListener('click', async e => {
  const t = e.target, b = t.closest('button'); if (!b) return;
  if (b.dataset.tab) { V.tab = b.dataset.tab; return render(); }
  if (b.hasAttribute('data-fechar-folha')) return closeSheet();
  if (b.dataset.local) { V.local = b.dataset.local; window.scrollTo(0, 0); return render(); }
  if (b.hasAttribute('data-voltar')) { V.local = ''; return render(); }
  if (b.dataset.novo) return folhaItem(b.dataset.novo);
  if (b.hasAttribute('data-juntar')) return folhaJuntar();
  if (b.hasAttribute('data-ck')) return folhaCocktails();
  if (b.hasAttribute('data-tirar')) { const id = b.closest('[data-item]').dataset.item, c = aberta(V.local); V.fila = V.fila.filter(f => !(f.local === V.local && f.item === id)); guardaFila(); if (c) c.linhas = c.linhas.filter(l => l.item !== id); render(); await gravar('tirar', { local: V.local, item: id }); return; }
  if (b.hasAttribute('data-fechar')) {
    if (V.fila.length) return toast('Ainda há quantidades por enviar. Espere pela ligação e tente de novo.', 5000);
    const c = aberta(V.local), l = lugar(V.local);
    return openSheet(`<h3>Fechar a contagem</h3><p>${esc(l.nome)}: ${c.linhas.length} itens, ${pecas(c)} peças em bom estado. Depois de fechada, estas quantidades passam a ser a existência do local. Os itens que não foram contados ficam como estavam.</p><label class="lb">Nota (opcional)<input id="fe-nota" maxlength="300"></label><div class="seg"><button type="button" class="btn sea" id="fe-ok">Fechar a contagem</button><button type="button" class="btn ghost" data-fechar-folha>Ainda não</button></div>`,
      () => $('fe-ok').addEventListener('click', async x => { x.target.disabled = true; if (await gravar('fechar', { local: V.local, nota: $('fe-nota').value }, 'Contagem fechada.')) { closeSheet(); V.local = ''; await actualizar(); } else x.target.disabled = false; }));
  }
  if (b.dataset.cfam != null) { V.cfam = b.dataset.cfam; return render(); }
  if (b.dataset.ver) return folhaVer(b.dataset.ver);
  if (b.dataset.eloc != null) { V.eloc = b.dataset.eloc; return render(); }
  if (b.dataset.eq != null) return folhaEquip(b.dataset.eq);
  if (b.dataset.edLocal != null) return folhaLocal(b.dataset.edLocal);
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.foto) { const f = t.files && t.files[0]; if (!f) return; fotoEscolhida = f; const pv = $(t.dataset.foto + '-prev'); if (pv) { pv.src = URL.createObjectURL(f); pv.hidden = false; } return; }
  if (t.dataset.papel) { if (!(await gravar('papel', { staff: t.dataset.papel, dar: t.checked }, t.checked ? 'Já pode contar.' : 'Deixou de poder contar.'))) t.checked = !t.checked; return; }
  const ln = t.closest('.ut-ln'); if (ln && (t.hasAttribute('data-q') || t.hasAttribute('data-ab')) && V.tab === 'contagem' && !$('sheet-root').innerHTML) {
    const q = inteiro(ln.querySelector('[data-q]').value), ab = inteiro(ln.querySelector('[data-ab]').value || '0');
    if (isNaN(q) || isNaN(ab)) return toast('Escreva um número inteiro.');
    contar(V.local, ln.dataset.item, q, ab); const c = aberta(V.local), tot = document.querySelector('#app .tot'); if (tot) tot.lastElementChild.textContent = pecas(c) + ' peças em bom estado';
  }
});
document.addEventListener('input', e => { if (e.target.id === 'c-busca') { V.busca = e.target.value; const p = e.target.selectionStart; render(); const n = $('c-busca'); n.focus(); try { n.setSelectionRange(p, p); } catch (x) {} } });
window.addEventListener('online', enviarFila); setInterval(enviarFila, 15000);
$('a-sair').addEventListener('click', async () => { sess.clear(); try { await sb.auth.signOut(); } catch (e) {} location.replace('entrar.html'); });
(async () => {
  try { const { data } = await sb.auth.getSession(); if (!data || !data.session) return U.loginUI(); } catch (e) { return U.loginUI(); }
  await actualizar(); enviarFila(); setInterval(() => actualizar(true), 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) actualizar(true); });
})();
})();
