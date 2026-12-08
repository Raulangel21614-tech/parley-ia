import json, math, os, requests
from collections import defaultdict

CACHE = os.path.join(os.path.dirname(__file__), "ufc_fights.json")
if os.path.exists(CACHE):
    fights = json.load(open(CACHE))
else:
    fights = []
    for y in range(2016, 2027):
        r = requests.get("https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard", params={"dates": str(y), "limit": 1000}, timeout=90).json()
        for e in r.get("events", []):
            for c in e.get("competitions", []):
                cs = sorted(c.get("competitors", []), key=lambda x: x.get("order", 9))
                if len(cs) != 2 or (c.get("status") or {}).get("type", {}).get("state") != "post":
                    continue
                w = [x.get("winner") for x in cs]
                if w.count(True) != 1:
                    continue
                fights.append((c.get("date") or e["date"], cs[0]["id"], cs[1]["id"], 1 if w[0] else 0))
    fights.sort()
    json.dump(fights, open(CACHE, "w"))
print("fights", len(fights), fights[0][0], fights[-1][0])


def run(k_new, k_old, n_new, min_f, scale=400, test_from="2022"):
    R = defaultdict(lambda: 1500.0); N = defaultdict(int)
    ll = br = n = 0; base = 0
    for t, a, b, y in fights:
        p = 1 / (1 + 10 ** (-(R[a] - R[b]) / scale))
        if t >= test_from and N[a] >= min_f and N[b] >= min_f:
            q = min(max(p, 1e-3), 1 - 1e-3)
            ll += -(y * math.log(q) + (1 - y) * math.log(1 - q)); br += (p - y) ** 2; n += 1
        for f, s in ((a, y), (b, 1 - y)):
            k = k_new if N[f] < n_new else k_old
            pe = p if f == a else 1 - p
            R[f] += k * (s - pe)
        N[a] += 1; N[b] += 1
    return ll / n, br / n, n


for args in [(32, 32, 0, 2), (48, 24, 4, 2), (64, 32, 4, 2), (80, 40, 3, 2), (100, 50, 3, 2), (64, 32, 4, 3), (80, 40, 3, 3), (120, 60, 3, 2), (80, 32, 5, 2)]:
    ll, br, n = run(*args)
    print(args, f"logloss {ll:.4f} brier {br:.4f} n={n}")
print("coin flip logloss", math.log(2))
