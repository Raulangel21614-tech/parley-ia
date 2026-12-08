"""Modelo de peleas de MMA (UFC): Elo + regresión logística con datos reales del peleador.

1. Elo de cada peleador recorriendo en orden TODAS sus peleas UFC desde 2016 (ESPN), solo las anteriores
   a `as_of`. K = 80 en sus 5 primeras peleas (se ajusta rápido al debutante) y 32 después.
2. Probabilidad final = logística sobre:
     logit(prob. Elo) · diferencia de edad · diferencia de alcance · racha (últimas 3) ·
     experiencia (log nº de peleas) · inactividad (años desde la última pelea) · esquina (constante)
   Coeficientes ajustados con 5.899 peleas UFC reales (ESPN, 2016-2026).
   Prueba fuera de muestra (ajuste con peleas < 2022, evaluación con 1.899 peleas 2022-2026):
     acierto 62,8 % · log-loss 0,644 · Brier 0,226   (Elo solo: 0,671; moneda al aire: 0,693)
   Script de la prueba reproducible en docs/MMA_MODELO.md.
3. Esta prueba NO compara con el precio de Kalshi. Eso lo hace la validación semanal (validation.py);
   hasta que la supere, las selecciones de MMA no pueden ser VERDES (regla general de la app).
"""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime

import numpy as np

from .common import parse_ts

VERSION = "mma-1.0"
K_NEW, K_OLD, N_NEW = 80.0, 32.0, 5
MIN_FIGHTS = 2          # sin 2 peleas UFC en el historial no hay base para opinar (debutantes: sin análisis)
COEF = {"b0": 0.336, "elo": 0.4519, "age": -0.3606, "reach": 0.0903, "form3": 0.1951, "exp": -0.1579, "layoff": -0.1487}
TEST_METRICS = {"n": 1899, "accuracy": 0.628, "log_loss": 0.644, "brier": 0.2263, "log_loss_elo_only": 0.6706,
                "log_loss_coin": 0.6931, "train": "2016-2021", "test": "2022-2026"}


@dataclass
class FightModel:
    league: str
    as_of: datetime
    kind: str = "fight"
    rating: dict = field(default_factory=lambda: defaultdict(lambda: 1500.0))
    fights: dict = field(default_factory=lambda: defaultdict(int))
    last: dict = field(default_factory=dict)
    results: dict = field(default_factory=lambda: defaultdict(list))
    profiles: dict = field(default_factory=dict)
    n_games: int = 0

    def has_data(self, a: str, b: str) -> bool:
        return self.fights.get(a, 0) >= MIN_FIGHTS and self.fights.get(b, 0) >= MIN_FIGHTS

    def _profile(self, fid: str) -> dict:
        return self.profiles.get(fid.rsplit(":", 1)[-1]) or self.profiles.get(fid) or {}

    def age(self, fid: str, when: datetime) -> float | None:
        dob = self._profile(fid).get("dob")
        return (when - parse_ts(dob)).days / 365.25 if dob else None

    def reach(self, fid: str) -> float | None:
        r = self._profile(fid).get("reach")
        return float(r) if r else None

    def features(self, a: str, b: str, when: datetime | None = None) -> dict:
        when = parse_ts(when or self.as_of)
        p_elo = 1 / (1 + 10 ** (-(self.rating[a] - self.rating[b]) / 400))
        aa, ab = self.age(a, when), self.age(b, when)
        ra, rb = self.reach(a), self.reach(b)
        layoff = lambda f: (when - self.last[f]).days / 365 if f in self.last else 1.0
        return {"p_elo": p_elo, "elo": math.log(p_elo / (1 - p_elo)),
                "age": (aa - ab) / 5 if aa and ab else 0.0,
                "reach": (ra - rb) / 3 if ra and rb else 0.0,
                "form3": float(np.mean(self.results[a][-3:]) - np.mean(self.results[b][-3:])),
                "exp": math.log1p(self.fights[a]) - math.log1p(self.fights[b]),
                "layoff": layoff(a) - layoff(b),
                "_age": (aa, ab), "_reach": (ra, rb), "_layoff_days": (round(layoff(a) * 365), round(layoff(b) * 365))}

    def prob(self, a: str, b: str, when: datetime | None = None) -> tuple[float, dict]:
        """Probabilidad de que gane `a` (la esquina listada primero en ESPN) y los factores usados."""
        f = self.features(a, b, when)
        z = COEF["b0"] + sum(COEF[k] * f[k] for k in ("elo", "age", "reach", "form3", "exp", "layoff"))
        return float(1 / (1 + math.exp(-z))), f

    def simulate(self, home, away, n, rng, neutral=False, remaining=1.0, current=(0, 0), when=None):
        """Compatibilidad con el motor: 'marcador' 1-0 para el ganador de cada simulación."""
        p, _ = self.prob(home, away, when)
        w = rng.random(n) < p
        return w.astype(float), (~w).astype(float)

    def expected(self, home, away, neutral=False):
        p, _ = self.prob(home, away)
        return p, 1 - p

    def record(self, fid: str) -> tuple[int, int]:
        r = self.results.get(fid, [])
        return int(sum(r)), int(len(r) - sum(r))

    def rating_table(self) -> dict:
        return {t: {"elo": round(self.rating[t], 1), "fights": self.fights[t]} for t in self.fights}


def fit(league: str, games: list[dict], as_of: datetime, profiles: dict | None = None) -> FightModel | None:
    as_of = parse_ts(as_of)
    rows = sorted((g for g in games if g.get("status") == "final" and g.get("home_score") is not None
                   and g.get("away_score") is not None and parse_ts(g["start_time"]) < as_of),
                  key=lambda g: g["start_time"])
    if len(rows) < 100:
        return None
    m = FightModel(league=league, as_of=as_of, profiles=profiles or {})
    for g in rows:
        a, b = g["home_team_id"], g["away_team_id"]
        y = 1 if g["home_score"] > g["away_score"] else 0
        p = 1 / (1 + 10 ** (-(m.rating[a] - m.rating[b]) / 400))
        for f, s, pe in ((a, y, p), (b, 1 - y, 1 - p)):
            m.rating[f] += (K_NEW if m.fights[f] < N_NEW else K_OLD) * (s - pe)
            m.results[f].append(s)
            m.fights[f] += 1
            m.last[f] = parse_ts(g["start_time"])
    m.n_games = len(rows)
    return m
