"""M4 gate: synthetic round-trip - a perturbed Calib generates observations;
the fit must recover a model that matches them closely and improve holdout."""
import numpy as np
import pytest

from mopa import calibrate
from mopa import color as CO
from mopa.forward import Calib, DEFAULT_CALIB, predict


TRUE = Calib(B=3.1e-6, T_A=24500.0, eta_heat=0.72, porosity=0.22,
             w_interference=0.62, k_CrFe=1.25)


def _observations(settings, calib, noise=0.0, seed=0):
    rng = np.random.default_rng(seed)
    obs = []
    for _, s in settings:
        p = predict(s, "304", calib, angles=(0.0,))
        lab = p.lab_d65[0] + noise * rng.normal(size=3)
        obs.append((s, lab))
    return obs


def test_synthetic_roundtrip_noiseless():
    grid = calibrate.calibration_grid()
    obs = _observations(grid, TRUE)
    rep = calibrate.fit(obs, n_starts=4)
    assert rep.mean_de00 < 2.0, rep.per_patch


def test_noisy_fit_still_improves_holdout():
    grid = calibrate.calibration_grid()
    train, hold = grid[:9], grid[9:]
    obs = _observations(train, TRUE, noise=1.5, seed=1)
    rep = calibrate.fit(obs, n_starts=4)

    def holdout_err(calib):
        errs = []
        for _, s in hold:
            truth = predict(s, "304", TRUE, angles=(0.0,)).lab_d65[0]
            got = predict(s, "304", calib, angles=(0.0,)).lab_d65[0]
            errs.append(CO.delta_e00(truth, got))
        return float(np.mean(errs))

    assert holdout_err(rep.calib) < holdout_err(DEFAULT_CALIB)


def test_condition_number_reported():
    grid = calibrate.calibration_grid()[:6]
    obs = _observations(grid, TRUE)
    rep = calibrate.fit(obs, n_starts=2)
    assert rep.condition > 0
