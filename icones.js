/* Ícones das páginas da equipa (Requinte CNB).
   Só aparência: desenha ícones de linha guardados neste ficheiro (sem pedidos a outros sites)
   e junta-os aos separadores, às páginas da Entrada da equipa e a outros sítios marcados com data-ic.
   Não lê nem envia dados e não altera o funcionamento das páginas. */
(function () {
  'use strict';
  var P = {
    // páginas e separadores
    painel: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
    resumo: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    vendas: '<path d="M12 2v20"/><path d="M17 6.5c0-1.9-2.2-3.5-5-3.5s-5 1.6-5 3.5S9.2 10 12 10s5 1.6 5 3.5S14.8 17 12 17s-5-1.6-5-3.5"/>',
    produtos: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
    stock: '<path d="M3 21V9l9-6 9 6v12"/><path d="M8 21v-7h8v7"/><path d="M8 17h8"/>',
    equipa: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.6c2.6.2 4.3 2 5 5.4"/>',
    controlo: '<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    sistema: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/><path d="M12 16v4"/>',
    supervisao: '<path d="M9 4h6"/><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 12l2 2 4-4.5"/><path d="M8.5 17h7"/>',
    hoje: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    escala: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M7 13.5h3M14 13.5h3M7 17h3"/>',
    presencas: '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c.8-3.5 3.4-5.5 6.5-5.5 1.5 0 2.8.4 3.9 1.2"/><path d="M15 18l2 2 4-4.5"/>',
    mes: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M7 13h2M11 13h2M15 13h2M7 16.5h2M11 16.5h2"/>',
    mensagens: '<path d="M21 12a8 8 0 0 1-11.7 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/>',
    avisos: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    cozinha: '<path d="M6 13.9A4.5 4.5 0 0 1 7.5 5.2a5 5 0 0 1 9 0A4.5 4.5 0 0 1 18 13.9V20H6v-6.1z"/><path d="M6 16.5h12"/>',
    tempos: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M10 2h4"/>',
    nomes: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
    registo: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>',
    aprovisionamento: '<path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>',
    garcom: '<path d="M4 17h16"/><path d="M5 17a7 7 0 0 1 14 0"/><path d="M12 10V8"/><path d="M3 20h18"/>',
    balcao: '<path d="M3 10h18v10H3z"/><path d="M5 10V6h14v4"/><path d="M8 14h3M14 14h2"/>',
    gestao: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    fotos: '<rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="12" cy="12.5" r="3.5"/><path d="M8 5l1.5-2h5L16 5"/>',
    bilhetes: '<path d="M3 8a2 2 0 0 0 0 4v0a2 2 0 0 1 0 4v2h18v-2a2 2 0 0 1 0-4 2 2 0 0 0 0-4V6H3v2z"/><path d="M14 6v12" stroke-dasharray="2 2"/>',
    mesas: '<ellipse cx="12" cy="9" rx="8" ry="3"/><path d="M12 12v8M8 20h8"/>',
    porta: '<path d="M4 21V4a1 1 0 0 1 1-1h10l4 2v16"/><path d="M2 21h20"/><circle cx="12" cy="12.5" r=".9"/>',
    promotor: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    caixa: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M7 7V4h10v3"/><path d="M3 12h18"/><path d="M10 16h4"/>',
    bar: '<path d="M5 4h14l-7 8-7-8z"/><path d="M12 12v8M8 20h8"/>',
    pulseira: '<rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="12" cy="12" r="2"/>',
    // gerais
    sair: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/>',
    voltar: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    pin: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.3"/>',
    email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5L12 13l8.5-6.5"/>',
    seta: '<path d="M9 5l7 7-7 7"/>',
    actualizar: '<path d="M20 11a8 8 0 0 0-14.6-4.5L3 9"/><path d="M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14.6 4.5L21 15"/><path d="M21 20v-5h-5"/>',
    checklists: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8.5l1.5 1.5 2.5-3M8 15l1.5 1.5 2.5-3M14.5 9h2M14.5 15.5h2"/>',
    pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.2 4.2-6.5 8-6.5s7 2.3 8 6.5"/>'
  };
  // separadores e páginas sem ícone próprio usam o mais próximo
  var A = { pedidos: 'aprovisionamento', compras: 'aprovisionamento', armazem: 'stock', validades: 'tempos', etiquetas: 'nomes', sala: 'garcom', menu: 'garcom', caixas: 'caixa', entrada: 'porta' };

  var T = { 'sair': 'sair', 'outras páginas': 'voltar', 'actualizar': 'actualizar', 'balcão': 'balcao' };
  function svg(nome) {
    var k = P[nome] ? nome : A[nome]; if (!k) return null;
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    s.innerHTML = P[k]; // texto fixo deste ficheiro, nunca dados de fora
    return s;
  }
  function poe(el, nome, classe) {
    if (!el || el.querySelector(':scope > .ic, :scope > .ic-chip')) return;
    var s = svg(nome); if (!s) return;
    if (classe) { var c = document.createElement('span'); c.className = classe; c.setAttribute('aria-hidden', 'true'); c.appendChild(s); s = c; }
    el.insertBefore(s, el.firstChild);
  }
  function decora(raiz) {
    raiz = raiz || document;
    raiz.querySelectorAll('#nav button[data-tab], .tabs [data-tab]').forEach(function (b) { poe(b, b.dataset.tab); });
    raiz.querySelectorAll('.acesso[data-id]').forEach(function (b) { poe(b, b.dataset.id, 'ic-chip'); });
    // botões do cabeçalho reconhecidos pelo texto
    raiz.querySelectorAll('.top button, .top a').forEach(function (b) { var t = (b.textContent || '').trim().toLowerCase(); var n = T[t]; if (n) poe(b, n); });
    raiz.querySelectorAll('[data-ic]').forEach(function (b) { poe(b, b.dataset.ic); });
  }
  window.ICONES = { svg: svg, decora: decora };
  function arranca() {
    document.documentElement.classList.add('tema-requinte');
    decora();
    // o conteúdo das páginas é desenhado depois; volta a decorar quando muda
    var pend = false;
    new MutationObserver(function () { if (pend) return; pend = true; requestAnimationFrame(function () { pend = false; decora(); }); })
      .observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arranca); else arranca();
})();
