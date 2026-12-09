// NOVA · motor de proyección. Solo matemáticas sobre datos reales (sin red, sin inventar):
// - media ponderada con decaimiento exponencial (los partidos recientes pesan más),
// - contracción bayesiana hacia el promedio de la temporada (pocos partidos → más prudencia),
// - factores de localía, rival (defensa/ritmo), minutos (rol y carga física) y descanso, todos acotados,
// - incertidumbre con la desviación ponderada; probabilidades por Poisson (conteos bajos) o normal.
// Si faltan datos o el jugador está de baja, NO hay número: se devuelve el motivo.

export const DECAY = 0.85;
// Ventaja de jugar en casa (multiplicador de lo que anota el local; el visitante, su inverso)
const HOME_ADV = { soccer: 1.1, basketball: 1.015, football: 1.03, hockey: 1.04, baseball: 1.02 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Media ponderada (vals: más reciente primero). */
export function wmean(vals, decay = DECAY) {
  let s = 0, w = 0;
  vals.forEach((v, i) => { const k = decay ** i; s += k * v; w += k; });
  return w ? s / w : null;
}
/** Desviación típica ponderada alrededor de m. */
export function wsd(vals, m, decay = DECAY) {
  if (vals.length < 2) return null;
  let s = 0, w = 0;
  vals.forEach((v, i) => { const k = decay ** i; s += k * (v - m) ** 2; w += k; });
  return Math.sqrt((s / w) * (vals.length / (vals.length - 1)));
}
/** Función de distribución normal (aprox. de Abramowitz-Stegun 7.1.26, error < 1.5e-7). */
export function phi(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
/** P(X = k) de Poisson. */
export function pois(k, l) { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; }
/** P(X ≥ L) con el modelo adecuado: Poisson para conteos bajos, normal (con corrección de continuidad) si no. */
export function pAtLeast(L, mean, sd, discrete) {
  if (discrete && mean < 10) { let c = 0; for (let k = 0; k < Math.ceil(L); k++) c += pois(k, mean); return clamp(1 - c, 0, 1); }
  const s = Math.max(sd || 0, Math.sqrt(Math.max(mean, 0.25)) * 0.6, 0.5);
  return clamp(1 - phi((L - 0.5 - mean) / s), 0, 1);
}
/** Factor de un subgrupo (p. ej. local) contraído hacia 1 según cuántos partidos lo respaldan. */
function splitFactor(sub, all, k = 5) {
  if (!sub.length || !all) return 1;
  const m = sub.reduce((a, b) => a + b, 0) / sub.length;
  return (sub.length * m + k * all) / ((sub.length + k) * all);
}

/**
 * Proyección de una estadística de jugador para su próximo partido.
 * games: [{ v: número|null, local, fecha, min }] más reciente primero.
 * ctx: { seasonAvg, nextLocal, nextDate, oppFactor, injury:{status}, sport, discrete }
 */
export function projectPlayer(games, ctx = {}) {
  const st = String(ctx.injury?.status || "");
  if (/^out$|injured reserve|suspend|baja|^o$/i.test(st)) return { ok: false, reason: `Está de baja (${st}): no se proyecta un número para un partido que no jugará.` };
  let rows = games.filter((g) => g.v != null);
  // Partidos incompletos (muchos menos minutos de lo normal: salió lesionado, expulsado…) no representan su nivel
  const allMin = rows.map((g) => g.min).filter((m) => m != null && m > 0).sort((a, b) => a - b);
  const medMin = allMin.length >= 5 ? allMin[Math.floor(allMin.length / 2)] : null;
  const short = medMin ? rows.filter((g) => g.min != null && g.min < medMin * 0.45) : [];
  if (short.length && rows.length - short.length >= 5) rows = rows.filter((g) => !short.includes(g));
  const vals = rows.map((g) => g.v);
  if (vals.length < 5) return { ok: false, reason: `Hacen falta al menos 5 partidos con este dato (hay ${vals.length}).` };
  const steps = [];
  if (short.length && !rows.some((g) => short.includes(g))) steps.push({ t: `Se apartan ${short.length} partido(s) incompleto(s) (menos de ${Math.round(medMin * 0.45)} min: p. ej. salió lesionado)`, v: null });
  const recent = wmean(vals);
  steps.push({ t: `Media ponderada de ${vals.length} partidos (los recientes pesan más)`, v: recent });
  let x = recent;
  if (ctx.seasonAvg != null && Number.isFinite(ctx.seasonAvg)) {
    const k = 3;   // la temporada pesa como 3 partidos: frena rachas cortas sin taparlas
    x = (vals.length * recent + k * ctx.seasonAvg) / (vals.length + k);
    steps.push({ t: `Ajuste hacia su promedio de temporada (${round(ctx.seasonAvg)})`, v: x });
  }
  const all = vals.reduce((a, b) => a + b, 0) / vals.length;
  if (ctx.nextLocal != null && all > 0) {
    const f = clamp(splitFactor(rows.filter((g) => g.local === ctx.nextLocal).map((g) => g.v), all), 0.88, 1.12);
    x *= f; steps.push({ t: `${ctx.nextLocal ? "Juega de local" : "Juega de visitante"} (×${f.toFixed(2)} según su rendimiento ahí)`, v: x });
  }
  if (ctx.oppFactor != null && Number.isFinite(ctx.oppFactor)) {
    const f = clamp(1 + (ctx.oppFactor - 1) * 0.5, 0.9, 1.1);
    x *= f; steps.push({ t: `Rival: ${ctx.oppFactor >= 1 ? "concede más" : "concede menos"} que el promedio (×${f.toFixed(2)})`, v: x });
  }
  const mins = rows.map((g) => g.min).filter((m) => m != null && m > 0);
  if (mins.length >= 5) {
    const r3 = mins.slice(0, 3).reduce((a, b) => a + b, 0) / Math.min(3, mins.length), r = r3 / (mins.reduce((a, b) => a + b, 0) / mins.length);
    if (Math.abs(r - 1) > 0.05) {
      const f = clamp(1 + (r - 1) * 0.5, 0.85, 1.1);
      x *= f; steps.push({ t: `Minutos recientes ${r > 1 ? "al alza" : "a la baja"} (${Math.round(r3)} min en los últimos 3: ×${f.toFixed(2)})`, v: x });
    }
  }
  let rest = null;
  if (rows[0]?.fecha && ctx.nextDate) {
    rest = Math.round((Date.parse(ctx.nextDate) - Date.parse(rows[0].fecha)) / 86400e3);
    if (ctx.sport === "basketball" && rest <= 1) { x *= 0.97; steps.push({ t: "Partidos en días seguidos (cansancio: ×0.97)", v: x }); }
  }
  const sdv = wsd(vals, recent) ?? Math.sqrt(Math.max(x, 0.25));
  const doubt = /question|doubt|day-to-day|probable|dtd|duda/i.test(st);
  const width = sdv * (doubt ? 1.3 : 1);
  const cv = recent ? sdv / recent : 1;
  const conf = doubt || vals.length < 8 || cv > 0.6 ? "Baja" : cv > 0.35 ? "Media" : "Alta";
  return { ok: true, value: Math.max(0, x), low: Math.max(0, x - width), high: x + width, sd: width, n: vals.length, steps, rest, conf, doubt,
    discrete: ctx.discrete ?? vals.every((v) => Number.isInteger(v)) };
}

/**
 * Proyección del próximo partido de un equipo (modelo ataque × defensa, tipo Poisson en goles).
 * me / opp: { gf:[...], ga:[...], gfHome, gfAway } más reciente primero. sport define la distribución.
 */
export function projectTeam(me, opp, { local = null, sport = "soccer" } = {}) {
  const n = Math.min(me.gf.length, me.ga.length), m = Math.min(opp?.gf?.length || 0, opp?.ga?.length || 0);
  if (n < 5) return { ok: false, reason: `Hacen falta al menos 5 partidos terminados del equipo (hay ${n}).` };
  if (m < 5) return { ok: false, reason: "No hay suficientes partidos recientes del rival para calcular el cruce." };
  const att = wmean(me.gf), def = wmean(me.ga), oAtt = wmean(opp.gf), oDef = wmean(opp.ga);
  const ref = (att + def + oAtt + oDef) / 4 || 1;   // promedio de referencia de los dos equipos
  let gf = (att * oDef) / ref, ga = (oAtt * def) / ref;
  const steps = [
    { t: `Ataque propio (ponderado)`, v: att }, { t: `Defensa propia (recibe, ponderado)`, v: def },
    { t: `Ataque del rival`, v: oAtt }, { t: `Defensa del rival (recibe)`, v: oDef },
    { t: `Promedio de referencia de ambos`, v: ref },
  ];
  if (local != null) {
    // Ventaja de localía típica de cada deporte (estudios históricos de cada liga) combinada con la del propio equipo
    const allGf = me.gf.reduce((a, b) => a + b, 0) / n;
    const side = local ? me.gfHome : me.gfAway;
    const base = HOME_ADV[sport] ?? 1.03, own = splitFactor(side || [], allGf);
    const f = clamp((local ? base : 1 / base) * own, 0.85, 1.18);
    gf *= f; ga /= f;
    steps.push({ t: `${local ? "Local" : "Visitante"}: ventaja típica del deporte ×${(local ? base : 1 / base).toFixed(2)} y la suya ×${own.toFixed(2)}`, v: null });
  }
  const goals = sport === "soccer" || sport === "hockey";
  let pW, pD = 0, pL, top = null, pBTTS = null;
  if (goals) {
    let best = 0;
    pW = 0; pL = 0;
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
      const p = pois(i, gf) * pois(j, ga);
      if (i > j) pW += p; else if (i < j) pL += p; else pD += p;
      if (p > best) { best = p; top = `${i}-${j}`; }
    }
    const tot = pW + pD + pL; pW /= tot; pD /= tot; pL /= tot;   // se normaliza (la tabla llega hasta 10 goles)
    pBTTS = (1 - pois(0, gf)) * (1 - pois(0, ga));
    if (sport === "hockey") { pW += pD / 2; pL += pD / 2; pD = 0; }   // en la NHL no hay empate: prórroga/penales
  } else {
    const sdF = wsd(me.gf, att) || Math.sqrt(gf), sdA = wsd(me.ga, def) || Math.sqrt(ga);
    const s = Math.sqrt(sdF ** 2 + sdA ** 2) || 1;
    pW = phi((gf - ga) / s); pL = 1 - pW;
  }
  const total = gf + ga, tl = Math.floor(total) + 0.5;
  const sdT = goals ? Math.sqrt(total) : Math.sqrt((wsd(me.gf, att) || 0) ** 2 + (wsd(me.ga, def) || 0) ** 2) || Math.sqrt(total);
  const pOver = goals ? 1 - Array.from({ length: Math.ceil(tl) }, (_, k) => pois(k, total)).reduce((a, b) => a + b, 0) : 1 - phi((tl - total) / sdT);
  const pOver25 = goals && sport === "soccer" ? 1 - [0, 1, 2].reduce((a, k) => a + pois(k, total), 0) : null;
  return { ok: true, gf, ga, total, pW, pD, pL, top, pBTTS, tl, pOver, pOver25, steps, n, m };
}

const round = (v) => Math.round(v * 10) / 10;
