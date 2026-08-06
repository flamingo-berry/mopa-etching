"""Input-space and output-space probing (milestones M1/M2).

Input probe: enumerate the valid (tau, f) region and its energy landscape.
Output probe: LHS sweep of the valid region -> mined preset library
(named colors + the four creative effects).
"""
import json

import numpy as np
from scipy.stats import qmc

from . import color as CO
from . import machine as MA
from .forward import DEFAULT_CALIB, predict, predict_batch
from .machine import LaserSettings


def input_space_report():
    """M1 deliverable: the reachable input region, per-waveform."""
    rows = []
    for tau in MA.TAUS:
        w = MA.WAVEFORMS[tau]
        rows.append({
            "tau_ns": tau,
            "f_range_khz": [1, w["fmax_khz"]],
            "cutoff_khz": w["f0_khz"],
            "E_max_mJ": w["E_max_mJ"],
            "collapse_zone_khz": [1, w["f0_khz"]],
            "confidence": w["confidence"],
        })
    return {
        "machine": MA.LYF,
        "waveforms": rows,
        "sliders": {
            "power_pct": [0, 100], "speed_mm_s": MA.LYF["speed_mm_s_range"],
            "freq_khz": [1, 4000], "pulse_ns": MA.TAUS,
            "interval_mm": [0.001, 0.5], "hatch_angle_deg": [0, 180],
            "passes": [1, 10], "defocus_mm": [-3, 3],
        },
    }


def sample_settings(n=8000, seed=7):
    """LHS over the valid region, pulse width stratified over all 16 waveforms."""
    sampler = qmc.LatinHypercube(d=5, seed=seed)
    u = sampler.random(n)
    out = []
    for i in range(n):
        tau = MA.TAUS[i % len(MA.TAUS)]
        fmin, fmax = MA.freq_bounds(tau)
        f0 = MA.cutoff_khz(tau)
        # sample frequency log-uniform between 0.5*f0 and fmax (mild collapse allowed)
        flo, fhi = max(fmin, 0.5 * f0), fmax
        f = float(np.exp(np.log(flo) + u[i, 0] * (np.log(fhi) - np.log(flo))))
        power = 10.0 + 70.0 * u[i, 1]
        speed = float(np.exp(np.log(100.0) + u[i, 2] * (np.log(4000.0) - np.log(100.0))))
        interval = float(np.exp(np.log(0.001) + u[i, 3] * (np.log(0.08) - np.log(0.001))))
        passes = 1 + int(u[i, 4] * 3)
        out.append(LaserSettings(round(power, 1), round(speed), round(f, 1), tau,
                                 round(interval, 4), passes=passes))
    return out


def output_sweep(n=8000, material="304", calib=DEFAULT_CALIB, seed=7):
    settings = sample_settings(n, seed)
    return predict_batch(settings, material, calib)


# ------------------------------------------------------------- preset mining
NAMED_TARGETS = {
    "gold": (65.0, 10.0, 45.0), "bronze": (48.0, 18.0, 30.0),
    "copper-red": (45.0, 32.0, 18.0), "purple": (42.0, 28.0, -28.0),
    "blue": (50.0, 0.0, -35.0), "teal": (65.0, -14.0, -12.0),
    "green": (62.0, -18.0, 18.0), "yellow-2nd": (74.0, -4.0, 48.0),
    "black": (22.0, 2.0, 2.0), "silver": (80.0, 0.0, 4.0),
}


def _jitter_ok(s_dict, target_lab, material, calib, tol=8.0):
    """Robustness: +/-5% jitter on power/speed/freq must not move color > tol."""
    base = LaserSettings(**{k: v for k, v in s_dict.items()})
    for scale in (0.95, 1.05):
        s2 = LaserSettings(**{**s_dict,
                              "power_pct": min(base.power_pct * scale, 100.0),
                              "speed_mm_s": base.speed_mm_s * scale,
                              "freq_khz": base.freq_khz * scale})
        if not MA.is_valid(s2):
            return False
        p2 = predict(s2, material, calib, angles=(0.0,))
        if CO.delta_e00(np.array(target_lab), p2.lab_d65[0]) > tol + 5.0:
            return False
    return True


def mine_presets(sweep, material="304", calib=DEFAULT_CALIB, top=3):
    presets = {}
    oxide = [r for r in sweep if r["regime"] == "oxide_color"]
    for name, target in NAMED_TARGETS.items():
        pool = sweep if name in ("black", "silver") else oxide
        scored = sorted(pool, key=lambda r: CO.delta_e00(np.array(target),
                                                         np.array(r["lab0"])))
        kept = []
        for r in scored[:40]:
            if _jitter_ok(r["settings"], r["lab0"], material, calib):
                kept.append({
                    "settings": r["settings"], "lab": r["lab0"], "srgb": r["srgb0"],
                    "H_nm": r["H_nm"], "regime": r["regime"],
                    "dE_to_target": round(CO.delta_e00(np.array(target),
                                                       np.array(r["lab0"])), 2),
                })
            if len(kept) >= top:
                break
        presets[name] = kept
    return presets


def creative_presets(sweep, material="304", calib=DEFAULT_CALIB):
    """The four 'above and beyond' effects."""
    out = {}
    oxide = [r for r in sweep if r["regime"] == "oxide_color"]

    # 1. angle-flip dual image: colorful fine-interval base; two interleaved fields
    #    at 0/90 deg act as crossed gratings -> image swap with viewing azimuth
    fine = [r for r in oxide if r["settings"]["interval_mm"] <= 0.006]
    fine.sort(key=lambda r: -float(np.hypot(r["lab0"][1], r["lab0"][2])))
    if fine:
        base = fine[0]
        out["angle_flip_dual_image"] = {
            "base_settings": base["settings"], "srgb": base["srgb0"],
            "field_A": {**base["settings"], "hatch_angle_deg": 0.0},
            "field_B": {**base["settings"], "hatch_angle_deg": 90.0},
            "notes": ("Mark image A with hatch angle 0 deg and image B interleaved at "
                      "90 deg, same parameters otherwise. Under diffuse light both fields "
                      "show the same color; under directional light the hatch grating "
                      "throws different spectral orders per azimuth, so rotating the part "
                      "90 deg swaps which image flashes. Keep interval <= 0.006 mm so the "
                      "hatch acts as a grating."),
        }

    # 2. iridescent gradient: choose the family whose H(P) sweep covers the first
    #    interference order over the WIDEST monotone power span (usable gray ramp)
    cands = sorted(oxide, key=lambda r: -float(np.hypot(r["lab0"][1], r["lab0"][2])))[:20]
    best_fs, best_stops, best_span = None, None, -1.0
    for fam in cands:
        fs = fam["settings"]
        stops = []
        for P in np.linspace(10, 80, 29):
            s = LaserSettings(**{**fs, "power_pct": round(float(P), 1)})
            p = predict(s, material, calib, angles=(0.0,))
            stops.append({"power_pct": round(float(P), 1), "H_nm": round(p.H_nm, 1),
                          "srgb": p.srgb["D65"][0].tolist(), "regime": p.regime})
        # longest run where H is nondecreasing, inside the color band, oxide regime
        run_start, best_lo, best_hi = 0, 0, 0
        for i in range(1, len(stops)):
            ok = (stops[i]["H_nm"] >= stops[i - 1]["H_nm"] - 1.0
                  and stops[i]["regime"] == "oxide_color"
                  and 15.0 <= stops[i]["H_nm"] <= 140.0)
            if not ok:
                run_start = i
            elif i - run_start > best_hi - best_lo:
                best_lo, best_hi = run_start, i
        span_P = stops[best_hi]["power_pct"] - stops[best_lo]["power_pct"]
        span_H = stops[best_hi]["H_nm"] - stops[best_lo]["H_nm"]
        score = span_P if span_H >= 50.0 else span_P * (span_H / 50.0) ** 2
        if score > best_span:
            best_span, best_fs, best_stops = score, fs, stops[best_lo:best_hi + 1]
    out["iridescent_gradient"] = {
        "base_settings": best_fs, "power_ramp": best_stops,
        "notes": ("Use bitmap mode with 'adjust power by gray level': map the image "
                  "gray ramp onto the power range below. Oxide thickness sweeps "
                  "continuously through the first interference order, giving a smooth "
                  "gold->purple->blue->cyan gradient instead of flat color fields."),
    }

    # 3. hidden watermark: pair metameric at near-normal, split at grazing/LED
    cands = sorted(oxide, key=lambda r: -float(np.hypot(r["lab0"][1], r["lab0"][2])))[:250]
    best, best_score = None, -1.0
    for i in range(len(cands)):
        for j in range(i + 1, len(cands)):
            a, b = cands[i], cands[j]
            d0 = CO.delta_e00(np.array(a["lab0"]), np.array(b["lab0"]))
            if d0 > 3.0:
                continue
            d75 = CO.delta_e00(np.array(a["lab75"]), np.array(b["lab75"]))
            score = d75 - 2.0 * d0
            if score > best_score:
                best, best_score = (a, b), score
    if best:
        a, b = best
        out["hidden_watermark"] = {
            "background": a["settings"], "watermark": b["settings"],
            "srgb": a["srgb0"],
            "dE_at_normal": round(CO.delta_e00(np.array(a["lab0"]), np.array(b["lab0"])), 2),
            "dE_at_75deg": round(CO.delta_e00(np.array(a["lab75"]), np.array(b["lab75"])), 2),
            "notes": ("Two parameter sets predicted to match under diffuse light viewed "
                      "near-normal (dE00 below ~3) but to separate strongly at grazing "
                      "angles: mark the logo background with set 1 and the watermark with "
                      "set 2 - the mark appears only when the part is tilted."),
        }

    # 4. metallic extremes
    darkest = min(sweep, key=lambda r: r["lab0"][0])
    smooth = [r for r in sweep if r["regime"] in ("melt_texture", "oxide_color")
              and r["H_nm"] < 25]
    mirror = min(smooth, key=lambda r: r["Ra_um"]) if smooth else None
    out["metallic_extremes"] = {
        "super_black": {"settings": darkest["settings"], "lab": darkest["lab0"],
                        "srgb": darkest["srgb0"], "regime": darkest["regime"]},
        "mirror_bright": ({"settings": mirror["settings"], "lab": mirror["lab0"],
                           "srgb": mirror["srgb0"], "Ra_um": mirror["Ra_um"]}
                          if mirror else None),
        "notes": ("Super-black: maximum absorbed dose + magnetite-rich surface "
                  "(light-trapping); strongest contrast background. Mirror-bright: "
                  "light remelt polish - high frequency, thin oxide, low roughness."),
    }
    return out
