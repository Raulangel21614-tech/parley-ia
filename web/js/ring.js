// Anillo de energía (reconstrucción del vídeo de referencia) alrededor del regalo.
//
// Lo que se vio en el vídeo, fotograma a fotograma:
//  · No es un aro plano: es un TOROIDE grueso visto desde arriba (~28°), con un agujero oscuro en el centro.
//  · Está hecho de cientos de filamentos finos que dan la vuelta al TUBO (del borde exterior, por encima,
//    hacia dentro del agujero), de longitudes y grosores distintos, un poco retorcidos (efecto vórtice).
//  · Chispas blancas recorren los filamentos; una corona de puntos azules en el ecuador que titilan;
//    órbitas elípticas finas (una segmentada) con un barrido de luz; partículas que se desplazan.
//  · Las capas giran despacio a velocidades distintas; los objetos de colores llegan con una estela
//    y una línea fina, el anillo los atrae y los "captura".
//
// Cómo se reconstruye: WebGL + shaders GLSL propios (sin librerías: Three.js pesa ~600 KB y aquí solo
// hacen falta líneas y puntos). Toda la geometría del toroide se calcula en la GPU; el JS solo pasa el
// tiempo. Dos lienzos transparentes: la mitad del anillo que queda DETRÁS del regalo y la de DELANTE.
// Calidad adaptable (baja resolución/filamentos si el teléfono va justo), 60 fps máx., se para en
// segundo plano y respeta "reducir movimiento" (dibuja un fotograma fijo).

import { sportOf, SPORT_ICON } from "./util.js";

// Geometría (unidades del SVG de la escena: viewBox 0 36 340 572)
export const RING = { cx: 170, cy: 306, S: 108, R: 1, r: 0.46, tilt: 27 * Math.PI / 180, F: 7 };
// Núcleo v2 (demostración): tubo algo más fino y vista más inclinada para que el círculo interior se vea
// completo alrededor del regalo (más pequeño); electricidad en filamentos y aro interior iluminado.
export const RING2 = { cx: 170, cy: 318, S: 98, R: 1, r: 0.4, tilt: 33 * Math.PI / 180, F: 7, v2: true };
const VB = { x: 0, y: 36, w: 340, h: 572 };

/** Proyecta un punto 3D del anillo a coordenadas del SVG (igual que el shader). d<0: delante del regalo. */
export function project(x, y, z, G = RING) {
  const c = Math.cos(G.tilt), sn = Math.sin(G.tilt);
  const yu = y * c + z * sn, d = z * c - y * sn, k = G.F / (G.F + d);
  return { x: G.cx + x * k * G.S, y: G.cy - yu * k * G.S, d, k };
}

// ---------- shaders
const HEAD = `
uniform vec4 u_map;   // SVG -> clip
uniform vec4 u_geo;   // cx, cy, S, F
uniform vec2 u_cam;   // cos, sin de la inclinación
uniform float u_ph;   // fase de giro acumulada
uniform float u_boost;
uniform vec2 u_hit;   // ángulo y fuerza de la última captura
vec3 proj(vec3 P) {
  float yu = P.y * u_cam.x + P.z * u_cam.y;
  float d = P.z * u_cam.x - P.y * u_cam.y;
  float k = u_geo.w / (u_geo.w + d);
  vec2 s = vec2(u_geo.x + P.x * k * u_geo.z, u_geo.y - yu * k * u_geo.z);
  gl_Position = vec4(s.x * u_map.x + u_map.y, s.y * u_map.z + u_map.w, 0.0, 1.0);
  return vec3(s, d);
}
float angDist(float a, float b) { float x = mod(a - b + 3.14159265, 6.2831853) - 3.14159265; return abs(x); }
`;

const FIL_VS = `
attribute vec4 a_f;   // u0, v0, largo, semilla
attribute float a_s;  // 0..1 a lo largo del filamento
${HEAD}
uniform vec2 u_tor;   // R, r
uniform float u_inner;
uniform float u_dens; // compensa nº de filamentos y nitidez de pantalla: misma luz total, más detalle
varying float v_s, v_seed, v_a, v_d, v_hb;
varying vec3 v_col;
void main() {
  float seed = a_f.w;
  float fam = floor(fract(seed * 7.13) * 3.0);
  float spd = fam < 0.5 ? 0.06 : (fam < 1.5 ? 0.10 : 0.15);       // capas a distinta velocidad
  float v = a_f.y + a_s * a_f.z;
  float u = a_f.x + u_ph * spd + 0.16 * (a_s - 0.5) + 0.025 * sin(v * 2.0 + seed * 6.0);  // giro + leve torsión de vórtice
  float rr = u_tor.y * (1.0 + 0.022 * sin(v * 3.0 + u_ph * 1.7 + seed * 40.0) + (fract(seed * 13.7) - 0.5) * 0.07);
  rr *= 1.0 + 0.05 * u_boost;
  float cv = cos(v), sv = sin(v);
  vec3 P = vec3((u_tor.x + rr * cv) * cos(u), rr * sv, (u_tor.x + rr * cv) * sin(u));
  vec3 s = proj(P);
  v_d = s.z;
  // cara que mira a la cámara más brillante (las de detrás del tubo se ven, más tenues)
  vec3 n = vec3(cv * cos(u), sv, cv * sin(u));
  float facing = dot(n, vec3(0.0, u_cam.y, -u_cam.x));
  float ends = pow(sin(3.14159 * a_s), 0.6);
  float base = 0.22 + fract(seed * 3.31) * 0.34;   // más filamentos: cada uno un poco más tenue
  v_a = u_dens * base * ends * (0.38 + 0.62 * smoothstep(-0.35, 0.7, facing)) * (1.0 + 0.8 * u_boost);
  // v2: la pared interior del tubo más tenue, para que el agujero y su círculo interior se lean bien
  v_a *= mix(1.0, 0.3, u_inner * smoothstep(-0.45, -0.85, cv));
  float hue = fract(seed * 5.77);
  vec3 blue = vec3(0.26, 0.36, 1.0), violet = vec3(0.58, 0.42, 1.0), cyan = vec3(0.45, 0.86, 1.0);
  v_col = hue < 0.12 ? cyan : mix(blue, violet, hue);
  v_col = mix(v_col, vec3(0.85, 0.88, 1.0), 0.35 * smoothstep(0.5, 1.0, sv));   // brillo en la parte de arriba
  v_hb = u_hit.y * exp(-pow(angDist(u, u_hit.x) * 2.6, 2.0)) * ends;
  v_s = a_s; v_seed = seed;
}`;

const FIL_FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float u_side, u_gain, u_ph, u_out, u_elec;
varying float v_s, v_seed, v_a, v_d, v_hb;
varying vec3 v_col;
void main() {
  if (u_side * v_d < 0.0) discard;
  float sp = fract(v_s - u_ph * (0.30 + fract(v_seed * 31.0) * 0.45) - v_seed * 7.0);
  float spark = exp(-sp * 26.0) * step(0.5, fract(v_seed * 91.7));
  // electricidad: algunos filamentos chisporrotean (parpadeo rápido y un tramo blanco-cian que corre)
  float el = 0.0;
  if (u_elec > 0.5 && fract(v_seed * 53.3) > 0.9) {
    float tick = floor(u_ph * 12.0 + v_seed * 40.0);
    float on = step(0.55, fract(sin(tick * 12.9898 + v_seed * 78.233) * 43758.5453));
    float run = exp(-abs(fract(v_s * 1.5 - u_ph * 2.2 + v_seed) - 0.5) * 9.0);
    el = on * (0.35 + 0.9 * run);
  }
  vec3 c = v_col * v_a + vec3(0.9, 0.93, 1.0) * spark * 0.95 + vec3(0.75, 0.8, 1.0) * v_hb + vec3(0.55, 0.9, 1.0) * el;
  float a = clamp(v_a + spark * 0.6 + v_hb + el * 0.6, 0.0, 1.0);
  gl_FragColor = vec4(c * u_gain, a * u_gain * u_out);
}`;

// Puntos: corona del ecuador (tipo 0) y partículas que recorren el tubo (tipo 1)
const PT_VS = `
attribute vec4 a_p;   // u0, v0/radio, velocidad, semilla
attribute float a_k;
${HEAD}
uniform vec2 u_tor;
uniform float u_dpr;
varying float v_a, v_d;
varying vec3 v_col;
void main() {
  float seed = a_p.w;
  vec3 P; float size;
  if (a_k < 0.5) {
    float u = a_p.x + u_ph * 0.045;
    float rad = a_p.y;
    P = vec3(rad * cos(u), (fract(seed * 17.0) - 0.5) * 0.06, rad * sin(u));
    float tw = 0.5 + 0.5 * sin(u_ph * 2.2 * (0.6 + seed) + seed * 50.0);
    v_a = 0.55 + 0.75 * tw;
    size = (fract(seed * 9.0) > 0.85 ? 5.0 : 3.4);
    v_col = mix(vec3(0.5, 0.62, 1.0), vec3(0.95, 0.93, 1.0), step(0.85, fract(seed * 9.0)));
  } else {
    float u = a_p.x + u_ph * 0.10;
    float v = a_p.y + u_ph * a_p.z;
    float rr = u_tor.y * 1.04;
    P = vec3((u_tor.x + rr * cos(v)) * cos(u), rr * sin(v), (u_tor.x + rr * cos(v)) * sin(u));
    v_a = 0.55 + 0.45 * sin(u_ph * 3.0 + seed * 30.0);
    size = 1.8;
    v_col = vec3(0.86, 0.9, 1.0);
  }
  v_a *= 1.0 + 0.6 * u_boost + u_hit.y * exp(-pow(angDist(atan(P.z, P.x), u_hit.x) * 2.6, 2.0));
  vec3 s = proj(P);
  v_d = s.z;
  gl_PointSize = size * u_dpr * (u_geo.w / (u_geo.w + s.z));
}`;
const PT_FS = `
precision mediump float;
uniform float u_side, u_gain, u_out;
varying float v_a, v_d;
varying vec3 v_col;
void main() {
  if (u_side * v_d < 0.0) discard;
  float r = length(gl_PointCoord - 0.5);
  float a = v_a * smoothstep(0.5, 0.05, r);
  gl_FragColor = vec4(v_col * a * u_gain, a * u_gain * u_out);
}`;

// Órbitas elípticas finas: una segmentada en el ecuador y otra sobre el tubo, con barrido de luz
const ORB_VS = `
attribute vec4 a_o;   // ángulo, radio, altura, índice
${HEAD}
varying float v_a, v_d;
void main() {
  float u = a_o.x;
  vec3 P = vec3(a_o.y * cos(u), a_o.z, a_o.y * sin(u));
  vec3 s = proj(P);
  v_d = s.z;
  float scanAng = u_ph * (a_o.w < 0.5 ? 0.55 : -0.38) + a_o.w * 2.0;
  float scan = exp(-pow(angDist(u, scanAng) * 2.2, 2.0));
  float seg = a_o.w < 0.5 ? step(0.38, fract(u * 36.0 / 6.2831853)) : 1.0;
  v_a = (0.22 + 0.85 * scan) * seg * (1.0 + u_boost);
  if (a_o.w > 1.5) v_a = (1.25 + 0.6 * scan + 0.2 * sin(u_ph * 3.0)) * (1.0 + u_boost);   // círculo interior
}`;
const ORB_FS = `
precision mediump float;
uniform float u_side, u_gain, u_out;
varying float v_a, v_d;
void main() {
  if (u_side * v_d < 0.0) discard;
  vec3 c = vec3(0.62, 0.66, 1.0) * v_a;
  gl_FragColor = vec4(c * u_gain, v_a * u_gain * u_out);
}`;

// Fondo azul marino con halo violeta y centro oscuro (solo detrás): da contraste sobre el césped
const POOL_VS = `
attribute vec2 a_q;
uniform vec4 u_map;
uniform vec4 u_box;
varying vec2 v_q;
void main() {
  v_q = a_q;
  vec2 s = u_box.xy + a_q * u_box.zw;
  gl_Position = vec4(s.x * u_map.x + u_map.y, s.y * u_map.z + u_map.w, 0.0, 1.0);
}`;
const POOL_FS = `
precision mediump float;
uniform float u_boost, u_inner;
varying vec2 v_q;
void main() {
  float e = length(v_q);
  float h2 = length((v_q - vec2(0.0, 0.05)) / vec2(0.34, 0.29));
  float hole = length(v_q * vec2(1.0, 0.96) - vec2(0.0, -0.08)) ;
  float a = 0.94 * (1.0 - smoothstep(0.8, 1.0, e));   // borde más definido sobre el fondo blanco
  vec3 c = mix(vec3(0.03, 0.05, 0.2), vec3(0.1, 0.14, 0.46), smoothstep(0.15, 0.75, e));   // zafiro, no negro: se funde limpio con el blanco
  float halo = exp(-pow((e - 0.66) / 0.16, 2.0)) * (0.22 + 0.25 * u_boost);
  c += vec3(0.35, 0.3, 1.0) * halo;
  c *= mix(0.55, 1.0, smoothstep(0.18, 0.36, hole));
  c *= mix(1.0, mix(0.15, 1.0, smoothstep(0.7, 1.0, h2)), u_inner);
  gl_FragColor = vec4(c * a, a);
}`;

// ---------- geometría (fija: misma semilla en cada pintado)
let seed = 23;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
// Máximo detalle: más filamentos y curvas más suaves (la luz total se compensa con u_dens)
const N_FIL = 1000, SEG = 56, N_CORONA = 120, N_PART = 220;

function buildGeometry(G) {
  seed = 23;
  const fil = new Float32Array(N_FIL * SEG * 2 * 5);
  let o = 0;
  for (let i = 0; i < N_FIL; i++) {
    // estratificado y barajado: cualquier prefijo cubre todo el anillo (calidad baja = menos filamentos)
    const slot = (i * 197) % N_FIL;
    const u0 = ((slot + rnd()) / N_FIL) * Math.PI * 2;
    const v0 = rnd() * Math.PI * 2;
    const len = (0.7 + rnd() * 1.05) * Math.PI;
    const sd = rnd();
    for (let j = 0; j < SEG; j++) {
      for (const s of [j / SEG, (j + 1) / SEG]) {
        fil[o++] = u0; fil[o++] = v0; fil[o++] = len; fil[o++] = sd; fil[o++] = s;
      }
    }
  }
  const pts = new Float32Array((N_CORONA + N_PART) * 5);
  o = 0;
  for (let i = 0; i < N_CORONA; i++) {
    pts[o++] = (i / N_CORONA) * Math.PI * 2 + rnd() * 0.03; pts[o++] = G.R + G.r + 0.12 + rnd() * 0.05;
    pts[o++] = 0; pts[o++] = rnd(); pts[o++] = 0;
  }
  for (let i = 0; i < N_PART; i++) {
    pts[o++] = rnd() * Math.PI * 2; pts[o++] = rnd() * Math.PI * 2; pts[o++] = 0.25 + rnd() * 0.5; pts[o++] = rnd(); pts[o++] = 1;
  }
  const ORB_N = 320, loops = [[G.R + G.r + 0.26, 0, 0], [G.R, G.r + 0.05, 1]];
  if (G.v2) loops.push([G.R - G.r + 0.015, 0, 2], [G.R - G.r + 0.04, 0.02, 2]);
  const orb = new Float32Array(loops.length * ORB_N * 2 * 4);
  o = 0;
  for (const [rad, y, idx] of loops) {
    for (let j = 0; j < ORB_N; j++) {
      for (const a of [j / ORB_N, (j + 1) / ORB_N]) { orb[o++] = a * Math.PI * 2; orb[o++] = rad; orb[o++] = y; orb[o++] = idx; }
    }
  }
  return { fil, pts, orb };
}
const GEOS = new Map();
const geoFor = (G) => { if (!GEOS.has(G)) GEOS.set(G, buildGeometry(G)); return GEOS.get(G); };

// Capa dinámica (ya proyectada en JS): hilos eléctricos hacia los nodos, rayos, esferas de los nodos.
// 8 floats por vértice: x, y (SVG), profundidad, r, g, b, a (premultiplicable), tamaño del punto (SVG).
const DYN_VS = `
attribute vec3 a_p;
attribute vec4 a_c;
attribute float a_z;
uniform vec4 u_map;
uniform float u_px;
varying vec4 v_c;
varying float v_d;
void main() {
  gl_Position = vec4(a_p.x * u_map.x + u_map.y, a_p.y * u_map.z + u_map.w, 0.0, 1.0);
  v_c = a_c; v_d = a_p.z;
  gl_PointSize = a_z * u_px;
}`;
const DYN_FS_L = `
precision mediump float;
uniform float u_side, u_out;
varying vec4 v_c;
varying float v_d;
void main() {
  if (u_side * v_d < 0.0) discard;
  // detrás (u_side > 0): cubre el fondo según su intensidad, para que los colores (el oro de la corona) se vean puros sobre el azul
  gl_FragColor = vec4(v_c.rgb * v_c.a, v_c.a * (u_side > 0.0 ? 1.0 : u_out));
}`;
const DYN_FS_P = `
precision mediump float;
uniform float u_side, u_out;
varying vec4 v_c;
varying float v_d;
void main() {
  if (u_side * v_d < 0.0) discard;
  float r = length(gl_PointCoord - 0.5);
  float a = v_c.a * smoothstep(0.5, 0.0, r);
  a = a * a * (1.6 - 0.6 * a);
  gl_FragColor = vec4(v_c.rgb * a, a * (u_side > 0.0 ? 1.0 : u_out));
}`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
  const loc = {};
  const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < nu; i++) { const n = gl.getActiveUniform(p, i).name; loc[n] = gl.getUniformLocation(p, n); }
  const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
  for (let i = 0; i < na; i++) { const n = gl.getActiveAttrib(p, i).name; loc[n] = gl.getAttribLocation(p, n); }
  return { p, loc };
}

/** Un lienzo (mitad de atrás, side=+1, o de delante, side=-1). */
function makeLayer(canvas, side, G) {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true, depth: false, stencil: false, powerPreference: "default" });
  if (!gl) return null;
  const GEO = geoFor(G);
  const COS = Math.cos(G.tilt), SIN = Math.sin(G.tilt);
  const progs = {
    dynL: G.v2 ? compile(gl, DYN_VS, DYN_FS_L) : null,
    dynP: G.v2 ? compile(gl, DYN_VS, DYN_FS_P) : null,
    fil: compile(gl, FIL_VS, FIL_FS),
    pt: compile(gl, PT_VS, PT_FS),
    orb: compile(gl, ORB_VS, ORB_FS),
    pool: side > 0 ? compile(gl, POOL_VS, POOL_FS) : null,
  };
  const buf = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const bufs = { fil: buf(GEO.fil), pt: buf(GEO.pts), orb: buf(GEO.orb), quad: buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), dyn: gl.createBuffer() };
  let enabled = [];
  const attr = (b, loc, size, stride, off) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    if (loc < 0 || loc === undefined) return;
    gl.enableVertexAttribArray(loc); enabled.push(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4);
  };
  const reset = () => { for (const l of enabled) gl.disableVertexAttribArray(l); enabled = []; };
  const common = (pr, U) => {
    const l = pr.loc;
    gl.useProgram(pr.p);
    if (l.u_map) gl.uniform4fv(l.u_map, U.map);
    if (l.u_geo) gl.uniform4f(l.u_geo, G.cx, G.cy, G.S, G.F);
    if (l.u_cam) gl.uniform2f(l.u_cam, COS, SIN);
    if (l.u_ph) gl.uniform1f(l.u_ph, U.ph);
    if (l.u_boost) gl.uniform1f(l.u_boost, U.boost);
    if (l.u_hit) gl.uniform2f(l.u_hit, U.hitU, U.hitS);
    if (l.u_tor) gl.uniform2f(l.u_tor, G.R, G.r);
    if (l.u_elec) gl.uniform1f(l.u_elec, G.v2 ? 1 : 0);
    if (l.u_inner) gl.uniform1f(l.u_inner, G.v2 ? 1 : 0);
    if (l.u_px) gl.uniform1f(l.u_px, U.px);
    if (l.u_side) gl.uniform1f(l.u_side, side);
    if (l.u_gain) gl.uniform1f(l.u_gain, side > 0 ? 0.95 : 0.6);
    if (l.u_out) gl.uniform1f(l.u_out, side > 0 ? 0.35 : 0.12);   // casi aditivo: la luz se suma
    if (l.u_dpr) gl.uniform1f(l.u_dpr, U.dpr);
    if (l.u_dens) gl.uniform1f(l.u_dens, U.dens);
  };
  return {
    gl,
    render(U) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      if (progs.pool) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const pr = progs.pool; common(pr, U);
        gl.uniform4f(pr.loc.u_box, G.cx, G.cy - 0.05 * G.S, (G.v2 ? 1.72 : 1.78) * G.S, (G.v2 ? 1.08 : 1.02) * G.S);
        attr(bufs.quad, pr.loc.a_q, 2, 2, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); reset();
      }
      gl.blendFunc(gl.ONE, gl.ONE);   // luz aditiva
      let pr = progs.orb; common(pr, U);
      attr(bufs.orb, pr.loc.a_o, 4, 4, 0);
      gl.drawArrays(gl.LINES, 0, GEO.orb.length / 4); reset();
      pr = progs.fil; common(pr, U);
      attr(bufs.fil, pr.loc.a_f, 4, 5, 0); attr(bufs.fil, pr.loc.a_s, 1, 5, 4);
      gl.drawArrays(gl.LINES, 0, Math.round(N_FIL * U.frac) * SEG * 2); reset();
      pr = progs.pt; common(pr, U);
      attr(bufs.pt, pr.loc.a_p, 4, 5, 0); attr(bufs.pt, pr.loc.a_k, 1, 5, 4);
      gl.drawArrays(gl.POINTS, 0, N_CORONA + Math.round(N_PART * U.frac)); reset();
      if (U.dyn && progs.dynL) {
        const D = U.dyn;
        gl.bindBuffer(gl.ARRAY_BUFFER, bufs.dyn);
        gl.bufferData(gl.ARRAY_BUFFER, D.data, gl.DYNAMIC_DRAW);
        for (const [pr, mode, first, count] of [[progs.dynL, gl.LINES, 0, D.nLines], [progs.dynP, gl.POINTS, D.nLines, D.nPoints]]) {
          if (!count) continue;
          common(pr, U);
          attr(bufs.dyn, pr.loc.a_p, 3, 8, 0); attr(bufs.dyn, pr.loc.a_c, 4, 8, 3); attr(bufs.dyn, pr.loc.a_z, 1, 8, 7);
          gl.drawArrays(mode, first, count); reset();
        }
      }
    },
    destroy() { try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch {} },
  };
}

let live = null;
/**
 * Arranca el anillo en una escena (.arena con canvas.ring-gl.back y .front). Devuelve el control.
 * reduceMotion(): si es true se dibuja un fotograma fijo (sin bucle).
 */
export function mountRing(arena, reduceMotion, G = RING, extra = null) {
  if (live) live.stop();
  const cb = arena.querySelector("canvas.ring-gl.back"), cf = arena.querySelector("canvas.ring-gl.front");
  if (!cb || !cf) return null;
  let back, front;
  try { back = makeLayer(cb, 1, G); front = makeLayer(cf, -1, G); } catch (e) { console.warn("anillo WebGL:", e); }
  if (!back || !front) { back?.destroy(); front?.destroy(); arena.classList.add("no-gl"); return null; }
  // Calidad: nivel 0 = por encima de la resolución nativa (supermuestreo ~1,34×, hasta 4×: en iPhone 3× → 4×, líneas finas más limpias);
  // nivel 1 = nativa. Solo si el equipo no llega a ~40 fps sostenidos durante el arranque se baja de nivel, y después se fija.
  const levelsFor = (DPR) => [{ dpr: Math.min(DPR * 1.34, 4), frac: 1 }, { dpr: Math.min(DPR, 3), frac: 1 }, { dpr: Math.min(DPR, 2.25), frac: 0.85 },
                              { dpr: Math.min(DPR, 1.75), frac: 0.7 }, { dpr: 1.25, frac: 0.55 }, { dpr: 1, frac: 0.42 }];
  let LEVELS = levelsFor(window.devicePixelRatio || 1);
  let level = 0, W = 0, H = 0, lost = false;
  const ctl = { stopped: false, raf: 0 };
  const U = { map: [0, 0, 0, 0], ph: 0, boost: 0, hitU: 0, hitS: 0, dpr: 1, frac: 1, px: 1, dens: 1, dyn: null };
  const resize = () => {
    // Tamaño de maquetación (sin transformaciones CSS): si se midiera durante una animación de escala,
    // el lienzo quedaría con menos píxeles de los debidos y se vería borroso hasta el siguiente cambio de tamaño.
    W = arena.clientWidth; H = arena.clientHeight;
    if (!W || !H) return;
    LEVELS = levelsFor(window.devicePixelRatio || 1);   // p. ej. al pasar la ventana a otra pantalla
    const q = LEVELS[level];
    U.dpr = q.dpr; U.frac = q.frac;
    // Referencia aprobada: 680 filamentos a 2× → con más líneas (y más finas en pantallas 3×) cada una brilla en proporción
    U.dens = Math.min(1.6, (680 / Math.max(1, Math.round(N_FIL * q.frac))) * (q.dpr / 2));
    for (const c of [cb, cf]) { c.width = Math.round(W * q.dpr); c.height = Math.round(H * q.dpr); }
    // igual que preserveAspectRatio="xMidYMid meet" del SVG
    const s = Math.min(W / VB.w, H / VB.h), ox = (W - VB.w * s) / 2, oy = (H - VB.h * s) / 2;
    U.map = [(2 * s) / W, (2 * (ox - VB.x * s)) / W - 1, (-2 * s) / H, 1 - (2 * (oy - VB.y * s)) / H];
    U.px = s * q.dpr;   // píxeles del lienzo por unidad del SVG
  };
  resize();
  const draw = () => {
    if (extra?.frame) U.dyn = extra.frame(U.ph, U, U.frac);
    back.render(U); front.render(U);
  };
  const ro = new ResizeObserver(() => { resize(); if (reduceMotion() && !ctl.stopped) draw(); });
  ro.observe(arena);
  // Si el sistema retira el contexto gráfico (memoria, segundo plano), se recupera solo en lugar de quedarse congelado o pobre
  const onLost = (e) => { e.preventDefault(); lost = true; };
  const onRestored = () => {
    try { back = makeLayer(cb, 1, G); front = makeLayer(cf, -1, G); } catch (e) { console.warn("anillo WebGL:", e); }
    lost = !(back && front);
    if (!lost) { resize(); draw(); }
  };
  for (const c of [cb, cf]) { c.addEventListener("webglcontextlost", onLost); c.addEventListener("webglcontextrestored", onRestored); }
  // Al volver a la app: se comprueba que el lienzo sigue a la resolución correcta
  const onVis = () => { if (!document.hidden && !ctl.stopped) resize(); };
  document.addEventListener("visibilitychange", onVis);
  let last = 0, acc = 0, frames = 0, prevBoost = 0, locked = false, judged = 0, slowRuns = 0;
  const born = performance.now();
  const tick = (now) => {
    if (ctl.stopped) return;
    if (!arena.isConnected) { ctl.stop(); return; }
    ctl.raf = requestAnimationFrame(tick);
    if (document.hidden || lost) { last = 0; return; }
    const dt = last ? now - last : 16;
    if (dt < 15) return;                 // máx. ~60 fps (en pantallas de 120 Hz ahorra batería)
    last = now;
    const step = Math.min(dt, 50) / 1000;
    const want = arena.classList.contains("opening") ? 1 : 0;
    U.boost += (want - U.boost) * Math.min(1, step * (want ? 6 : 2));
    U.ph = (U.ph + step * (1 + 3.5 * U.boost)) % 4000;
    U.hitS *= Math.exp(-step * 2.4);
    if (U.boost > 0.01 && prevBoost <= 0.01) U.hitS = 0;
    prevBoost = U.boost;
    draw();
    // Calidad estable (demo): el nivel solo se decide en los primeros segundos, con la escena en reposo;
    // después queda fijo, para que la nitidez no cambie a mitad de la animación (ni al abrir el regalo).
    // Se ignora el primer segundo y medio (la página aún está cargando) y solo se baja con dos tandas lentas seguidas.
    const judging = (!extra?.lockQuality || (!locked && U.boost < 0.01)) && now - born > 1500;
    if (dt < 100 && judging) { acc += dt; frames++; }
    if (frames >= 90) {
      // Por debajo de la nativa (nivel ≥1 → 2) solo baja si va de verdad lento (<30 fps): así no pierde nitidez por un tirón
      const slow = acc / frames > (level >= 1 ? 34 : 24);
      if (slow && ++slowRuns >= 2 && level < LEVELS.length - 1) { level++; slowRuns = 0; resize(); }
      else if (!slow) { slowRuns = 0; if (extra?.lockQuality && ++judged >= 2) locked = true; }   // dos tandas seguidas a buen ritmo: se fija
      acc = 0; frames = 0;
    }
    if (extra?.lockQuality && !locked && now - born > 12000) locked = true;
  };
  ctl.stop = () => {
    if (ctl.stopped) return;
    ctl.stopped = true; cancelAnimationFrame(ctl.raf); ro.disconnect();
    document.removeEventListener("visibilitychange", onVis);
    for (const c of [cb, cf]) { c.removeEventListener("webglcontextlost", onLost); c.removeEventListener("webglcontextrestored", onRestored); }
    back.destroy(); front.destroy();
    extra?.stop?.();
    if (live === ctl) live = null;
  };
  /** Captura de un objeto en el ángulo u (mundo): los filamentos de esa zona se iluminan. */
  ctl.hit = (u) => { U.hitU = u; U.hitS = 1; if (reduceMotion()) draw(); };
  /** Volver a dibujar (con movimiento reducido no hay bucle: p. ej. al llegar datos nuevos). */
  ctl.redraw = () => { if (!ctl.stopped) draw(); };
  live = ctl;
  arena.__ring = ctl;
  if (reduceMotion()) {
    U.ph = 18;
    draw();
    ctl.raf = 0;
  } else {
    ctl.raf = requestAnimationFrame(tick);
  }
  return ctl;
}

/** Lienzos WebGL de la escena (detrás y delante del regalo). */
export const RING_BACK = `<canvas class="ring-gl back" aria-hidden="true"></canvas>`;
export const RING_FRONT = `<canvas class="ring-gl front" aria-hidden="true"></canvas>`;
/** Capa de los objetos deportivos: por encima de los jugadores para que se lean bien. */
export const RING_ORBS = `<g class="ring-orbs"></g>`;
export const RING_DEFS = `<radialGradient id="gift-halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#b9a8ff" stop-opacity=".38"/><stop offset="1" stop-color="#b9a8ff" stop-opacity="0"/></radialGradient>`;
/** Halo suave detrás del regalo que late con el anillo (el regalo no se toca). */
export const GIFT_HALO = `<ellipse class="gift-halo" cx="170" cy="296" rx="86" ry="74" fill="url(#gift-halo)"/>`;

// ---------- objetos deportivos que el anillo atrae
const EXTRA_ICON = {
  tennis: `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#d4ff3a"/><path d="M5 7c6 4 6 14 0 18M27 7c-6 4-6 14 0 18" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
  glove: `<svg viewBox="0 0 32 32"><path d="M8 26V12c0-2 1-3 2.4-3S12 10 12 11V6.6C12 5 13 4 14.2 4s2.3 1 2.3 2.6V5.8C16.5 4.4 17.5 3.5 18.7 3.5S21 4.5 21 6v1.5c0-1.2 1-2 2-2s2.1.9 2.1 2.2V18c0 5-3.5 8.6-8.4 8.6Z" fill="#a0602a"/><path d="M8 20c-3 0-5-2-5-4.5S5 12 7 13" fill="#8a4f20"/><path d="M12 11v8M16.5 7v11M21 8v10" stroke="#6b3a14" stroke-width="1"/><circle cx="6" cy="17" r="3.2" fill="#f8f5ee"/></svg>`,
};
const iconFor = (sport, alt) => {
  if (sport === "baseball" && alt) return EXTRA_ICON.glove;
  return EXTRA_ICON[sport] || SPORT_ICON[sport] || SPORT_ICON.other;
};
const f1 = (n) => n.toFixed(1);

/** El objeto: el balón dentro de una cápsula redonda con el color del deporte (como los marcadores del vídeo). */
function orbMarkup(sport, alt) {
  const color = sportOf(sport).color;
  return `<line class="orb-link" x1="0" y1="0" x2="0" y2="0" stroke="${color}"/>
    <path class="orb-trail" d="" stroke="${color}"/>
    <g class="orb-body">
      <circle r="17" fill="${color}" opacity=".22"/>
      <circle r="12.5" fill="#0b1030" fill-opacity=".9" stroke="${color}" stroke-width="1.4"/>
      <svg x="-9" y="-9" width="18" height="18" viewBox="0 0 32 32">${iconFor(sport, alt).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg>
    </g>`;
}

const ease = (t) => t * t * (3 - 2 * t);
const NS = "http://www.w3.org/2000/svg";

/**
 * Bucle de objetos: aparecen a un lado por encima del anillo, recorren una curva en 3D, el vórtice los
 * atrae (acelerando hacia la superficie del tubo), destello de captura y desaparecen. Solo los deportes
 * del parlay (data-sports de la escena). `tween(ctl, ms, fn)` y `reduceMotion()` vienen de la escena.
 */
export async function runRingObjects(ctl, svg, tween, reduceMotion) {
  const host = svg.querySelector(".ring-orbs");
  const arena = svg.closest(".arena");
  if (!host || !arena) return;
  const wait = (ms) => tween(ctl, ms, () => {});
  let n = 0, lastSport = "";
  await wait(1200);
  for (;;) {
    const sports = (arena.dataset.sports || "").split(",").filter(Boolean);
    if (!sports.length || reduceMotion() || arena.classList.contains("opening")) { await wait(1500); continue; }
    let sport = sports[n % sports.length];
    if (sports.length > 1 && sport === lastSport) sport = sports[(n + 1) % sports.length];
    lastSport = sport;
    const alt = n % 2 === 1;
    const left = n % 2 === 0;
    n++;
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "orb");
    g.innerHTML = orbMarkup(sport, alt);
    host.appendChild(g);
    const body = g.querySelector(".orb-body"), link = g.querySelector(".orb-link"), trail = g.querySelector(".orb-trail");
    // en 3D: empieza a un lado (algo por detrás) y avanza hacia el frente mientras baja hacia el tubo
    const dir = left ? 1 : -1;
    const u0 = left ? -Math.PI - 0.15 + Math.random() * 0.35 : 0.15 - Math.random() * 0.35;
    const sweep = 0.85 + Math.random() * 0.35;
    const { R, r } = RING;
    const hist = [];
    let uEnd = u0, fx = 0, fy = 0;
    try {
      await tween(ctl, 4400, (t) => {
        let rho = 1.2, y = 1.05 + 0.08 * Math.sin(t * 9), sc = 1, op = 1, lk = 0.6;
        const u = u0 + dir * sweep * ease(Math.min(t / 0.92, 1));
        if (t < 0.12) { sc = 0.5 + 0.5 * ease(t / 0.12); op = t / 0.12; }
        if (t > 0.5) {
          const q = Math.min((t - 0.5) / 0.4, 1), e = q * q * q;     // atracción: acelera hacia el tubo
          rho = 1.2 + (R - 1.2) * e; y = y + (r * 0.95 - y) * e; sc = 1 - 0.65 * e; lk = 0.6 * (1 - q);
        }
        if (t > 0.9) op = Math.max(0, 1 - (t - 0.9) / 0.1);
        const p = project(rho * Math.cos(u), y, rho * Math.sin(u));
        uEnd = u; fx = p.x; fy = p.y;
        body.setAttribute("transform", `translate(${f1(p.x)} ${f1(p.y)}) scale(${(sc * p.k).toFixed(3)})`);
        body.setAttribute("opacity", op.toFixed(2));
        // línea fina hacia el borde del anillo en ese mismo ángulo (como en el vídeo)
        const e = project((R + r + 0.12) * Math.cos(u), 0, (R + r + 0.12) * Math.sin(u));
        link.setAttribute("x1", f1(p.x)); link.setAttribute("y1", f1(p.y));
        link.setAttribute("x2", f1(e.x)); link.setAttribute("y2", f1(e.y));
        link.setAttribute("stroke-opacity", (lk * op).toFixed(2));
        // estela
        hist.push(p.x, p.y); if (hist.length > 28) hist.splice(0, 2);
        let d = "";
        for (let i = 0; i < hist.length; i += 2) d += `${i ? "L" : "M"}${f1(hist[i])} ${f1(hist[i + 1])}`;
        trail.setAttribute("d", d);
        trail.setAttribute("stroke-opacity", (0.55 * op).toFixed(2));
      });
      arena.__ring?.hit(uEnd);
      const fl = document.createElementNS(NS, "circle");
      fl.setAttribute("class", "orb-flash");
      fl.setAttribute("cx", f1(fx)); fl.setAttribute("cy", f1(fy));
      host.appendChild(fl);
      g.remove();
      await tween(ctl, 520, (t) => { fl.setAttribute("r", (2 + 20 * ease(t)).toFixed(1)); fl.setAttribute("opacity", (1 - t).toFixed(2)); });
      fl.remove();
    } finally {
      g.remove();
    }
    await wait(800 + Math.random() * 900);
  }
}
