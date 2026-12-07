# Backtest real – ETAPA 4 (7 dic 2026)

Datos reales: resultados de ESPN desde el 1 oct 2025 y el precio de Kalshi (vela horaria) **2 h antes** de cada partido ya liquidado, últimos 75 días (45 en props).
Validación: calibración apilada `logit p = a + b·logit(modelo) + c·logit(mercado)` con validación cruzada en orden temporal.
Regla para validar: log-loss fuera de muestra mejor que el mercado en más de 0,002, al menos 120 casos fuera de muestra y z_b ≥ 2.

| Mercado | n | Brier modelo | Brier Kalshi | Log-loss CV apilado | Log-loss CV Kalshi | z_b | ROI simulado | Validado |
|---|---|---|---|---|---|---|---|---|
| NBA ganador | 297 | 0,220 | 0,207 | 0,623 | 0,609 | 0,23 | −2,8 % | No |
| NBA hándicap | 91 | 0,250 | 0,244 | 0,694 | 0,672 | 0,45 | −2,0 % | No |
| NBA total | 98 | 0,264 | 0,226 | 0,715 | 0,663 | −1,00 | +4,5 % (51 apuestas) | No |
| NBA puntos jugador | 300 | 0,251 | 0,239 | 0,682 | 0,673 | −0,82 | +1,4 % | No |
| NBA rebotes jugador | 300 | 0,251 | 0,242 | 0,680 | 0,678 | −0,73 | −0,6 % | No |
| NHL ganador | 300 | 0,233 | 0,223 | 0,627 | 0,636 | −1,13 | +6,1 % (124 apuestas) | No |
| NHL hándicap | 300 | 0,232 | 0,227 | 0,667 | 0,652 | −0,09 | −15,8 % | No |
| NHL total | 289 | 0,260 | 0,249 | 0,704 | 0,694 | −1,67 | −9,5 % | No |

## Conclusión

- **Ningún modelo supera al precio de Kalshi.** El mercado es más preciso que el modelo en todos los mercados probados.
- Los ROI positivos (NBA total, NHL ganador) **no son significativos**: el coeficiente del modelo es ≈0 o negativo (z_b < 2), así que esa ganancia procede del propio precio de mercado y del azar, no del modelo. No se usan para publicar.
- Consecuencia en la app: con las reglas actuales ninguna selección puede salir en VERDE y el parley diario mostrará «LA IA SIGUE ANALIZANDO. TODAVÍA NO HAY DOS OPORTUNIDADES CON SUFICIENTE VALOR.». Este es el comportamiento correcto, no un fallo.
- La validación se repite cada lunes (`validate.yml`) con los datos nuevos. Si algún modelo la supera, se marcará como validado en Estadísticas.
