"""Layer D1: transfer-matrix reflectance for a thin-film stack on an absorbing
substrate at arbitrary incidence angle and polarization.

Characteristic-matrix formulation (vectorized over the wavelength grid).
Validated against analytic Fresnel and the sbyrnes321/tmm package (tests).
Mirrored function-for-function in emit/templates/physics.js.
"""
import numpy as np


def _cos_theta(N, n0_sin0):
    """Complex propagation angle cosine, Macleod convention N = n - ik.
    Branch: Im(N cos) <= 0 (decaying into absorbing media)."""
    s = n0_sin0 / N
    ct = np.sqrt(1.0 - s * s + 0j)
    flip = (N * ct).imag > 0
    return np.where(flip, -ct, ct)


def reflectance(layers, n_sub, lam_nm, theta0_deg, pol):
    """R(lambda) for stack: air / layers / substrate.

    layers: list of (n_complex array over lam, d_nm) with the PHYSICS convention
    n + ik (as bundled in data/nk). Internally conjugated to Macleod's N = n - ik,
    for which the characteristic-matrix formulas below are valid. Validated against
    the sbyrnes321/tmm package to 1e-12 (tests).
    """
    lam = np.asarray(lam_nm, dtype=float)
    th0 = np.deg2rad(theta0_deg)
    N_sub = np.conj(n_sub)
    n0 = np.ones_like(N_sub.real)
    n0_sin0 = n0 * np.sin(th0)

    def admittance(N, ct):
        return N * ct if pol == "s" else N / ct

    ct0 = np.cos(th0) * np.ones_like(N_sub.real)
    eta0 = admittance(n0, ct0)
    ct_s = _cos_theta(N_sub, n0_sin0)
    eta_sub = admittance(N_sub, ct_s)

    # start with substrate field vector [B, C] = [1, eta_sub]
    B = np.ones_like(N_sub)
    Cc = eta_sub.copy()
    for n, d in reversed(layers):
        N = np.conj(n) * np.ones_like(N_sub)
        ct = _cos_theta(N, n0_sin0)
        eta = admittance(N, ct)
        beta = 2.0 * np.pi * N * ct * d / lam
        cb, sb = np.cos(beta), np.sin(beta)
        B, Cc = cb * B + 1j * (sb / eta) * Cc, 1j * (eta * sb) * B + cb * Cc
    r = (eta0 * B - Cc) / (eta0 * B + Cc)
    return np.abs(r) ** 2


def reflectance_unpol(layers, n_sub, lam_nm, theta0_deg):
    return 0.5 * (reflectance(layers, n_sub, lam_nm, theta0_deg, "s")
                  + reflectance(layers, n_sub, lam_nm, theta0_deg, "p"))
