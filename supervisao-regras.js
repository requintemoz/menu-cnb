// Regras da escala: horas, cobertura, alertas, mensagens e proposta automática. Sem acesso à página nem à base de dados.
const Eng = (() => {
  const DN = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const MN = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const FER = { '01-01': 'Ano Novo', '02-03': 'Heróis Moçambicanos', '04-07': 'Mulher Moçambicana', '05-01': 'Dia do Trabalhador', '06-25': 'Independência', '09-07': 'Dia da Vitória', '09-25': 'Forças Armadas', '10-04': 'Paz e Reconciliação', '12-25': 'Dia da Família', '12-24': 'Véspera de Natal', '12-31': 'Fim do Ano' };
  const SH = { M: 'Manhã', T: 'Tarde', N: 'Fecho', D: 'Dia inteiro' };
  const COD = { M: 'Manhã', T: 'Tarde', N: 'Fecho', D: 'Dia inteiro', F: 'Folga', FE: 'Férias', A: 'Ausente' };
  // equipas: a sala (garçons e runners) tem horas por dia; as outras têm horas fixas por turno, definidas nas regras
  const EQ = { sala: 'Sala', caixa: 'Caixas e supervisoras', cozinha: 'Cozinha', bar: 'Bar', limpeza: 'Limpeza', armazem: 'Armazém' };
  const DEQ = { caixa: { Mi: '08:00', Mf: '17:00', Ti: '16:00', Tf: '00:00', mM: 2, mT: 2 }, cozinha: { Mi: '07:00', Mf: '15:00', Ti: '15:00', Tf: '23:00', mM: 6, mT: 6 },
    bar: { Mi: '08:00', Mf: '17:00', Ti: '16:00', Tf: '00:00', mM: 1, mT: 1 }, limpeza: { Mi: '06:00', Mf: '14:00', Ti: '14:00', Tf: '22:00', mM: 1, mT: 1 },
    armazem: { Mi: '08:00', Mf: '13:00', Ti: '13:00', Tf: '17:00', mM: 2, mT: 2 } };
  const eqDe = p => (p && EQ[p.equipa]) ? p.equipa : 'sala';
  // quem tem mais de um papel: a equipa em que trabalha nesse dia (vazio = a equipa principal)
  const eqDia = (day, id, staff) => (day && day.eq && EQ[day.eq[id]]) ? day.eq[id] : eqDe(staff[id]);
  const pDia = (day, id, p) => (p && day && day.eq && EQ[day.eq[id]]) ? { ...p, equipa: day.eq[id] } : p;
  const teq = (cfg, e) => ({ ...DEQ[e], ...((cfg && cfg.eq) || {})[e] });
  const CFG = { pausa: 1, pausaDe: 9, descanso: 12, maxSeg: 6, hSem: 48, picoIni: 12, picoFim: 19, picoG: 4, picoR: 4, manhaG: 2, manhaR: 2, tardeG: 3, tardeR: 2 };

  const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const fd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const add = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return fd(d); };
  const monday = s => add(s, -((pd(s).getDay() + 6) % 7));
  const week = m => [0, 1, 2, 3, 4, 5, 6].map(i => add(m, i));
  const dl = s => DN[pd(s).getDay()] + ' ' + pd(s).getDate();
  const hm = t => { const [h, m] = (t || '00:00').split(':').map(Number); return h * 60 + (m || 0); };
  const ht = t => t.replace(':', 'h');

  function novoDia(date) {
    const w = pd(date).getDay(), nome = FER[date.slice(5)] || '', pico = w === 0 || w === 6 || !!nome;
    return { tipo: pico ? 'pico' : 'normal', nome, abre: '08:00', fecha: '00:00', h: { Mf: '17:00', Ti: '13:00', Tf: '22:00', Ni: '16:00' }, nec: nec(pico), as: {} };
  }
  const nec = pico => pico
    ? { M: { e: 4, a: 1, d: 3 }, T: { e: 3, a: 1, d: 2 }, N: { e: 2, a: 1, d: 0 } }
    : { M: { e: 3, a: 1, d: 1 }, T: { e: 0, a: 0, d: 0 }, N: { e: 4, a: 1, d: 1 } };

  // inicio e fim em minutos desde as 0h do dia. Com a pessoa (p) e as regras (cfg): horas da equipa e horário próprio.
  function span(day, c, p, cfg) {
    let a, b; const e = eqDe(p);
    if (!SH[c]) return null;
    if (e !== 'sala') { const q = teq(cfg, e); if (c === 'M') { a = hm(q.Mi); b = hm(q.Mf); } else if (c === 'D') { a = hm(q.Mi); b = hm(q.Tf); } else { a = hm(q.Ti); b = hm(c === 'N' ? day.fecha : q.Tf); } }
    else if (c === 'M') { a = hm(day.abre); b = hm(day.h.Mf); }
    else if (c === 'T') { a = hm(day.h.Ti); b = hm(day.h.Tf); }
    else if (c === 'D') { a = hm(day.abre); b = hm(day.fecha); }
    else { a = hm(day.h.Ni); b = hm(day.fecha); }
    if (p && p.hi) { a = hm(p.hi); b = p.hf ? hm(p.hf) : hm(day.fecha); } else if (p && p.hf) b = hm(p.hf);
    if (b <= a) b += 1440;
    return [a, b];
  }
  function horas(day, c, cfg, p) { const s = span(day, c, p, cfg); if (!s) return 0; const h = (s[1] - s[0]) / 60; return h >= cfg.pausaDe ? h - cfg.pausa : h; }
  const grupo = p => p.tipo === 'e' ? 'G' : 'R';

  function minimo(day, min, cfg) {
    const h = min / 60;
    if (day.tipo === 'pico') return h >= cfg.picoIni && h < cfg.picoFim ? { G: cfg.picoG, R: cfg.picoR } : { G: 0, R: 0 };
    return h < 16 ? { G: cfg.manhaG, R: cfg.manhaR } : { G: cfg.tardeG, R: cfg.tardeR };
  }
  // pessoas presentes por meia hora
  function cobertura(day, staff, cfg) {
    const a = hm(day.abre); let b = hm(day.fecha); if (b <= a) b += 1440;
    const out = [], ppl = Object.entries(day.as || {}).filter(([id, c]) => staff[id] && eqDia(day, id, staff) === 'sala' && span(day, c)).map(([id, c]) => [grupo(staff[id]), span(day, c, staff[id], cfg)]);
    for (let t = a; t < b; t += 30) { const r = { t, G: 0, R: 0, min: minimo(day, t, cfg) }; ppl.forEach(([g, s]) => { if (s[0] <= t && s[1] > t) r[g]++; }); out.push(r); }
    return out;
  }
  const hh = t => { t %= 1440; return String(Math.floor(t / 60)).padStart(2, '0') + 'h' + String(t % 60).padStart(2, '0'); };
  function falhas(day, staff, cfg, g) {
    const segs = [];
    cobertura(day, staff, cfg).forEach(r => {
      if (r[g] >= r.min[g]) return;
      const l = segs[segs.length - 1];
      if (l && l.b === r.t && l.n === r[g] && l.m === r.min[g]) l.b = r.t + 30; else segs.push({ a: r.t, b: r.t + 30, n: r[g], m: r.min[g] });
    });
    return segs;
  }
  const conta = (day, staff) => {
    const o = { M: { e: 0, a: 0, d: 0 }, T: { e: 0, a: 0, d: 0 }, N: { e: 0, a: 0, d: 0 } };
    Object.entries(day.as || {}).forEach(([id, c]) => { if (o[c] && staff[id] && eqDia(day, id, staff) === 'sala') o[c][staff[id].tipo]++; });
    return o;
  };

  // get(date) devolve o dia guardado ou undefined
  function alertas(ds, get, staff, cfg) {
    const out = [];
    ds.forEach(d => {
      const day = get(d); if (!day || !Object.values(day.as || {}).some(c => SH[c])) return;
      // outras equipas: mínimo de pessoas por turno, só quando a equipa já tem turnos marcados nesse dia
      Object.keys(DEQ).forEach(e => {
        const l = Object.entries(day.as || {}).filter(([id, c]) => staff[id] && eqDia(day, id, staff) === e && SH[c]); if (!l.length) return;
        const q = teq(cfg, e), m = l.filter(x => x[1] === 'M' || x[1] === 'D').length, t = l.filter(x => x[1] !== 'M').length;
        if (m < q.mM) out.push({ nv: 1, d, tx: `${dl(d)}, ${EQ[e].toLowerCase()}: ${m} de manhã (mínimo ${q.mM}).` });
        if (t < q.mT) out.push({ nv: 1, d, tx: `${dl(d)}, ${EQ[e].toLowerCase()}: ${t} à tarde (mínimo ${q.mT}).` });
      });
      if (!Object.entries(day.as || {}).some(([id, c]) => staff[id] && eqDia(day, id, staff) === 'sala' && SH[c])) return;
      for (const [g, n] of [['G', 'garçons'], ['R', 'runners']]) {
        const f = falhas(day, staff, cfg, g);
        if (f.length && g === 'R') { const x = Math.max(...f.map(s => s.m - s.n)); out.push({ nv: 1, d, tx: `${dl(d)}: ${x === 1 ? 'falta 1 runner' : 'faltam até ' + x + ' runners'} entre as ${hh(f[0].a)} e as ${hh(f[f.length - 1].b)}. Contratar ao dia ou chamar eventuais.` }); }
        else if (f.length) out.push({ nv: 2, d, tx: `${dl(d)}: ${n} abaixo do mínimo, ` + f.map(s => `${s.n} em vez de ${s.m} das ${hh(s.a)} às ${hh(s.b)}`).join('; ') + '.' });
      }
    });
    Object.entries(staff).forEach(([id, p]) => {
      const cs = ds.map(d => (get(d)?.as || {})[id] || '');
      if (!cs.some(c => SH[c])) return;
      ds.forEach((d, i) => {
        const c = cs[i], pv = get(add(d, -1)), pc = pv && (pv.as || {})[id];
        if (SH[c] && SH[pc]) { const r = (span(get(d), c, p, cfg)[0] + 1440 - span(pv, pc, p, cfg)[1]) / 60; if (r < cfg.descanso) out.push({ nv: 2, d, tx: `${p.nome}: só ${String(Math.round(r * 10) / 10).replace('.', ',')} h de descanso antes de ${dl(d)} (mínimo ${cfg.descanso} h).` }); }
      });
      if (p.tipo !== 'e') return;
      const h = cs.reduce((s, c, i) => s + (SH[c] ? horas(get(ds[i]), c, cfg, p) : 0), 0);
      if (h > cfg.hSem) out.push({ nv: 2, tx: `${p.nome}: ${String(h).replace('.', ',')} h na semana (máximo ${cfg.hSem} h).` });
      if (cs.every(c => c) && cs.every(c => SH[c])) out.push({ nv: 2, tx: `${p.nome}: semana sem folga.` });
      let run = 0; for (let k = 1; k <= cfg.maxSeg + 1; k++) { if (SH[(get(add(ds[0], -k))?.as || {})[id]]) run++; else break; }
      for (let i = 0; i < 7; i++) { if (SH[cs[i]]) { if (++run === cfg.maxSeg + 1) out.push({ nv: 2, d: ds[i], tx: `${p.nome}: mais de ${cfg.maxSeg} dias seguidos em ${dl(ds[i])}.` }); } else run = 0; }
    });
    return out.sort((a, b) => b.nv - a.nv);
  }

  function justica(ds, get, staff, cfg) {
    return Object.entries(staff).filter(([, p]) => p.tipo === 'e' && p.activo !== false && eqDe(p) === 'sala').map(([id, p]) => {
      const r = { id, nome: p.nome, h: 0, M: 0, T: 0, N: 0, F: 0, pico: 0 };
      ds.forEach(d => { const day = get(d), c = day && (day.as || {})[id]; if (!c) return; if (SH[c]) { r[c]++; r.h += horas(day, c, cfg, p); if (day.tipo === 'pico') r.pico++; } else if (c === 'F') r.F++; });
      return r;
    });
  }

  // Proposta justa para os garçons efectivos. days: lista ordenada {date, day, livre}
  function propor(days, staff, cfg, seed = 7, its = 160000) {
    let s = seed >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const ids = Object.keys(staff).filter(i => staff[i].tipo === 'e' && staff[i].activo !== false && eqDe(staff[i]) === 'sala').sort();
    const D = days.length, P = ids.length; if (!P) return {};
    const sp = days.map(x => ({ M: span(x.day, 'M'), T: span(x.day, 'T'), N: span(x.day, 'N') }));
    const hr = days.map(x => ({ M: horas(x.day, 'M', cfg), T: horas(x.day, 'T', cfg), N: horas(x.day, 'N', cfg) }));
    const opt = days.map(x => ['M', 'T', 'N', 'F'].filter(c => c === 'F' || x.day.nec[c].e > 0));
    const fixo = (p, d) => !days[d].livre || ['FE', 'A'].includes((days[d].day.as || {})[ids[p]]);
    const X = ids.map((id, p) => days.map((x, d) => fixo(p, d) ? ((x.day.as || {})[id] || '') : opt[d][Math.floor(rnd() * opt[d].length)]));
    const wk = days.map(x => monday(x.date)), wks = [...new Set(wk)];
    const livreWk = Object.fromEntries(wks.map(w => [w, days.some((x, d) => wk[d] === w && x.livre)]));
    const st = ids.map(() => null);
    const pes = p => {
      let c = 0, run = 0, late = 0, N = 0, pico = 0; const h = {}, f = {};
      for (let d = 0; d < D; d++) {
        const v = X[p][d];
        if (SH[v]) {
          run++; if (run > cfg.maxSeg) c += 400;
          h[wk[d]] = (h[wk[d]] || 0) + hr[d][v]; if (v !== 'M') late++; if (v === 'N') N++; if (days[d].day.tipo === 'pico') pico++;
          const u = d && X[p][d - 1]; if (SH[u] && days[d - 1].date === add(days[d].date, -1) && (sp[d][v][0] + 1440 - sp[d - 1][u][1]) / 60 < cfg.descanso) c += 300;
        } else { run = 0; if (v === 'F' || v === 'FE' || v === 'A') f[wk[d]] = (f[wk[d]] || 0) + 1; }
      }
      wks.forEach(w => { if (!livreWk[w]) return; const n = f[w] || 0; if (!n) c += 400; if (n > 1) c += 45 * (n - 1); const o = (h[w] || 0) - cfg.hSem; if (o > 0) c += 150 * o; });
      return { c, late, N, pico };
    };
    const cob = d => { if (!days[d].livre) return 0; let c = 0; for (const k of ['M', 'T', 'N']) { let n = 0; for (let p = 0; p < P; p++) if (X[p][d] === k) n++; const q = n - days[d].day.nec[k].e; c += q < 0 ? 70 * q * q : 12 * q * q; } return c; };
    const just = () => { let c = 0; for (const [k, w] of [['late', 5], ['N', 8], ['pico', 8]]) { let m = 0; for (const x of st) m += x[k]; m /= P; for (const x of st) c += w * (x[k] - m) ** 2; } return c; };
    const cd = days.map((_, d) => cob(d)); for (let p = 0; p < P; p++) st[p] = pes(p);
    const tot = () => cd.reduce((a, b) => a + b, 0) + st.reduce((a, b) => a + b.c, 0) + just();
    let cur = tot(), best = cur, bX = X.map(r => r.slice());
    for (let i = 0; i < its; i++) {
      const T = 60 * Math.pow(0.004, i / its), ch = [];
      const d = Math.floor(rnd() * D), p = Math.floor(rnd() * P); if (fixo(p, d)) continue;
      if (rnd() < .5) { const q = Math.floor(rnd() * P); if (q === p || fixo(q, d) || X[p][d] === X[q][d]) continue; ch.push([p, d, X[q][d]], [q, d, X[p][d]]); if (rnd() < .5) { const e = Math.floor(rnd() * D); if (e !== d && !fixo(p, e) && !fixo(q, e)) ch.push([p, e, X[q][e]], [q, e, X[p][e]]); } }
      else { const v = opt[d][Math.floor(rnd() * opt[d].length)]; if (v === X[p][d]) continue; ch.push([p, d, v]); }
      const od = {}, op = {}, ov = ch.map(([a, b]) => X[a][b]);
      ch.forEach(([a, b, v]) => { X[a][b] = v; od[b] = cd[b]; op[a] = st[a]; });
      for (const b in od) cd[b] = cob(+b); for (const a in op) st[a] = pes(+a);
      const n = tot();
      if (n <= cur || rnd() < Math.exp((cur - n) / T)) { cur = n; if (n < best) { best = n; bX = X.map(r => r.slice()); } }
      else { for (let k = ch.length - 1; k >= 0; k--) X[ch[k][0]][ch[k][1]] = ov[k]; for (const b in od) cd[b] = od[b]; for (const a in op) st[a] = op[a]; }
    }
    const out = {}; days.forEach((x, d) => { if (x.livre) { out[x.date] = {}; ids.forEach((id, p) => out[x.date][id] = bX[p][d]); } });
    return out;
  }

  // Proposta para as outras equipas: cada pessoa fica no seu turno habitual, com uma folga por semana,
  // de preferência num dia normal e no dia em que menos colegas do mesmo turno folgam. Quem não tem turno habitual não muda.
  // Cozinha (22/12, Carlos): dois grupos (turno habitual Manhã = grupo 1, Tarde = grupo 2) que se alternam em dias inteiros:
  // num dia normal trabalha um grupo o dia inteiro e o outro descansa; nos dias de pico trabalham os dois, o grupo 1 de manhã e o grupo 2 à tarde.
  function alternaCozinha(days, staff, ids, out) {
    const g = { 1: ids.filter(i => staff[i].turno === 'M'), 2: ids.filter(i => staff[i].turno === 'T') }, fixo = (x, id) => ['FE', 'A'].includes((x.day.as || {})[id]);
    let vez = 1;
    for (const x of days) { // a vez vem do último dia normal já marcado antes dos dias livres
      if (x.livre) break; if (x.day.tipo === 'pico') continue;
      const a = g[1].some(i => (x.day.as || {})[i] === 'D'), b = g[2].some(i => (x.day.as || {})[i] === 'D'); if (a && !b) vez = 2; else if (b && !a) vez = 1;
    }
    days.filter(x => x.livre).forEach(x => {
      if (x.day.tipo === 'pico') { [1, 2].forEach(k => g[k].forEach(id => { if (!fixo(x, id)) out[x.date][id] = k === 1 ? 'M' : 'T'; })); return; }
      [1, 2].forEach(k => g[k].forEach(id => { if (!fixo(x, id)) out[x.date][id] = k === vez ? 'D' : 'F'; })); vez = vez === 1 ? 2 : 1;
    });
    return ids.filter(i => !['M', 'T'].includes(staff[i].turno));
  }
  function proporEq(days, staff, eq, seed = 7) {
    let s = seed >>> 0; const rnd = () => { s = (s * 1103515245 + 12345) >>> 0; return s / 4294967296; };
    let ids = Object.keys(staff).filter(i => eqDe(staff[i]) === eq && staff[i].activo !== false && staff[i].tipo !== 'd' && SH[staff[i].turno]).sort((a, b) => rnd() - .5);
    const out = {}, livres = days.filter(x => x.livre); livres.forEach(x => out[x.date] = {});
    if (eq === 'cozinha') ids = alternaCozinha(days, staff, ids, out);
    const wks = [...new Set(livres.map(x => monday(x.date)))], folgas = {};
    wks.forEach(w => {
      const ds = livres.filter(x => monday(x.date) === w);
      ids.forEach(id => {
        const t = staff[id].turno, fixo = x => { const c = (x.day.as || {})[id]; return ['FE', 'A'].includes(c) || (SH[c] && eqDia(x.day, id, staff) !== eq); };
        const jaTem = days.some(x => monday(x.date) === w && !x.livre && ['F', 'FE'].includes((x.day.as || {})[id]));
        let f = null;
        if (!jaTem && ds.length >= 3) {
          const c = ds.filter(x => !fixo(x)).map(x => ({ x, k: (x.day.tipo === 'pico' ? 100 : 0) + ((folgas[x.date] || {})[t] || 0) * 10 + rnd() }));
          c.sort((a, b) => a.k - b.k); if (c.length) { f = c[0].x.date; ((folgas[f] ||= {})[t] = ((folgas[f] || {})[t] || 0) + 1); }
        }
        ds.forEach(x => { if (fixo(x)) return; out[x.date][id] = x.date === f ? 'F' : t; });
      });
    });
    return out;
  }

  // Semana anterior copiada para o mesmo dia da semana. O tipo do dia vem do calendario novo.
  function copiar(ant, date, staff, eq) {
    const n = novoDia(date); if (!ant) return n;
    if (ant.tipo === n.tipo) { n.nec = structuredClone(ant.nec); n.h = structuredClone(ant.h); n.abre = ant.abre; n.fecha = ant.fecha; }
    Object.entries(ant.as || {}).forEach(([id, c]) => { if (!staff[id] || staff[id].activo === false || staff[id].tipo === 'd' || c === 'A' || (eq && eqDia(ant, id, staff) !== eq)) return; n.as[id] = c === 'T' && n.tipo === 'normal' && eqDia(ant, id, staff) === 'sala' ? 'N' : c; (n.eq ||= {})[id] = (ant.eq || {})[id] || ''; });
    return n;
  }

  const nFer = d => { const n = FER[d.slice(5)]; return !!n && !['12-24', '12-31'].includes(d.slice(5)); };
  // horas reais: desconta a pausa quando o turno previsto a inclui
  function reais(day, c, i, o, cfg, p) {
    if (!i || !o) return null; let a = hm(i), b = hm(o); if (b <= a) b += 1440; const h = (b - a) / 60, s = span(day, c, p, cfg);
    const comPausa = (s && (s[1] - s[0]) / 60 >= cfg.pausaDe && h > 5) || h >= cfg.pausaDe; return comPausa ? h - cfg.pausa : h;
  }
  const noite = (a, b) => Math.max(0, Math.min(b, 1920) - Math.max(a, 1200)) / 60;
  // resumo por pessoa para a folha de salários. Só contam horas de presenças registadas.
  function mes(ds, get, pres, staff, cfg) {
    return Object.entries(staff).map(([id, p]) => {
      const r = { id, nome: p.nome, tipo: p.tipo, equipa: [eqDe(p), ...(p.outras || [])].map(k => EQ[k]).filter(Boolean).join(', '), funcao: p.funcao || '', dias: 0, atrasos: 0, faltas: 0, just: 0, folgas: 0, ferias: 0, aus: 0, h: 0, noite: 0, dom: 0, fer: 0, porConf: 0 };
      ds.forEach(d => {
        const day = get(d) || novoDia(d), c = (day.as || {})[id] || '', x = (pres[d] || {})[id] || {};
        if (c === 'F') r.folgas++; else if (c === 'FE') r.ferias++; else if (c === 'A' && !x.e) r.aus++;
        if (x.e === 'F') r.faltas++; else if (x.e === 'J') r.just++;
        else if (x.e === 'P' || x.e === 'AT') {
          r.dias++; if (x.e === 'AT') r.atrasos++; if (pd(d).getDay() === 0) r.dom++; if (nFer(d)) r.fer++;
          const pp = pDia(day, id, p), re = reais(day, c, x.i, x.o, cfg, pp), s = span(day, c, pp, cfg); r.h += re === null ? horas(day, c, cfg, pp) : re;
          if (re !== null) { let a = hm(x.i), b = hm(x.o); if (b <= a) b += 1440; r.noite += noite(a, b); } else if (s) r.noite += noite(s[0], s[1]);
        } else if (SH[c]) r.porConf++;
      });
      return r;
    });
  }

  const linha = (day, c, p, cfg) => !day || !c ? '' : SH[c] && (eqDe(p) !== 'sala' || (p && (p.hi || p.hf))) ? (s => p && p.hi && !p.hf ? `${hh(s[0])} até ao fecho (previsto ${ht(day.fecha)})` : `${hh(s[0])} às ${hh(s[1])}`)(span(day, c, p, cfg)) : c === 'M' ? `${ht(day.abre)} às ${ht(day.h.Mf)}` : c === 'T' ? `${ht(day.h.Ti)} às ${ht(day.h.Tf)}` : c === 'N' ? `${ht(day.h.Ni)} até ao fecho (previsto ${ht(day.fecha)})` : { F: 'folga', FE: 'férias', A: 'ausência' }[c];
  function mensagem(p, id, ds, get, hoje, aviso, cfg) {
    const dd = {}; ds.filter(d => d >= hoje).forEach(d => { const y = get(d), c = (y?.as || {})[id]; dd[d] = linha(y, c, pDia(y, id, p), cfg) + ((p.outras || []).length && SH[c] ? ` (${EQ[(y.eq && EQ[y.eq[id]]) ? y.eq[id] : eqDe(p)].toLowerCase()})` : ''); });
    const tem = Object.keys(dd).filter(d => dd[d]), ja = aviso && aviso.d;
    if (!ja) { if (!tem.length) return null; const a = tem[0], b = tem[tem.length - 1]; return { novo: true, dd, tx: `Olá, ${p.nome}. A sua escala no Requinte, de ${pd(a).getDate()}${pd(a).getMonth() === pd(b).getMonth() ? '' : ' de ' + MN[pd(a).getMonth()]} a ${pd(b).getDate()} de ${MN[pd(b).getMonth()]}:\n\n` + tem.map(d => `${dl(d)}: ${dd[d]}`).join('\n') + '\n\nSe houver algum impedimento, fale com a supervisora o mais cedo possível.' }; }
    const mud = Object.keys(dd).filter(d => dd[d] !== (ja[d] || ''));
    if (!mud.length) return { igual: true, dd };
    return { dd, tx: `Olá, ${p.nome}. A sua escala no Requinte foi alterada:\n\n` + mud.map(d => `${dl(d)}: ${dd[d] || 'sem turno'}${ja[d] ? ` (antes: ${ja[d]})` : ''}`).join('\n') + '\n\nPor favor confirme que recebeu.' };
  }
  return { EQ, DEQ, eqDe, eqDia, pDia, teq, proporEq, DN, MN, SH, COD, CFG, pd, fd, add, monday, week, dl, hm, ht, hh, novoDia, nec, span, horas, minimo, cobertura, falhas, conta, alertas, justica, propor, copiar, linha, mensagem, mes, reais, nFer };
})();
if (typeof module !== 'undefined') module.exports = Eng;
