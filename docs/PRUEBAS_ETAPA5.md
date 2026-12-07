# Pruebas – ETAPA 5 (7 dic 2026)

## Qué se probó

| Nivel | Cómo | Resultado |
|---|---|---|
| Unitarias: fuentes, vinculación y cálculos | `backend/tests/test_core.py` | ✅ |
| Unitarias: motor estadístico (verdad conocida) | `backend/tests/test_engine.py` | ✅ |
| Integración backend ↔ base de datos | `backend/tests/test_integration.py` contra `tests/fake_supabase.py` | ✅ |
| Ciclo real completo (Kalshi + ESPN de verdad → base local) | `parley.cli backfill` + `parley.cli cycle` | ✅ 2 114 contratos, 100 % vinculados, 1 979 analizados en ~49 s |
| PWA con los datos de ese ciclo | navegador, móvil 375×812 | ✅ todas las pantallas, sin errores de JavaScript |
| Camino “parley publicado” en la app | parley de PRUEBA publicado con el código real (libro simulado) | ✅ caja de regalo, tarjetas, explicación, calculadora y detalle |
| Backtest real contra Kalshi | `docs/BACKTEST_ETAPA4.md` | ✅ ejecutado: ningún modelo validado todavía |

Total: **44 pruebas automáticas**, todas pasan (`python -m pytest -q`). En GitHub se ejecutan con *Pruebas* (`tests.yml`).

### La base de datos local de pruebas (`backend/tests/fake_supabase.py`)
Imita la API de Supabase (PostgREST) leyendo las tablas **directamente de `supabase/*.sql`**, así que detecta:
columnas inexistentes, campos obligatorios vacíos, valores fuera de los permitidos (CHECK), números que no caben (`numeric(p,s)`),
enteros/booleanos/fechas inválidos, duplicados, el límite de 1 000 filas por respuesta, y el modelo de seguridad
(clave pública = solo lectura, sin ver suscripciones ni borradores; limpieza solo para el backend).

Para repetir la prueba completa en local:
```powershell
cd backend
.venv\Scripts\python tests\fake_supabase.py --port 54321 --state prueba.json
# en otra terminal:
$env:SUPABASE_URL="http://127.0.0.1:54321"; $env:SUPABASE_SERVICE_KEY="sb_secret_localtest"
.venv\Scripts\python -m parley.cli cycle
# y la app contra esa base:
powershell -ExecutionPolicy Bypass -File ..\tools\serve.ps1 -Port 8766 -TestBackend http://127.0.0.1:54321
```

## Errores encontrados y corregidos en esta etapa

1. **Modelo sin validar mostrado como oportunidad.** Con datos reales salían en AMARILLO contratos con “IA 87 %” frente a un precio de 54¢ (+31¢). El backtest demuestra que en esas discrepancias acierta el mercado. Ahora, si un modelo sin validar difiere más de 12 puntos del mercado, la selección es ROJA con el motivo explícito (`max_unvalidated_gap` en `config.yaml`, visible en Configuración). Amarillos: 1 036 → 849.
2. **Recuento de Análisis incorrecto.** Mostraba 500 evaluados cuando eran 1 979 (la app solo descargaba 500 filas y Supabase limita a 1 000). Ahora cuenta todas con paginación.
3. **Nombre repetido** (“Zach Charbonnet · Zach Charbonnet: 15+…”) en Análisis, En vivo, Historial y Parley.
4. **Filtro de fechas en la vinculación** (`and=(start_time.lte.…)`): la fecha lleva “:” y “.”, que PostgREST reserva dentro de operadores lógicos. Ahora va entre comillas.
5. **Vigilancia de precios**: la lista de tickers iba sin comillas y en una sola URL (podía superar el tamaño máximo). Ahora va por tandas de 100 y entre comillas.
6. **Permiso de limpieza en Supabase**: `prune_old_data()` quedaba ejecutable por el rol `authenticated` (Supabase lo concede por defecto). Revocado. La guía indica además desactivar el registro de usuarios.

## Lo que NO se ha podido probar (y por qué)

- **El SQL ejecutado en un Postgres real** (RLS real, funciones `security definer`): en este equipo no hay Postgres. Se probó la lógica con la imitación; se comprobará al ejecutarlo en tu Supabase (paso 2 de `docs/SETUP.md`).
- **Envío real de notificaciones a un iPhone**: requiere tus claves VAPID, la app instalada en tu iPhone y tu Supabase. El código de envío y la desactivación de suscripciones caducadas sí están probados con un servicio push simulado.
- **GitHub Actions y Cloudflare Pages**: requieren tus cuentas (ETAPA 6).
- **Un parley real publicado**: no existe todavía porque ningún modelo supera al mercado; el camino se probó con datos de prueba marcados como tales.
