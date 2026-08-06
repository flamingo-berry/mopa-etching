"""Layer B: analytic thermal model.

Decomposition (Biomed. Opt. Express 10:3030): peak temperature = quasi-steady
dwell heating (accumulation floor, tau-independent) + single-pulse spike
(depends on F_p and tau through the heated depth sqrt(a*tau)).

Regime boundaries use the Kromanis moving-source closed forms (AISI 304 constants).
Scale factors are absorbed by the calibratable constants (eta_heat here; B, T_A in oxide).
"""
import numpy as np

from . import constants as C
from .energy import EnergyState
from .machine import LaserSettings, snap_pulse_width


def absorptance(H_nm, A_oxidized=0.80):
    """Absorptivity at 1064 nm vs oxide thickness: cold steel 0.40 rising toward
    ~0.8 as oxide grows (self-consistent feedback, logistic in H)."""
    x = H_nm / 60.0
    return C.A_COLD + (A_oxidized - C.A_COLD) * (1.0 - np.exp(-x))


# Soft-saturation scale for temperature excursions. The 1-D conduction formulas
# ignore in-pulse losses (evaporative cooling, plume shielding, falling absorptance,
# lateral spread), which cap real excursions well below the naive linear estimate.
# dT_eff = dT/(1 + dT/DT_SAT) keeps monotonic sensitivity to (F_p, tau) instead of
# a hard clamp that would erase the pulse-width lever. Transparent hack; the oxide
# constants B/T_A are calibrated on top of it.
DT_SAT = 2400.0


def _soften(dT):
    return dT / (1.0 + dT / DT_SAT)


def peak_dT_single(F_p_Jcm2, tau_ns, A):
    """1-D surface temperature rise of a single pulse (raw, before softening):
    dT = 2*A*F/(rho*c*sqrt(pi*a*tau))."""
    F = F_p_Jcm2 * 1e4  # J/m2
    tau = tau_ns * 1e-9
    return 2.0 * A * F / (C.RHO * C.CP * np.sqrt(np.pi * C.DIFF * tau))


def dwell_dT(P_avg_W, w_um, v_mm_s, A, eta_heat):
    """Moving-source dwell heating: 1-D flux estimate over dwell t_d = 2w/v with a
    Peclet-number reduction for lateral diffusion (1-D overestimates once
    sqrt(4*a*t_d) ~ w)."""
    w = w_um * 1e-6
    v = max(v_mm_s * 1e-3, 1e-6)
    q = eta_heat * A * P_avg_W / (np.pi * w * w)      # absorbed flux W/m2
    t_d = 2.0 * w / v
    dT = 2.0 * q * np.sqrt(C.DIFF * t_d / np.pi) / C.KTH
    pe = v * w / (2.0 * C.DIFF)
    return dT / np.sqrt(1.0 + 4.0 / max(pe, 1e-3))    # slow scan -> strong 3-D spreading


def interpass_cooling(N_eff):
    """Crude multi-line reheat factor: overlapping hatch lines raise the floor."""
    return min(1.0 + 0.10 * np.log1p(N_eff / 10.0), 1.6)


def temperatures(s: LaserSettings, es: EnergyState, A, eta_heat):
    """(T_floor, T_peak) in K after soft saturation."""
    dT_dwell = dwell_dT(es.P_avg_W, es.w_um, s.speed_mm_s, A, eta_heat)
    tau = snap_pulse_width(s.pulse_ns)
    dT_pulse = peak_dT_single(es.F_p, tau, A) * eta_heat
    T_floor = C.T_AMB + _soften(dT_dwell * interpass_cooling(es.N_eff))
    T_peak = C.T_AMB + _soften(dT_dwell * interpass_cooling(es.N_eff) + dT_pulse)
    return T_floor, T_peak


def regime_thresholds(v_mm_s, w_um, A):
    """Kromanis closed forms: flux thresholds for surface melting / evaporation
    of a moving Gaussian source. Returns (q_melt, q_vap) in W/m2."""
    v = max(v_mm_s * 1e-3, 1e-6)
    d = 2 * w_um * 1e-6
    s_m = C.L_MELT / (C.CP * (C.T_MELT - C.T_AMB))
    s_v = (C.L_MELT + C.L_VAP) / (C.CP * (C.T_MELT - C.T_AMB))
    root = np.sqrt(np.pi * v / (C.DIFF * d))
    q_melt = (1 + s_m) * C.KTH * (C.T_MELT - C.T_AMB) / (2 * A) * root
    q_vap = (1 + s_v) * C.KTH * (C.T_VAP - C.T_AMB) / (2 * A) * root
    return q_melt, q_vap


REGIMES = ("no_effect", "oxide_color", "melt_texture", "engrave_ablate")


def ablation_fluence_Jcm2(tau_ns):
    """ns ablation threshold for steel, sqrt(tau) scaling anchored at
    ~15 J/cm2 (peak fluence) for 10 ns."""
    return 15.0 * np.sqrt(tau_ns / 10.0)


def regime(s: LaserSettings, es: EnergyState, A, T_floor=None, H_nm=None):
    """Classify from the model's own quantities: ablation gate on peak fluence
    (tau-scaled), sustained melt on the accumulation floor, visibility on H."""
    tau = snap_pulse_width(s.pulse_ns)
    if es.F_p > ablation_fluence_Jcm2(tau):
        return "engrave_ablate"
    # sustained gross melt grays the surface; transient melt films (floor slightly
    # above T_melt between pulses) still develop interference colors
    if T_floor is not None and T_floor > 1.15 * C.T_MELT:
        return "melt_texture"
    if H_nm is not None and H_nm < 15.0:
        return "no_effect"
    return "oxide_color"
