// ⚠ DATOS FICTICIOS PARA PROBAR LA INTERFAZ (solo con ?fixture=1).
// Nombres, equipos, tickers y cifras son inventados y llevan prefijo "PRUEBA"/"TEST".
// Nunca se cargan en el modo normal de la app.

const H = 3600e3, D = 24 * H, now = Date.now();
const iso = (t) => new Date(t).toISOString();
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export const sources = [
  { source: "kalshi", label: "Kalshi (mercados) [PRUEBA]", ok: true, last_success: iso(now - 4 * 60e3) },
  { source: "mlb_statsapi", label: "MLB Stats API [PRUEBA]", ok: true, last_success: iso(now - 20 * 60e3) },
  { source: "nba_cdn", label: "NBA datos públicos [PRUEBA]", ok: false, last_success: iso(now - 5 * H), last_error: "HTTP 403 (ejemplo de fuente caída)" },
];

export const settings = {
  light_thresholds: { green_min_ev: 0.03, yellow_min_ev: 0.01, min_depth_contracts: 50, max_spread: 0.06, require_validated_model_for_green: true },
  parlay_rules: { target_decimal: 2.0, min_decimal: 1.7, max_decimal: 2.6, publish_hours_before: 2 },
};

const legA = {
  id: "00000000-0000-4000-8000-00000000000a", kind: "parlay_leg", parlay_id: "00000000-0000-4000-8000-0000000000p1", leg_index: 0,
  sport: "basketball", competition: "NBA", event_name: "Equipo Norte vs Equipo Sur (PRUEBA)", event_start: iso(now + 3 * H),
  subject_type: "player", subject_name: "Jugador Prueba A", subject_team: "Equipo Norte", opponent: "Equipo Sur", image_url: null,
  market_ticker: "TEST-NBAPTS-A-245", series_ticker: "TEST", market_title: "Jugador Prueba A: más de 24.5 puntos", market_type: "player_points",
  line: 24.5, side: "yes", rules_text: "Contrato ficticio de prueba.", close_time: iso(now + 6 * H),
  price_ask: 0.71, price_bid: 0.69, depth_at_ask: 320, fee_per_contract: 0.02, implied_prob: 0.71,
  model_prob: 0.76, model_prob_low: 0.70, model_prob_high: 0.81, ev_per_contract: 0.03, light: "green",
  model_name: "nb_player_v0", model_version: "0.0-test", model_validated: true,
  summary: "Texto de ejemplo: aquí irá la explicación breve generada a partir de datos reales.",
  explanation: {
    form: { stat_label: "Puntos", line: 24.5, last5: { values: [28, 22, 31, 26, 27], avg: 26.8, hits: 4, n: 5 }, last10: { avg: 26.1, hits: 7, n: 10 }, last15: { avg: 25.6, hits: 10, n: 15 }, season: { avg: 25.2, hits: 22, n: 36 }, std_dev: 4.9, minutes_avg_last10: 34.8, minutes_std_last10: 1.9 },
    splits: { home: { avg: 27.0, hits: 12, n: 18 }, away: { avg: 23.4, hits: 10, n: 18 }, vs_opponent: { avg: 26.5, hits: 3, n: 4 } },
    team_context: [{ label: "Ritmo del rival (ejemplo)", value: "101.0", rank: "5º" }],
    injuries: [{ player: "Jugador Prueba Z", team: "Equipo Sur", status: "Out", certainty: "confirmed", source: "Fuente de ejemplo", as_of: iso(now - 2 * H) }],
    lineup: { status: "probable", note: "Ejemplo: titular probable, sin confirmar" },
    line_ladder: [
      { line: 19.5, ask: 0.86, model_prob: 0.88, ev: 0.0 }, { line: 24.5, ask: 0.71, model_prob: 0.76, ev: 0.03 },
      { line: 29.5, ask: 0.33, model_prob: 0.32, ev: -0.03 },
    ],
    model: { description: "Descripción de ejemplo del modelo", simulations: 20000, brier_backtest: 0.21, brier_market_backtest: 0.215, n_backtest: 900 },
    factors_for: ["Factor a favor de ejemplo 1", "Factor a favor de ejemplo 2"],
    factors_against: ["Riesgo de ejemplo 1"],
    confirmed: ["Dato confirmado de ejemplo"], pending: ["Dato pendiente de ejemplo"],
    uncertainty: "Intervalo de ejemplo 70–81%",
  },
  sources: [{ name: "Fuente de ejemplo", url: "https://example.com", fetched_at: iso(now - 30 * 60e3) }],
  analyzed_at: iso(now - 40 * 60e3), current_status: "active", updated_at: iso(now - 10 * 60e3), updates: [],
};
const legB = {
  ...legA, id: "00000000-0000-4000-8000-00000000000b", leg_index: 1,
  sport: "baseball", competition: "MLB", event_name: "Club Este vs Club Oeste (PRUEBA)", event_start: iso(now + 4 * H),
  subject_type: "team", subject_name: "Club Este", subject_team: null, opponent: "Club Oeste",
  market_ticker: "TEST-MLBGAME-ESTE", market_title: "Club Este gana", market_type: "moneyline", line: null,
  price_ask: 0.68, price_bid: 0.66, depth_at_ask: 1200, model_prob: 0.72, model_prob_low: 0.66, model_prob_high: 0.77, ev_per_contract: 0.02,
  light: "yellow", model_validated: false, summary: "Texto de ejemplo para una selección de equipo con información pendiente.",
  explanation: { factors_for: ["Factor de ejemplo"], factors_against: ["Lanzador abridor sin confirmar (ejemplo)"], pending: ["Alineación pendiente (ejemplo)"] },
  current_status: "price_moved",
};

const parlay = {
  id: "00000000-0000-4000-8000-0000000000p1", created_at: iso(now - 40 * 60e3), updated_at: iso(now - 10 * 60e3), analyzed_at: iso(now - 40 * 60e3),
  target_date: new Date().toISOString().slice(0, 10), status: "published",
  combined_decimal: 1 / (0.71 * 0.68), joint_prob: 0.547, joint_prob_low: 0.49, joint_prob_high: 0.6,
  joint_method: "independent_different_events", correlation: 0, correlation_note: "eventos distintos (ejemplo)",
  native_combo_ticker: null, candidates_count: 412,
  reasoning: {
    why_combination: "Texto de ejemplo explicando por qué esta combinación.",
    joint_explanation: "Ejemplo: deportes y partidos distintos, sin jugadores compartidos.",
    uncertainty: "Ejemplo: IC 90% 49–60%",
    alternatives: [{ label: "Alternativa de ejemplo 1", reason_rejected: "Valor esperado insuficiente (ejemplo)" }, { label: "Alternativa de ejemplo 2", reason_rejected: "Liquidez baja (ejemplo)" }],
    excluded_summary: { evaluated: 412, green: 3, yellow: 27, red: 382 },
  },
};
export const latestParlay = () => ({ parlay, legs: [legA, legB] });

const MT = ["moneyline", "total", "player_points", "pitcher_strikeouts", "btts", "spread"];
const SP = ["basketball", "baseball", "football", "soccer"];
export const settled = Array.from({ length: 64 }, (_, i) => {
  const p = 0.45 + rnd() * 0.35, ask = Math.min(0.95, Math.max(0.05, p - 0.03 + (rnd() - 0.5) * 0.06));
  const won = rnd() < p;
  const fee = Math.ceil(0.07 * ask * (1 - ask) * 100) / 100;
  return {
    ...legA, id: `00000000-0000-4000-8000-${String(1000 + i).padStart(12, "0")}`, kind: i % 4 === 3 ? "live" : "parlay_leg",
    parlay_id: `p${Math.floor(i / 2)}`, sport: SP[i % 4], market_type: MT[i % 6], subject_name: `Prueba ${i + 1}`,
    market_title: `Mercado de prueba ${i + 1}`, model_prob: p, price_ask: ask, implied_prob: ask, fee_per_contract: fee,
    result: won ? "won" : "lost", profit_per_contract: won ? 1 - ask - fee : -(ask + fee),
    settled_at: iso(now - i * 2.5 * D), event_start: iso(now - i * 2.5 * D - 3 * H), explanation: null,
  };
});

export const live = [
  { ...legA, id: "00000000-0000-4000-8000-0000000000l1", kind: "live", subject_name: "Equipo Prueba C", market_title: "Más de 210.5 puntos (en vivo)", created_at: iso(now - 12 * 60e3), current_status: "active", light: "yellow" },
  { ...legB, id: "00000000-0000-4000-8000-0000000000l2", kind: "live", subject_name: "Club Prueba D", market_title: "Club Prueba D gana (en vivo)", created_at: iso(now - 70 * 60e3), current_status: "price_moved", light: "yellow" },
];

export const candidates = {
  run_at: iso(now - 40 * 60e3),
  rows: Array.from({ length: 30 }, (_, i) => {
    const l = i < 3 ? "green" : i < 11 ? "yellow" : "red";
    return { sport: SP[i % 4], competition: "PRUEBA", event_name: `Partido de prueba ${i + 1}`, event_start: iso(now + (i % 6) * H), subject_name: `Sujeto prueba ${i + 1}`,
      market_ticker: `TEST-${i}`, market_title: `Mercado de prueba ${i + 1}`, market_type: MT[i % 6], price_ask: 0.4 + (i % 5) * 0.1, model_prob: 0.45 + (i % 5) * 0.09,
      ev_per_contract: (0.05 - i * 0.004), light: l, reject_reason: l === "red" ? "Motivo de descarte de ejemplo" : null };
  }),
};

export const parlayHistory = [];
export const metrics = [
  { evaluated_at: iso(now - D), model_name: "elo_margin_v0", model_version: "0.0-test", sport: "basketball", market_type: "moneyline", n: 1200, brier: 0.212, brier_market: 0.214, validated: true },
  { evaluated_at: iso(now - D), model_name: "poisson_runs_v0", model_version: "0.0-test", sport: "baseball", market_type: "moneyline", n: 900, brier: 0.241, brier_market: 0.238, validated: false },
];

export function prediction(id) {
  const all = [legA, legB, ...live, ...settled];
  const p = all.find((x) => x.id === id);
  if (!p) throw new Error("No encontrada (modo prueba)");
  return { updates: [], ...p };
}
