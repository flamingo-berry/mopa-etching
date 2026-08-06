"""Layer A: exact energy bookkeeping."""
from dataclasses import dataclass

import numpy as np

from . import machine


@dataclass
class EnergyState:
    P_avg_W: float
    E_pulse_mJ: float
    F_p: float        # single-pulse peak fluence, J/cm2 (2E/(pi w0^2) Gaussian peak)
    F_acc: float      # accumulated areal dose, J/cm2 = P/(v*interval), f-independent
    p_um: float       # pulse pitch along scan line
    phi_x: float      # pulse overlap fraction along line (0..1, negative -> gaps)
    phi_y: float      # line overlap fraction
    N_x: float        # pulses per spot along the line
    N_eff: float      # 2-D effective pulses per point (incl. passes)
    w_um: float       # spot radius at the work surface (defocus applied)


def energy_state(s: machine.LaserSettings) -> EnergyState:
    tau = machine.snap_pulse_width(s.pulse_ns)
    P = machine.avg_power_W(s.power_pct, s.freq_khz, tau)
    E_mJ = machine.pulse_energy_mJ(s.power_pct, s.freq_khz, tau)
    w_um = machine.spot_radius_um(s.defocus_mm)
    w_cm = w_um * 1e-4
    E_J = E_mJ * 1e-3
    F_p = 2.0 * E_J / (np.pi * w_cm * w_cm)          # Gaussian peak fluence
    v_cm = s.speed_mm_s * 0.1
    dy_cm = s.interval_mm * 0.1
    F_acc = s.passes * P / max(v_cm * dy_cm, 1e-12)
    p_um = (s.speed_mm_s * 1000.0) / (s.freq_khz * 1000.0)  # um between pulses
    d_um = 2 * w_um
    phi_x = 1.0 - p_um / d_um
    phi_y = 1.0 - (s.interval_mm * 1000.0) / d_um
    N_x = max(d_um / p_um, 1e-9)
    lines = max(d_um / (s.interval_mm * 1000.0), 1.0)  # overlapping hatch lines per point
    N_eff = N_x * lines * s.passes
    return EnergyState(P, E_mJ, F_p, F_acc, p_um, phi_x, phi_y, N_x, N_eff, w_um)
