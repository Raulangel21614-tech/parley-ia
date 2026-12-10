"""Modelos de equipo: ratings ofensivos/defensivos con decaimiento temporal + simulación Monte Carlo.

* 'normal'  (NBA, NFL): puntos de cada equipo ~ normal bivariante. Ratings por mínimos cuadrados ponderados con ridge.
* 'fight' (UFC): Elo + logística por peleador, ver fight_model.py.
* 'poisson' (fútbol, MLB): goles/carreras ~ Poisson (MLB: binomial negativa). Ratings por regresión de Poisson
  ponderada con ridge (Newton-Raphson). En fútbol se añade el ajuste rho de Dixon-Coles (1997): los marcadores
  bajos (0-0, 1-0, 0-1, 1-1) no son independientes; rho se estima por máxima verosimilitud ponderada.

Solo usa partidos ANTERIORES a `as_of` (sin filtración de información futura).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

import numpy as np

from .common import decay_weights, parse_ts

LEAGUE_PARAMS = {
    # kind, vida media del decaimiento (días), ridge, partidos efectivos mínimos por equipo, minutos de juego
    "nba": {"kind": "normal", "half_life": 40, "ridge": 3.0, "min_eff": 6, "periods": 4, "period_len": 12, "ot_len": 5},
    "nfl": {"kind": "normal", "half_life": 120, "ridge": 2.0, "min_eff": 4, "periods": 4, "period_len": 15, "ot_len": 10},
    "ufc": {"kind": "fight"},  # MMA: modelo propio en fight_model.py
    "mlb": {"kind": "negbin", "half_life": 60, "ridge": 6.0, "min_eff": 10, "periods": 9, "period_len": 1, "ties": "extra_innings"},
    "soccer": {"kind": "poisson", "half_life": 120, "ridge": 3.0, "min_eff": 5, "periods": 2, "period_len": 45, "ties": "draw"},
}
SOCCER = {"epl", "laliga", "seriea", "bundesliga", "ligue1", "ucl", "mls", "ligamx"}


def params_for(league: str) -> dict:
    return LEAGUE_PARAMS["soccer" if league in SOCCER else league]


@dataclass
class TeamModel:
    league: str
    as_of: datetime
    kind: str
    teams: list[str]
    mu: float = 0.0
    home: float = 0.0
    off: np.ndarray = field(default_factory=lambda: np.zeros(0))
    deff: np.ndarray = field(default_factory=lambda: np.zeros(0))
    sd: float = 0.0
    corr: float = 0.0
    dispersion: float | None = None   # k de la binomial negativa
    rho: float = 0.0                  # Dixon-Coles (solo fútbol): dependencia de marcadores bajos
    eff_games: dict = field(default_factory=dict)
    n_games: int = 0
    league_avg: float = 0.0

    # ---------------------------------------------------------------- predicción
    def idx(self, t: str) -> int | None:
        try:
            return self.teams.index(t)
        except ValueError:
            return None

    def has_data(self, home: str, away: str) -> bool:
        p = params_for(self.league)
        return all(self.eff_games.get(t, 0) >= p["min_eff"] for t in (home, away)) and self.idx(home) is not None and self.idx(away) is not None

    def expected(self, home: str, away: str, neutral: bool = False) -> tuple[float, float]:
        i, j = self.idx(home), self.idx(away)
        h = 0.0 if neutral else self.home
        if self.kind == "normal":
            return (self.mu + h + self.off[i] - self.deff[j], self.mu + self.off[j] - self.deff[i])
        return (float(np.exp(self.mu + h + self.off[i] - self.deff[j])), float(np.exp(self.mu + self.off[j] - self.deff[i])))

    def simulate(self, home: str, away: str, n: int, rng: np.random.Generator, neutral: bool = False,
                 remaining: float = 1.0, current: tuple[int, int] = (0, 0)) -> tuple[np.ndarray, np.ndarray]:
        """Marcadores finales simulados (local, visitante). `remaining` (0-1] y `current` permiten simular en vivo."""
        mh, ma = self.expected(home, away, neutral)
        p = params_for(self.league)
        ch, ca = current
        if self.kind == "normal":
            cov = np.array([[1, self.corr], [self.corr, 1]]) * (self.sd ** 2) * remaining
            draws = rng.multivariate_normal([mh * remaining, ma * remaining], cov, size=n)
            hs = np.maximum(0, np.rint(draws[:, 0] + ch))
            as_ = np.maximum(0, np.rint(draws[:, 1] + ca))
            # Prórroga: se simulan periodos extra hasta desempatar (NBA) o un gol de campo al ganador (NFL)
            for _ in range(4):
                tie = hs == as_
                if not tie.any():
                    break
                if self.league == "nfl":
                    win_home = rng.random(tie.sum()) < _p_home(mh, ma, self.sd)
                    hs[tie] += np.where(win_home, 3, 0)
                    as_[tie] += np.where(win_home, 0, 3)
                    break
                f = p["ot_len"] / (p["periods"] * p["period_len"])
                d = rng.multivariate_normal([mh * f, ma * f], cov / max(remaining, 1e-6) * f, size=int(tie.sum()))
                hs[tie] += np.maximum(0, np.rint(d[:, 0]))
                as_[tie] += np.maximum(0, np.rint(d[:, 1]))
            return hs, as_
        lam_h, lam_a = mh * remaining, ma * remaining
        if self.kind == "poisson" and self.rho and remaining >= 1.0 and current == (0, 0):
            # Antes del partido: se muestrea de la matriz de marcadores de Dixon-Coles (goles no independientes)
            mat = dc_matrix(lam_h, lam_a, self.rho)
            idx = rng.choice(mat.size, size=n, p=mat.ravel())
            hs, as_ = np.divmod(idx, mat.shape[1])
            return hs.astype(float), as_.astype(float)
        if self.kind == "negbin" and self.dispersion:
            k = self.dispersion
            hs = rng.poisson(rng.gamma(k, lam_h / k, size=n)) + ch
            as_ = rng.poisson(rng.gamma(k, lam_a / k, size=n)) + ca
        else:
            hs = rng.poisson(lam_h, size=n) + ch
            as_ = rng.poisson(lam_a, size=n) + ca
        ties = p.get("ties")
        tie = hs == as_
        if tie.any() and ties in ("ot_shootout", "extra_innings"):
            ph = mh / (mh + ma)
            win_home = rng.random(tie.sum()) < ph
            hs[tie] += win_home
            as_[tie] += ~win_home
        return hs.astype(float), as_.astype(float)

    def rating_table(self) -> dict:
        return {t: {"off": float(self.off[i]), "def": float(self.deff[i]), "eff_games": round(self.eff_games.get(t, 0), 1)}
                for i, t in enumerate(self.teams)}


def _p_home(mh, ma, sd):
    from math import erf, sqrt
    return 0.5 * (1 + erf((mh - ma) / (sd * sqrt(2) + 1e-9)))


# ---------------------------------------------------------------- ajuste
def fit(league: str, games: list[dict], as_of: datetime, window_days: int = 420, profiles: dict | None = None):
    p = params_for(league)
    if p["kind"] == "fight":
        from .fight_model import fit as fit_fight
        return fit_fight(league, games, as_of, profiles)
    as_of = parse_ts(as_of)
    rows = []
    for g in games:
        if g.get("status") != "final" or g.get("home_score") is None or g.get("away_score") is None:
            continue
        t = parse_ts(g["start_time"])
        age = (as_of - t).total_seconds() / 86400
        if age <= 0.1 or age > window_days:  # solo partidos ya terminados antes de as_of
            continue
        rows.append((g["home_team_id"], g["away_team_id"], float(g["home_score"]), float(g["away_score"]), age, bool(g.get("neutral_site"))))
    if len(rows) < 30:
        return None
    teams = sorted({r[0] for r in rows} | {r[1] for r in rows})
    ti = {t: i for i, t in enumerate(teams)}
    T = len(teams)
    w = decay_weights(np.array([r[4] for r in rows]), p["half_life"])
    eff = {t: 0.0 for t in teams}
    for r, wi in zip(rows, w):
        eff[r[0]] += wi
        eff[r[1]] += wi
    # Diseño: columnas [mu, home, off_0..off_T-1, def_0..def_T-1]; dos filas por partido
    n = len(rows)
    X = np.zeros((2 * n, 2 + 2 * T))
    y = np.zeros(2 * n)
    W = np.zeros(2 * n)
    for k, (h, a, hs, as_, _, neutral) in enumerate(rows):
        i, j = ti[h], ti[a]
        X[2 * k, 0] = 1; X[2 * k, 1] = 0 if neutral else 1; X[2 * k, 2 + i] = 1; X[2 * k, 2 + T + j] = -1
        X[2 * k + 1, 0] = 1; X[2 * k + 1, 2 + j] = 1; X[2 * k + 1, 2 + T + i] = -1
        y[2 * k], y[2 * k + 1] = hs, as_
        W[2 * k] = W[2 * k + 1] = w[k]
    pen = np.r_[0, 0, np.full(2 * T, p["ridge"])]
    m = TeamModel(league=league, as_of=as_of, kind=p["kind"], teams=teams, eff_games=eff, n_games=n)
    m.league_avg = float(np.average(y, weights=W))
    if p["kind"] == "normal":
        A = X.T @ (X * W[:, None]) + np.diag(pen)
        beta = np.linalg.solve(A, X.T @ (W * y))
        res = y - X @ beta
        m.mu, m.home, m.off, m.deff = beta[0], beta[1], beta[2:2 + T], beta[2 + T:]
        m.sd = float(np.sqrt(np.average(res ** 2, weights=W)))
        rh, ra = res[0::2], res[1::2]
        m.corr = float(np.clip(np.average(rh * ra, weights=w) / (m.sd ** 2), -0.5, 0.8))
    else:
        beta = np.zeros(X.shape[1])
        beta[0] = np.log(max(m.league_avg, 0.1))
        for _ in range(50):  # Newton-Raphson para Poisson ponderada con ridge
            eta = np.clip(X @ beta, -10, 10)
            mu_ = np.exp(eta)
            grad = X.T @ (W * (y - mu_)) - pen * beta
            H = X.T @ (X * (W * mu_)[:, None]) + np.diag(pen)
            step = np.linalg.solve(H, grad)
            beta += step
            if np.max(np.abs(step)) < 1e-7:
                break
        m.mu, m.home, m.off, m.deff = beta[0], beta[1], beta[2:2 + T], beta[2 + T:]
        mu_ = np.exp(X @ beta)
        if p["kind"] == "poisson":
            lam_h, lam_a = mu_[0::2], mu_[1::2]
            m.rho = fit_rho(y[0::2], y[1::2], lam_h, lam_a, w)
        if p["kind"] == "negbin":
            # Momentos: Var = mu + mu^2/k
            excess = np.average((y - mu_) ** 2 - mu_, weights=W)
            m2 = np.average(mu_ ** 2, weights=W)
            m.dispersion = float(np.clip(m2 / excess, 2.0, 200.0)) if excess > 0 else None
    return m


# ---------------------------------------------------------------- Dixon-Coles
MAX_GOALS = 10


def dc_tau(x, y, lam, mu, rho):
    """Factor de corrección de Dixon-Coles para los marcadores 0-0, 1-0, 0-1 y 1-1 (1 en el resto)."""
    x, y = np.asarray(x), np.asarray(y)
    t = np.ones(np.broadcast(x, y, lam, mu).shape)
    t = np.where((x == 0) & (y == 0), 1 - lam * mu * rho, t)
    t = np.where((x == 0) & (y == 1), 1 + lam * rho, t)
    t = np.where((x == 1) & (y == 0), 1 + mu * rho, t)
    t = np.where((x == 1) & (y == 1), 1 - rho, t)
    return t


def dc_matrix(lam: float, mu: float, rho: float) -> np.ndarray:
    """Probabilidad de cada marcador (local i, visitante j), i, j <= MAX_GOALS, con el ajuste rho. Suma 1."""
    from math import exp, factorial
    k = np.arange(MAX_GOALS + 1)
    ph = np.array([exp(-lam) * lam ** i / factorial(i) for i in k])
    pa = np.array([exp(-mu) * mu ** j / factorial(j) for j in k])
    mat = np.outer(ph, pa) * dc_tau(k[:, None], k[None, :], lam, mu, rho)
    mat = np.clip(mat, 0, None)
    return mat / mat.sum()


def fit_rho(hs, as_, lam, mu, w) -> float:
    """rho por máxima verosimilitud ponderada (búsqueda en rejilla fina; solo importan los marcadores bajos).
    Se limita a valores que mantienen todas las probabilidades positivas."""
    hs, as_, lam, mu, w = map(np.asarray, (hs, as_, lam, mu, w))
    low = (hs <= 1) & (as_ <= 1)
    if low.sum() < 20:
        return 0.0
    lim_hi = float(min(1.0, np.min(1 / np.maximum(lam * mu, 1e-9)))) - 1e-3
    lim_lo = float(max(-1.0, -np.min(1 / np.maximum(np.maximum(lam, mu), 1e-9)))) + 1e-3
    grid = np.linspace(max(-0.3, lim_lo), min(0.3, lim_hi), 121)
    ll = [np.sum(w[low] * np.log(np.clip(dc_tau(hs[low], as_[low], lam[low], mu[low], r), 1e-12, None))) for r in grid]
    return float(grid[int(np.argmax(ll))])
