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
// QR da etiqueta: só o código (CNBE e 7 letras ou números), para ficar com quadrados grandes, que se lêem bem mesmo com frio ou humidade
function qr(cod) { const x = window.qrcode(1, 'Q'); x.addData(cod, 'Alphanumeric'); x.make(); return x; }
// e = { nome, entrada, validade, rotulo, g, por, cod }, cod = código do QR (sem ele, a etiqueta sai como antes), por = quem registou, com g = peso em gramas (0 ou vazio: a etiqueta sai sem peso); a cabeça da B21 imprime 48 mm, mesmo com etiquetas de 50 mm
function desenha(e, larg, alt, ppm) {
  const cv = document.createElement('canvas'), W = cv.width = Math.round(Math.min(larg, 48) * ppm / 8) * 8, H = cv.height = Math.round(alt * ppm), g = cv.getContext('2d'), m = Math.round(1.5 * ppm);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#000'; g.textBaseline = 'top';
  const fonte = (n, t) => { g.font = (n ? '700 ' : '400 ') + t + 'px Arial, Helvetica, sans-serif'; }, cabe = W - 2 * m;
  // hierarquia (Carlos, 24/12): o nome do produto domina, depois o peso e a validade, por fim, em pequeno, a data de entrada e quem registou
  const nome = String(e.nome || '').trim().replace(/\s+/g, ' ').replace(/(\d) (kg|g|ml|l|un)\b/gi, '$1\u00a0$2'); // o número fica junto da unidade
  const L = [], pe = Math.round(H * .075), nl = e.g > 0 ? 2 : 1, mq = e.cod ? Math.max(2, Math.floor(H * (alt < 40 ? .36 : .34) / 21)) : 0, lq = mq * 21, tc = Math.round(H * .05), hq = lq + tc * 1.35, risca = Math.max(2, Math.round(ppm / 5)); let t = Math.round(H * .34), s;
  for (; ; t--) { // o maior tamanho em que o nome cabe; o peso e a validade nunca ficam maiores do que o nome
    s = Math.round(Math.min(H * .15, t * .85)); fonte(true, t); L.length = 0; let l = '';
    for (const p of nome.split(' ')) { const x = l ? l + ' ' + p : p; if (l && g.measureText(x).width > cabe) { L.push(l); l = p; } else l = x; }
    L.push(l);
    if (t <= 10 || (L.length * t * 1.08 <= H - 3.4 * m - (e.cod ? hq : nl * s * 1.15 + pe * 1.2) && L.every(x => g.measureText(x).width <= cabe))) break;
  }
  L.forEach((l, i) => g.fillText(l, m, m + i * t * 1.08));
  const par = (a, b, y, ta, tb, nb) => { // legenda à esquerda, valor à direita, na mesma linha de base
    let k = tb, w; do { fonte(false, Math.min(ta, k)); w = g.measureText(a).width; fonte(nb, k); } while (w + k * .4 + g.measureText(b).width > cabe && --k > 8);
    g.textBaseline = 'alphabetic'; g.textAlign = 'right'; g.fillText(b, W - m, y); fonte(false, Math.min(ta, k)); g.textAlign = 'left'; g.fillText(a, m, y);
  };
  if (e.cod) { // QR à direita, com o código por baixo; à esquerda, o peso e a validade, cada um com a legenda por cima
    const x0 = W - m - lq, yq = Math.round(H - m - hq), x = qr(e.cod); g.fillRect(m, Math.round(yq - m * .9), cabe, risca);
    for (let i = 0; i < 21; i++) for (let j = 0; j < 21; j++) if (x.isDark(i, j)) g.fillRect(x0 + j * mq, yq + i * mq, mq, mq);
    let c = tc; do fonte(false, c); while (g.measureText(e.cod.slice(4)).width > lq && --c > 7); g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.fillText(e.cod.slice(4), x0 + lq / 2, H - m - pe * .1); g.textAlign = 'left';
    const lw = x0 - m - 3 * mq, cabeEm = (txt, n, t) => { do fonte(n, t); while (g.measureText(txt).width > lw && --t > 8); return t; }, B = [...(e.g > 0 ? [['Peso', peso(e.g)]] : []), ['Validade', e.validade ? dt(e.validade) : 'sem data']];
    // o peso e a validade dominam; a data de entrada e quem registou ficam em pequeno, no fundo
    const p1 = (e.rotulo || 'Entrada') + ' ' + dt(e.entrada), p2 = e.por ? 'Por ' + e.por : '', b0 = Math.max(12, Math.round(H * .05)), h2 = (p2 ? 2 : 1) * b0 * 1.15, tl = Math.max(11, Math.round(H * .045)), n = B.length, tv = Math.round(Math.min(H * .13, (hq - h2 - m * .5 - tl * 1.1) / (n * 1.02))); let y = yq;
    for (const [k, v] of B) { if (k !== 'Peso') { fonte(false, tl); g.fillText(k, m, y + tl * .85); y += tl * 1.1; } const t = cabeEm(v, true, tv); g.fillText(v, m, y + t * .8); y += t * 1.02; }
    cabeEm(p1, false, b0); g.fillText(p1, m, H - m - (p2 ? b0 * 1.25 : b0 * .1)); if (p2) { cabeEm(p2, false, b0); g.fillText(p2, m, H - m - b0 * .1); }
    return cv;
  }
  const y0 = H - m - pe * 1.2 - m * .6 - nl * s * 1.15, leg = Math.round(H * .085); g.fillRect(m, Math.round(y0 - m * .5), cabe, risca);
  if (e.g > 0) par('Peso', peso(e.g), y0 + s * .95, leg, s, true);
  par('Validade', e.validade ? dt(e.validade) : 'sem data', y0 + (nl - 1) * s * 1.15 + s * .95, leg, s, true);
  par((e.rotulo || 'Entrada') + ' ' + dt(e.entrada), e.por ? 'Por ' + e.por : '', H - m - pe * .2, pe, pe, false);
  return cv;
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
