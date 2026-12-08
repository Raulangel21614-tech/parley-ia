// Asistente deportiva virtual (DEMO): rostro NPC con 4 estados (esperando, escuchando, procesando,
// respondiendo), conversación por voz o texto con Gemini (vía la función de servidor «asistente», que guarda
// la clave) y carteleras con gráficas. Voz: la del propio dispositivo (Web Speech API), sin costo.
// No se graba ni se guarda audio: el reconocimiento lo hace el navegador y solo se envía el texto.

import { TOOLS, onChart } from "./asst-tools.js";
import { renderBoard } from "./asst-chart.js";
import * as music from "./music.js";

const NAME = "Nova";
const WELCOME = "¡Hola! Dime, ¿qué quieres saber hoy de deporte? Puedes preguntarme lo que quieras.";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cfg = () => window.APP_CONFIG || {};
const TOOL_TXT = {
  buscar_jugador: (a) => `Buscando a ${a.nombre} en ESPN…`, estadisticas_jugador: () => "Consultando el registro de partidos en ESPN…",
  ultimos_partidos_equipo: (a) => `Revisando los últimos partidos de ${a.equipo}…`, partidos_del_dia: () => "Revisando el calendario de hoy…",
  analizar_partido: () => "Analizando el partido: lesiones, forma reciente y enfrentamientos…", lesiones: () => "Consultando el parte de lesiones…",
  parlay_de_hoy: () => "Consultando el análisis del parlay de la app…", mostrar_grafica: () => "Preparando la cartelera…",
};

// ---------------------------------------------------------------- rostro (SVG)
export function npcFace(cls = "") {
  return `<svg viewBox="0 0 100 100" class="npc-face ${cls}" aria-hidden="true">
    <defs>
      <radialGradient id="npc-skin" cx="45%" cy="38%" r="70%"><stop offset="0" stop-color="#f3f5ff"/><stop offset=".55" stop-color="#c9d1f2"/><stop offset="1" stop-color="#7d86b8"/></radialGradient>
      <linearGradient id="npc-hair" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#2a1d6e"/><stop offset=".5" stop-color="#1a1450"/><stop offset="1" stop-color="#0b0a2a"/></linearGradient>
      <radialGradient id="npc-eye" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#7ff0ff"/><stop offset="1" stop-color="#1a6dff"/></radialGradient>
      <linearGradient id="npc-ring" x1="0" x2="1"><stop offset="0" stop-color="#4fd2ff"/><stop offset=".5" stop-color="#8a6bff"/><stop offset="1" stop-color="#4fd2ff"/></linearGradient>
    </defs>
    <circle cx="50" cy="50" r="48" fill="#070b26" stroke="url(#npc-ring)" stroke-width="2"/>
    <circle class="npc-think" cx="50" cy="50" r="44.5" fill="none" stroke="#7fe3ff" stroke-width="1.4" stroke-dasharray="6 10"/>
    <g class="npc-waves" fill="none" stroke="#5fd8ff" stroke-width="1.3"><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="40"/></g>
    <g class="npc-head">
      <path d="M20 58C17 30 30 14 50 14S83 30 80 58C79 70 75 80 72 86L66 60 34 60 28 86C25 80 21 70 20 58Z" fill="url(#npc-hair)"/>
      <path d="M50 22C36 22 29 33 29 48C29 66 38 80 50 80S71 66 71 48C71 33 64 22 50 22Z" fill="url(#npc-skin)"/>
      <path d="M31 38C36 26 46 24 55 25C64 26 70 33 71 42C64 34 56 31 48 31C40 31 34 34 31 38Z" fill="url(#npc-hair)"/>
      <path d="M33 62L38 66M67 62L62 66M35 57H31M65 57H69" stroke="#5fd8ff" stroke-width=".9" stroke-linecap="round" class="npc-tech"/>
      <circle cx="29.5" cy="52" r="2.6" fill="#0b1440" stroke="#5fd8ff" stroke-width=".9"/><circle cx="70.5" cy="52" r="2.6" fill="#0b1440" stroke="#5fd8ff" stroke-width=".9"/>
      <circle cx="29.5" cy="52" r="1" fill="#9ff0ff" class="npc-led"/><circle cx="70.5" cy="52" r="1" fill="#9ff0ff" class="npc-led"/>
      <path d="M38 43.5Q42 41.5 46 43M54 43Q58 41.5 62 43.5" stroke="#3a2c78" stroke-width="1.3" fill="none" stroke-linecap="round"/>
      <g class="npc-eyes">
        <ellipse cx="42" cy="49" rx="4.4" ry="3" fill="#0a1030"/><ellipse cx="58" cy="49" rx="4.4" ry="3" fill="#0a1030"/>
        <circle cx="42" cy="49" r="2.3" fill="url(#npc-eye)" class="npc-iris"/><circle cx="58" cy="49" r="2.3" fill="url(#npc-eye)" class="npc-iris"/>
        <circle cx="41.2" cy="48.2" r=".7" fill="#fff"/><circle cx="57.2" cy="48.2" r=".7" fill="#fff"/>
      </g>
      <path d="M50 52L48.6 59Q50 60 51.4 59" stroke="#9aa3cf" stroke-width=".8" fill="none" stroke-linecap="round"/>
      <g class="npc-mouth"><path d="M44.5 66Q50 68.5 55.5 66Q50 71 44.5 66Z" fill="#c9557f"/><path class="npc-open" d="M45.5 66.4Q50 67.6 54.5 66.4Q50 69.8 45.5 66.4Z" fill="#3a0d22"/></g>
      <path d="M44 85Q50 88 56 85" stroke="#5fd8ff" stroke-width="1" fill="none" class="npc-tech"/>
    </g>
  </svg>`;
}

// ---------------------------------------------------------------- estado de la sesión
let panel = null, contents = [], busy = false, recog = null, listening = false, faces = [], stopFlag = false, welcomed = false;
const setState = (st) => faces.concat(panel ? [...panel.querySelectorAll(".npc-face")] : []).forEach((f) => {
  f.classList.remove("idle", "listening", "thinking", "speaking"); f.classList.add(st);
});

// ---------------------------------------------------------------- voz (dispositivo)
let voice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter((v) => /^es/i.test(v.lang));
  const pref = [/m[oó]nica/i, /paulina/i, /marisol/i, /helena/i, /sabina/i, /dalia/i, /elvira/i, /lucia|lucía/i, /google.*(español|spanish)/i, /female|mujer/i];
  for (const re of pref) { const v = vs.find((x) => re.test(x.name)); if (v) return v; }
  return vs.find((v) => /es-(MX|US|419)/i.test(v.lang)) || vs[0] || null;
}
if ("speechSynthesis" in window) { voice = pickVoice(); speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); }; }
let mouthTimer = 0;
function speak(text) {
  if (!("speechSynthesis" in window) || !text) { setState("idle"); return; }
  speechSynthesis.cancel();
  const plain = text.replace(/\*\*|__|`|#+\s/g, "").replace(/\s*[-•]\s+/g, ". ").replace(/https?:\/\/\S+/g, "");
  const u = new SpeechSynthesisUtterance(plain);
  u.lang = voice?.lang || "es-MX"; if (voice) u.voice = voice;
  u.rate = 1.02; u.pitch = 1.08;
  const mouth = () => faces.concat([...(panel?.querySelectorAll(".npc-face") || [])]).forEach((f) => f.style.setProperty("--mouth", (0.25 + Math.random() * 0.75).toFixed(2)));
  u.onstart = () => { setState("speaking"); clearInterval(mouthTimer); mouthTimer = setInterval(mouth, 110); toggleStop(true); };
  u.onboundary = mouth;
  const end = () => { clearInterval(mouthTimer); faces.forEach((f) => f.style.setProperty("--mouth", 0)); setState(listening ? "listening" : "idle"); toggleStop(false); };
  u.onend = end; u.onerror = end;
  speechSynthesis.speak(u);
}
function stopAll() {
  stopFlag = true;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  clearInterval(mouthTimer);
  setState("idle"); toggleStop(false);
}
function toggleStop(on) { panel?.querySelector(".a-stop")?.toggleAttribute("hidden", !on && !busy); }

// ---------------------------------------------------------------- panel
function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement("div");
  panel.className = "asst";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", `Asistente deportiva ${NAME}`);
  panel.innerHTML = `<div class="a-sheet">
      <div class="a-head">${npcFace("idle a-mini")}<div class="a-name"><b>${NAME}</b><span>Analista deportiva IA</span></div>
        <button type="button" class="a-x" aria-label="Cerrar">✕</button></div>
      <div class="a-board" hidden></div>
      <div class="a-log" aria-live="polite"></div>
      <div class="a-think" hidden><i></i><span></span></div>
      <form class="a-input">
        <button type="button" class="a-mic" aria-label="Hablar">🎙️</button>
        <input type="text" placeholder="Escribe tu pregunta…" aria-label="Pregunta" maxlength="500" autocomplete="off">
        <button type="submit" class="a-send" aria-label="Enviar">➤</button>
        <button type="button" class="a-stop" aria-label="Interrumpir" hidden>■</button>
      </form>
      <div class="a-foot">Datos: ESPN y el análisis de la app · IA: Google Gemini (plan gratuito) · Voz del dispositivo · No se guarda audio</div>
    </div>`;
  document.body.appendChild(panel);
  panel.querySelector(".a-x").addEventListener("click", close);
  panel.addEventListener("click", (e) => { if (e.target === panel) close(); });
  panel.querySelector(".a-input").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = panel.querySelector(".a-input input"), q = inp.value.trim();
    if (!q) return;
    inp.value = "";
    ask(q);
  });
  panel.querySelector(".a-mic").addEventListener("click", toggleMic);
  panel.querySelector(".a-stop").addEventListener("click", stopAll);
  panel.querySelector(".a-head .npc-face").addEventListener("click", () => { if (window.speechSynthesis?.speaking) stopAll(); });
  onChart((spec) => {
    const box = panel.querySelector(".a-board");
    const { html, wire } = renderBoard(spec);
    box.innerHTML = html;
    box.hidden = false;
    wire(box, () => { box.hidden = true; box.innerHTML = ""; });
  });
  return panel;
}
function open() {
  ensurePanel();
  panel.classList.add("on");
  document.body.classList.add("asst-open");
  music.pause();   // la música se aparta mientras habla la asistente
  if (!welcomed) { welcomed = true; addMsg("bot", WELCOME); speak(WELCOME); }
  else setTimeout(() => panel.querySelector(".a-input input")?.focus(), 250);
}
function close() {
  stopAll(); stopMic();
  panel?.classList.remove("on");
  document.body.classList.remove("asst-open");
  music.start();   // vuelve si el usuario la tenía activada
}

function md(t) {
  return esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
}
function addMsg(who, text) {
  const log = panel.querySelector(".a-log");
  const d = document.createElement("div");
  d.className = `a-msg ${who}`;
  d.innerHTML = who === "bot" ? md(text) : esc(text);
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
  return d;
}
function thinking(txt) {
  const t = panel.querySelector(".a-think");
  t.hidden = !txt;
  if (txt) t.querySelector("span").textContent = txt;
}

// ---------------------------------------------------------------- conversación
async function callServer() {
  const base = String(cfg().SUPABASE_URL || "").replace(/\/+$/, "");
  if (!base) throw Object.assign(new Error("La app no tiene configurado el servidor"), { code: "cfg" });
  let r;
  try { r = await fetch(`${base}/functions/v1/asistente`, {
    method: "POST", signal: AbortSignal.timeout(75_000),   // nunca se queda «pensando» para siempre
    headers: { "Content-Type": "application/json", apikey: cfg().SUPABASE_ANON_KEY || "" },
    body: JSON.stringify({ contents }),
  }); } catch (e) { throw Object.assign(new Error("sin conexión"), { code: e?.name === "TimeoutError" ? "lento" : "red" }); }   // sin internet o servidor aún no publicado
  let j = {};
  try { j = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(j.message || j.error || `Servidor ${r.status}`), { code: j.error || r.status });
  return j;
}

async function ask(q) {
  if (busy) return;
  ensurePanel();
  stopAll(); stopMic();
  stopFlag = false; busy = true;
  addMsg("user", q);
  contents.push({ role: "user", parts: [{ text: q }] });
  setState("thinking"); thinking("Pensando…"); toggleStop(true);
  try {
    for (let step = 0; step < 10; step++) {
      const res = await callServer();
      if (stopFlag) return;
      const content = res.content || { role: "model", parts: [] };
      contents.push(content);   // se guarda tal cual (incluye las firmas internas que Gemini pide de vuelta)
      const calls = (content.parts || []).filter((p) => p.functionCall);
      const text = (content.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
      if (!calls.length) {
        thinking("");
        const answer = text || "No tengo información suficiente para responder eso.";
        addMsg("bot", answer);
        speak(answer);
        return;
      }
      const responses = [];
      for (const c of calls) {
        const { name, args } = c.functionCall;
        thinking(TOOL_TXT[name]?.(args || {}) || "Consultando fuentes…");
        let result;
        try { result = TOOLS[name] ? await TOOLS[name](args || {}) : { error: `herramienta desconocida: ${name}` }; }
        catch (e) { result = { error: `No se pudo consultar la fuente: ${e.message}` }; }
        if (stopFlag) return;
        responses.push({ functionResponse: { name, response: { result } } });
      }
      contents.push({ role: "user", parts: responses });
    }
    thinking(""); addMsg("bot", "La consulta necesitó demasiados pasos. ¿Puedes concretar un poco más la pregunta?");
  } catch (e) {
    thinking("");
    const msg = e.code === "sin_clave" ? "Todavía no estoy conectada a mi motor de IA: falta configurar la clave de Gemini en el servidor."
      : e.code === "cuota" ? "Alcancé el límite gratuito de consultas por ahora. Prueba de nuevo en unos minutos."
      : e.code === "lento" || e.code === 504 ? "Mi motor de IA está tardando demasiado ahora mismo. Prueba de nuevo en un momento."
      : e.code === 404 || e.code === "404" || e.code === "red" ? "No consigo conectar con mi servidor: o todavía no está publicado o no hay conexión a internet. En cuanto esté listo podré responderte."
      : `No pude completar la consulta (${e.message}).`;
    addMsg("bot", msg);
    speak(msg);
    contents.pop();   // la pregunta fallida no se queda en el contexto
  } finally {
    busy = false;
    toggleStop(false);
    if (!window.speechSynthesis?.speaking) setState("idle");
  }
}

// ---------------------------------------------------------------- micrófono (reconocimiento del navegador)
function toggleMic() { if (listening) stopMic(); else startMic(); }
function stopMic() { listening = false; try { recog?.stop(); } catch {} panel?.querySelector(".a-mic")?.classList.remove("on"); }
function startMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { addMsg("bot", "Este navegador no permite dictar por voz. Puedes escribirme la pregunta."); return; }
  stopAll();
  recog = new SR();
  recog.lang = "es-MX"; recog.interimResults = true; recog.continuous = false; recog.maxAlternatives = 1;
  const inp = panel.querySelector(".a-input input");
  let final = "";
  recog.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) final += t; else interim += t;
    }
    inp.value = (final + interim).trim();
  };
  recog.onerror = (e) => {
    stopMic(); setState("idle");
    if (e.error === "not-allowed" || e.error === "service-not-allowed") addMsg("bot", "No tengo permiso para usar el micrófono. Puedes activarlo en los ajustes del navegador o escribirme.");
  };
  recog.onend = () => {
    const was = listening;
    stopMic();
    if (was && final.trim()) { inp.value = ""; ask(final.trim()); } else setState("idle");
  };
  listening = true;
  panel.querySelector(".a-mic").classList.add("on");
  setState("listening");
  try { recog.start(); } catch { stopMic(); setState("idle"); }
}

// ---------------------------------------------------------------- montaje en la escena
/** Coloca el rostro en la escena (zona del anillo). Tocarlo abre la asistente y da la bienvenida. */
export function mountAssistant(arena, floating = false) {
  if (!arena || arena.querySelector(floating ? ".npc-float" : ".npc-btn:not(.npc-float)")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = floating ? "npc-btn npc-float" : "npc-btn";
  b.setAttribute("aria-label", `Hablar con ${NAME}, la asistente deportiva`);
  b.innerHTML = `${npcFace("idle")}<span class="npc-tag">${NAME}</span>`;
  b.addEventListener("click", (e) => { e.stopPropagation(); open(); });
  arena.appendChild(b);
  faces = [...document.querySelectorAll(".npc-btn .npc-face")];
}
