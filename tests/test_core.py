"""Core layer tests: machine constraints, energy identities, TMM, colorimetry."""
import numpy as np
import pytest

from mopa import color as CO
from mopa import machine as MA
from mopa import materials as M
from mopa import tmm as TM
from mopa.energy import energy_state
from mopa.machine import LaserSettings


# ---------------------------------------------------------------- machine (M1)
def test_waveform_snap_and_card_quirk():
    # LightBurn colour card uses 8/10/55 ns; none are valid M7 waveforms
    assert MA.snap_pulse_width(8) == 9
    assert MA.snap_pulse_width(10) == 9
    assert MA.snap_pulse_width(55) == 60
    assert MA.snap_pulse_width(20) == 20
    notes = [v for v in MA.validate(LaserSettings(pulse_ns=8)) if v.param == "pulse_ns"]
    assert notes and notes[0].kind == "note"


def test_manual_envelope():
    assert MA.LYF["rated_power_W"] == 60.0
    assert MA.TAUS[0] == 2 and MA.TAUS[-1] == 500          # manual: 2-500 ns
    assert max(w["fmax_khz"] for w in MA.WAVEFORMS.values()) == 4000  # manual: <=4000 kHz
    errs = [v for v in MA.validate(LaserSettings(speed_mm_s=8000)) if v.kind == "error"]
    assert errs  # manual: max 7000 mm/s


def test_cutoff_power_collapse():
    # below cut-off f0, average power collapses linearly (JPT: peak power held)
    f0 = MA.cutoff_khz(150)
    assert MA.avg_power_W(100, f0, 150) == pytest.approx(60.0)
    assert MA.avg_power_W(100, f0 / 2, 150) == pytest.approx(30.0)
    adv = [v for v in MA.validate(LaserSettings(freq_khz=30, pulse_ns=150))
           if "cut-off" in v.message]
    assert adv


def test_power_advisories():
    v = MA.validate(LaserSettings(power_pct=85))
    assert any("80%" in x.message for x in v)


# ---------------------------------------------------------------- energy (A)
def test_energy_identities():
    s = LaserSettings(power_pct=50, speed_mm_s=1000, freq_khz=300, pulse_ns=20,
                      interval_mm=0.01)
    es = energy_state(s)
    assert es.P_avg_W == pytest.approx(30.0)
    assert es.E_pulse_mJ == pytest.approx(0.1)
    assert es.p_um == pytest.approx(1000.0 / 300.0, rel=1e-6)
    # F_acc independent of frequency (the degeneracy MOPA breaks via tau/F_p)
    es2 = energy_state(LaserSettings(power_pct=50, speed_mm_s=1000, freq_khz=600,
                                     pulse_ns=20, interval_mm=0.01))
    assert es.F_acc == pytest.approx(es2.F_acc, rel=1e-9)
    assert es.F_p != pytest.approx(es2.F_p)


def test_defocus_grows_spot():
    assert MA.spot_radius_um(0.0) == pytest.approx(32.0)
    assert MA.spot_radius_um(2.1) == pytest.approx(32.0 * np.sqrt(2), rel=1e-6)


# ---------------------------------------------------------------- TMM (D)
def test_tmm_bare_substrate_fresnel():
    n_sub = M.substrate_nk("304")
    R = TM.reflectance([], n_sub, M.lam_grid(), 0.0, "s")
    r_analytic = np.abs((1 - n_sub) / (1 + n_sub)) ** 2
    assert np.allclose(R, r_analytic, atol=1e-12)


def test_tmm_vs_reference_package():
    ref_tmm = pytest.importorskip("tmm")
    rng = np.random.default_rng(1)
    lam = np.array([420.0, 550.0, 680.0])
    for _ in range(40):
        n1 = complex(1.3 + 2.5 * rng.random(), 2.5 * rng.random())
        n2 = complex(1.3 + 2.5 * rng.random(), 2.5 * rng.random())
        ns = complex(1.0 + 3 * rng.random(), 1 + 4 * rng.random())
        d1, d2 = 200 * rng.random(), 300 * rng.random()
        th = 75 * rng.random()
        for pol in "sp":
            mine = TM.reflectance([(np.full(3, n1), d1), (np.full(3, n2), d2)],
                                  np.full(3, ns), lam, th, pol)
            ref = [ref_tmm.coh_tmm(pol, [1, n1, n2, ns], [np.inf, d1, d2, np.inf],
                                   np.deg2rad(th), L)["R"] for L in lam]
            assert np.allclose(mine, ref, atol=1e-9)


def test_tmm_r_bounded():
    n_sub = M.substrate_nk("304")
    for H in (10, 60, 150, 400):
        from mopa.oxide import stack
        layers = stack(H, {"cr2o3": .6, "fe2o3": .3, "fe3o4": .1}, 0.3, "304")
        for th in (0, 30, 60, 80):
            R = TM.reflectance_unpol(layers, n_sub, M.lam_grid(), th)
            assert np.all(R >= 0) and np.all(R <= 1.0 + 1e-9)


# ---------------------------------------------------------------- color (E)
def test_white_point_d65():
    xyz = CO.white_xyz("D65")
    x = xyz[0] / xyz.sum()
    y = xyz[1] / xyz.sum()
    assert x == pytest.approx(0.3127, abs=2e-3)
    assert y == pytest.approx(0.3290, abs=2e-3)
    assert xyz[1] == pytest.approx(100.0, abs=1e-6)


def test_delta_e00_sharma_pairs():
    cases = [
        ((50.0, 2.6772, -79.7751), (50.0, 0.0, -82.7485), 2.0425),
        ((50.0, 3.1571, -77.2803), (50.0, 0.0, -82.7485), 2.8615),
        ((50.0, 2.8361, -74.0200), (50.0, 0.0, -82.7485), 3.4412),
        ((50.0, 2.5000, 0.0), (61.0, -5.0, 29.0), 22.8977),
    ]
    for lab1, lab2, expect in cases:
        assert CO.delta_e00(np.array(lab1), np.array(lab2)) == pytest.approx(expect, abs=1e-3)


def test_srgb_gray_for_flat_spectrum():
    R = 0.5 * np.ones(len(M.lam_grid()))
    rgb, oog = CO.xyz_to_srgb(CO.spectrum_to_xyz(R, "D65"))
    assert not oog
    assert np.max(rgb) - np.min(rgb) < 0.02  # neutral gray under its own white
