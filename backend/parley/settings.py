"""Secretos (variables de entorno)."""
from __future__ import annotations

import os
import re


def env(name: str, required: bool = True, default: str | None = None) -> str | None:
    """Lee un secreto del entorno. Nunca se registra su valor."""
    val = os.environ.get(name, default)
    if val:  # tolera espacios, saltos de línea o comillas pegados por error alrededor del valor
        # URLs y claves nunca contienen espacios: se quitan también los del medio (copias que parten la línea)
        val = re.sub(r"\s+", "", val).strip('"\'') or None
    if required and not val:
        raise RuntimeError(f"Falta la variable de entorno {name} (configúrala en GitHub Secrets).")
    return val
