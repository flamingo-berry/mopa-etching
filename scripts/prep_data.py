"""One-time data preparation: build all bundled data files from sources.

Sources:
- refractiveindex.info database clone at /tmp/ridb (Karlsson austenitic/ferritic steel,
  Querry Fe2O3-o, Querry Fe3O4)
- colour-science package (CIE 1931 2-deg CMFs, D65 SPD, CIE LED-B4 SPD)
- HORIBA SE40 app note anchors for Cr2O3 (Tauc-Lorentz single oscillator,
  n(632.8nm)=2.462, k~0 below gap, Eg=2.85 eV)
- LightBurn Colour Card (manufacturer) parsed at /tmp/colorcard_all.json
- JPT M7 datasheet table + OmTech LYF-60W manual (transcribed, provenance noted)
"""
import json
import numpy as np
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
LAM = np.arange(380.0, 781.0, 5.0)  # 81-point master grid, nm

# ---------------------------------------------------------------- nk tables
def parse_ri_yaml(path):
    """Minimal parser for refractiveindex.info 'tabulated nk' YAML."""
    lines = Path(path).read_text().splitlines()
    rows, in_data = [], False
    for ln in lines:
        if "data: |" in ln:
            in_data = True
            continue
        if in_data:
            parts = ln.split()
            if len(parts) == 3:
                try:
                    rows.append([float(p) for p in parts])
                except ValueError:
                    in_data = False
            elif ln.strip() and not ln.startswith(" "):
                in_data = False
    arr = np.array(rows)  # columns: lambda_um, n, k
    return arr


def resample_nk(arr, lam_nm):
    lam_um = lam_nm / 1000.0
    n = np.interp(lam_um, arr[:, 0], arr[:, 1])
    k = np.interp(lam_um, arr[:, 0], arr[:, 2])
    return n, k


def write_nk_csv(name, lam_nm, n, k, source):
    p = DATA / "nk" / f"{name}.csv"
    with open(p, "w") as f:
        f.write(f"# {source}\n")
        f.write("lambda_nm,n,k\n")
        for L, nn, kk in zip(lam_nm, n, k):
            f.write(f"{L:.1f},{nn:.6f},{kk:.6f}\n")
    print("wrote", p.name)


RIDB = Path("/tmp/ridb/database/data")
SOURCES = {
    "steel_austenitic": (RIDB / "other/alloys/stainless steel/nk/Karlsson-austenitic.yml",
                         "Karlsson & Ribbing 1982, austenitic stainless (use for 304/316)"),
    "steel_ferritic": (RIDB / "other/alloys/stainless steel/nk/Karlsson-ferritic.yml",
                       "Karlsson & Ribbing 1982, ferritic stainless (use for 430)"),
    "fe2o3": (RIDB / "main/Fe2O3/nk/Querry-o.yml", "Querry 1985, hematite ordinary ray"),
    "fe3o4": (RIDB / "main/Fe3O4/nk/Querry.yml", "Querry 1985, magnetite"),
}

nk_1064 = {}
for name, (path, src) in SOURCES.items():
    arr = parse_ri_yaml(path)
    n, k = resample_nk(arr, LAM)
    write_nk_csv(name, LAM, n, k, src)
    n64, k64 = resample_nk(arr, np.array([1064.0]))
    nk_1064[name] = [round(float(n64[0]), 4), round(float(k64[0]), 4)]

# Cr2O3 via single Tauc-Lorentz oscillator (HORIBA SE40 anchors).
def tauc_lorentz(E, A, E0, C, Eg, eps_inf=1.0):
    E = np.asarray(E, dtype=float)
    eps2 = np.where(
        E > Eg,
        A * E0 * C * (E - Eg) ** 2 / (((E**2 - E0**2) ** 2 + C**2 * E**2) * np.maximum(E, 1e-9)),
        0.0,
    )
    # Kramers-Kronig for eps1 (numerical principal value on a dense grid)
    Ed = np.linspace(0.01, 12.0, 6000)
    e2d = np.where(
        Ed > Eg,
        A * E0 * C * (Ed - Eg) ** 2 / (((Ed**2 - E0**2) ** 2 + C**2 * Ed**2) * Ed),
        0.0,
    )
    eps1 = np.empty_like(E)
    for i, e in enumerate(E):
        integrand = Ed * e2d / np.where(np.abs(Ed**2 - e**2) < 1e-6, np.inf, Ed**2 - e**2)
        eps1[i] = eps_inf + (2 / np.pi) * np.trapezoid(integrand, Ed)
    return eps1, eps2


def cr2o3_nk(lam_nm, A):
    E = 1239.842 / lam_nm
    e1, e2 = tauc_lorentz(E, A=A, E0=4.0, C=1.6, Eg=2.85)
    eps = e1 + 1j * e2
    m = np.sqrt(eps)
    return m.real, m.imag


# tune A so n(632.8 nm) = 2.462
lo, hi = 20.0, 400.0
for _ in range(40):
    mid = 0.5 * (lo + hi)
    n633 = cr2o3_nk(np.array([632.8]), mid)[0][0]
    if n633 < 2.462:
        lo = mid
    else:
        hi = mid
A_fit = 0.5 * (lo + hi)
n_cr, k_cr = cr2o3_nk(LAM, A_fit)
write_nk_csv("cr2o3", LAM, n_cr, k_cr,
             f"Tauc-Lorentz synthesis (A={A_fit:.2f}, E0=4.0, C=1.6, Eg=2.85 eV) "
             "anchored to HORIBA SE40: n=2.462@632.8nm, k~0 below gap")
n64, k64 = cr2o3_nk(np.array([1064.0]), A_fit)
nk_1064["cr2o3"] = [round(float(n64[0]), 4), round(float(k64[0]), 4)]
json.dump(nk_1064, open(DATA / "nk" / "nk_1064.json", "w"), indent=1)
print("wrote nk_1064.json:", nk_1064)

# ---------------------------------------------------------------- colorimetry
import colour

cmfs = colour.MSDS_CMFS["CIE 1931 2 Degree Standard Observer"].copy().align(
    colour.SpectralShape(380, 780, 5))
d65 = colour.SDS_ILLUMINANTS["D65"].copy().align(colour.SpectralShape(380, 780, 5))
led = colour.SDS_ILLUMINANTS["LED-B4"].copy().align(colour.SpectralShape(380, 780, 5))

with open(DATA / "colorimetry" / "cie1931_2deg_5nm.csv", "w") as f:
    f.write("# CIE 1931 2-deg standard observer CMFs (colour-science export)\n")
    f.write("lambda_nm,xbar,ybar,zbar\n")
    for L, row in zip(cmfs.wavelengths, cmfs.values):
        f.write(f"{L:.0f},{row[0]:.6f},{row[1]:.6f},{row[2]:.6f}\n")
for name, sd, note in [("d65_5nm", d65, "CIE D65"),
                       ("led_4000k_5nm", led, "CIE LED-B4 (~4000K LED shop light)")]:
    with open(DATA / "colorimetry" / f"{name}.csv", "w") as f:
        f.write(f"# {note} SPD (colour-science export)\n")
        f.write("lambda_nm,S\n")
        for L, v in zip(sd.wavelengths, sd.values):
            f.write(f"{L:.0f},{v:.6f}\n")
print("wrote colorimetry tables")

# ---------------------------------------------------------------- machine
lyf60w = {
    "model": "OmTech LYF-60W",
    "source": "OmTech LYF-60W manual V20240830 (user upload) + JPT M7 family datasheet",
    "rated_power_W": 60.0,
    "wavelength_nm": 1064.0,
    "pulse_ns_range": [2, 500],
    "freq_khz_range": [1, 4000],
    "speed_mm_s_range": [1, 7000],
    "power_pct_range": [0, 100],
    "power_pct_advisory": [10, 75],
    "power_pct_life_warning": 80,
    "field_mm": [175, 175],
    "f_theta_mm": 254.0,
    "beam_diameter_mm": 7.0,
    "M2": 1.3,
    "spot_radius_um": 32.0,
    "rayleigh_mm": 2.1,
    "max_depth_single_pass_mm": 0.07,
    "min_line_width_mm": 0.15,
    "notes": [
        "spot radius computed: w0 = 2*M2*lambda*f/(pi*D) ~ 32 um (not published by OmTech)",
        "manual focus only; defocus modeled as w(z)=w0*sqrt(1+(z/zR)^2)",
    ],
}
json.dump(lyf60w, open(DATA / "machine" / "lyf60w.json", "w"), indent=1)

# JPT M7 waveform table. max PRF + 60W cut-off from JPT YDFLP-E-60-M7-M-R manual
# (Table 5 via ManualsLib); rows 13/20/30 ns flagged lower confidence (image extraction).
wf = [
    # tau_ns, fmax_khz, f0_khz(cutoff, 60W), confidence
    (2, 4000, 1950, "high"), (4, 4000, 1350, "high"), (6, 4000, 975, "high"),
    (9, 4000, 600, "high"), (13, 3000, 412, "medium"), (20, 3000, 225, "medium"),
    (30, 3000, 187, "medium"), (45, 2000, 150, "high"), (60, 2000, 135, "high"),
    (80, 2000, 112, "high"), (100, 1000, 105, "high"), (150, 1000, 57, "high"),
    (200, 1000, 45, "high"), (250, 900, 42, "high"), (350, 600, 40, "high"),
    (500, 500, 30, "high"),
]
jpt = {
    "provenance": "JPT YDFLP-E-60-M7-M-R manual Table 5 (cut-off) + Table 4 (max PRF); "
                  "500 ns row consistent with E2 2.0 mJ variant; verify against your source "
                  "if colors at 13-30 ns disagree",
    "waveforms": [
        {"tau_ns": t, "fmax_khz": fm, "f0_khz": f0,
         "E_max_mJ": round(60.0 / f0, 4), "confidence": c}
        for t, fm, f0, c in wf
    ],
}
json.dump(jpt, open(DATA / "machine" / "jpt_m7_waveforms.json", "w"), indent=1)
print("wrote machine tables")

# ---------------------------------------------------------------- anchors
cc = json.load(open("/tmp/colorcard_all.json"))
card = []
for d in cc["Colour60W-M7.lbrn2"]:
    card.append({
        "name": d.get("name"),
        "power_pct": float(d.get("maxPower", 0)),
        "speed_mm_s": float(d.get("speed", 0)),
        "freq_khz": float(d.get("frequency", 0)) / 1000.0,
        "pulse_ns": float(d.get("QPulseWidth", 0)),
        "interval_mm": float(d.get("interval", 0)),
        "passes": int(d.get("numPasses", 1) or 1),
    })
json.dump({
    "provenance": "LightBurn Colour Card (manufacturer download, user upload), Colour60W-M7.lbrn2",
    "note": "12 recipes intended to produce distinct colors on stainless with a 60W JPT M7. "
            "Pulse widths 8/10/55 ns are NOT valid M7 waveforms - source snaps silently.",
    "recipes": card,
}, open(DATA / "anchors" / "lightburn_colour_card_60w.json", "w"), indent=1)

json.dump({
    "provenance": "classic temper/interference color-vs-thickness anchors on steel "
                  "(dense oxide n~2.2-2.5); hue families, not exact colors",
    "sequence": [
        {"H_nm": 0,   "family": "silver/steel"},
        {"H_nm": 30,  "family": "pale yellow"},
        {"H_nm": 45,  "family": "gold/straw"},
        {"H_nm": 60,  "family": "brown/bronze"},
        {"H_nm": 75,  "family": "purple/violet"},
        {"H_nm": 95,  "family": "blue"},
        {"H_nm": 120, "family": "pale blue/cyan"},
        {"H_nm": 160, "family": "2nd-order yellow/green"},
        {"H_nm": 200, "family": "2nd-order pink/magenta"},
    ],
}, open(DATA / "anchors" / "temper_colors.json", "w"), indent=1)

json.dump({
    "provenance": "third-party vendor charts (envelope/regime anchors only, never fit): "
                  "Maker's Chest (JPT M7, 304/316), Tyvok, gweike; see research notes",
    "rows": [
        {"label": "black_anneal", "pulse_ns": 150, "freq_khz": 30, "speed_mm_s": 450,
         "power_pct": 70, "interval_mm": 0.04, "passes": 1,
         "expect": {"regime": "oxide", "family": "black/dark", "Lstar_max": 45}},
        {"label": "gold", "pulse_ns": 60, "freq_khz": 300, "speed_mm_s": 300,
         "power_pct": 50, "interval_mm": 0.06, "passes": 1,
         "expect": {"regime": "oxide", "family": "gold", "bstar_min": 10}},
        {"label": "blue", "pulse_ns": 6, "freq_khz": 800, "speed_mm_s": 350,
         "power_pct": 40, "interval_mm": 0.06, "passes": 1,
         "expect": {"regime": "oxide", "family": "blue", "bstar_max": 0}},
    ],
}, open(DATA / "anchors" / "vendor_settings.json", "w"), indent=1)

# Cucerca et al. SIGGRAPH 2020 Table 2 (AISI 304 rows), 20 W IPG, w0~? (40 um spot),
# hatching in um, speed mm/s. Qualitative anchors after fluence rescaling.
json.dump({
    "provenance": "Cucerca, Didyk, Seidel, Babaei, ACM TOG 39(4) 2020, Table 2, AISI 304",
    "machine": {"P_W": 20.0, "spot_um": 40.0},
    "rows": [
        {"freq_khz": 650.7, "power_pct": 29.5, "pulse_ns": 20, "speed_mm_s": 1897,
         "lines": 7, "hatch_um": 2, "passes": 6, "L": 64.4, "a": -15.9, "b": -0.3},
        {"freq_khz": 887.7, "power_pct": 44.0, "pulse_ns": 4, "speed_mm_s": 1964,
         "lines": 3, "hatch_um": 7, "passes": 4, "L": 66.1, "a": -4.5, "b": -13.0},
        {"freq_khz": 973.6, "power_pct": 36.0, "pulse_ns": 100, "speed_mm_s": 280,
         "lines": 4, "hatch_um": 15, "passes": 1, "L": 64.6, "a": 13.9, "b": 5.7},
        {"freq_khz": 973.6, "power_pct": 38.5, "pulse_ns": 200, "speed_mm_s": 280,
         "lines": 4, "hatch_um": 3, "passes": 1, "L": 73.5, "a": 3.9, "b": 36.8},
    ],
}, open(DATA / "anchors" / "cucerca_table2.json", "w"), indent=1)

# ---------------------------------------------------------------- UI aliases
json.dump({
    "provenance": "LightBurn galvo docs + EZCad2 manual; LightBurn is primary (user), EZCad alias shown",
    "params": [
        {"key": "pulse_ns", "lightburn": "Q-Pulse Width (ns)", "ezcad": "Q Pulse Width"},
        {"key": "freq_khz", "lightburn": "Frequency (kHz)", "ezcad": "Frequency"},
        {"key": "power_pct", "lightburn": "Max Power (%)", "ezcad": "Power (%)"},
        {"key": "speed_mm_s", "lightburn": "Speed (mm/s)", "ezcad": "Speed"},
        {"key": "interval_mm", "lightburn": "Interval (mm)", "ezcad": "Hatch Line Space"},
        {"key": "hatch_angle_deg", "lightburn": "Scan Angle (deg)", "ezcad": "Hatch Angle"},
        {"key": "passes", "lightburn": "Number of Passes", "ezcad": "Loop Count"},
        {"key": "defocus_mm", "lightburn": "Z Offset (mm)", "ezcad": "(manual focus column)"},
    ],
}, open(DATA / "ui_aliases.json", "w"), indent=1)
print("wrote anchors + aliases")
print("DONE")
