"""Utilidades del motor: pesos temporales, probabilidades de contratos y métricas."""
from __future__ import annotations

import math
from datetime import datetime, timezone

import numpy as np

RNG_SEED = 20261207


def rng(seed_extra: int = 0) -> np.random.Generator:
    # Semilla fija por contrato: resultados reproducibles y auditables
    return np.random.default_rng(RNG_SEED + seed_extra)


def parse_ts(s) -> datetime:
    if isinstance(s, datetime):
        return s if s.tzinfo else s.replace(tzinfo=timezone.utc)
    return datetime.fromisoformat(str(s).replace("Z", "+00:00"))


def decay_weights(ages_days: np.ndarray, half_life_days: float) -> np.ndarray:
    return np.power(0.5, np.asarray(ages_days, dtype=float) / half_life_days)


def strike_prob(values: np.ndarray, strike_type: str | None, floor: float | None, cap: float | None) -> float | None:
    """P(contrato SÍ) a partir de una muestra simulada de la variable que liquida el contrato."""
    v = np.asarray(values, dtype=float)
    st = (strike_type or "greater").lower()
    if st in ("greater", "above") and floor is not None:
        return float(np.mean(v > floor))
    if st in ("greater_or_equal", "at_least") and floor is not None:
        return float(np.mean(v >= floor))
    if st in ("less", "below") and cap is not None:
        return float(np.mean(v < cap))
    if st == "less_or_equal" and cap is not None:
        return float(np.mean(v <= cap))
    if st == "between" and floor is not None and cap is not None:
        return float(np.mean((v >= floor) & (v <= cap)))
    return None


def logit(p):
    p = np.clip(np.asarray(p, dtype=float), 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def sigmoid(x):
    return 1 / (1 + np.exp(-np.asarray(x, dtype=float)))


def brier(p, y) -> float:
    p, y = np.asarray(p, float), np.asarray(y, float)
    return float(np.mean((p - y) ** 2))


def log_loss(p, y) -> float:
    p = np.clip(np.asarray(p, float), 1e-4, 1 - 1e-4)
    y = np.asarray(y, float)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def calibration_bins(p, y, bins: int = 10) -> list[dict]:
    p, y = np.asarray(p, float), np.asarray(y, float)
    out = []
    for i in range(bins):
        lo, hi = i / bins, (i + 1) / bins
        m = (p >= lo) & (p < hi if i < bins - 1 else p <= hi)
        if m.sum():
            out.append({"bin_low": lo, "bin_high": hi, "n": int(m.sum()), "mean_pred": float(p[m].mean()), "freq": float(y[m].mean())})
    return out


def wilson_interval(p: float, n: int, z: float = 1.645) -> tuple[float, float]:
    """Intervalo aproximado (90%) para una probabilidad estimada con n simulaciones/observaciones efectivas."""
    if n <= 0:
        return 0.0, 1.0
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, c - h), min(1.0, c + h)
