/* Etiquetas da Niimbot B21: desenho e impressão por Bluetooth (Chrome no Android ou no computador), com a biblioteca aberta niimbluelib.
   Onde não há Bluetooth na página (iPhone), a etiqueta sai pela janela de impressão ou guarda-se como imagem para a aplicação da Niimbot. */
(function () {
'use strict';
const dt = d => d ? d.split('-').reverse().join('/') : '';
// nome para a etiqueta quando o artigo não tem um próprio: sem "STOCK", sem a unidade no fim e, nas porções, sem o peso (que sai em destaque)
const limpo = n => { let t = String(n || '').replace(/^\s*(stock|estoque)\s+(de\s+)?/i, '').replace(/\s*\((em uso|kg|un|unid|unidade|litros)\)/gi, '').replace(/\s+(kg|un)$/i, '').replace(/\s+\d+([.,]\d+)?\s*(g|kg)$/i, '').replace(/\s+/g, ' ').trim(); t = t || String(n || '').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const peso = g => g >= 1000 ? String(Math.round(g) / 1000).replace('.', ',') + ' kg' : String(Math.round(g * 10) / 10).replace('.', ',') + ' g';
let cli = null, meta = null, lib = null, ocupada = false;
const suporta = () => !!(navigator.bluetooth && navigator.bluetooth.requestDevice);
const ligada = () => !!(cli && cli.isConnected());
const carregar = () => lib ||= new Promise((ok, mal) => { if (window.niimbluelib) return ok(window.niimbluelib); const s = document.createElement('script'); s.src = 'lib/niimbluelib.js?v=0.50.1'; s.onload = () => ok(window.niimbluelib); s.onerror = () => { lib = null; mal(new Error('Não foi possível carregar a biblioteca da impressora.')); }; document.head.appendChild(s); });
// e = { nome, entrada, validade, rotulo, g }, com g = peso em gramas (0 ou vazio: a etiqueta sai sem peso); a cabeça da B21 imprime 48 mm, mesmo com etiquetas de 50 mm
function desenha(e, larg, alt, ppm) {
  const c = document.createElement('canvas'), W = c.width = Math.round(Math.min(larg, 48) * ppm / 8) * 8, H = c.height = Math.round(alt * ppm), g = c.getContext('2d'), m = Math.round(1.5 * ppm);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#000'; g.textBaseline = 'top';
  const fonte = (n, t) => { g.font = (n ? '700 ' : '400 ') + t + 'px Arial, Helvetica, sans-serif'; }, cabe = W - 2 * m;
  const linhas = [], base = Math.round(H * .135); // tamanho das datas
  let t = Math.round(H * .23), nome = String(e.nome || '').trim().replace(/\s+/g, ' ').replace(/(\d) (kg|g|ml|l|un)\b/gi, '$1\u00a0$2'); // o número fica junto da unidade
  const pz = e.g > 0 ? Math.round(H * .2) : 0, area = H - 2 * m - 2 * base * 1.25 - m - (pz ? pz * 1.2 + m * .6 : 0);
  for (; ; t--) { // o maior tamanho em que o nome cabe
    fonte(true, t); linhas.length = 0; let l = '';
    for (const p of nome.split(' ')) { const x = l ? l + ' ' + p : p; if (l && g.measureText(x).width > cabe) { linhas.push(l); l = p; } else l = x; }
    linhas.push(l);
    if (t <= 10 || (linhas.length * t * 1.12 <= area && linhas.every(x => g.measureText(x).width <= cabe))) break;
  }
  linhas.forEach((l, i) => g.fillText(l, m, m + i * t * 1.12));
  const y = H - m - 2 * base * 1.25;
  if (pz) { // o peso em destaque: branco sobre preto, a toda a largura
    const h = Math.round(pz * 1.2), py = Math.round(y - m * 1.2 - h); g.fillRect(m, py, cabe, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let k = pz; do { fonte(true, k); } while (g.measureText(peso(e.g)).width > cabe - 2 * m && --k > 8);
    g.fillText(peso(e.g), W / 2, py + h / 2 + pz * .04); g.fillStyle = '#000'; g.textAlign = 'left'; g.textBaseline = 'top';
  }
  g.fillRect(m, Math.round(y - m * .6), cabe, Math.max(2, Math.round(ppm / 5)));
  [[e.rotulo || 'Entrada', dt(e.entrada), false], ['Validade', e.validade ? dt(e.validade) : 'sem data', true]].forEach(([a, b, n], i) => {
    let k = base; do { fonte(n, k); } while (g.measureText(a + '  ' + b).width > cabe && --k > 8);
    g.textAlign = 'left'; g.fillText(a, m, y + i * base * 1.25); g.textAlign = 'right'; g.fillText(b, W - m, y + i * base * 1.25); g.textAlign = 'left';
  });
  return c;
}
async function ligar(aoMudar) {
  if (ligada()) return true;
  if (!suporta()) throw new Error('Este navegador não liga à impressora por Bluetooth. Use o Chrome no Android ou no computador.');
  const N = await carregar(); cli = new N.NiimbotBluetoothClient();
  cli.on('disconnect', () => { cli = null; aoMudar && aoMudar(); });
  try { await cli.connect(); } catch (x) { cli = null; if (x && x.name === 'NotFoundError') throw new Error('Nenhuma impressora escolhida.'); throw new Error('Não foi possível ligar à impressora. Confirme que está acesa e que não está ligada à aplicação da Niimbot.'); }
  meta = cli.getModelMetadata(); aoMudar && aoMudar(); return true;
}
// lista = [{ nome, entrada, validade, copias }]
async function imprimir(lista, larg, alt) {
  lista = lista.filter(e => e.copias > 0); if (!lista.length) return;
  if (!ligada()) throw new Error('A impressora não está ligada.'); if (ocupada) throw new Error('A impressora ainda está a imprimir.');
  ocupada = true; const N = window.niimbluelib;
  const tarefa = cli.getPrintTaskType(); if (!tarefa) { ocupada = false; throw new Error('Modelo de impressora não reconhecido.'); }
  const parado = cli.isHeartbeatStarted(); if (parado) cli.stopHeartbeat();
  const job = cli.protocol.newPrintTask(tarefa, { totalPages: lista.reduce((s, e) => s + e.copias, 0), density: (meta && meta.densityDefault) || 3, labelType: N.LabelType.WithGaps, statusPollIntervalMs: 200, statusTimeoutMs: 10000 });
  try {
    await job.printInit();
    for (const e of lista) { const im = N.ImageEncoder.encodeCanvas(desenha(e, larg, alt, ((meta && meta.dpi) || 203) / 25.4), N.PageColorType.SingleColor, (meta && meta.printDirection) || 'top'); await job.printPage(im, e.copias); await job.waitForPageFinished(); }
    await job.waitForFinished();
  } catch (x) { throw new Error('A impressão parou. Veja o papel e a tampa e tente de novo.'); }
  finally { try { await job.printEnd(); } catch (x) {} if (parado && ligada()) cli.startHeartbeat(); ocupada = false; }
}
function janela(lista, larg, alt) {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; document.body.appendChild(f);
  const im = lista.flatMap(e => Array(e.copias).fill(desenha(e, larg, alt, 12).toDataURL()));
  f.contentDocument.write(`<style>@page{size:${larg}mm ${alt}mm;margin:0}body{margin:0}img{display:block;width:${Math.min(larg, 48)}mm;height:${alt}mm;margin:0 auto;break-after:page}img:last-child{break-after:auto}</style>` + im.map(s => `<img src="${s}">`).join('')); f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 300);
}
window.Etq = { limpo, peso, suporta, ligada, ligar, imprimir, desenha, janela, dt };
})();
