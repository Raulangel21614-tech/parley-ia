"""Catálogo de ligas: fuente de datos de cada una."""

# league -> (fuente, ruta ESPN "deporte/liga", deporte interno, tiene informe de lesiones en ESPN)
LEAGUES = {
    "nba":        {"source": "espn", "path": "basketball/nba",        "sport": "basketball", "injuries": True,  "label": "NBA"},
    "nfl":        {"source": "espn", "path": "football/nfl",          "sport": "football",   "injuries": True,  "label": "NFL"},
    "nhl":        {"source": "espn", "path": "hockey/nhl",            "sport": "hockey",     "injuries": True,  "label": "NHL"},
    "epl":        {"source": "espn", "path": "soccer/eng.1",          "sport": "soccer",     "injuries": False, "label": "Premier League"},
    "laliga":     {"source": "espn", "path": "soccer/esp.1",          "sport": "soccer",     "injuries": False, "label": "LaLiga"},
    "seriea":     {"source": "espn", "path": "soccer/ita.1",          "sport": "soccer",     "injuries": False, "label": "Serie A"},
    "bundesliga": {"source": "espn", "path": "soccer/ger.1",          "sport": "soccer",     "injuries": False, "label": "Bundesliga"},
    "ligue1":     {"source": "espn", "path": "soccer/fra.1",          "sport": "soccer",     "injuries": False, "label": "Ligue 1"},
    "ucl":        {"source": "espn", "path": "soccer/uefa.champions", "sport": "soccer",     "injuries": False, "label": "Champions League"},
    "mls":        {"source": "espn", "path": "soccer/usa.1",          "sport": "soccer",     "injuries": False, "label": "MLS"},
    "ligamx":     {"source": "espn", "path": "soccer/mex.1",          "sport": "soccer",     "injuries": False, "label": "Liga MX"},
    "mlb":        {"source": "mlb",  "path": None,                    "sport": "baseball",   "injuries": False, "label": "MLB"},
}

# Nombres que usa Kalshi y que no se parecen al nombre de ESPN (normalizados, en minúsculas).
# Ampliar cuando match_note indique "partido no encontrado" para un partido que sí existe.
KALSHI_NAME_ALIASES = {
    "bilbao": "athletic club",
    "athletic bilbao": "athletic club",
    "sabah masazir": "sabah fk",
    "man city": "manchester city",
    "man united": "manchester united",
    "psg": "paris saint germain",
    "atletico": "atletico madrid",
    "spurs": "tottenham hotspur",
    "wolves": "wolverhampton wanderers",
}

# Diferencias conocidas entre abreviaturas de ESPN y los códigos que usa Kalshi en sus tickers.
ESPN_TO_KALSHI_ABBR = {
    "nba": {"GS": "GSW", "NY": "NYK", "SA": "SAS", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS", "PHO": "PHX"},
    "nfl": {"WSH": "WAS", "JAX": "JAC"},
    "nhl": {"TB": "TBL", "NJ": "NJD", "LA": "LAK", "SJ": "SJS", "UTAH": "UTA"},
}
