"""Load bundled optical data; effective-medium mixing for the oxide film."""
import csv
import json
from functools import lru_cache
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[2] / "data"


def _read_csv(path, ncols):
    rows = []
    with open(path) as f:
        for row in csv.reader(f):
            if not row or row[0].startswith("#") or not row[0][0].isdigit():
                continue
            rows.append([float(x) for x in row[:ncols]])
    return np.array(rows)


@lru_cache(maxsize=1)
def lam_grid():
    """Master wavelength grid, nm (81 points, 380-780)."""
    return _read_csv(DATA / "colorimetry" / "cie1931_2deg_5nm.csv", 4)[:, 0]


@lru_cache(maxsize=None)
def nk(name):
    """Complex refractive index n+ik on the master grid. name in
    {steel_austenitic, steel_ferritic, fe2o3, fe3o4, cr2o3}."""
    arr = _read_csv(DATA / "nk" / f"{name}.csv", 3)
    return arr[:, 1] + 1j * arr[:, 2]


@lru_cache(maxsize=1)
def nk_1064():
    d = json.load(open(DATA / "nk" / "nk_1064.json"))
    return {k: v[0] + 1j * v[1] for k, v in d.items()}


@lru_cache(maxsize=1)
def cmfs():
    arr = _read_csv(DATA / "colorimetry" / "cie1931_2deg_5nm.csv", 4)
    return arr[:, 1:4]  # (81, 3)


@lru_cache(maxsize=None)
def illuminant(name):
    fn = {"D65": "d65_5nm.csv", "LED": "led_4000k_5nm.csv"}[name]
    return _read_csv(DATA / "colorimetry" / fn, 2)[:, 1]


SUBSTRATE = {"304": "steel_austenitic", "316": "steel_austenitic", "430": "steel_ferritic"}


def substrate_nk(material):
    return nk(SUBSTRATE[material])


def bruggeman(eps_list, fractions, n_iter=60):
    """Multi-component Bruggeman effective medium. eps_list: list of complex arrays
    (same shape); fractions: list of floats summing to 1. Fixed-point iteration
    (deterministic, mirrors 1:1 in JS)."""
    fr = np.array(fractions, dtype=float)
    fr = fr / fr.sum()
    e = sum(f * ep for f, ep in zip(fr, eps_list))  # volume-average start
    for _ in range(n_iter):
        num = sum(f * ep / (ep + 2 * e) for f, ep in zip(fr, eps_list))
        den = sum(f / (ep + 2 * e) for f, ep in zip(fr, eps_list))
        e = num / den
    return e


def oxide_mixture_nk(phases, porosity=0.0, at_1064=False):
    """Effective n+ik of the oxide film: Bruggeman mix of Cr2O3/Fe2O3/Fe3O4
    (+ air fraction for the porous variant). phases: dict of volume fractions."""
    if at_1064:
        table = nk_1064()
        comps = [table["cr2o3"], table["fe2o3"], table["fe3o4"]]
    else:
        comps = [nk("cr2o3"), nk("fe2o3"), nk("fe3o4")]
    fracs = [phases.get("cr2o3", 0.0), phases.get("fe2o3", 0.0), phases.get("fe3o4", 0.0)]
    eps = [np.asarray(c) ** 2 for c in comps]
    if porosity > 0:
        eps.append(np.ones_like(eps[0]))  # air
        fracs = [f * (1 - porosity) for f in fracs] + [porosity]
    e = bruggeman(eps, fracs)
    m = np.sqrt(e)
    # principal branch with positive imaginary part (absorbing medium convention)
    m = np.where(m.imag < 0, -m, m) if isinstance(m, np.ndarray) else (m if m.imag >= 0 else -m)
    return m
