"""M4: fit the six semi-empirical constants to observed patch colors.

Grid: the manufacturer LightBurn colour card (12 recipes) is the default
calibration target - the user marks it once and reports observed colors.
scipy least_squares on dE00 residuals, box bounds, LHS multi-starts.
The panel embeds an equivalent Nelder-Mead (physics.js fitCalib).
"""
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares
from scipy.stats import qmc

from . import color as CO
from .forward import Calib, DEFAULT_CALIB, asdict_calib, predict
from .machine import LaserSettings

DATA = Path(__file__).resolve().parents[2] / "data"

PARAM_ORDER = ["B", "T_A", "eta_heat", "porosity", "w_interference", "k_CrFe"]


def calibration_grid():
    """Default calibration settings: the colour-card recipes."""
    card = json.load(open(DATA / "anchors" / "lightburn_colour_card_60w.json"))
    return [(r["name"],
             LaserSettings(r["power_pct"], r["speed_mm_s"], r["freq_khz"],
                           r["pulse_ns"], r["interval_mm"], passes=r["passes"]))
            for r in card["recipes"]]


def _to_norm(c: Calib):
    u = []
    for k in PARAM_ORDER:
        lo, hi = Calib.RANGES[k]
        v = getattr(c, k)
        u.append((np.log(v) - np.log(lo)) / (np.log(hi) - np.log(lo)) if k == "B"
                 else (v - lo) / (hi - lo))
    return np.clip(np.array(u), 0.0, 1.0)


def _from_norm(u):
    kw = {}
    for i, k in enumerate(PARAM_ORDER):
        lo, hi = Calib.RANGES[k]
        kw[k] = (float(np.exp(np.log(lo) + u[i] * (np.log(hi) - np.log(lo))))
                 if k == "B" else float(lo + u[i] * (hi - lo)))
    return Calib(**kw)


@dataclass
class FitReport:
    calib: Calib
    mean_de00: float
    per_patch: list
    n_starts: int
    condition: float


def fit(observations, material="304", n_starts=8, seed=3):
    """observations: list of (LaserSettings, lab_observed[3]). Returns FitReport."""
    obs = [(s, np.asarray(lab, dtype=float)) for s, lab in observations]

    def residuals(u):
        c = _from_norm(np.clip(u, 0, 1))
        out = []
        for s, lab in obs:
            p = predict(s, material, c, angles=(0.0,))
            out.append(CO.delta_e00(p.lab_d65[0], lab))
        return np.array(out)

    starts = [_to_norm(DEFAULT_CALIB)]
    sampler = qmc.LatinHypercube(d=len(PARAM_ORDER), seed=seed)
    starts += list(sampler.random(n_starts - 1))
    best = None
    for u0 in starts:
        res = least_squares(residuals, u0, bounds=(0, 1), diff_step=0.03,
                            xtol=1e-3, ftol=1e-4, max_nfev=120)
        if best is None or res.cost < best.cost:
            best = res
    J = best.jac
    sv = np.linalg.svd(J, compute_uv=False)
    cond = float(sv[0] / max(sv[-1], 1e-12))
    per = residuals(best.x)
    return FitReport(_from_norm(best.x), float(np.mean(per)),
                     [round(float(x), 2) for x in per], n_starts, cond)
