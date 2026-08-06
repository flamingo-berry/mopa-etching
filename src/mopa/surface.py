"""Layer C (cont.): texture state - LIPSS grating and roughness."""
from dataclasses import dataclass

import numpy as np

from .energy import EnergyState
from .machine import LaserSettings, snap_pulse_width


@dataclass
class LipssState:
    period_um: float      # ~ laser wavelength for LSFL on steel
    coverage: float       # 0..1 area fraction; ns-LIPSS is marginal -> usually small
    orientation_deg: float  # grating vector direction; random-pol source -> follows scan
    dloa_deg: float       # dispersion of orientation (broadens diffracted spectrum)
    speculative: bool


def lipss_state(s: LaserSettings, es: EnergyState, regime_name: str) -> LipssState:
    """ns-LIPSS forms near ablation threshold with high pulse overlap; with the
    LYF-60W's random polarization, periodic melt/oxide ripples align with the
    hatch direction. Treated as speculative unless conditions are clearly met."""
    tau = snap_pulse_width(s.pulse_ns)
    near_threshold = 1.0 / (1.0 + np.exp(-(es.F_p - 2.0)))        # F_p ~ 2-8 J/cm2 window
    overlap = np.clip(es.phi_x, 0.0, 1.0) * np.clip(es.phi_y, 0.0, 1.0)
    short_pulse = 1.0 / (1.0 + np.exp((tau - 60.0) / 30.0))       # easier at short tau
    cov = 0.0
    if regime_name in ("oxide_color", "melt_texture"):
        cov = float(np.clip(0.55 * near_threshold * overlap * short_pulse
                            * np.tanh(es.N_eff / 30.0), 0.0, 0.5))
    return LipssState(
        period_um=1.03,                       # SPP-model LSFL at 1064 nm on steel
        coverage=cov,
        orientation_deg=s.hatch_angle_deg,    # grating lines along scan; vector normal to it
        dloa_deg=25.0,
        speculative=cov < 0.25,
    )


def roughness_Ra_um(s: LaserSettings, es: EnergyState) -> float:
    """Empirical response surface fit to published trends (Materials 18:5037,
    19:612): higher frequency -> smoother; larger interval & dose -> rougher."""
    base = 0.20
    f_term = (20.0 / max(s.freq_khz, 5.0)) ** 0.45
    int_term = (s.interval_mm / 0.02) ** 0.30 if s.interval_mm > 0 else 1.0
    dose_term = np.tanh(es.F_acc / 400.0) + 0.2
    Ra = base + 1.05 * f_term * np.clip(int_term, 0.3, 3.0) * dose_term
    return float(np.clip(Ra, 0.05, 2.5))
