# Modelo de peleas de MMA (UFC)

Mercados de Kalshi analizados: **KXUFCFIGHT** (ganador de cada pelea). Otros mercados de UFC (método,
asalto, a la distancia) no tenían contratos abiertos al añadirlo (dic-2026) y no se analizan.

## Datos (gratuitos, ESPN)
- Resultados: `site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard?dates=AAAA` → 5.899 peleas UFC 2016-2026
  con ganador (se excluyen empates y "sin resultado").
- Perfil del peleador: `sports.core.api.espn.com/v2/sports/mma/athletes/{id}` → fecha de nacimiento, alcance, altura.
- Foto: `a.espncdn.com/i/headshots/mma/players/full/{id}.png` (si no existe, la app muestra iniciales).

## Modelo
1. **Elo** recorriendo todas las peleas en orden (K = 80 en las 5 primeras peleas de cada peleador, 32 después).
2. **Regresión logística** con: logit(prob. Elo), diferencia de edad, diferencia de alcance, racha de las 3 últimas
   peleas, experiencia (log nº de peleas) e inactividad (años desde la última pelea) + constante (esquina listada primero).
3. Peleadores con menos de 2 peleas UFC en el historial: **no se analizan** (no hay base).

## Prueba fuera de muestra (sin precios de Kalshi)
Ajuste con peleas 2016-2021, evaluación con 1.899 peleas 2022-2026:

| Modelo | Log-loss | Brier | Acierto |
|---|---|---|---|
| Moneda al aire | 0,693 | 0,250 | 50 % |
| Solo Elo | 0,671 | 0,239 | — |
| Elo + edad + alcance + racha + experiencia + inactividad | **0,644** | **0,226** | **62,8 %** |

La edad es el factor que más aporta (el más joven gana más a menudo). Reproducible con
`tools/mma/1_descargar_y_elo.py` y `tools/mma/2_modelo_logistico.py`.

## Lo que esto NO demuestra
El precio de Kalshi ya recoge mucha de esta información. Mientras la validación semanal contra precios históricos
de Kalshi (`validation.py`, guardada en `model_metrics`) no demuestre que el modelo mejora al mercado, las selecciones
de MMA salen como mucho en **AMARILLO** y no entran en el parley diario. Tampoco se verifican pesajes ni cambios de
rival de última hora.

## Hockey
Retirado en dic-2026 a petición del usuario: no se recogen datos ni se analizan mercados de la NHL.
