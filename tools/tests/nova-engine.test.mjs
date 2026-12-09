// Comprobación del motor de NOVA: node tools/tests/nova-engine.test.mjs
import assert from "node:assert/strict";
import { phi, pois, wmean, pAtLeast, projectPlayer, projectTeam } from "../../web/js/nova-engine.js";
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
near(phi(0), 0.5); near(phi(1.96), 0.975); near(phi(-1), 0.1587);
near(pois(2, 1.5), 0.2510);
near(wmean([10, 0], 0.5), 10 / 1.5);
near(pAtLeast(1, 1.5, null, true), 1 - Math.exp(-1.5));
// jugador: 10 partidos de 30 puntos exactos → proyección 30 sin ajustes
const g = Array.from({ length: 10 }, (_, i) => ({ v: 30, local: i % 2 === 0, fecha: `2026-11-${20 - i}` }));
const p = projectPlayer(g, { seasonAvg: 30 });
assert.ok(p.ok); near(p.value, 30);
assert.equal(projectPlayer(g, { injury: { status: "Out" } }).ok, false);   // de baja: sin número
assert.equal(projectPlayer(g.slice(0, 4)).ok, false);                       // pocos partidos: sin número
// equipo: dos equipos iguales de 1.5 goles → probabilidades simétricas y suma 1
const t = { gf: Array(10).fill(1.5), ga: Array(10).fill(1.5) };
const r = projectTeam(t, t, { sport: "soccer" });
near(r.pW, r.pL); near(r.pW + r.pD + r.pL, 1, 1e-6); near(r.gf, 1.5);
console.log("motor NOVA: OK");
// un partido de 6 minutos (salió lesionado) no arrastra la proyección
const h = Array.from({ length: 10 }, (_, i) => ({ v: i === 1 ? 3 : 30, min: i === 1 ? 6 : 32, local: true, fecha: `2026-11-${20 - i}` }));
const q = projectPlayer(h, {});
near(q.value, 30); assert.ok(q.steps[0].t.startsWith("Se apartan 1"));
console.log("partidos incompletos: OK");
