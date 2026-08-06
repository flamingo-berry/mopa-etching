"""Core layer tests: machine constraints, energy identities, TMM, colorimetry."""
import numpy as np
import pytest

from mopa import machine as MA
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
