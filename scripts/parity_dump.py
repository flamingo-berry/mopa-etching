"""Dump reference predictions from the Python engine for the JS parity test."""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from mopa import probe  # noqa: E402
from mopa.emit.emitter import build_data  # noqa: E402
from mopa.forward import DEFAULT_CALIB, predict, asdict_calib  # noqa: E402

ART = Path(__file__).resolve().parents[1] / "artifacts"
ART.mkdir(exist_ok=True)

json.dump(build_data(), open(ART / "data.json", "w"))

settings = probe.sample_settings(n=200, seed=42)
rows = []
for s in settings:
    p = predict(s, "304", DEFAULT_CALIB, angles=(0.0, 45.0, 75.0))
    rows.append({
        "settings": p.settings,
        "regime": p.regime,
        "H_nm": p.H_nm,
        "T_peak_K": p.T_peak_K,
        "lab_d65": [list(map(float, r)) for r in p.lab_d65],
        "srgb_d65": [list(map(float, r)) for r in p.srgb["D65"]],
        "R0_sum": float(np.sum(p.R[0])),
    })
json.dump({"calib": asdict_calib(DEFAULT_CALIB), "rows": rows},
          open(ART / "parity_reference.json", "w"))
print(f"dumped {len(rows)} reference predictions")
