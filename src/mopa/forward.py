"""Forward model composition: LaserSettings -> Prediction."""
from dataclasses import dataclass, field, asdict

import numpy as np

from . import color as CO
from . import constants as C
from . import materials as M
from . import oxide as OX
from . import surface as SF
from . import thermal as TH
from . import tmm as TM
from .energy import EnergyState, energy_state
from .machine import LaserSettings, snap_pulse_width, validate


@dataclass
class Calib:
    """The six semi-empirical constants (nominal, lo, hi used for uncertainty bands)."""
    B: float = C.B_DEFAULT               # oxide growth prefactor, m2/s
    T_A: float = C.TA_DEFAULT            # activation temperature, K
    eta_heat: float = C.ETA_HEAT_DEFAULT # residual-heat fraction
    porosity: float = 0.30               # air fraction of the porous cap
    w_interference: float = 0.75         # structural vs pigment mixing weight
    k_CrFe: float = 1.0                  # Cr/Fe phase partition scale

    RANGES = {
        "B": (3e-7, 8e-6), "T_A": (15000.0, 32000.0), "eta_heat": (0.4, 0.9),
        "porosity": (0.05, 0.55), "w_interference": (0.3, 1.0), "k_CrFe": (0.5, 1.8),
    }


DEFAULT_CALIB = Calib()
ANGLES = (0.0, 15.0, 30.0, 45.0, 60.0, 75.0)

# intrinsic pigment Lab of the oxide phases (literature: hematite red-brown,
# magnetite near-black, Cr2O3 slightly green-gray when thick)
_PIGMENT_LAB = {
    "cr2o3": np.array([55.0, -8.0, 10.0]),
    "fe2o3": np.array([42.0, 28.0, 30.0]),
    "fe3o4": np.array([18.0, 1.0, 0.0]),
}


@dataclass
class Prediction:
    settings: dict
    regime: str
    H_nm: float
    phases: dict
    T_floor_K: float
    T_peak_K: float
    A_1064: float
    energy: dict
    angles: tuple
    R: np.ndarray                 # (n_angles, n_lam) combined reflectance
    srgb: dict                    # {illum: (n_angles, 3)}
    lab_d65: np.ndarray           # (n_angles, 3)
    lipss: dict
    Ra_um: float
    warnings: list
    bands_de00: np.ndarray | None = None   # per-angle uncertainty radius


def _film_reflectance(H_nm, phases, porosity, material, angles):
    n_sub = M.substrate_nk(material)
    layers = OX.stack(H_nm, phases, porosity, material)
    return np.stack([TM.reflectance_unpol(layers, n_sub, M.lam_grid(), th)
                     for th in angles])


def predict(s: LaserSettings, material="304", calib: Calib = DEFAULT_CALIB,
            angles=ANGLES, with_bands=False) -> Prediction:
    es = energy_state(s)
    viols = validate(s)
    warnings = [f"[{v.kind}] {v.param}: {v.message}" for v in viols]

    # self-consistent absorptance: two-pass (cold -> grow -> re-evaluate -> regrow)
    A = C.A_COLD
    H = 0.0
    T_floor = T_peak = C.T_AMB
    for _ in range(2):
        T_floor, T_peak = TH.temperatures(s, es, A, calib.eta_heat)
        dose = OX.thermal_dose(s, es, T_floor, T_peak, calib.T_A)
        H = OX.oxide_thickness_nm(dose, calib.B)
        A = float(TH.absorptance(H))

    reg = TH.regime(s, es, A, T_floor=T_floor, H_nm=H)
    if reg == "no_effect":
        H = min(H, 3.0)
    phases = OX.phase_fractions(T_peak, snap_pulse_width(s.pulse_ns), calib.k_CrFe)
    lip = SF.lipss_state(s, es, reg)
    Ra = SF.roughness_Ra_um(s, es)

    R = _film_reflectance(H, phases, calib.porosity, material, angles)
    if reg == "melt_texture":
        R = 0.6 * R + 0.08     # remelt scatters and desaturates
    if reg == "engrave_ablate":
        R = 0.25 * R + 0.05    # deep gray

    srgb = {}
    lab65 = []
    w = calib.w_interference
    pig = sum(f * _PIGMENT_LAB[k] for k, f in phases.items())
    for illum in ("D65", "LED"):
        rows = []
        for i, th in enumerate(angles):
            xyz = CO.spectrum_to_xyz(R[i], illum)
            lab_f = CO.xyz_to_lab(xyz, illum)
            lab = w * lab_f + (1 - w) * pig
            if illum == "D65":
                lab65.append(lab)
            rows.append(_lab_to_srgb(lab, illum))
        srgb[illum] = np.array(rows)
    lab65 = np.array(lab65)

    pred = Prediction(
        settings=asdict(s), regime=reg, H_nm=float(H), phases=phases,
        T_floor_K=float(T_floor), T_peak_K=float(T_peak), A_1064=A,
        energy=asdict(es), angles=tuple(angles), R=R, srgb=srgb, lab_d65=lab65,
        lipss=asdict(lip), Ra_um=Ra, warnings=warnings,
    )
    if with_bands:
        pred.bands_de00 = _bands(s, material, calib, angles, lab65)
    return pred


def _lab_to_srgb(lab, illum):
    """Lab -> XYZ -> sRGB under the given illuminant white."""
    L, a, b = lab
    wn = CO.white_xyz(illum)
    fy = (L + 16) / 116
    fx = fy + a / 500
    fz = fy - b / 200

    def finv(t):
        d = 6.0 / 29.0
        return np.where(t > d, t**3, 3 * d * d * (t - 4.0 / 29.0))

    xyz = wn * finv(np.array([fx, fy, fz]))
    rgb, _ = CO.xyz_to_srgb(xyz)
    return rgb


def _bands(s, material, calib, angles, lab_ref):
    """One-at-a-time propagation of calib ranges -> per-angle max dE00 radius."""
    radius = np.zeros(len(angles))
    for name, (lo, hi) in Calib.RANGES.items():
        for val in (lo, hi):
            c2 = Calib(**{**asdict_calib(calib), name: val})
            p2 = predict(s, material, c2, angles, with_bands=False)
            for i in range(len(angles)):
                d = CO.delta_e00(lab_ref[i], p2.lab_d65[i])
                radius[i] = max(radius[i], d)
    return radius


def asdict_calib(c: Calib):
    return {"B": c.B, "T_A": c.T_A, "eta_heat": c.eta_heat,
            "porosity": c.porosity, "w_interference": c.w_interference,
            "k_CrFe": c.k_CrFe}


def predict_batch(settings_list, material="304", calib=DEFAULT_CALIB,
                  angles=(0.0, 45.0, 75.0)):
    """Lightweight batch: returns list of dicts for sweeps/mining."""
    out = []
    for s in settings_list:
        p = predict(s, material, calib, angles)
        out.append({
            "settings": p.settings, "regime": p.regime, "H_nm": p.H_nm,
            "lab0": p.lab_d65[0].tolist(), "lab45": p.lab_d65[1].tolist(),
            "lab75": p.lab_d65[2].tolist(),
            "srgb0": p.srgb["D65"][0].tolist(), "srgb45": p.srgb["D65"][1].tolist(),
            "phases": p.phases, "T_peak": p.T_peak_K, "Ra_um": p.Ra_um,
            "lipss_cov": p.lipss["coverage"],
        })
    return out
