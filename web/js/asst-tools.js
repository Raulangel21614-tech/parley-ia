// Herramientas de la asistente: todo dato sale de una fuente real (ESPN público o el análisis de la app en
// Supabase). Las gráficas se dibujan con estos datos guardados aquí (datasets), NUNCA con números escritos
// por la IA: así lo que se ve en la cartelera coincide siempre con la fuente.
//
// Arquitectura modular: cada deporte/liga se registra en LEAGUES; añadir uno nuevo es añadir una línea.

import { getLatestParlay } from "./api.js";

const SITE = "https://site.api.espn.com/apis/site/v2/sports";
const WEB = "https://site.web.api.espn.com/apis/common/v3";

/** Registro de ligas: clave → deporte de ESPN y nombre. */
export const LEAGUES = {
  nba: { sport: "basketball", name: "NBA" }, wnba: { sport: "basketball", name: "WNBA" },
  "mens-college-basketball": { sport: "basketball", name: "Baloncesto universitario (NCAA)" },
  nfl: { sport: "football", name: "NFL" }, "college-football": { sport: "football", name: "Fútbol americano universitario (NCAA)" },
  mlb: { sport: "baseball", name: "MLB" }, nhl: { sport: "hockey", name: "NHL" },
  "eng.1": { sport: "soccer", name: "Premier League" }, "esp.1": { sport: "soccer", name: "LaLiga" }, "ita.1": { sport: "soccer", name: "Serie A" },
  "ger.1": { sport: "soccer", name: "Bundesliga" }, "fra.1": { sport: "soccer", name: "Ligue 1" }, "usa.1": { sport: "soccer", name: "MLS" },
  "mex.1": { sport: "soccer", name: "Liga MX" }, "uefa.champions": { sport: "soccer", name: "Champions League" },
  "uefa.europa": { sport: "soccer", name: "Europa League" }, ufc: { sport: "mma", name: "UFC" },
  atp: { sport: "tennis", name: "ATP" }, wta: { sport: "tennis", name: "WTA" }, pga: { sport: "golf", name: "PGA Tour" },
};
const sportOf = (lg) => LEAGUES[lg]?.sport || null;
const etDay = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });   // fecha del partido (hora del este)

// Nombres en español de las estadísticas más pedidas (clave = «names» de ESPN)
export const STAT_ES = {
  points: "Puntos", totalRebounds: "Rebotes", assists: "Asistencias", steals: "Robos", blocks: "Tapones", turnovers: "Pérdidas",
  "threePointFieldGoalsMade-threePointFieldGoalsAttempted": "Triples (anotados-intentados)", minutes: "Minutos", fouls: "Faltas",
  "fieldGoalsMade-fieldGoalsAttempted": "Tiros de campo", "freeThrowsMade-freeThrowsAttempted": "Tiros libres",
  hits: "Hits", homeRuns: "Home runs", RBIs: "Carreras impulsadas", runs: "Carreras anotadas", strikeouts: "Ponches", walks: "Bases por bolas",
  atBats: "Turnos", doubles: "Dobles", triples: "Triples", stolenBases: "Bases robadas", avg: "Promedio de bateo",
  passingYards: "Yardas por pase", rushingYards: "Yardas por tierra", receivingYards: "Yardas por recepción", passingTouchdowns: "TD de pase",
  rushingTouchdowns: "TD por tierra", receivingTouchdowns: "TD por recepción", receptions: "Recepciones", interceptions: "Intercepciones",
  completions: "Pases completos", totalTackles: "Tackles", sacks: "Capturas",
  totalGoals: "Goles", goalAssists: "Asistencias", totalShots: "Tiros", shotsOnTarget: "Tiros a puerta", yellowCards: "Tarjetas amarillas",
  redCards: "Tarjetas rojas", foulsCommitted: "Faltas cometidas", saves: "Atajadas", goals: "Goles",
};

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`fuente respondió ${r.status}`);
  return r.json();
}
const num = (v) => {
  if (v == null || v === "" || v === "--" || v === "DNP") return null;
  const s = String(v);
  if (/^\d+-\d+$/.test(s)) return +s.split("-")[0];     // «9-12» → 9 anotados
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};

// ---------------------------------------------------------------- datasets (lo que dibujan las gráficas)
const datasets = new Map();
let seq = 0;
const save = (d) => { const id = `d${++seq}`; datasets.set(id, { ...d, id }); return id; };
export const getDataset = (id) => datasets.get(id);

// ---------------------------------------------------------------- herramientas
async function buscar_jugador({ nombre, liga }) {
  const j = await getJSON(`${WEB}/search?query=${encodeURIComponent(nombre)}&limit=8&type=player`);
  let items = (j.items || []).filter((i) => i.league && LEAGUES[i.league]);
  if (liga) items = items.filter((i) => i.league === liga).concat(items.filter((i) => i.league !== liga));
  return {
    fuente: "ESPN (búsqueda pública)",
    candidatos: items.slice(0, 5).map((i) => ({ jugador_id: i.id, nombre: i.displayName, liga: i.league, deporte: i.sport, liga_nombre: LEAGUES[i.league].name })),
    nota: items.length ? undefined : "ESPN no encontró jugadores con ese nombre en las ligas cubiertas",
  };
}

async function gamelog(lg, id, season) {
  const sp = sportOf(lg);
  return getJSON(`${WEB}/sports/${sp}/${lg}/athletes/${encodeURIComponent(id)}/gamelog${season ? `?season=${season}` : ""}`);
}

async function estadisticas_jugador({ jugador_id, liga, ultimos = 10 }) {
  if (!sportOf(liga)) return { error: `Liga no reconocida: ${liga}` };
  const n = Math.max(1, Math.min(25, Math.round(ultimos || 10)));
  const [info, first] = await Promise.all([
    getJSON(`${WEB}/sports/${sportOf(liga)}/${liga}/athletes/${encodeURIComponent(jugador_id)}`).catch(() => null),
    gamelog(liga, jugador_id),
  ]);
  const ath = info?.athlete || {};
  const names = first.names || [], labels = first.labels || [];
  const rows = [];
  const take = (gl) => {
    for (const st of gl.seasonTypes || []) {
      if (/pre ?season|pretemporada|all-star/i.test(st.displayName || "")) continue;   // solo partidos oficiales
      for (const cat of st.categories || []) {
        for (const ev of cat.events || []) {
          const meta = gl.events?.[ev.eventId];
          if (!meta || rows.some((r) => r.evento_id === ev.eventId)) continue;
          const vals = {};
          names.forEach((k, i) => { vals[k] = ev.stats?.[i] ?? null; });
          rows.push({
            evento_id: ev.eventId, fecha: meta.gameDate, rival: meta.opponent?.displayName, rival_abr: meta.opponent?.abbreviation,
            rival_logo: meta.opponent?.logo, local: meta.atVs !== "@", resultado: meta.gameResult, marcador: meta.score,
            temporada: st.displayName, valores: vals,
          });
        }
      }
    }
  };
  take(first);
  // Si la temporada actual tiene menos partidos de los pedidos, se completa con la anterior
  const seasons = (first.filters || []).find((f) => f.name === "season");
  if (rows.length < n && seasons?.options?.length > 1) {
    const cur = String(seasons.value), prev = seasons.options.map((o) => String(o.value)).filter((v) => v < cur).sort().pop();
    if (prev) { try { take(await gamelog(liga, jugador_id, prev)); } catch { /* sin temporada anterior */ } }
  }
  rows.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  // Se guardan hasta 25 partidos para que los seguimientos («ahora los últimos 10») no tengan que volver a consultar
  const all = rows.slice(0, 25), last = all.slice(0, n);
  const id = save({ n,
    tipo: "jugador", jugador: ath.displayName || "", jugador_id, liga, equipo: ath.team?.displayName || "", foto: ath.headshot?.href || "",
    names, labels, filas: all, fuente: "ESPN — registro de partidos (gamelog)", actualizado: new Date().toISOString(),
  });
  // Resumen para la IA: promedios calculados aquí (los números que puede decir)
  const avg = {};
  for (const k of names) {
    const v = last.map((r) => num(r.valores[k])).filter((x) => x != null);
    if (v.length) avg[k] = +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2);
  }
  return {
    dataset_id: id, jugador: ath.displayName, equipo: ath.team?.displayName, liga, partidos_encontrados: last.length,
    partidos_guardados_en_dataset: all.length,
    pedidos: n, aviso: last.length < n ? `Solo hay ${last.length} partidos oficiales disputados con estadísticas en ESPN` : undefined,
    estadisticas_disponibles: names.map((k, i) => ({ clave: k, etiqueta: labels[i], nombre: STAT_ES[k] || labels[i] })),
    promedios: avg,
    partidos: last.map((r) => ({ fecha: etDay(r.fecha), rival: r.rival_abr, local: r.local, resultado: `${r.resultado || ""} ${r.marcador || ""}`.trim(), ...Object.fromEntries(names.map((k) => [k, r.valores[k]])) })),
    fuente: "ESPN (gamelog público)",
  };
}

async function ultimos_partidos_equipo({ liga, equipo, ultimos = 10 }) {
  const sp = sportOf(liga);
  if (!sp) return { error: `Liga no reconocida: ${liga}` };
  const n = Math.max(1, Math.min(20, Math.round(ultimos || 10)));
  const tj = await getJSON(`${SITE}/${sp}/${liga}/teams`);
  const teams = (tj.sports?.[0]?.leagues?.[0]?.teams || []).map((t) => t.team);
  const q = String(equipo || "").toLowerCase();
  const t = teams.find((x) => [x.abbreviation, x.displayName, x.shortDisplayName, x.name, x.nickname, x.location].some((v) => v && String(v).toLowerCase() === q))
    || teams.find((x) => [x.displayName, x.name, x.location].some((v) => v && String(v).toLowerCase().includes(q)));
  if (!t) return { error: `No encontré el equipo «${equipo}» en ${LEAGUES[liga].name}` };
  const sj = await getJSON(`${SITE}/${sp}/${liga}/teams/${t.id}/schedule`);
  const done = (sj.events || []).filter((e) => e.competitions?.[0]?.status?.type?.completed);
  const filas = done.map((e) => {
    const c = e.competitions[0], me = c.competitors.find((x) => x.team?.id === t.id), op = c.competitors.find((x) => x.team?.id !== t.id);
    const pf = num(me?.score?.displayValue ?? me?.score), pc = num(op?.score?.displayValue ?? op?.score);
    return { evento_id: e.id, fecha: e.date, rival: op?.team?.displayName, rival_abr: op?.team?.abbreviation, rival_logo: op?.team?.logos?.[0]?.href,
      local: me?.homeAway === "home", resultado: me?.winner ? "W" : pf === pc ? "D" : "L", marcador: `${pf}-${pc}`,
      valores: { PUNTOS_FAVOR: pf, PUNTOS_CONTRA: pc, DIFERENCIA: pf != null && pc != null ? pf - pc : null } };
  }).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)).slice(0, n);
  const id = save({ tipo: "equipo", jugador: t.displayName, equipo: t.displayName, foto: t.logos?.[0]?.href || "", liga,
    names: ["PUNTOS_FAVOR", "PUNTOS_CONTRA", "DIFERENCIA"], labels: ["A favor", "En contra", "Diferencia"], filas, fuente: "ESPN — calendario y resultados", actualizado: new Date().toISOString() });
  const w = filas.filter((f) => f.resultado === "W").length, l = filas.filter((f) => f.resultado === "L").length;
  return { dataset_id: id, equipo: t.displayName, partidos: filas.map((f) => ({ fecha: etDay(f.fecha), rival: f.rival_abr, local: f.local, resultado: f.resultado, marcador: f.marcador })),
    balance: `${w}-${l}${filas.length - w - l ? `-${filas.length - w - l}` : ""}`, estadisticas_disponibles: ["PUNTOS_FAVOR", "PUNTOS_CONTRA", "DIFERENCIA"], fuente: "ESPN" };
}

async function partidos_del_dia({ liga, fecha }) {
  const sp = sportOf(liga);
  if (!sp) return { error: `Liga no reconocida: ${liga}` };
  const j = await getJSON(`${SITE}/${sp}/${liga}/scoreboard${fecha ? `?dates=${String(fecha).replace(/-/g, "")}` : ""}`);
  return {
    fuente: "ESPN (marcador público)", liga: LEAGUES[liga].name,
    partidos: (j.events || []).slice(0, 25).map((e) => {
      const c = e.competitions?.[0] || {}, st = c.status?.type || {};
      const side = (h) => { const x = c.competitors?.find((q) => q.homeAway === h); return x && { equipo: x.team?.displayName, abr: x.team?.abbreviation, marcador: x.score, balance: x.records?.[0]?.summary }; };
      return { evento_id: e.id, nombre: e.name, fecha: e.date, estado: st.state === "in" ? "en juego" : st.state === "post" ? "terminado" : "por jugar", detalle: st.shortDetail, local: side("home"), visitante: side("away") };
    }),
  };
}

async function analizar_partido({ liga, evento_id }) {
  const sp = sportOf(liga);
  if (!sp) return { error: `Liga no reconocida: ${liga}` };
  const d = await getJSON(`${SITE}/${sp}/${liga}/summary?event=${encodeURIComponent(evento_id)}`);
  const comp = d.header?.competitions?.[0] || {};
  const teams = (comp.competitors || []).map((c) => ({ id: c.team?.id, equipo: c.team?.displayName, abr: c.team?.abbreviation, local: c.homeAway === "home", balance: c.record?.[0]?.summary, marcador: c.score }));
  const nameOf = (id) => teams.find((t) => t.id === id)?.abr || id;
  const pc = d.pickcenter?.[0];
  return {
    fuente: "ESPN (resumen del partido)", actualizado: new Date().toISOString(),
    partido: d.header?.competitions?.[0] ? `${teams.find((t) => !t.local)?.equipo} en ${teams.find((t) => t.local)?.equipo}` : evento_id,
    fecha: comp.date, estado: comp.status?.type?.description, equipos: teams,
    ultimos_5: (d.lastFiveGames || []).map((t) => ({ equipo: t.team?.abbreviation, partidos: (t.events || []).map((g) => `${g.gameResult} ${g.score} ${g.atVs} ${g.opponent?.abbreviation || ""}`.trim()) })),
    enfrentamientos_temporada: (d.seasonseries || []).map((s) => s.summary).filter(Boolean),
    lesiones: (d.injuries || []).map((t) => ({ equipo: t.team?.abbreviation, jugadores: (t.injuries || []).map((i) => `${i.athlete?.displayName} — ${i.status}${i.details?.type ? ` (${i.details.type})` : ""}`) })),
    proyeccion_espn: d.predictor ? { [nameOf(d.predictor.homeTeam?.id)]: `${d.predictor.homeTeam?.gameProjection}%`, [nameOf(d.predictor.awayTeam?.id)]: `${d.predictor.awayTeam?.gameProjection}%`, nota: "Proyección del modelo BPI/Matchup Predictor de ESPN, no de esta app" } : undefined,
    linea_apuestas: pc ? { proveedor: pc.provider?.name, linea: pc.details, total: pc.overUnder } : undefined,
    lideres: (d.leaders || []).map((t) => ({ equipo: t.team?.abbreviation, lideres: (t.leaders || []).slice(0, 3).map((c) => `${c.displayName}: ${c.leaders?.[0]?.athlete?.displayName} ${c.leaders?.[0]?.displayValue}`) })),
    alineaciones: "ESPN no confirma alineaciones en este resumen: trátalas como no confirmadas",
  };
}

async function lesiones({ liga, equipo }) {
  const sp = sportOf(liga);
  if (!sp) return { error: `Liga no reconocida: ${liga}` };
  const j = await getJSON(`${SITE}/${sp}/${liga}/injuries`);
  const q = String(equipo || "").toLowerCase();
  const list = (j.injuries || []).filter((t) => !q || [t.displayName, t.abbreviation].some((v) => v && String(v).toLowerCase().includes(q)));
  return { fuente: "ESPN (parte de lesiones)", actualizado: new Date().toISOString(),
    equipos: list.slice(0, 12).map((t) => ({ equipo: t.displayName, jugadores: (t.injuries || []).slice(0, 15).map((i) => ({ jugador: i.athlete?.displayName, estado: i.status, detalle: i.shortComment || i.details?.type, fecha: i.date })) })) };
}

async function parlay_de_hoy() {
  const { parlay, legs } = await getLatestParlay();
  if (!parlay) return { estado: "Todavía no hay un parlay registrado por el análisis de la app" };
  return {
    fuente: "Análisis propio de la app (modelo validado + precios de Kalshi), guardado en Supabase",
    estado: parlay.status, fecha: parlay.target_date, mensaje: parlay.message, cuota_combinada: parlay.combined_decimal,
    tipo: parlay.reasoning?.tier === "minimum" ? "parlay mínimo (patas verdes o amarillas con valor positivo)" : "parlay verde",
    patas: (legs || []).map((p) => ({ seleccion: p.market_title, partido: p.event_name, inicio: p.event_start, lado: p.side, precio_kalshi: p.price_ask,
      probabilidad_modelo: p.model_prob, rango: [p.model_prob_low, p.model_prob_high], valor_esperado_por_contrato: p.ev_per_contract, semaforo: p.light, resumen: p.summary })),
    advertencia: "Ninguna selección es segura; el valor esperado positivo no garantiza ganar",
  };
}

// La cartelera: la IA solo dice QUÉ dataset y QUÉ estadística; los números salen del dataset.
let showChart = () => {};
export function onChart(fn) { showChart = fn; }
function mostrar_grafica({ datasets: ids = [], estadistica, ultimos, umbral, titulo }) {
  const sets = ids.map((id) => datasets.get(id)).filter(Boolean);
  if (!sets.length) return { error: "No hay datos cargados con ese dataset_id: primero hay que consultar las estadísticas" };
  const key = sets[0].names.includes(estadistica) ? estadistica
    : sets[0].names[sets[0].labels.findIndex((l) => l.toLowerCase() === String(estadistica).toLowerCase())] || null;
  if (!key) return { error: `Estadística no disponible: ${estadistica}`, disponibles: sets[0].names };
  const out = sets.map((s) => {
    const filas = s.filas.slice(0, Math.max(1, Math.min(25, ultimos || s.n || s.filas.length)));
    const vals = filas.map((f) => num(f.valores[key])).filter((v) => v != null);
    const tot = vals.reduce((a, b) => a + b, 0);
    return { s, filas, resumen: { jugador: s.jugador, partidos: vals.length, total: +tot.toFixed(2), promedio: vals.length ? +(tot / vals.length).toFixed(2) : null,
      maximo: vals.length ? Math.max(...vals) : null, minimo: vals.length ? Math.min(...vals) : null,
      ...(umbral != null ? { [`partidos_por_encima_de_${umbral}`]: vals.filter((v) => v > umbral).length } : {}) } };
  });
  showChart({ key, nombre: STAT_ES[key] || sets[0].labels[sets[0].names.indexOf(key)] || key, titulo, umbral, series: out });
  return { mostrada: true, estadistica: STAT_ES[key] || key, resumen: out.map((o) => o.resumen), fuente: sets[0].fuente };
}

export const TOOLS = { buscar_jugador, estadisticas_jugador, ultimos_partidos_equipo, partidos_del_dia, analizar_partido, lesiones, parlay_de_hoy, mostrar_grafica };
export const numOf = num;
