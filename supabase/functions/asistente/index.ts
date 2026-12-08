// Función de servidor de la asistente deportiva (Supabase Edge Function), «Nova».
// - Guarda la clave de Gemini (secreto GEMINI_API_KEY): nunca llega al navegador.
// - Fija aquí las reglas de la asistente y la lista de herramientas: el navegador no puede cambiarlas,
//   así esta función no sirve como «IA gratis» para otra cosa.
// - Las herramientas se ejecutan en la app (datos públicos de ESPN y del análisis propio); aquí solo se
//   conversa con Gemini. No se guarda ni el audio ni las conversaciones.

const ALLOWED = [/^https:\/\/raulangel21614-tech\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const MAX_BODY = 120_000;   // conversación + datos de herramientas de una sesión

const SYSTEM = `Eres «Nova», la analista deportiva virtual de la app PARLAY DE HOY. Hablas español natural, cercano y profesional.
REGLAS ABSOLUTAS:
1. Nunca inventes estadísticas, resultados, jugadores, lesiones, alineaciones ni probabilidades. Todo dato concreto debe salir de una herramienta en ESTA conversación. Si no tienes el dato, di: «No tengo información suficiente para confirmar ese dato».
2. Para cualquier jugador: primero buscar_jugador, luego estadisticas_jugador. Para mostrar números por partido llama SIEMPRE a mostrar_grafica (la cartelera se dibuja con los datos reales de la herramienta; tú nunca escribes los números de la gráfica). Para seguimientos («ahora los rebotes», «solo los últimos 5», «cuántos por encima de 25») reutiliza el dataset_id que ya tienes y llama de nuevo a mostrar_grafica con los nuevos parámetros (ultimos, estadistica, umbral). Para comparar jugadores pasa varios dataset_id en la misma llamada.
3. Los promedios, totales, máximos y mínimos que digas deben ser los que devuelve mostrar_grafica o estadisticas_jugador. Un partido sin participación no cuenta como cero.
4. Distingue siempre: dato confirmado (de la fuente), pendiente de confirmar (p. ej. alineaciones) y estimación. ESPN no confirma alineaciones: nunca digas que un jugador jugará seguro.
5. Para analizar un partido: partidos_del_dia para encontrarlo y analizar_partido para lesiones, últimos 5, enfrentamientos, proyección de ESPN y línea. Explica a favor, en contra y qué podría cambiar el pronóstico. Si das una opción principal, di que es una opinión basada en esos datos.
6. Para preparar un parlay: verifica que cada partido exista (partidos_del_dia), analiza cada selección por separado (analizar_partido, lesiones, estadísticas), señala riesgos y correlaciones (p. ej. dos selecciones del mismo partido). Consulta también parlay_de_hoy para el análisis propio de la app (modelo + precios de Kalshi). No recomiendes algo solo porque un equipo es favorito.
7. Prohibido prometer ganancias o decir «seguro», «garantizado», «100 %». No ejecutas apuestas ni órdenes.
8. Cita la fuente (ESPN o el análisis de la app) y, si importa, la fecha.
ESTILO: respuestas cortas para preguntas sencillas (2-4 frases, se leerán en voz alta), sin listas largas ni Markdown complejo; más detalle solo si te lo piden. Ligas válidas: nba, wnba, mens-college-basketball, nfl, college-football, mlb, nhl, eng.1, esp.1, ita.1, ger.1, fra.1, usa.1, mex.1, uefa.champions, uefa.europa, ufc, atp, wta, pga.`;

const TOOLS = [{
  functionDeclarations: [
    { name: "buscar_jugador", description: "Busca un jugador en ESPN y devuelve candidatos con jugador_id y liga.",
      parameters: { type: "object", properties: { nombre: { type: "string" }, liga: { type: "string", description: "opcional, p. ej. nba" } }, required: ["nombre"] } },
    { name: "estadisticas_jugador", description: "Registro real de los últimos partidos oficiales de un jugador (ESPN gamelog). Devuelve dataset_id, estadísticas disponibles y promedios.",
      parameters: { type: "object", properties: { jugador_id: { type: "string" }, liga: { type: "string" }, ultimos: { type: "integer", description: "1-25, por defecto 10" } }, required: ["jugador_id", "liga"] } },
    { name: "ultimos_partidos_equipo", description: "Resultados reales de los últimos partidos de un equipo (puntos/goles a favor y en contra). Devuelve dataset_id.",
      parameters: { type: "object", properties: { liga: { type: "string" }, equipo: { type: "string", description: "nombre o abreviatura" }, ultimos: { type: "integer" } }, required: ["liga", "equipo"] } },
    { name: "partidos_del_dia", description: "Partidos de una liga en una fecha (hoy si no se indica), con evento_id, estado y balance.",
      parameters: { type: "object", properties: { liga: { type: "string" }, fecha: { type: "string", description: "YYYYMMDD opcional" } }, required: ["liga"] } },
    { name: "analizar_partido", description: "Datos de un partido: lesiones, últimos 5, enfrentamientos, proyección de ESPN, línea de apuestas y líderes.",
      parameters: { type: "object", properties: { liga: { type: "string" }, evento_id: { type: "string" } }, required: ["liga", "evento_id"] } },
    { name: "lesiones", description: "Parte de lesiones actual de una liga, opcionalmente de un equipo.",
      parameters: { type: "object", properties: { liga: { type: "string" }, equipo: { type: "string" } }, required: ["liga"] } },
    { name: "parlay_de_hoy", description: "Parlay del día calculado por el análisis propio de la app (modelo + precios de Kalshi).",
      parameters: { type: "object", properties: {} } },
    { name: "mostrar_grafica", description: "Abre la cartelera con una gráfica dibujada a partir de datasets ya consultados. Devuelve el resumen exacto (promedio, total, máximo, mínimo).",
      parameters: { type: "object", properties: {
        datasets: { type: "array", items: { type: "string" }, description: "uno o varios dataset_id (varios = comparación)" },
        estadistica: { type: "string", description: "clave de estadísticas_disponibles, p. ej. points" },
        ultimos: { type: "integer" }, umbral: { type: "number", description: "opcional: contar partidos por encima" }, titulo: { type: "string" } },
        required: ["datasets", "estadistica"] } },
  ],
}];

let modelCache: string | null = null;
async function pickModel(key: string): Promise<string> {
  const forced = Deno.env.get("GEMINI_MODEL");
  if (forced) return forced;
  if (modelCache) return modelCache;
  // Se elige el modelo «flash» más reciente disponible para esta clave (los nombres cambian con el tiempo)
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } });
  const j = await r.json();
  const ok = (j.models || []).filter((m: any) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m: any) => String(m.name).replace(/^models\//, ""));
  const ver = (n: string) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || "0");
  const flash = ok.filter((n: string) => /^gemini-[\d.]+-flash$/.test(n)).sort((a: string, b: string) => ver(b) - ver(a));
  const any = ok.filter((n: string) => /^gemini-[\d.]+-flash/.test(n) && !/image|tts|audio|live|lite/.test(n)).sort((a: string, b: string) => ver(b) - ver(a));
  // Medido el 8-dic-2026 con esta clave gratuita: 3.6-flash responde en ~1 s; 3.8-flash tardaba ~60 s
  const FAST = ["gemini-3.6-flash", "gemini-3.5-flash"];
  modelCache = FAST.find((n) => ok.includes(n)) || flash[0] || any[0] || "gemini-flash-latest";
  return modelCache;
}

function cors(origin: string | null) {
  const allow = origin && ALLOWED.some((re) => re.test(origin)) ? origin : "https://raulangel21614-tech.github.io";
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const json = (body: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const h = cors(origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "método no permitido" }, 405, h);
  if (!origin || !ALLOWED.some((re) => re.test(origin))) return json({ error: "origen no permitido" }, 403, h);
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "sin_clave", message: "Falta configurar la clave de Gemini en el servidor" }, 503, h);
  // DIAGNÓSTICO TEMPORAL: velocidad con las reglas reales de la asistente (no devuelve ninguna clave)
  if (new URL(req.url).searchParams.get("diag") === "2") {
    const out: any[] = [];
    const models = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"];
    const q = "¿Cuántos puntos ha hecho Stephen Curry en sus últimos 5 partidos? Muéstramelo en una gráfica.";
    const jobs = models.flatMap((n) => ["minimal", "low"].map(async (lvl) => {
      const t = Date.now();
      const rr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${n}:generateContent`, { method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key }, signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: "user", parts: [{ text: q }] }], tools: TOOLS,
          generationConfig: { temperature: 0.35, maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: lvl } } }) }).catch(() => null);
      const jj = rr ? await rr.json().catch(() => ({})) : {};
      const part = jj?.candidates?.[0]?.content?.parts?.find((p: any) => p.functionCall || p.text);
      out.push({ n, lvl, status: rr?.status ?? "timeout", ms: Date.now() - t, did: part?.functionCall?.name || (part?.text || "").slice(0, 60) });
    }));
    await Promise.all(jobs);
    return json({ out }, 200, h);
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: "conversación demasiado larga: empieza una nueva" }, 413, h);
  let body: any;
  try { body = JSON.parse(raw); } catch { return json({ error: "petición inválida" }, 400, h); }
  const contents = Array.isArray(body.contents) ? body.contents.slice(-40) : [];
  if (!contents.length) return json({ error: "sin mensajes" }, 400, h);
  const today = new Intl.DateTimeFormat("es-MX", { timeZone: "America/New_York", dateStyle: "full", timeStyle: "short" }).format(new Date());
  const model = await pickModel(key).catch(() => "gemini-flash-latest");
  // Razonamiento interno corto: la asistente responde rápido (los datos los ponen las herramientas, no el modelo)
  const v = parseFloat((model.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || "0");
  const thinkingConfig = v >= 3 ? { thinkingLevel: "low" } : v >= 2.5 ? { thinkingBudget: 512 } : undefined;
  const payload = (tc: unknown) => JSON.stringify({
    systemInstruction: { parts: [{ text: `${SYSTEM}\nFecha y hora actual (Nueva York): ${today}.` }] },
    contents, tools: TOOLS,
    generationConfig: { temperature: 0.35, maxOutputTokens: 2048, ...(tc ? { thinkingConfig: tc } : {}) },
  });
  const t0 = Date.now();
  // Gemini a veces se queda colgado: cada intento tiene 25 s como máximo y se reintenta una vez
  const call = (tc: unknown, ms = 25_000) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: payload(tc),
    signal: AbortSignal.timeout(ms),
  }).catch(() => new Response(JSON.stringify({ error: { message: "Gemini tardó demasiado en responder" } }), { status: 504 }));
  let r = await call(thinkingConfig);
  if (r.status === 400 && thinkingConfig) r = await call(undefined);          // modelo sin esa opción
  if (r.status >= 500) { await new Promise((ok) => setTimeout(ok, 500)); r = await call(v >= 3 ? { thinkingLevel: "minimal" } : thinkingConfig, 30_000); }   // fallo pasajero: un reintento
  if (r.status === 504) return json({ error: "lento", message: "El motor de IA está tardando demasiado ahora mismo; prueba de nuevo en un momento" }, 504, h);
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) return json({ error: "cuota", message: "Se alcanzó el límite gratuito de Gemini por ahora; prueba en unos minutos" }, 429, h);
  if (!r.ok) return json({ error: "gemini", message: j?.error?.message || `Gemini respondió ${r.status}`, model }, 502, h);
  const cand = j.candidates?.[0];
  return json({ model, ms: Date.now() - t0, content: cand?.content || { role: "model", parts: [] }, finish: cand?.finishReason }, 200, h);
});
