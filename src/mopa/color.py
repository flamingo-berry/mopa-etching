"""Layer E: exact colorimetry. Spectrum -> XYZ -> sRGB / CIELAB, CIEDE2000."""
import numpy as np

from . import materials as M


def spectrum_to_xyz(R, illum_name="D65"):
    """R: reflectance on the master grid. Returns XYZ with Y of white = 100."""
    S = M.illuminant(illum_name)
    cmf = M.cmfs()
    k = 100.0 / np.sum(S * cmf[:, 1])
    return k * np.array([np.sum(S * R * cmf[:, i]) for i in range(3)])


def white_xyz(illum_name="D65"):
    return spectrum_to_xyz(np.ones(len(M.lam_grid())), illum_name)


_M_SRGB = np.array([
    [3.2406, -1.5372, -0.4986],
    [-0.9689, 1.8758, 0.0415],
    [0.0557, -0.2040, 1.0570],
])


def xyz_to_srgb(xyz, clip=True):
    """IEC 61966-2-1. xyz scaled Y_white=100. Returns (rgb 0..1, out_of_gamut)."""
    rgb_lin = _M_SRGB @ (np.asarray(xyz) / 100.0)
    oog = bool(np.any(rgb_lin < -0.003) or np.any(rgb_lin > 1.003))
    rgb_lin = np.clip(rgb_lin, 0.0, 1.0) if clip else rgb_lin
    rgb = np.where(rgb_lin <= 0.0031308, 12.92 * rgb_lin,
                   1.055 * np.power(np.maximum(rgb_lin, 1e-9), 1 / 2.4) - 0.055)
    return np.clip(rgb, 0.0, 1.0), oog


def xyz_to_lab(xyz, illum_name="D65"):
    wn = white_xyz(illum_name)
    x = np.asarray(xyz) / wn

    def f(t):
        d = 6.0 / 29.0
        return np.where(t > d**3, np.cbrt(t), t / (3 * d * d) + 4.0 / 29.0)

    fx, fy, fz = f(x)
    return np.array([116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)])


def delta_e00(lab1, lab2):
    """CIEDE2000 (Sharma et al. 2005 formulation)."""
    L1, a1, b1 = lab1
    L2, a2, b2 = lab2
    C1, C2 = np.hypot(a1, b1), np.hypot(a2, b2)
    Cb = 0.5 * (C1 + C2)
    G = 0.5 * (1 - np.sqrt(Cb**7 / (Cb**7 + 25.0**7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = np.hypot(a1p, b1), np.hypot(a2p, b2)
    h1p = np.degrees(np.arctan2(b1, a1p)) % 360 if (b1 != 0 or a1p != 0) else 0.0
    h2p = np.degrees(np.arctan2(b2, a2p)) % 360 if (b2 != 0 or a2p != 0) else 0.0
    dLp = L2 - L1
    dCp = C2p - C1p
    if C1p * C2p == 0:
        dhp = 0.0
    else:
        dh = h2p - h1p
        dhp = dh - 360 if dh > 180 else (dh + 360 if dh < -180 else dh)
    dHp = 2 * np.sqrt(C1p * C2p) * np.sin(np.radians(dhp) / 2)
    Lbp = 0.5 * (L1 + L2)
    Cbp = 0.5 * (C1p + C2p)
    if C1p * C2p == 0:
        hbp = h1p + h2p
    else:
        hs = h1p + h2p
        d = abs(h1p - h2p)
        hbp = (0.5 * (hs + 360) if hs < 360 else 0.5 * (hs - 360)) if d > 180 else 0.5 * hs
    T = (1 - 0.17 * np.cos(np.radians(hbp - 30)) + 0.24 * np.cos(np.radians(2 * hbp))
         + 0.32 * np.cos(np.radians(3 * hbp + 6)) - 0.20 * np.cos(np.radians(4 * hbp - 63)))
    dth = 30 * np.exp(-(((hbp - 275) / 25) ** 2))
    Rc = 2 * np.sqrt(Cbp**7 / (Cbp**7 + 25.0**7))
    Sl = 1 + 0.015 * (Lbp - 50) ** 2 / np.sqrt(20 + (Lbp - 50) ** 2)
    Sc = 1 + 0.045 * Cbp
    Sh = 1 + 0.015 * Cbp * T
    Rt = -np.sin(np.radians(2 * dth)) * Rc
    return float(np.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2
                         + Rt * (dCp / Sc) * (dHp / Sh)))


def wavelength_to_srgb(lam_nm):
    """Spectral color for rendering diffraction fans: monochromatic stimulus -> sRGB."""
    lam = M.lam_grid()
    R = np.exp(-0.5 * ((lam - lam_nm) / 8.0) ** 2)
    xyz = spectrum_to_xyz(R, "D65")
    if xyz[1] > 1e-6:
        xyz = xyz / xyz[1] * 60.0
    rgb, _ = xyz_to_srgb(xyz)
    return rgb
