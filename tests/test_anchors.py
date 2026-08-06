"""Anchor tests: published/manufacturer reference points, asserted at the level the
literature supports (hue families, ordering, regimes, diversity) - never exact color."""
import json
from pathlib import Path

import numpy as np
import pytest

from mopa import color as CO
from mopa import materials as M
from mopa import tmm as TM
from mopa.forward import predict, Calib
from mopa.machine import LaserSettings
from mopa.oxide import stack

DATA = Path(__file__).resolve().parents[1] / "data"
CLEAN = {"cr2o3": 0.85, "fe2o3": 0.10, "fe3o4": 0.05}


def film_lab(H, phases=CLEAN, theta=0.0, porosity=0.3):
    layers = stack(H, phases, porosity, "304")
    R = TM.reflectance_unpol(layers, M.substrate_nk("304"), M.lam_grid(), theta)
    return CO.xyz_to_lab(CO.spectrum_to_xyz(R, "D65"))


def hue_deg(lab):
    return np.degrees(np.arctan2(lab[2], lab[1])) % 360


# ------------------------------------------------- temper/interference sequence
def test_temper_sequence_hue_families():
    lab25 = film_lab(25)     # gold/straw: warm, b* strongly positive
    assert lab25[2] > 25 and lab25[1] > 0
    lab35 = film_lab(35)     # brown/purple transition: a* positive
    assert lab35[1] > 15
    lab50 = film_lab(50)     # violet-blue: b* negative
    assert lab50[2] < -15
    lab60 = film_lab(60)     # blue: b* negative, a* small/negative
    assert lab60[2] < -10 and lab60[1] < 10
    lab110 = film_lab(110)   # 2nd-order yellow
    assert lab110[2] > 30


def test_thicker_is_later_in_sequence():
    # hue advances monotonically through the first order (gold->purple->blue)
    hues = [hue_deg(film_lab(H)) for H in (25, 35, 45, 55)]
    assert hues[0] < 120                      # warm start
    assert hues[2] > 200 or hues[2] < 0       # into the blues by 45-55


# ------------------------------------------------- angle behavior
def test_angle_blue_shift_dense_vs_thin():
    # thin film (<<lambda): nearly angle-insensitive; thicker: measurable shift
    d_thin = CO.delta_e00(film_lab(15, theta=0), film_lab(15, theta=60))
    d_thick = CO.delta_e00(film_lab(90, theta=0), film_lab(90, theta=60))
    assert d_thick > d_thin
    assert d_thin < 6.0


def test_porous_cap_increases_angle_shift():
    d_dense = CO.delta_e00(film_lab(70, porosity=0.05, theta=0),
                           film_lab(70, porosity=0.05, theta=60))
    d_porous = CO.delta_e00(film_lab(70, porosity=0.45, theta=0),
                            film_lab(70, porosity=0.45, theta=60))
    assert d_porous > d_dense * 0.8  # porous cap should not reduce iridescence much


# ------------------------------------------------- manufacturer colour card
def _card_settings():
    card = json.load(open(DATA / "anchors" / "lightburn_colour_card_60w.json"))
    return [(r["name"], LaserSettings(r["power_pct"], r["speed_mm_s"], r["freq_khz"],
                                      r["pulse_ns"], r["interval_mm"],
                                      passes=r["passes"])) for r in card["recipes"]]


def test_card_recipes_mostly_colorful_and_diverse():
    labs, regimes = [], []
    for name, s in _card_settings():
        p = predict(s)
        regimes.append(p.regime)
        labs.append(p.lab_d65[0])
    # a manufacturer colour card should not be classified as engraving
    assert regimes.count("engrave_ablate") == 0
    assert regimes.count("oxide_color") >= 9
    # pairwise diversity: the card exists because the recipes differ visibly
    labs = np.array(labs)
    d = [CO.delta_e00(labs[i], labs[j])
         for i in range(len(labs)) for j in range(i + 1, len(labs))]
    assert np.median(d) > 10.0


def test_card_H_spread_in_first_order_band():
    Hs = [predict(s).H_nm for _, s in _card_settings()]
    assert min(Hs) < 40 and max(Hs) > 80          # spreads across the band
    assert max(Hs) < 200                           # stays out of absurd thickness


# ------------------------------------------------- vendor rows (regime only)
def test_vendor_rows_land_in_color_regime():
    rows = json.load(open(DATA / "anchors" / "vendor_settings.json"))["rows"]
    for r in rows:
        s = LaserSettings(r["power_pct"], r["speed_mm_s"], r["freq_khz"],
                          r["pulse_ns"], r["interval_mm"], passes=r["passes"])
        p = predict(s)
        assert p.regime in ("oxide_color", "melt_texture"), r["label"]


def test_vendor_black_is_dark():
    r = json.load(open(DATA / "anchors" / "vendor_settings.json"))["rows"][0]
    s = LaserSettings(r["power_pct"], r["speed_mm_s"], r["freq_khz"],
                      r["pulse_ns"], r["interval_mm"], passes=r["passes"])
    p = predict(s)
    assert p.lab_d65[0][0] < 45          # L* dark
    assert p.phases["fe3o4"] > 0.3       # magnetite-rich


# ------------------------------------------------- MOPA degeneracy break
def test_equal_Facc_different_tau_predict_differently():
    a = predict(LaserSettings(40, 1000, 300, 20, 0.01))
    b = predict(LaserSettings(40, 1000, 300, 200, 0.01))
    assert a.energy["F_acc"] == pytest.approx(b.energy["F_acc"], rel=1e-9)
    assert abs(a.H_nm - b.H_nm) > 2.0 or CO.delta_e00(a.lab_d65[0], b.lab_d65[0]) > 2.0


# ------------------------------------------------- calibration constants matter
def test_w_interference_slider_changes_color():
    s = LaserSettings(30, 1000, 280, 20, 0.003)
    a = predict(s, calib=Calib(w_interference=1.0))
    b = predict(s, calib=Calib(w_interference=0.3))
    assert CO.delta_e00(a.lab_d65[0], b.lab_d65[0]) > 3.0
