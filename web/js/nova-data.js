// NOVA · datos. Todo sale de los servicios públicos de ESPN (sin clave). Nunca se inventa nada:
// si una fuente no tiene el dato, se devuelve vacío y la interfaz lo dice.

const SITE = "https://site.api.espn.com/apis/site/v2/sports";
const WEB = "https://site.web.api.espn.com/apis/common/v3";

/** Ligas conocidas (para buscar ligas por nombre y para el radar). */
export const LEAGUES = {
  nba: { sport: "basketball", name: "NBA", alias: ["nba", "basket", "baloncesto"] },
  wnba: { sport: "basketball", name: "WNBA", alias: ["wnba"] },
  "mens-college-basketball": { sport: "basketball", name: "NCAA Basketball", alias: ["ncaa basketball", "college basketball", "ncaab"] },
  nfl: { sport: "football", name: "NFL", alias: ["nfl", "futbol americano", "fútbol americano"] },
  "college-football": { sport: "football", name: "NCAA Football", alias: ["college football", "ncaaf"] },
  mlb: { sport: "baseball", name: "MLB", alias: ["mlb", "beisbol", "béisbol", "baseball"] },
  nhl: { sport: "hockey", name: "NHL", alias: ["nhl", "hockey"] },
  "eng.1": { sport: "soccer", name: "Premier League", alias: ["premier", "premier league", "inglaterra"] },
  "esp.1": { sport: "soccer", name: "LaLiga", alias: ["laliga", "la liga", "liga española", "españa"] },
  "ita.1": { sport: "soccer", name: "Serie A", alias: ["serie a", "italia"] },
  "ger.1": { sport: "soccer", name: "Bundesliga", alias: ["bundesliga", "alemania"] },
  "fra.1": { sport: "soccer", name: "Ligue 1", alias: ["ligue 1", "francia"] },
  "usa.1": { sport: "soccer", name: "MLS", alias: ["mls"] },
  "mex.1": { sport: "soccer", name: "Liga MX", alias: ["liga mx", "ligamx", "mexico", "méxico"] },
  "uefa.champions": { sport: "soccer", name: "Champions League", alias: ["champions", "champions league", "uefa"] },
  "uefa.europa": { sport: "soccer", name: "Europa League", alias: ["europa league"] },
  ufc: { sport: "mma", name: "UFC", alias: ["ufc", "mma"] },
};

export const SPORT_NAME = { basketball: "Baloncesto", football: "Fútbol americano", baseball: "Béisbol", hockey: "Hockey", soccer: "Fútbol", mma: "MMA", tennis: "Tenis", boxing: "Boxeo" };

/** Estadísticas de jugador que se muestran por deporte (en este orden, si la fuente las tiene). */
const PLAYER_KEYS = {
  basketball: ["points", "totalRebounds", "assists", "threePointFieldGoalsMade-threePointFieldGoalsAttempted", "steals", "blocks"],
  football: ["passingYards", "passingTouchdowns", "interceptions", "rushingYards", "rushingTouchdowns", "receptions", "receivingYards", "receivingTouchdowns", "totalTackles", "sacks"],
  baseball: ["hits", "runs", "homeRuns", "RBIs", "totalBases", "walks", "strikeouts", "innings", "earnedRuns", "pitchingStrikeouts"],
  hockey: ["goals", "assists", "points", "shotsTotal", "plusMinus", "saves", "goalsAgainst", "savePct"],
  soccer: ["totalGoals", "goalAssists", "totalShots", "shotsOnTarget", "foulsCommitted", "yellowCards", "saves"],
};
/** Estadísticas de equipo por partido (de la ficha del partido) por deporte. */
const TEAM_KEYS = {
  soccer: ["totalShots", "shotsOnTarget", "wonCorners", "foulsCommitted", "yellowCards", "redCards", "possessionPct"],
  basketball: ["totalRebounds", "assists", "threePointFieldGoalsMade-threePointFieldGoalsAttempted", "steals", "blocks", "turnovers"],
  football: ["totalYards", "netPassingYards", "rushingYards", "turnovers", "sacksYardsLost", "firstDowns"],
  hockey: ["shotsTotal", "powerPlayGoals", "penaltyMinutes", "hits", "blockedShots", "takeaways"],
  baseball: ["hits", "runs", "errors", "homeRuns", "strikeouts", "walks"],
};
export const STAT_ES = {
  points: "Puntos", totalRebounds: "Rebotes", assists: "Asistencias", steals: "Robos", blocks: "Tapones", turnovers: "Pérdidas",
  "threePointFieldGoalsMade-threePointFieldGoalsAttempted": "Triples", minutes: "Minutos",
  hits: "Hits", homeRuns: "Jonrones", RBIs: "Impulsadas (RBI)", runs: "Carreras", strikeouts: "Ponches", walks: "Bases por bolas", totalBases: "Bases totales",
  innings: "Entradas lanzadas", earnedRuns: "Carreras limpias", pitchingStrikeouts: "Ponches (lanzador)", errors: "Errores",
  passingYards: "Yardas de pase", rushingYards: "Yardas por tierra", receivingYards: "Yardas recibidas", passingTouchdowns: "TD de pase",
  rushingTouchdowns: "TD por tierra", receivingTouchdowns: "TD recibidos", receptions: "Recepciones", interceptions: "Intercepciones",
  totalTackles: "Tackles", sacks: "Capturas", totalYards: "Yardas totales", netPassingYards: "Yardas de pase", firstDowns: "Primeros downs", sacksYardsLost: "Capturas",
  totalGoals: "Goles", goalAssists: "Asistencias", totalShots: "Tiros", shotsOnTarget: "Tiros a puerta", yellowCards: "Amarillas",
  redCards: "Rojas", foulsCommitted: "Faltas", saves: "Atajadas", goals: "Goles", wonCorners: "Córners", possessionPct: "Posesión %",
  shotsTotal: "Tiros", plusMinus: "+/-", goalsAgainst: "Goles en contra", savePct: "% de paradas", powerPlayGoals: "Goles en power play",
  penaltyMinutes: "Min. de castigo", blockedShots: "Tiros bloqueados", takeaways: "Recuperaciones",
};
export const statName = (k, label) => STAT_ES[k] || label || k;

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`ESPN respondió ${r.status}`);
  return r.json();
}
/** Número de una celda de ESPN: «9-12» → 9 (anotados); «--» o vacío → null (no es un cero). */
export const numOf = (v) => {
  if (v == null || v === "" || v === "--" || v === "DNP") return null;
  const s = String(v);
  if (/^\d+-\d+$/.test(s)) return +s.split("-")[0];
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

// ---------------------------------------------------------------- búsqueda
/** Jugadores, equipos y ligas que coinciden con el texto. */
export async function search(q) {
  const t = norm(q);
  if (t.length < 2) return [];
  const leagues = Object.entries(LEAGUES).filter(([, v]) => v.alias.some((a) => norm(a).startsWith(t) || t === norm(a)) || norm(v.name).includes(t))
    .slice(0, 3).map(([slug, v]) => ({ kind: "league", id: slug, league: slug, sport: v.sport, name: v.name, sub: `Liga · ${SPORT_NAME[v.sport]}` }));
  const [pl, tm] = await Promise.all([
    getJSON(`${WEB}/search?query=${encodeURIComponent(q)}&limit=8&type=player`).catch(() => ({})),
    getJSON(`${WEB}/search?query=${encodeURIComponent(q)}&limit=8&type=team`).catch(() => ({})),
  ]);
  const ok = (i) => SPORT_NAME[i.sport];
  const players = (pl.items || []).filter(ok).map((i) => ({
    kind: "player", id: i.id, name: i.displayName, sport: i.sport, league: i.league || i.defaultLeagueSlug,
    img: i.headshot?.href || "", sub: [SPORT_NAME[i.sport], i.teamRelationships?.[0]?.displayName || i.label || ""].filter(Boolean).join(" · "),
  }));
  const teams = (tm.items || []).filter(ok).map((i) => ({
    kind: "team", id: i.id, name: i.displayName, sport: i.sport, league: i.league || i.defaultLeagueSlug, abbr: i.abbreviation,
    img: i.logos?.[0]?.href || "", sub: [SPORT_NAME[i.sport], LEAGUES[i.league]?.name || i.label || ""].filter(Boolean).join(" · "),
  }));
  // Primero lo más relevante de cada tipo, intercalado
  const out = [...leagues];
  for (let k = 0; k < 8; k++) { if (teams[k]) out.push(teams[k]); if (players[k]) out.push(players[k]); }
  return out.slice(0, 12);
}

// ---------------------------------------------------------------- jugador
function gamelogUrl(sport, league, id, season) {
  return `${WEB}/sports/${sport}/${league}/athletes/${encodeURIComponent(id)}/gamelog${season ? `?season=${season}` : ""}`;
}
/** Ficha de un jugador: datos personales, últimos partidos oficiales (hasta 10) y próximo partido. */
export async function playerProfile({ id, sport, league }) {
  if (sport === "mma") return mmaProfile({ id });
  if (sport === "tennis") return tennisProfile({ id, league });
  const lg = sport === "soccer" ? "all" : league;
  const [info, first, ov] = await Promise.all([
    getJSON(`${WEB}/sports/${sport}/${sport === "soccer" ? league || "all" : league}/athletes/${encodeURIComponent(id)}`).catch(() => null),
    getJSON(gamelogUrl(sport, lg, id)).catch(() => ({})),
    getJSON(`${WEB}/sports/${sport}/${league}/athletes/${encodeURIComponent(id)}/overview`).catch(() => null),
  ]);
  const ath = info?.athlete || {};
  const names = first.names || [], labels = first.labels || [];
  const rows = [];
  const take = (gl) => {
    for (const st of gl.seasonTypes || []) {
      if (/pre ?season|pretemporada|all-star/i.test(st.displayName || "")) continue;   // solo partidos oficiales
      for (const cat of st.categories || []) for (const ev of cat.events || []) {
        const m = gl.events?.[ev.eventId];
        if (!m || rows.some((r) => r.id === ev.eventId)) continue;
        const v = {};
        names.forEach((k, i) => { v[k] = ev.stats?.[i] ?? null; });
        rows.push({ id: ev.eventId, fecha: m.gameDate, rival: m.opponent?.displayName, abr: m.opponent?.abbreviation, local: m.atVs !== "@",
          res: m.gameResult, marcador: m.score, v });
      }
    }
  };
  take(first);
  const seasons = (first.filters || []).find((f) => f.name === "season");
  if (rows.length < 10 && seasons?.options?.length > 1) {
    const cur = String(seasons.value), prev = seasons.options.map((o) => String(o.value)).filter((v) => v < cur).sort().pop();
    if (prev) { try { take(await getJSON(gamelogUrl(sport, lg, id, prev))); } catch { /* sin temporada anterior */ } }
  }
  rows.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  const games = rows.slice(0, 20);   // 20 para el motor de proyección; las gráficas usan los 10 más recientes
  // Estadísticas del deporte que la fuente trae y que tienen algún valor (las de otra posición no se muestran)
  const has = (k) => names.includes(k) && games.some((g) => numOf(g.v[k]) != null);
  let keys = (PLAYER_KEYS[sport] || []).filter(has);
  if (sport === "football" || sport === "hockey") keys = keys.filter((k) => games.some((g) => (numOf(g.v[k]) || 0) !== 0));
  if (!keys.length) keys = names.filter((k) => has(k) && !/pct|%|avg/i.test(k)).slice(0, 6);
  keys = keys.slice(0, 6);
  const season = ov?.statistics?.splits?.[0];
  const next = ov?.nextGame?.league?.events?.[0] || null;
  const teamId = ath.team?.id ? String(ath.team.id) : "";
  const nx = next?.competitors || [], meC = nx.find((c) => String(c.id) === teamId), opC = nx.find((c) => String(c.id) !== teamId);
  // Estado físico (lista pública de lesionados de ESPN), forma reciente de su equipo y del rival, y si está jugando ahora
  const [injury, ownForm, oppForm, live] = await Promise.all([
    sport === "soccer" ? null : injuryOf(sport, league, id, ath.displayName).catch(() => null),
    teamId && opC ? teamForm(sport, league, teamId).catch(() => null) : null,
    opC ? teamForm(sport, league, opC.id).catch(() => null) : null,
    teamId ? playerLive({ sport, league, teamId, id, names, labels }).catch(() => null) : null,
  ]);
  return {
    kind: "player", sport, league, id, name: ath.displayName || "", img: ath.headshot?.href || "",
    team: ath.team?.displayName || "", teamLogo: ath.team?.logos?.[0]?.href || "", position: ath.position?.displayName || "",
    jersey: ath.jersey || "", names, labels, keys, games,
    season: season ? { label: season.displayName, names: ov.statistics.names, labels: ov.statistics.labels, values: season.stats } : null,
    next: next ? { name: next.name, short: next.shortName, date: next.date, local: meC ? meC.homeAway === "home" : null, oppAbbr: opC?.abbreviation || "" } : null,
    teamId, injury, ownForm, oppForm, live,
    source: "ESPN (registro de partidos, lesionados y marcadores públicos)",
  };
}

/** Estado de lesión de un jugador en la lista pública de su liga (null = no aparece: sano). */
async function injuryOf(sport, league, id, name) {
  const d = await getJSON(`${SITE}/${sport}/${league}/injuries`);
  for (const t of d.injuries || []) for (const i of t.injuries || []) {
    const a = i.athlete || {};
    const hit = (a.links || []).some((l) => new RegExp(`/id/${id}(/|$)`).test(l.href || "")) || (name && norm(a.displayName) === norm(name));
    if (hit) return { status: i.status || i.type?.description || "", comment: i.shortComment || "", returnDate: i.details?.returnDate || "", part: i.details?.type || "" };
  }
  return null;
}
/** Forma reciente de un equipo (últimos 10 terminados, más reciente primero): goles/puntos a favor y en contra. */
export async function teamForm(sport, league, id) {
  const d = await getJSON(`${SITE}/${sport}/${league}/teams/${encodeURIComponent(id)}/schedule`);
  const done = (d.events || []).filter((e) => e.competitions?.[0]?.status?.type?.completed).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
  const out = { gf: [], ga: [], gfHome: [], gfAway: [] };
  for (const e of done) {
    const c = e.competitions[0], me = c.competitors.find((x) => String(x.team?.id) === String(id)), op = c.competitors.find((x) => x !== me);
    const gf = scoreOf(me), ga = scoreOf(op);
    if (gf == null || ga == null) continue;
    out.gf.push(gf); out.ga.push(ga); (me.homeAway === "home" ? out.gfHome : out.gfAway).push(gf);
  }
  return out;
}
const liveEvent = async (sport, league, teamId) => {
  const sb = await getJSON(`${SITE}/${sport}/${league}/scoreboard`);
  return (sb.events || []).find((e) => e.competitions?.[0]?.status?.type?.state === "in" && e.competitions[0].competitors.some((c) => String(c.team?.id) === String(teamId)));
};
const ALIAS = { totalRebounds: "rebounds", shotsTotal: "shots" };
/** Lo que lleva el jugador en el partido que se está jugando ahora (null si no juega ahora). */
export async function playerLive({ sport, league, teamId, id, names = [], labels = [] }) {
  const e = await liveEvent(sport, league, teamId);
  if (!e) return null;
  const s = await getJSON(`${SITE}/${sport}/${league}/summary?event=${e.id}`);
  const raw = {};
  for (const tm of s.boxscore?.players || []) for (const g of tm.statistics || []) for (const a of g.athletes || []) {
    if (String(a.athlete?.id) !== String(id)) continue;
    (g.keys || []).forEach((k, i) => { raw[k] ??= a.stats?.[i]; raw["@" + (g.names?.[i] || g.labels?.[i] || "")] ??= a.stats?.[i]; });
  }
  const v = {};
  names.forEach((k, i) => { const x = raw[k] ?? raw[ALIAS[k]] ?? raw["@" + labels[i]]; if (x != null) v[k] = x; });
  const c = e.competitions[0];
  return { event: e.shortName || e.name, detail: c.status?.type?.shortDetail || "", score: c.competitors.map((x) => `${x.team?.abbreviation} ${x.score ?? ""}`).join(" - "),
    v, played: Object.keys(raw).length > 0 };
}
/** Marcador y estadísticas del partido en vivo de un equipo (null si no juega ahora). */
export async function teamLive({ sport, league, id }) {
  const e = await liveEvent(sport, league, id);
  if (!e) return null;
  const c = e.competitions[0], me = c.competitors.find((x) => String(x.team?.id) === String(id)), op = c.competitors.find((x) => x !== me);
  let stats = {};
  try { stats = teamBox(await getJSON(`${SITE}/${sport}/${league}/summary?event=${e.id}`), id); } catch { /* sin ficha todavía */ }
  return { event: e.shortName || e.name, detail: c.status?.type?.shortDetail || "", gf: scoreOf(me), ga: scoreOf(op), rival: op?.team?.displayName || "",
    local: me?.homeAway === "home", stats, keys: (TEAM_KEYS[sport] || []).filter((k) => numOf(stats[k]) != null) };
}

/** Resumen de una estadística sobre los n partidos más recientes (sin contar los partidos sin dato). */
export function summarize(games, key, n) {
  const g = games.slice(0, n);
  const vals = g.map((x) => numOf(x.v[key])).filter((v) => v != null);
  return { n: vals.length, avg: avg(vals), total: vals.reduce((a, b) => a + b, 0), max: vals.length ? Math.max(...vals) : null, min: vals.length ? Math.min(...vals) : null };
}

// ---------------------------------------------------------------- MMA / tenis
async function mmaProfile({ id }) {
  const d = await getJSON(`${WEB}/sports/mma/ufc/athletes/${encodeURIComponent(id)}`);
  const a = d.athlete || {};
  const st = Object.fromEntries((a.statsSummary?.statistics || []).map((s) => [s.name, s.displayValue]));
  const fights = Object.values(d.eventsMap || {}).filter((e) => e.gameResult).map((e) => ({
    fecha: e.gameDate, evento: e.shortName || e.name, rival: e.opponent?.displayName || "", res: e.gameResult,
    metodo: e.status?.result?.displayName || "", asalto: e.status?.period ?? null, reloj: e.status?.displayClock || "", titulo: !!e.titleFight,
  })).sort((x, y) => Date.parse(y.fecha) - Date.parse(x.fecha)).slice(0, 10);
  return {
    kind: "fighter", sport: "mma", id, name: a.displayName || "", img: a.headshot?.href || "", flag: a.flag?.href || "",
    record: st["wins-losses-draws"] || "", ko: st["tkos-tkoLosses"] || "", sub: st["submissions-submissionLosses"] || "",
    weight: a.weightClass?.text || a.displayWeight || "", fights, source: "ESPN (UFC)",
  };
}
async function tennisProfile({ id, league }) {
  const d = await getJSON(`${WEB}/sports/tennis/${league || "atp"}/athletes/${encodeURIComponent(id)}`).catch(() => ({}));
  const a = d.athlete || {};
  return { kind: "tennis", sport: "tennis", id, name: a.displayName || "", img: a.headshot?.href || "", flag: a.flag?.href || "",
    age: a.age, height: a.displayHeight, hand: ({ Right: "Diestro", Left: "Zurdo" })[a.hand?.displayValue] || a.hand?.displayValue, debut: a.debutYear, source: "ESPN" };
}

// ---------------------------------------------------------------- equipo
function scoreOf(c) { const s = c?.score; return numOf(typeof s === "object" ? s?.displayValue ?? s?.value : s); }
/** Estadísticas de equipo de una ficha de partido, aplanadas a {nombre: valor}. */
function teamBox(summary, teamId) {
  const t = (summary?.boxscore?.teams || []).find((x) => String(x.team?.id) === String(teamId));
  const out = {};
  for (const s of t?.statistics || []) {
    if (s.name && s.displayValue != null) out[s.name] = s.displayValue;
    for (const x of s.stats || []) if (x.name && x.displayValue != null && out[x.name] == null) out[x.name] = x.displayValue;   // MLB: por categorías
  }
  return out;
}
/** Ficha de un equipo: últimos 10 resultados, local/visitante, estadísticas de los últimos 5 y próximo partido. */
export async function teamProfile({ id, sport, league }) {
  const base = `${SITE}/${sport}/${league}/teams/${encodeURIComponent(id)}`;
  const [info, sched, fix] = await Promise.all([
    getJSON(base).catch(() => null),
    getJSON(`${base}/schedule`).catch(() => ({})),
    sport === "soccer" ? getJSON(`${base}/schedule?fixture=true`).catch(() => ({})) : Promise.resolve({}),
  ]);
  const team = info?.team || sched.team || {};
  const all = [...(sched.events || []), ...(fix.events || [])];
  const seen = new Set();
  const evs = all.filter((e) => !seen.has(e.id) && seen.add(e.id)).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const done = evs.filter((e) => e.competitions?.[0]?.status?.type?.completed);
  const games = done.slice(-10).reverse().map((e) => {
    const c = e.competitions[0];
    const me = c.competitors.find((x) => String(x.team?.id) === String(id)), op = c.competitors.find((x) => x !== me);
    const gf = scoreOf(me), ga = scoreOf(op);
    const res = gf == null || ga == null ? "" : gf > ga ? "W" : gf < ga ? "L" : "D";
    return { id: e.id, fecha: e.date, rival: op?.team?.displayName || "", abr: op?.team?.abbreviation || "", logo: op?.team?.logos?.[0]?.href || op?.team?.logo || "",
      local: me?.homeAway === "home", gf, ga, res, v: { gf, ga } };
  });
  const nextEv = evs.find((e) => e.competitions?.[0]?.status?.type?.state === "pre");
  // Estadísticas por partido de los últimos 5 (fichas de partido públicas)
  const keysWanted = TEAM_KEYS[sport] || [];
  const boxes = await Promise.all(games.slice(0, 5).map((g) => getJSON(`${SITE}/${sport}/${league}/summary?event=${g.id}`).then((s) => teamBox(s, id)).catch(() => ({}))));
  boxes.forEach((b, i) => { for (const k of keysWanted) games[i].v[k] = b[k] ?? null; });
  const teamKeys = keysWanted.filter((k) => boxes.some((b) => numOf(b[k]) != null));
  let next = null;
  if (nextEv) {
    const c = nextEv.competitions[0];
    const op = c.competitors.find((x) => String(x.team?.id) !== String(id));
    next = { id: nextEv.id, name: nextEv.name, date: nextEv.date, rival: op?.team?.displayName || "", rivalId: op?.team?.id ? String(op.team.id) : "", rivalLogo: op?.team?.logos?.[0]?.href || op?.team?.logo || "",
      local: c.competitors.find((x) => String(x.team?.id) === String(id))?.homeAway === "home" };
    try {   // proyección de ESPN para ese partido, si la publica
      const s = await getJSON(`${SITE}/${sport}/${league}/summary?event=${nextEv.id}`);
      const pr = s.predictor;
      if (pr) {
        const mine = String(pr.homeTeam?.id) === String(id) ? pr.homeTeam : String(pr.awayTeam?.id) === String(id) ? pr.awayTeam : null;
        if (mine?.gameProjection != null) next.espnWin = +mine.gameProjection;
      }
      const line = s.pickcenter?.[0];
      if (line?.details) next.line = line.details;
    } catch { /* sin proyección */ }
  }
  const [oppForm, live] = await Promise.all([
    next?.rivalId ? teamForm(sport, league, next.rivalId).catch(() => null) : null,
    teamLive({ sport, league, id }).catch(() => null),
  ]);
  return {
    kind: "team", sport, league, id, name: team.displayName || "", oppForm, live, abbr: team.abbreviation || "", img: team.logos?.[0]?.href || team.logo || "",
    color: team.color ? `#${team.color}` : "", record: team.record?.items?.[0]?.summary || "", standing: team.standingSummary || "",
    games, teamKeys, next, source: "ESPN (calendario y fichas de partido públicas)",
  };
}

// ---------------------------------------------------------------- liga
export async function leagueBoard({ league, sport }) {
  const d = await getJSON(`${SITE}/${sport}/${league}/scoreboard`);
  return { kind: "league", league, sport, name: LEAGUES[league]?.name || league, events: (d.events || []).map(evOf) };
}
function evOf(e) {
  const c = e.competitions?.[0] || {};
  return {
    id: e.id, date: e.date, name: e.shortName || e.name, state: c.status?.type?.state, detail: c.status?.type?.shortDetail || "",
    teams: (c.competitors || []).map((x) => ({ id: x.team?.id, name: x.team?.displayName, abbr: x.team?.abbreviation, logo: x.team?.logo || x.team?.logos?.[0]?.href || "",
      score: x.score, home: x.homeAway === "home" })),
    // Líderes del partido (o de cada equipo, según el deporte): de aquí salen los rostros del radar
    leaders: [...(c.leaders || []), ...(c.competitors || []).flatMap((x) => (x.leaders || []).slice(0, 1))].flatMap((l) => (l.leaders || []).slice(0, 1).map((x) => ({
      id: x.athlete?.id, name: x.athlete?.displayName, short: x.athlete?.shortName, img: typeof x.athlete?.headshot === "string" ? x.athlete.headshot : x.athlete?.headshot?.href,
      team: x.team?.id, stat: l.abbreviation || l.shortDisplayName, value: x.displayValue }))),
  };
}

// ---------------------------------------------------------------- radar
const RADAR_LEAGUES = ["nba", "nfl", "nhl", "eng.1", "esp.1", "uefa.champions", "mex.1", "ita.1", "ger.1", "mlb", "mens-college-basketball"];
/** Señales del radar: partidos EN VIVO (si los hay) y, si no, los próximos de hoy. Datos reales de los marcadores de ESPN. */
export async function radarSignals() {
  const boards = await Promise.all(RADAR_LEAGUES.map((lg) => getJSON(`${SITE}/${LEAGUES[lg].sport}/${lg}/scoreboard`)
    .then((d) => (d.events || []).map((e) => ({ ...evOf(e), league: lg, sport: LEAGUES[lg].sport }))).catch(() => [])));
  const evs = boards.flat();
  const live = evs.filter((e) => e.state === "in").sort((a, b) => (/college/.test(a.league) ? 1 : 0) - (/college/.test(b.league) ? 1 : 0));
  // Primero las ligas principales (el universitario solo completa), y dentro de cada grupo por hora
  const minor = (e) => (/college/.test(e.league) ? 1 : 0);
  const soon = evs.filter((e) => e.state === "pre" && Date.parse(e.date) - Date.now() < 36 * 3600e3)
    .sort((a, b) => minor(a) - minor(b) || Date.parse(a.date) - Date.parse(b.date));
  const pool = live.length ? live.concat(soon.slice(0, 6)) : soon;
  const sig = [];
  for (const e of pool.slice(0, 18)) {
    const isLive = e.state === "in";
    for (const t of e.teams) {
      if (!t.id) continue;
      sig.push({ type: "team", live: isLive, id: t.id, name: t.name, abbr: t.abbr, img: t.logo, league: e.league, sport: e.sport,
        tag: isLive ? `EN VIVO · ${e.teams.map((x) => `${x.abbr} ${x.score ?? ""}`.trim()).join(" - ")}` : `${LEAGUES[e.league].name} · ${new Date(e.date).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}` });
    }
    for (const p of e.leaders.slice(0, 2)) {
      if (!p.id || !p.img) continue;
      sig.push({ type: "player", live: isLive, id: p.id, name: p.name, short: p.short, img: p.img, league: e.league, sport: e.sport,
        tag: `${p.stat || ""} ${p.value || ""}`.trim() });
    }
  }
  return { live: live.length, total: pool.length, signals: sig };
}
