"""Constraint engine for the OmTech LYF-60W (JPT M7-family 60 W MOPA).

Ground truth: OmTech LYF-60W manual V20240830 + JPT M7 waveform table
(data/machine/*.json, provenance recorded there).
"""
import json
from dataclasses import dataclass, field
from pathlib import Path

DATA = Path(__file__).resolve().parents[2] / "data" / "machine"
LYF = json.load(open(DATA / "lyf60w.json"))
_JPT = json.load(open(DATA / "jpt_m7_waveforms.json"))
WAVEFORMS = {w["tau_ns"]: w for w in _JPT["waveforms"]}
TAUS = sorted(WAVEFORMS)  # [2,4,...,500]

RATED_W = LYF["rated_power_W"]
W0_UM = LYF["spot_radius_um"]
ZR_MM = LYF["rayleigh_mm"]


@dataclass(frozen=True)
class LaserSettings:
    power_pct: float = 40.0
    speed_mm_s: float = 1000.0
    freq_khz: float = 300.0
    pulse_ns: float = 20.0          # snapped to a valid waveform internally
    interval_mm: float = 0.003      # LightBurn "Interval" = hatch line spacing
    hatch_angle_deg: float = 0.0
    passes: int = 1
    defocus_mm: float = 0.0
    hatch_angle2_deg: float | None = None  # second interleaved field (dual-hatch presets)


@dataclass
class Violation:
    kind: str      # "error" | "advisory" | "note"
    param: str
    message: str


def snap_pulse_width(ns):
    """Nearest valid M7 waveform. LightBurn accepts any number but the source
    only honors the discrete list (invalid values silently keep/snap waveform)."""
    return min(TAUS, key=lambda t: abs(t - ns))


def freq_bounds(tau_ns):
    """(f_min, f_max) kHz for a waveform; f0 (cut-off) is where rated power is reached."""
    w = WAVEFORMS[snap_pulse_width(tau_ns)]
    return 1.0, float(w["fmax_khz"])


def cutoff_khz(tau_ns):
    return float(WAVEFORMS[snap_pulse_width(tau_ns)]["f0_khz"])


def avg_power_W(power_pct, freq_khz, tau_ns):
    """Average power. Below cut-off f0 the source holds peak power constant so
    average power collapses linearly with f (JPT manual)."""
    f0 = cutoff_khz(tau_ns)
    p = (power_pct / 100.0) * RATED_W
    if freq_khz < f0:
        p *= freq_khz / f0
    return p


def pulse_energy_mJ(power_pct, freq_khz, tau_ns):
    return avg_power_W(power_pct, freq_khz, tau_ns) / max(freq_khz, 1e-9)  # W/kHz = mJ


def spot_radius_um(defocus_mm=0.0):
    return W0_UM * (1.0 + (defocus_mm / ZR_MM) ** 2) ** 0.5


def validate(s: LaserSettings):
    v = []
    tau = snap_pulse_width(s.pulse_ns)
    if abs(tau - s.pulse_ns) > 1e-9:
        v.append(Violation("note", "pulse_ns",
                 f"{s.pulse_ns:g} ns is not a valid M7 waveform; source will use {tau} ns "
                 "(LightBurn does not warn about this)"))
    fmin, fmax = freq_bounds(tau)
    if not (fmin <= s.freq_khz <= fmax):
        v.append(Violation("error", "freq_khz",
                 f"frequency {s.freq_khz:g} kHz outside [{fmin:g}, {fmax:g}] for {tau} ns"))
    f0 = cutoff_khz(tau)
    if s.freq_khz < f0:
        v.append(Violation("advisory", "freq_khz",
                 f"below cut-off {f0:g} kHz for {tau} ns: average power collapses to "
                 f"{100 * s.freq_khz / f0:.0f}% of the set value (peak power held constant)"))
    lo, hi = LYF["speed_mm_s_range"]
    if not (lo <= s.speed_mm_s <= hi):
        v.append(Violation("error", "speed_mm_s", f"speed outside [{lo}, {hi}] mm/s"))
    if not (0 <= s.power_pct <= 100):
        v.append(Violation("error", "power_pct", "power outside 0-100%"))
    elif s.power_pct > LYF["power_pct_life_warning"]:
        v.append(Violation("advisory", "power_pct",
                 "manual: sustained >80% power significantly shortens source life"))
    elif s.power_pct > LYF["power_pct_advisory"][1]:
        v.append(Violation("advisory", "power_pct", "manual advisory range is 10-75%"))
    if s.interval_mm <= 0:
        v.append(Violation("error", "interval_mm", "interval must be > 0"))
    if s.passes < 1:
        v.append(Violation("error", "passes", "passes must be >= 1"))
    if abs(s.defocus_mm) > 5:
        v.append(Violation("advisory", "defocus_mm", "defocus beyond +/-5 mm is far out of focus"))
    return v


def is_valid(s):
    return not any(x.kind == "error" for x in validate(s))
