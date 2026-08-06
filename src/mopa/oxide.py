"""Layer C (semi-empirical): oxide growth, phase mix, effective optical stack.

Wagner/Arrhenius growth integrated over the pulse train; phase partition between
Cr2O3 (transparent interference), Fe2O3 (red/brown pigment) and Fe3O4 (darkening)
as smooth functions of peak temperature and pulse width. All constants here are
either calibratable (forward.Calib) or tuned against published anchors - this layer
is the honest weak link and is presented as such in the UI.
"""
import numpy as np

from . import constants as C
from .energy import EnergyState
from .machine import LaserSettings, snap_pulse_width


def thermal_dose(s: LaserSettings, es: EnergyState, T_floor, T_peak, T_A):
    """Sum of exp(-T_A/T)*dt over the effective pulse train at one surface point.
    Each pulse: spike of ~1.5*tau at T_peak + inter-pulse dwell at T_floor."""
    tau_s = snap_pulse_width(s.pulse_ns) * 1e-9
    n = min(es.N_eff, 2000.0)
    t_between = 1.0 / (s.freq_khz * 1e3)
    spike = 1.5 * tau_s * np.exp(-T_A / max(T_peak, C.T_AMB + 1.0))
    dwell = 0.5 * t_between * np.exp(-T_A / max(T_floor, C.T_AMB + 1.0))
    return n * (spike + dwell)


def oxide_thickness_nm(dose_s, B):
    """Wagner parabolic: H = sqrt(2*B*dose). B in m2/s, returns nm."""
    return np.sqrt(max(2.0 * B * dose_s, 0.0)) * 1e9


def phase_fractions(T_peak, tau_ns, k_CrFe=1.0):
    """Volume fractions {cr2o3, fe2o3, fe3o4}, smooth and summing to 1.

    Physics encoded: short pulses concentrate heat in a thin layer (hot, fast,
    far-from-equilibrium) -> Fe-rich spinel/magnetite, darker; long pulses heat
    deeper and gentler -> Cr-rich diffusive oxide, cleaner interference colors.
    Very high T_peak -> magnetite regardless (blackening). k_CrFe (calibratable)
    scales the Cr <-> Fe balance.
    """
    tau_term = 1.0 / (1.0 + np.exp(-(np.log(tau_ns / 30.0)) * 1.2))   # 0(short)..1(long)
    heat = np.clip((T_peak - 1100.0) / 900.0, 0.0, 2.0)               # 0 mild .. 2 extreme
    f_mag = np.clip(0.10 + 0.45 * np.tanh(max(heat - 0.9, 0.0) * 1.6), 0.0, 0.85)
    cr_base = (0.25 + 0.5 * tau_term) * k_CrFe
    f_cr = np.clip(cr_base * (1.0 - f_mag), 0.05, 0.9)
    f_he = max(1.0 - f_mag - f_cr, 0.02)
    tot = f_cr + f_he + f_mag
    return {"cr2o3": f_cr / tot, "fe2o3": f_he / tot, "fe3o4": f_mag / tot}


def stack(H_nm, phases, porosity, material):
    """Optical layer stack top-down for the TMM:
    [porous cap (30% of H, oxide+air EMA), dense oxide (70% of H), substrate].
    Returns list of (nk_array_or_None, thickness_nm); None nk = substrate handled
    by caller. Reconciles measured total thickness vs optical thickness."""
    from . import materials as M
    H_dense = 0.70 * H_nm
    H_cap = 0.30 * H_nm
    layers = []
    if H_cap > 0.5:
        layers.append((M.oxide_mixture_nk(phases, porosity=porosity), H_cap))
    if H_dense > 0.5:
        layers.append((M.oxide_mixture_nk(phases, porosity=0.0), H_dense))
    return layers
