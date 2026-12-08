import json, math, os, requests
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import numpy as np

D = os.path.dirname(__file__)
fights = json.load(open(os.path.join(D, "ufc_fights.json")))
PF = os.path.join(D, "ufc_profiles.json")
prof = json.load(open(PF)) if os.path.exists(PF) else {}
ids = sorted({f[1] for f in fights} | {f[2] for f in fights})
need = [i for i in ids if i not in prof]
print("fighters", len(ids), "to fetch", len(need))


def get(i):
    try:
        a = requests.get(f"https://sports.core.api.espn.com/v2/sports/mma/athletes/{i}", timeout=30).json()
        return i, {"dob": a.get("dateOfBirth"), "reach": a.get("reach"), "height": a.get("height")}
    except Exception:
        return i, None


with ThreadPoolExecutor(8) as ex:
    for i, p in ex.map(get, need):
        if p:
            prof[i] = p
json.dump(prof, open(PF, "w"))


def ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def build(k_new=80, k_old=32, n_new=5, min_f=2):
    R = defaultdict(lambda: 1500.0); N = defaultdict(int); last = {}; hist = defaultdict(list)
    X, Y, T = [], [], []
    for t, a, b, y in fights:
        td = ts(t)
        p_elo = 1 / (1 + 10 ** (-(R[a] - R[b]) / 400))
        if N[a] >= min_f and N[b] >= min_f:
            pa, pb = prof.get(a) or {}, prof.get(b) or {}
            def age(p):
                return (td - ts(p["dob"])).days / 365.25 if p.get("dob") else None
            aa, ab = age(pa), age(pb)
            ra, rb = pa.get("reach"), pb.get("reach")
            f3a = np.mean(hist[a][-3:]); f3b = np.mean(hist[b][-3:])
            layoff_a = (td - last[a]).days / 365 if a in last else 1; layoff_b = (td - last[b]).days / 365 if b in last else 1
            X.append([math.log(p_elo / (1 - p_elo)),
                      (aa - ab) / 5 if aa and ab else 0, 1 if (aa and ab) else 0,
                      (ra - rb) / 3 if ra and rb else 0,
                      f3a - f3b, math.log1p(N[a]) - math.log1p(N[b]), layoff_a - layoff_b])
            Y.append(y); T.append(t)
        for f, s in ((a, y), (b, 1 - y)):
            k = k_new if N[f] < n_new else k_old
            pe = p_elo if f == a else 1 - p_elo
            R[f] += k * (s - pe)
        N[a] += 1; N[b] += 1; last[a] = last[b] = td; hist[a].append(y); hist[b].append(1 - y)
    return np.array(X), np.array(Y), np.array(T)


def logit_fit(X, y, ridge=1.0):
    Xb = np.c_[np.ones(len(X)), X]; w = np.zeros(Xb.shape[1])
    for _ in range(50):
        p = 1 / (1 + np.exp(-Xb @ w))
        g = Xb.T @ (y - p) - ridge * np.r_[0, w[1:]]
        H = Xb.T @ (Xb * (p * (1 - p))[:, None]) + ridge * np.diag(np.r_[0, np.ones(len(w) - 1)])
        w += np.linalg.solve(H, g)
    return w


def ll(p, y):
    p = np.clip(p, 1e-3, 1 - 1e-3); return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


X, Y, T = build()
tr, te = T < "2022", T >= "2022"
names = ["elo_logit", "age_diff/5", "has_age", "reach_diff/3", "form3", "exp", "layoff"]
for cols in ([0], [0, 1, 2], [0, 3], [0, 1, 2, 3], [0, 1, 2, 3, 4, 5, 6]):
    w = logit_fit(X[tr][:, cols], Y[tr])
    p = 1 / (1 + np.exp(-(np.c_[np.ones(te.sum()), X[te][:, cols]] @ w)))
    print([names[c] for c in cols], "test logloss", round(ll(p, Y[te]), 4), "brier", round(float(np.mean((p - Y[te]) ** 2)), 4), "n", int(te.sum()), "w", np.round(w, 3).tolist())
w = logit_fit(X[:, [0, 1, 2, 3]], Y)
print("FULL fit coefs (elo,age,has_age,reach):", np.round(w, 4).tolist())

cols = [0, 1, 3, 4, 5, 6]
w = logit_fit(X[tr][:, cols], Y[tr])
p = 1 / (1 + np.exp(-(np.c_[np.ones(te.sum()), X[te][:, cols]] @ w)))
pe = 1 / (1 + np.exp(-X[te][:, 0]))
print("FINAL test (train<2022): logloss", round(ll(p, Y[te]), 4), "brier", round(float(np.mean((p - Y[te]) ** 2)), 4), "acc", round(float(np.mean((p > .5) == Y[te])), 3), "| elo puro", round(ll(pe, Y[te]), 4), "n", int(te.sum()))
print("FINAL coefs all data [b0, elo, age, reach, form3, exp, layoff]:", np.round(logit_fit(X[:, cols], Y), 4).tolist())
