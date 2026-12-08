"""Carga de configuración (config.yaml) y secretos (variables de entorno)."""
from __future__ import annotations

import os
import re
from functools import lru_cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent


@lru_cache(maxsize=1)
def config() -> dict:
    with open(ROOT / "config.yaml", encoding="utf-8") as f:
        return yaml.safe_load(f)


def env(name: str, required: bool = True, default: str | None = None) -> str | None:
    """Lee un secreto del entorno. Nunca se registra su valor."""
    val = os.environ.get(name, default)
    if val:  # tolera espacios, saltos de línea o comillas pegados por error alrededor del valor
        # URLs y claves nunca contienen espacios: se quitan también los del medio (copias que parten la línea)
        val = re.sub(r"\s+", "", val).strip('"\'') or None
    if required and not val:
        raise RuntimeError(f"Falta la variable de entorno {name} (configúrala en GitHub Secrets).")
    return val
