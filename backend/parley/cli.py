"""python -m parley.cli stats-cesta --budget 19200   # vigila las cestas de Stats IA durante esos segundos"""
from __future__ import annotations

import argparse
import logging

from . import stats_cesta


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    p = argparse.ArgumentParser(prog="parley")
    p.add_argument("task", choices=["stats-cesta"])
    p.add_argument("--budget", type=int, default=1500, help="segundos de vigilancia")
    stats_cesta.watch(p.parse_args().budget / 60)


if __name__ == "__main__":
    main()
