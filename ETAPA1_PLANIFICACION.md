# ETAPA 1 — Planificación (verificada el 7-dic-2026)

## 1. Qué comprobé en vivo en la API de Kalshi

Endpoint público: `https://api.elections.kalshi.com/trade-api/v2` (los datos de mercado no requieren clave).

| Comprobación | Resultado |
|---|---|
| Series deportivas (`/series?category=Sports`) | **4.384 series** |
| Props de jugadores | Sí: `KXNBA3PT` (triples), "NBA Player Points Ladder", "NBA Player Assists", "Pro Football Receiving/Passing Yards", "Pro Baseball Hits", goleadores EPL/UCL… |
| Totales, BTTS, cuartos/mitades | Sí: `KXEPLBTTS`, `KXNBA1HTOTAL`, `KXNFL1QTOTAL`… |
| Combinadas nativas | **Sí existen, pero solo para algunas cosas**: `KXNBAPREPACK2ML` (2 moneylines NBA), `KXNFLCOMBO`, `KXNCAAMBSGP` (same game parlay universitario), colecciones multivariantes (`/multivariate_event_collections`) |
| Precio por mercado | `yes_bid_dollars`, `yes_ask_dollars`, `no_bid/ask`, tamaños, `volume_fp`, `open_interest_fp` |
| Libro de órdenes | `/markets/{ticker}/orderbook` con profundidad real → se puede calcular el precio de ejecución para un tamaño dado |
| Reglas de resolución | `rules_primary`, `close_time`, `expected_expiration_time` por contrato |

Ejemplo real visto: `KXNBAGAME-26DEC13LACSAS-SAS` "San Antonio wins": bid 0.77 / ask 0.80, solo 1 contrato en el bid. **El último precio (0.80) no es un precio de entrada garantizado**, y la liquidez de muchos mercados es muy baja: el sistema debe usar el `ask` y la profundidad del libro.

Consecuencia: el parley se mostrará como **dos operaciones separadas** salvo que exista una combinada nativa de Kalshi para exactamente esas dos patas; en ese caso se mostrará también su precio real.

## 2. Arquitectura propuesta (coste 0 €)

```
┌─────────────── GitHub Actions (cron, Python) ────────────────┐
│ collectors/  kalshi · mlb · nba · nfl · soccer · news        │
│ engine/      modelos · Monte Carlo · valor · correlación     │
│ selector/    parley diario · oportunidades en vivo           │
│ grader/      liquidación de resultados · Brier · calibración │
│ notifier/    Web Push (VAPID)                                │
└──────────────┬───────────────────────────────────────────────┘
               │ escribe
        ┌──────▼──────┐        lee (solo lectura, RLS)
        │  Supabase   │◄───────────────────────────┐
        │  Postgres   │                            │
        └─────────────┘                    ┌───────┴────────┐
                                           │ PWA (Cloudflare│
                                           │ Pages, estático)│
                                           └────────────────┘
```

| Capa | Tecnología | Por qué |
|---|---|---|
| Frontend | PWA estática: Vite + TypeScript + Preact, CSS propio, animaciones con Web Animations API | Ligera, instalable en iPhone, hosting gratuito |
| Hosting | Cloudflare Pages | Gratis, HTTPS, CDN |
| Backend / tareas | **GitHub Actions** ejecutando Python 3.12 (numpy, scipy, pandas, statsmodels) | Monte Carlo necesita CPU real; Workers gratuitos solo dan 10 ms de CPU |
| Base de datos | Supabase Postgres (500 MB) con Row Level Security: el frontend solo lee; solo el backend escribe con la service key | SQL serio para historial y estadísticas |
| Push | Web Push estándar con claves VAPID; las suscripciones se guardan en Supabase | Gratis, sin proveedor intermedio |
| Secretos | GitHub Secrets (service key, VAPID privada). Nunca en el frontend | |

Módulos con interfaz común (`Collector`, `Model`, `Selector`) para poder cambiar de proveedor sin reescribir.

## 3. Fuentes de datos deportivos (gratuitas)

| Deporte | Fuente | Calidad | Limitación |
|---|---|---|---|
| **MLB** | `statsapi.mlb.com` (oficial, pública) | Excelente: boxscores, game logs, lanzadores probables, alineaciones, lista de lesionados, feed en vivo | No documentada formalmente, pero estable desde hace años |
| **NFL** | `nflverse` (datos abiertos en GitHub) | Muy buena: stats semanales de jugadores, snaps, informes de lesiones | Se actualiza ~1 vez al día; no sirve para "en vivo" |
| **NBA** | `cdn.nba.com` (live/boxscore JSON) + ESPN JSON público | Buena | `stats.nba.com` **bloquea IPs de servidores cloud**; APIs no oficiales que pueden cambiar sin aviso |
| **Fútbol** | football-data.org (plan gratis: ~12 competiciones, 10 req/min) + ESPN JSON | Buena para equipos/resultados | **Pocas estadísticas individuales gratis** (goles/asistencias sí; tiros, xG no) |
| Lesiones NBA | Informe oficial de lesiones de la NBA (PDF publicado varias veces al día) | Oficial | Hay que parsear PDF |
| Noticias | RSS de ESPN / ligas oficiales | | Se etiquetan como "noticia", no como "confirmado", salvo que venga del informe oficial |
| Fotos / escudos | Headshots CDN de MLB/NBA/ESPN | | Tienen copyright: válido para uso personal privado; si no hay imagen fiable → diseño con iniciales y colores |

## 4. Modelos estadísticos (honestos y validables)

| Mercado | Modelo inicial |
|---|---|
| Ganador / spread / total (NBA, NFL) | Rating tipo Elo/margen + regresión de margen con distribución normal; Monte Carlo para spreads/totales |
| MLB ganador / totales | Poisson/Negativa Binomial por carreras, ajustado por lanzador probable y estadio |
| Fútbol 1X2 / totales / BTTS | Dixon-Coles (Poisson bivariado corregido) |
| Props de jugadores | Distribución por jugador (Poisson/NegBin para conteos, normal/gamma para yardas) con *shrinkage* bayesiano hacia la media de su rol, ajustada por minutos esperados, rival y local/visitante. Escalera de líneas: probabilidad para cada línea vs su `ask` |
| Correlación | Misma partida/jugador → simulación conjunta (un solo Monte Carlo del partido). Partidos distintos → independencia razonable y se declara. Si no se puede estimar → **no se combina** o se marca AMARILLO |

**Validación:** backtest *walk-forward* (solo datos anteriores a cada fecha) y comparación de Brier/log-loss **contra el propio precio de Kalshi**. Una categoría solo puede producir selecciones VERDES si su modelo supera al mercado en el backtest; si no, queda marcada "modelo no validado" y como mucho AMARILLA.

**Valor esperado** por contrato comprado al `ask` *a*: `EV = p_modelo − a − comisión`. La comisión de Kalshi se calcula con su fórmula publicada (proporcional a P·(1−P)); la verificaré contra la documentación al implementar.

**Semáforo (configurable):** VERDE si EV ≥ umbral, modelo validado, datos completos, liquidez suficiente en el libro y sin información pendiente; AMARILLO si falta algo; ROJO si el EV desaparece o el contrato no está disponible.

## 5. Limitaciones reales (importantes)

1. **Ganar al mercado es difícil.** Es muy probable que muchos días no haya un parley válido, sobre todo al principio. El sistema lo dirá en lugar de inventar.
2. **iPhone:** Web Push funciona solo con la PWA añadida a la pantalla de inicio (iOS 16.4+). **No se puede personalizar el sonido** y Safari **no admite vibración** desde la web: se usará el sonido estándar del sistema. Esto solo se resuelve con una app nativa (requiere cuenta de desarrollador de Apple, 99 USD/año).
3. **GitHub Actions cron** tiene un mínimo de 5 min y suele retrasarse 5–20 min. El parley "2 h antes" se generará en una ventana de ~1h45–2h. El **modo en vivo tendrá resolución de ~5–15 minutos**, no segundo a segundo.
4. **Minutos gratis de GitHub Actions:** ilimitados si el repositorio es **público**; 2.000 min/mes si es privado (insuficiente para ejecutar cada 15 min). Público significa que el código y las predicciones serían visibles (los secretos no).
5. **Supabase gratis** pausa el proyecto tras 7 días sin actividad; las tareas automáticas lo mantienen activo.
6. APIs no oficiales (NBA, ESPN) pueden romperse; cada fuente tendrá estado visible en la app ("NBA: sin actualizar desde 14:05").
7. Fútbol: los props de jugador tendrán menos datos → la mayoría quedará AMARILLA.
8. La app **nunca ejecuta órdenes** en Kalshi; no necesita tu clave de trading.

## 6. Base de datos (resumen)

`sources_status`, `kalshi_markets` (snapshot de precios/libro), `events`, `teams`, `players`, `player_game_logs`, `injuries`, `model_runs` (versión del modelo, métricas), `predictions` (inmutable: precio, prob., justificación, fuentes, hora), `prediction_updates` (cambios posteriores, sin tocar la original), `parlays` (estado: borrador / publicado / sin parley), `live_opportunities`, `results`, `push_subscriptions`, `settings`.

## 7. Qué se puede construir de verdad

| Función | Viable | Nota |
|---|---|---|
| Lectura de todos los mercados deportivos de Kalshi, precio y libro | ✅ | Verificado |
| Modelos MLB / NFL / NBA | ✅ | NBA depende de fuentes no oficiales |
| Modelos fútbol equipos | ✅ | Props de jugador limitados |
| Parley diario con correlación | ✅ | |
| Combinada ejecutable en Kalshi | ⚠️ | Solo cuando exista combinada nativa para esas patas |
| Modo en vivo | ⚠️ | Resolución 5–15 min |
| Historial, ROI, Brier, calibración | ✅ | |
| "La IA aprende" | ⚠️ | Solo recalibración medible (p. ej. Platt/isotónica sobre resultados), mostrando métricas antes/después |
| Notificaciones en iPhone | ⚠️ | Sí, pero sin sonido personalizado ni vibración |
| Caja de regalo, tarjetas, calculadora, copiar | ✅ | |

## 8. Plan de etapas siguientes

2. Frontend PWA completo (con estados vacíos reales, sin datos inventados).
3. Recolectores + Supabase + Actions + push.
4. Motor estadístico + backtests (empezando por MLB/NFL/NBA moneyline y totales; props después).
5. Pruebas (unitarias del motor, de selección sin parley, de fuentes caídas, PWA en iPhone).
6. Entrega con guía de despliegue.

Cuentas gratuitas que tendrás que crear tú: GitHub, Supabase, Cloudflare (y opcionalmente football-data.org para la clave gratuita).
