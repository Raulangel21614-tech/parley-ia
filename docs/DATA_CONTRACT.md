# Contrato de datos entre backend y PWA

Las tablas están en `supabase/schema.sql`. Este documento fija la forma de los campos JSON.
El backend (ETAPA 3/4) **debe** escribir exactamente esto; la PWA lo lee sin transformar.
Cualquier campo puede faltar: la PWA muestra "sin datos" y nunca rellena con valores inventados.

## `predictions.explanation`

```json
{
  "form": {
    "stat_label": "Puntos",
    "line": 24.5,
    "last5":  {"values": [28, 22, 31, 25, 19], "avg": 25.0, "hits": 3, "n": 5},
    "last10": {"avg": 26.1, "hits": 6, "n": 10},
    "last15": {"avg": 25.4, "hits": 9, "n": 15},
    "season": {"avg": 24.8, "hits": 21, "n": 38},
    "std_dev": 5.2,
    "minutes_avg_last10": 34.6,
    "minutes_std_last10": 2.1
  },
  "splits": {
    "home": {"avg": 26.3, "hits": 12, "n": 19},
    "away": {"avg": 23.2, "hits": 9,  "n": 19},
    "vs_opponent": {"avg": 27.0, "hits": 3, "n": 4, "seasons": "2023-2026"}
  },
  "team_context": [{"label": "Ritmo rival (pos/48)", "value": "101.3", "rank": "5º"}],
  "injuries": [
    {"player": "Nombre", "team": "SAS", "status": "Out", "certainty": "confirmed",
     "source": "NBA Official Injury Report", "as_of": "2026-12-13T18:30:00Z"}
  ],
  "lineup": {"status": "probable", "note": "Titular probable, sin confirmar", "source": "..."},
  "line_ladder": [
    {"line": 19.5, "ticker": "...", "ask": 0.78, "model_prob": 0.83, "ev": 0.03},
    {"line": 24.5, "ticker": "...", "ask": 0.49, "model_prob": 0.55, "ev": 0.04}
  ],
  "model": {
    "description": "Negativa binomial con shrinkage bayesiano; 20.000 simulaciones",
    "simulations": 20000,
    "brier_backtest": 0.214, "brier_market_backtest": 0.219, "n_backtest": 1840
  },
  "factors_for":     ["Promedia 26.1 en sus últimos 10", "..."],
  "factors_against": ["Rival top-5 en defensa", "..."],
  "confirmed": ["Juega: confirmado en informe oficial 18:30"],
  "pending":   ["Alineación titular no publicada"],
  "uncertainty": "Intervalo 90%: 0.49–0.61"
}
```

`certainty` ∈ `confirmed | probable | unknown`.

## `parlays.reasoning`

```json
{
  "why_combination": "Texto basado en datos...",
  "joint_explanation": "Eventos distintos sin jugadores compartidos: independencia razonable...",
  "uncertainty": "Prob. conjunta 0.47 (IC 90% 0.41–0.53)",
  "alternatives": [
    {"label": "Over 8.5 carreras NYY-BOS", "ticker": "...", "reason_rejected": "EV +0.4% (< 1% mínimo)"}
  ],
  "excluded_summary": {"evaluated": 412, "green": 3, "yellow": 27, "red": 382}
}
```

## `predictions.sources`

```json
[{"name": "MLB Stats API", "url": "https://statsapi.mlb.com/...", "fetched_at": "2026-12-13T17:02:00Z"}]
```
