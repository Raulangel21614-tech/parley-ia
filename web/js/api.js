import { L } from "./i18n.js";
// Acceso de solo lectura a Supabase (PostgREST). Sin SDK: fetch directo.
// Si el backend no está configurado, las funciones lanzan NotConfigured y la UI lo muestra.
// En modo prueba (?fixture=1) se usan datos ficticios claramente marcados.

export class NotConfigured extends Error { constructor() { super(L("Backend no configurado", "Backend not configured")); this.code = "not_configured"; } }
export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

const cfg = () => window.APP_CONFIG || {};
export const isConfigured = () => Boolean(cfg().SUPABASE_URL && cfg().SUPABASE_ANON_KEY);

let fixtureMode = false;
let fixtures = null;
export async function enableFixtureMode() {
  fixtureMode = true;
  fixtures = await import("./fixtures.js");
}
export const isFixtureMode = () => fixtureMode;

// Lecturas: si la base de datos tarda demasiado (p. ej. justo mientras el servidor guarda un análisis)
// se reintenta hasta 2 veces en lugar de mostrar el error en pantalla.
async function rest(path, opts = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await restOnce(path, opts); }
    catch (e) {
      const retriable = (opts.method || "GET") === "GET" && e instanceof ApiError && (e.status === 0 || e.status >= 500);
      if (!retriable || attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
}

async function restOnce(path, { method = "GET", body } = {}) {
  if (!isConfigured()) throw new NotConfigured();
  const base = cfg().SUPABASE_URL.replace(/\/+$/, "");
  const key = cfg().SUPABASE_ANON_KEY;
  const headers = { apikey: key, "Content-Type": "application/json", Accept: "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`; // clave anon JWT clásica; las sb_publishable_* van solo en apikey
  let res;
  try {
    res = await fetch(`${base}/rest/v1/${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(L("Sin conexión con la base de datos", "No connection to the database"), 0);
  }
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try { const j = await res.json(); msg = j.message || msg; } catch {}
    throw new ApiError(msg, res.status);
  }
  if (res.status === 204) return null;
  return res.json();
}

const PRED_LIST_COLS =
  "id,created_at,kind,parlay_id,leg_index,sport,competition,event_name,event_start,subject_type,subject_name,subject_team,opponent,image_url,market_ticker,event_ticker,series_ticker,market_title,market_type,line,side,close_time,kalshi_url,price_ask,price_bid,depth_at_ask,fee_per_contract,implied_prob,model_prob,model_prob_low,model_prob_high,ev_per_contract,light,model_name,model_version,model_validated,summary,analyzed_at,current_status,updated_at,result,result_value,settled_at,profit_per_contract,logos:explanation->logos,team_logo:explanation->>team_logo";

export async function getSourcesStatus() {
  if (fixtureMode) return fixtures.sources;
  return rest("sources_status?select=*&order=source");
}

/** Último parlay no-borrador con sus dos patas. */
export async function getLatestParlay() {
  if (fixtureMode) return fixtures.latestParlay();
  const rows = await rest("parlays?select=*&order=created_at.desc&limit=1");
  const parlay = rows?.[0] || null;
  if (!parlay) return { parlay: null, legs: [] };
  const legs = parlay.status === "no_parlay" ? [] :
    await rest(`predictions?select=${PRED_LIST_COLS},explanation,sources,rules_text,light_reasons&parlay_id=eq.${encodeURIComponent(parlay.id)}&order=leg_index`);
  return { parlay, legs: legs || [] };
}

export async function getPrediction(id) {
  if (fixtureMode) return fixtures.prediction(id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(L("Identificador inválido", "Invalid identifier"), 400);
  const [p] = await rest(`predictions?select=*&id=eq.${id}`);
  if (!p) throw new ApiError(L("Predicción no encontrada", "Prediction not found"), 404);
  const updates = await rest(`prediction_updates?select=*&prediction_id=eq.${id}&order=created_at`);
  return { ...p, updates: updates || [] };
}

/** Último escaneo en vivo del servidor (fila «live_scan» de sources_status). */
export async function getLiveScan() {
  if (fixtureMode) return { last_success: new Date(Date.now() - 90e3).toISOString(), message: "12 contratos en juego analizados en 3 partidos · 1 con valor real", ok: true };
  const rows = await rest("sources_status?select=ok,last_attempt,last_success,message&source=eq.live_scan");
  return rows?.[0] || null;
}

export async function getLive() {
  if (fixtureMode) return fixtures.live;
  const since = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
  return rest(`predictions?select=${PRED_LIST_COLS}&kind=eq.live&created_at=gte.${since}&order=created_at.desc&limit=50`);
}

/** Candidatos de la última ejecución del analizador. */
/** Deportes que la IA está analizando ahora (los candidatos no descartados de la última ejecución).
 *  Lo usa el anillo del regalo mientras aún no hay parlay. Petición pequeña: solo la columna «sport». */
export async function getAnalyzedSports() {
  if (fixtureMode) return [...new Set(fixtures.candidates.rows.map((r) => r.sport))];
  const last = await rest("candidates?select=run_id,run_at&order=run_at.desc&limit=1");
  if (!last?.length) return [];
  const rows = await rest(`candidates?select=sport&${runFilter(last[0])}&light=neq.red&limit=500`);
  return [...new Set((rows || []).map((r) => r.sport).filter(Boolean))];
}

// run_at va primero porque tiene índice: filtrar solo por run_id agotaba el tiempo de la base de datos
// (error 57014) mientras el servidor escribía una ejecución nueva, y Análisis se quedaba sin abrir.
const runFilter = (r) => `run_at=eq.${encodeURIComponent(r.run_at)}&run_id=eq.${encodeURIComponent(r.run_id)}`;

export async function getLatestCandidates() {
  if (fixtureMode) return fixtures.candidates;
  const last = await rest("candidates?select=run_id,run_at&order=run_at.desc&limit=1");
  if (!last?.length) return { run_at: null, rows: [] };
  const run = runFilter(last[0]);
  const rows = await rest(`candidates?select=*&${run}&order=ev_per_contract.desc.nullslast&limit=500`);
  // Recuento completo (Supabase devuelve como máximo 1000 filas por petición): solo la columna del semáforo
  const lights = await restAll(`candidates?select=light&${run}&order=id`);
  const counts = { green: 0, yellow: 0, red: 0 };
  lights.forEach((r) => { if (counts[r.light] != null) counts[r.light]++; });
  return { run_at: last[0].run_at, rows: rows || [], total: lights.length, counts };
}

async function restAll(path, page = 1000, max = 20000) {
  let out = [];
  for (let off = 0; off < max; off += page) {
    const batch = (await rest(`${path}&limit=${page}&offset=${off}`)) || [];
    out = out.concat(batch);
    if (batch.length < page) break;
  }
  return out;
}

/**
 * Partidos con mercado ABIERTO en Kalshi ahora mismo (para los nodos del núcleo 3D).
 * Kalshi solo se consulta desde el backend (API oficial, GitHub Actions): aquí se leen sus mercados ya
 * guardados. Solo cuentan los vistos en la última hora (los que Kalshi cerró dejan de actualizarse) y
 * enlazados a un partido real de ESPN/MLB (sport_events) con sus equipos y escudos.
 */
export async function getKalshiMatchedEvents() {
  const since = new Date(Date.now() - 60 * 60e3).toISOString(), now = new Date().toISOString();
  const rows = await restAll(`kalshi_markets?select=matched_event_id,market_type,series_ticker,event_ticker,event_title&matched_event_id=not.is.null&status=in.(active,open)&updated_at=gte.${since}&close_time=gt.${now}&order=ticker`, 1000, 8000);
  const ids = [...new Set(rows.map((r) => r.matched_event_id))].filter((id) => /^[a-z]+:[a-z0-9]+:[A-Za-z0-9_-]+$/.test(id)).slice(0, 150);
  if (!ids.length) return { events: [], teams: {}, kalshi: {}, checkedAt: now };
  // Página del partido en Kalshi: se prefiere el mercado de ganador (moneyline) del evento
  const PREF = ["moneyline", "game", "winner", "spread", "total"];
  const kalshi = {};
  for (const r of rows) {
    const k = kalshi[r.matched_event_id], rank = (t) => { const i = PREF.indexOf(t); return i < 0 ? 99 : i; };
    if (!k || rank(r.market_type) < rank(k.market_type)) kalshi[r.matched_event_id] = r;
  }
  const list = (xs) => encodeURIComponent(xs.map((x) => `"${x}"`).join(","));
  const events = (await rest(`sport_events?select=id,league,sport,start_time,status,status_detail,home_team_id,away_team_id,home_score,away_score,updated_at&id=in.(${list(ids)})`)) || [];
  const tids = [...new Set(events.flatMap((e) => [e.home_team_id, e.away_team_id]).filter(Boolean))];
  const teams = tids.length ? (await rest(`teams?select=id,abbr,display_name,name,logo_url&id=in.(${list(tids)})`)) || [] : [];
  return { events, teams: Object.fromEntries(teams.map((t) => [t.id, t])), kalshi, checkedAt: now };
}

/** Predicciones liquidadas (con resultado). */
export async function getSettled({ kinds = ["parlay_leg"], limit = 1000 } = {}) {
  if (fixtureMode) return fixtures.settled.filter((p) => kinds.includes(p.kind));
  const k = kinds.map(encodeURIComponent).join(",");
  return rest(`predictions?select=${PRED_LIST_COLS}&kind=in.(${k})&result=not.is.null&order=settled_at.desc&limit=${limit}`);
}

export async function getParlaysHistory(limit = 400) {
  if (fixtureMode) return fixtures.parlayHistory;
  return rest(`parlays?select=id,created_at,target_date,status,combined_decimal,joint_prob&order=created_at.desc&limit=${limit}`);
}

export async function getModelMetrics() {
  if (fixtureMode) return fixtures.metrics;
  return rest("model_metrics?select=*&order=evaluated_at.desc&limit=200");
}

export async function getSettings() {
  if (fixtureMode) return fixtures.settings;
  // Solo los ajustes que usa la app (no la tabla entera: ahí también hay datos internos del motor)
  const rows = await rest("settings?select=key,value&key=in.(light_thresholds,parlay_rules)");
  return Object.fromEntries((rows || []).map((r) => [r.key, r.value]));
}

export async function pushSubscribe(sub) {
  const j = sub.toJSON();
  return rest("rpc/push_subscribe", { method: "POST", body: { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth } });
}
export async function pushUnsubscribe(endpoint) {
  return rest("rpc/push_unsubscribe", { method: "POST", body: { p_endpoint: endpoint } });
}
