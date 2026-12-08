// Métricas de rendimiento calculadas SOLO a partir de predicciones liquidadas reales.
// Convenciones (documentadas en la UI):
//   * ROI (1 contrato fijo): beneficio total / costo total, comprando 1 contrato por selección.
//   * Yield (1 USD fijo): beneficio medio por cada USD apostado, invirtiendo lo mismo en cada selección.
//   * Las anuladas (void) no cuentan en aciertos ni en rendimiento.

const cost = (p) => Number(p.price_ask) + Number(p.fee_per_contract || 0);
const profit = (p) => (p.result === "won" ? 1 - cost(p) : -cost(p));

export function summarize(preds) {
  const s = preds.filter((p) => p.result === "won" || p.result === "lost");
  const n = s.length;
  if (!n) return { n: 0 };
  const wins = s.filter((p) => p.result === "won").length;
  const totalCost = s.reduce((a, p) => a + cost(p), 0);
  const totalProfit = s.reduce((a, p) => a + profit(p), 0);
  const yieldFlat = s.reduce((a, p) => a + profit(p) / cost(p), 0) / n;
  const avgOdds = s.reduce((a, p) => a + 1 / Number(p.price_ask), 0) / n;
  const avgProb = s.reduce((a, p) => a + Number(p.model_prob), 0) / n;
  return { n, wins, losses: n - wins, hitRate: wins / n, roi: totalProfit / totalCost, yield: yieldFlat, avgOdds, avgProb, profitContracts: totalProfit };
}

/** Brier del modelo y, como referencia, del precio de mercado sobre los mismos casos. */
export function brier(preds) {
  const s = preds.filter((p) => p.result === "won" || p.result === "lost");
  if (!s.length) return null;
  const y = (p) => (p.result === "won" ? 1 : 0);
  const model = s.reduce((a, p) => a + (Number(p.model_prob) - y(p)) ** 2, 0) / s.length;
  const market = s.reduce((a, p) => a + (Number(p.implied_prob ?? p.price_ask) - y(p)) ** 2, 0) / s.length;
  return { n: s.length, model, market };
}

export function calibration(preds, bins = 10) {
  const s = preds.filter((p) => p.result === "won" || p.result === "lost");
  const out = Array.from({ length: bins }, (_, i) => ({ lo: i / bins, hi: (i + 1) / bins, n: 0, sumP: 0, wins: 0 }));
  s.forEach((p) => {
    const i = Math.min(bins - 1, Math.floor(Number(p.model_prob) * bins));
    out[i].n++; out[i].sumP += Number(p.model_prob); if (p.result === "won") out[i].wins++;
  });
  return out.map((b) => ({ ...b, meanP: b.n ? b.sumP / b.n : null, freq: b.n ? b.wins / b.n : null }));
}

export function withinDays(preds, days, now = Date.now()) {
  return preds.filter((p) => p.settled_at && now - new Date(p.settled_at).getTime() <= days * 86400000);
}

export function groupBy(preds, key) {
  const m = new Map();
  preds.forEach((p) => { const k = p[key] || "—"; if (!m.has(k)) m.set(k, []); m.get(k).push(p); });
  return [...m.entries()].map(([k, v]) => ({ key: k, ...summarize(v) })).filter((r) => r.n).sort((a, b) => b.n - a.n);
}

/** Récord de parlays: ganado si ambas patas aciertan; perdido si alguna falla. */
export function parlayRecord(legs) {
  const by = new Map();
  legs.forEach((p) => { if (!p.parlay_id) return; if (!by.has(p.parlay_id)) by.set(p.parlay_id, []); by.get(p.parlay_id).push(p); });
  let won = 0, lost = 0;
  by.forEach((ls) => {
    if (ls.some((p) => p.result === "lost")) lost++;
    else if (ls.length === 2 && ls.every((p) => p.result === "won")) won++;
  });
  return { won, lost, n: won + lost };
}

export const MIN_BRIER_N = 30;
