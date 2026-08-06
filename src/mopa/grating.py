"""Layer D2: diffractive component - LIPSS grating + hatch-pitch grating."""
from dataclasses import dataclass

import numpy as np

from .surface import LipssState


@dataclass
class Order:
    m: int
    lam_nm: float     # wavelength diffracted from incidence alpha into view beta
    beta_deg: float


def diffracted_wavelengths(period_um, alpha_deg, beta_deg, orders=(1, 2)):
    """Grating equation m*lam = period*(sin(alpha)+sin(beta)). Returns visible hits."""
    out = []
    s = np.sin(np.deg2rad(alpha_deg)) + np.sin(np.deg2rad(beta_deg))
    for m in orders:
        lam = period_um * 1000.0 * s / m
        if 380.0 <= lam <= 780.0:
            out.append(Order(m, lam, beta_deg))
    return out


def fan(period_um, alpha_deg, m=1, n_beta=121):
    """(beta_deg, lam_nm) pairs across the viewing half-space for diagram rendering."""
    betas = np.linspace(-85, 85, n_beta)
    lams = np.array([period_um * 1000.0 *
                     (np.sin(np.deg2rad(alpha_deg)) + np.sin(np.deg2rad(b))) / m
                     for b in betas])
    ok = (lams >= 380) & (lams <= 780)
    return betas[ok], lams[ok]


def grating_overlay(lipss: LipssState, hatch_period_mm, alpha_deg, beta_deg, w_grating=1.0):
    """Directional-light color overlay for a view angle: which spectral colors the
    two gratings (LIPSS ~1.03 um; hatch pitch) throw toward the viewer, weighted.

    Returns list of (lam_nm, weight). Hatch grating: interval is usually 3-80 um ->
    orders are densely packed near specular -> broadband near-specular smear,
    modeled as low-weight white; only intervals < ~5 um give distinct color fans.
    """
    out = []
    if lipss.coverage > 1e-3:
        for o in diffracted_wavelengths(lipss.period_um, alpha_deg, beta_deg, (1, 2)):
            out.append((o.lam_nm, w_grating * lipss.coverage / o.m))
    p_um = hatch_period_mm * 1000.0
    if 0.4 <= p_um <= 5.0:
        for o in diffracted_wavelengths(p_um / 1000.0 * 1.0, alpha_deg, beta_deg,
                                        tuple(range(1, 9))):
            out.append((o.lam_nm, 0.35 * w_grating / o.m))
    return out
