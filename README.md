# Parley IA · Kalshi Sports

Análisis estadístico de los mercados deportivos de Kalshi: un parley diario de dos selecciones y oportunidades en vivo.
La app nunca inventa selecciones: si no hay valor, lo dice.

## Estado por etapas

| Etapa | Estado |
|---|---|
| 1. Planificación | ✅ `ETAPA1_PLANIFICACION.md` |
| 2. PWA (interfaz) | ✅ completa; lee datos reales de Supabase; sin backend muestra estados vacíos |
| 3. Backend e integraciones (Kalshi, fuentes, GitHub Actions, push) | ✅ recolección y vinculación probadas con datos reales; escritura en Supabase y push al iPhone comprobados con las cuentas reales (9 dic 2026) |
| 4. Motor estadístico y backtests | ✅ modelos de equipo (normal / Poisson / binomial negativa), props de jugador, Monte Carlo 20 000, calibración apilada vs. mercado, correlación, semáforo, parley y en vivo; validación semanal contra precios históricos de Kalshi (`validate.yml`). Ningún modelo puede dar VERDE hasta pasar esa validación. Backtest real del 7 dic 2026: **ningún modelo supera todavía a Kalshi** (`docs/BACKTEST_ETAPA4.md`) |
| 5. Pruebas completas | ✅ 44 pruebas automáticas + ciclo real completo (Kalshi/ESPN → base de datos local → PWA). De extremo a extremo con las cuentas reales (9 dic 2026): Supabase recibe cada ciclo y el push llega al iPhone (`docs/PRUEBAS_ETAPA5.md`) |
| 6. Despliegue y guía final | ✅ preparado: guía `docs/SETUP.md` y diagnóstico del despliegue real (`doctor.yml`). Publicada en GitHub Pages (`pages.yml`) con base de datos en Supabase |

## Estructura

```
web/                 PWA estática (sin compilación)
  index.html, config.js, manifest.webmanifest, sw.js
  css/app.css
  js/app.js          router y estado de fuentes
  js/api.js          lectura de Supabase (solo lectura)
  js/util.js         formato, comisión Kalshi, iconos
  js/stats-math.js   ROI, yield, Brier, calibración
  js/push.js         Web Push
  js/fixtures.js     DATOS FICTICIOS solo para ?fixture=1
  js/views/*.js      pantallas
backend/             Python, se ejecuta en GitHub Actions
  config.yaml        semáforo, reglas del parley, series de Kalshi soportadas
  parley/kalshi.py   mercados, libro de órdenes, comisiones (solo lectura)
  parley/espn.py     NBA, NFL, fútbol y UFC: calendario, boxscores, lesiones, perfiles de peleadores
  parley/engine/fight_model.py  peleas de MMA: Elo + edad, alcance, racha (ver docs/MMA_MODELO.md)
  parley/mlb.py      MLB Stats API
  parley/matching.py vincula cada contrato con su partido, equipo y jugador
  parley/collect.py  orquestación de la recolección
  parley/settle.py   liquidación con el resultado oficial de Kalshi y vigilancia de precios
  parley/push.py     Web Push
  parley/cli.py      tareas: cycle, backfill, validate, push-test, check, doctor
  parley/doctor.py   diagnóstico del despliegue real (tablas, seguridad, claves)
  parley/engine/     motor estadístico
    team_model.py    ratings por equipo (mínimos cuadrados / Poisson ponderados, sin datos futuros)
    player_model.py  proyecciones de jugador (minutos × ritmo, contracción bayesiana, rival)
    valuation.py     probabilidad final, valor esperado tras comisión, semáforo
    analyze.py       explicación de cada selección con datos reales
    parlay.py        combinación de dos selecciones y correlación
    validation.py    validación fuera de muestra contra el precio de Kalshi 2 h antes
    runner.py        publica parley diario / en vivo / "no hay parley"
  tests/             pruebas unitarias (fuentes y motor)
.github/workflows/   publicación en GitHub Pages, ciclo constante cada ~5 min (se encadena solo; el cron de 15 min es respaldo), carga histórica diaria, validación semanal, pruebas
supabase/schema.sql  tablas, seguridad (RLS) y funciones push
supabase/002_data.sql  mercados, partidos, estadísticas, lesiones
docs/SETUP.md        guía de puesta en marcha paso a paso
tools/vapid.html     genera las claves de notificaciones en local
docs/DATA_CONTRACT.md  formato de los JSON que escribirá el backend
tools/serve.ps1      servidor local de prueba
```

## Probar en local

```powershell
powershell -ExecutionPolicy Bypass -File tools\serve.ps1
```

- `http://localhost:8765/` → modo real (sin backend: estados vacíos).
- `http://localhost:8765/?fixture=1` → **modo prueba** con datos ficticios y una franja roja que lo indica. Solo sirve para revisar el diseño.

## Probar el backend en local (Windows)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m pytest -q
.venv\Scripts\python -m parley.cli check
```

`check` consulta Kalshi, ESPN y MLB de verdad, pero no necesita base de datos ni claves.

## Seguridad

- `web/config.js` solo contiene la clave **anon** de Supabase (pública por diseño). La base de datos solo permite lectura con ella.
- La clave secreta de Supabase y la clave privada VAPID van en **GitHub Secrets**, nunca en el frontend. El diagnóstico (`doctor.yml`) avisa si una clave secreta acaba en `web/config.js`.
- La app no ejecuta órdenes en Kalshi ni guarda credenciales de Kalshi.
