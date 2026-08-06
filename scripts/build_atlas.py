"""Bake a compact gamut atlas for the image compiler: oxide-regime settings from
the sweep, re-predicted at (0, 45, 60, 75) deg with the default calibration.
The compiler uses baked Labs directly; if the user imports a calibration it
recomputes them in-browser with the same mirrored engine."""
import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from mopa.forward import DEFAULT_CALIB, predict  # noqa: E402
from mopa.machine import LaserSettings  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
ANGLES = (0.0, 45.0, 60.0, 75.0)

sweep = json.load(open(ROOT / "artifacts" / "sweep.json"))
oxide = [r for r in sweep if r["regime"] == "oxide_color"]

# subsample for size: keep diversity by shuffling deterministically
rng = np.random.default_rng(11)
rng.shuffle(oxide)
keep = oxide[:2400]

rows = []
t0 = time.time()
for i, r in enumerate(keep):
    s = LaserSettings(**r["settings"])
    p = predict(s, "304", DEFAULT_CALIB, angles=ANGLES)
    st = r["settings"]
    labs = [round(float(x), 2) for lab in p.lab_d65 for x in lab]
    rows.append([st["power_pct"], st["speed_mm_s"], st["freq_khz"], st["pulse_ns"],
                 st["interval_mm"], st["passes"]] + labs)
    if i % 400 == 0:
        print(f"{i}/{len(keep)} ({time.time() - t0:.0f}s)")

atlas = {
    "angles": list(ANGLES),
    "cols": ["power_pct", "speed_mm_s", "freq_khz", "pulse_ns", "interval_mm",
             "passes", "L0", "a0", "b0", "L45", "a45", "b45", "L60", "a60", "b60",
             "L75", "a75", "b75"],
    "calib": "default (recompute in-browser after calibration import)",
    "rows": rows,
}
out = ROOT / "artifacts" / "atlas.json"
json.dump(atlas, open(out, "w"), separators=(",", ":"))
print(f"wrote {out} ({out.stat().st_size / 1024:.0f} kB, {len(rows)} entries, "
      f"{time.time() - t0:.0f}s)")
