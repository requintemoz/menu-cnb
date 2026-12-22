/* Faixa de avisos para o televisor dos garçons. Acrescenta-se à página do televisor com uma linha:
   <script src="https://requintemoz.github.io/menu-cnb/avisos-tv.js"></script>
   Mostra os avisos da supervisão no fundo do ecrã. Sem internet, ou sem avisos, a faixa não aparece e o resto da página fica igual. */
(function () {
  var URL_ = 'https://kbyjspzkcvsurzpypfum.supabase.co/rest/v1/rpc/fn_avisos_tv';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtieWpzcHprY3ZzdXJ6cHlwZnVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM1MjI5ODksImV4cCI6MjEwOTA5ODk4OX0.cd5yrY8yBX7uJmLRzAhzXqf51JZmElqt3YCBs43Fq70';
  var T = { urgente: ['Urgente', '#e24b4a', '#fff'], esgotado: ['Não temos', '#a32d2d', '#fff'], promocao: ['Promoção', '#3b6d11', '#fff'], evento: ['Evento', '#185fa5', '#fff'], informacao: ['Informação', '#4b4e55', '#fff'] };
  var ALT = 104, cheio = !!document.getElementById('avisos-tv-cheio'), lista = [], pag = 0, falhas = 0, el = null;
  var css = document.createElement('style');
  css.textContent = '#faixa-avisos{position:fixed;left:0;right:0;bottom:0;height:' + ALT + 'px;background:#111;color:#fff;display:none;align-items:stretch;font-family:Roboto,"Segoe UI",Arial,sans-serif;z-index:50}#faixa-avisos .r{flex:none;display:flex;align-items:center;padding:0 26px;font-size:30px;font-weight:700}#faixa-avisos .t{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;padding:0 26px;line-height:1.2}#faixa-avisos .t b,#faixa-avisos .t span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#faixa-avisos .t b{font-size:36px}#faixa-avisos .t span{font-size:24px}#faixa-avisos .c{flex:none;display:flex;align-items:center;padding:0 22px;font-size:22px}body.com-avisos #zonas{height:calc(100% - 64px - ' + ALT + 'px)}';
  document.head.appendChild(css);
  function no(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  // junta os artigos em falta num só aviso; os outros aparecem um a um
  function paginas() {
    var fora = lista.filter(function (a) { return a.tipo === 'esgotado'; }), out = [], i, g;
    for (i = 0; i < fora.length; i += 4) { g = fora.slice(i, i + 4); out.push({ tipo: 'esgotado', titulo: g.map(function (a) { return a.titulo; }).join(', '), texto: g.filter(function (a) { return a.texto; }).map(function (a) { return a.titulo + ': ' + a.texto; }).join('. ') }); }
    var resto = lista.filter(function (a) { return a.tipo !== 'esgotado' && T[a.tipo]; });
    return resto.filter(function (a) { return a.tipo === 'urgente'; }).concat(out, resto.filter(function (a) { return a.tipo !== 'urgente'; }));
  }
  function mostra() {
    var p = paginas();
    document.body.classList.toggle('com-avisos', p.length > 0); el.style.display = p.length ? 'flex' : 'none'; el.textContent = ''; if (!p.length) return;
    pag = pag % p.length; var a = p[pag], t = T[a.tipo], r = no('div', 'r', t[0]); r.style.background = t[1]; r.style.color = t[2];
    var c = no('div', 't'); c.appendChild(no('b', '', a.titulo)); if (a.texto) c.appendChild(no('span', '', a.texto));
    el.appendChild(r); el.appendChild(c); if (p.length > 1) el.appendChild(no('div', 'c', (pag + 1) + ' de ' + p.length));
  }
  function mostraCheio() {
    var c = document.getElementById('avisos-tv-cheio'); c.textContent = '';
    if (!lista.length) { c.appendChild(no('p', 'nada', 'Sem avisos neste momento.')); return; }
    ['urgente', 'esgotado', 'promocao', 'evento', 'informacao'].forEach(function (k) {
      var l = lista.filter(function (a) { return a.tipo === k; }); if (!l.length) return;
      var s = no('section'); s.style.background = T[k][1]; s.appendChild(no('h2', '', T[k][0]));
      l.forEach(function (a) { var d = no('div'); d.appendChild(no('b', '', a.titulo)); if (a.texto) d.appendChild(no('span', '', a.texto)); s.appendChild(d); }); c.appendChild(s);
    });
  }
  function ler() {
    fetch(URL_, { method: 'POST', body: '{}', cache: 'no-store', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY } })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) { falhas = 0; var igual = JSON.stringify(j) === JSON.stringify(lista); lista = Array.isArray(j) ? j : []; if (cheio) mostraCheio(); else if (!igual || !el.firstChild) mostra(); })
      .catch(function () { if (++falhas > 60) { lista = []; cheio ? mostraCheio() : mostra(); } }); // meia hora sem ligação: retira avisos que podem estar velhos
  }
  function inicio() {
    if (!cheio) { el = no('div'); el.id = 'faixa-avisos'; document.body.appendChild(el); setInterval(function () { pag++; mostra(); }, 8000); }
    ler(); setInterval(ler, 30000);
  }
  if (document.body) inicio(); else document.addEventListener('DOMContentLoaded', inicio);
})();
