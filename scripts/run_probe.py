"""Run input-space report + output-space sweep + preset mining -> artifacts/."""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from mopa import probe  # noqa: E402

ART = Path(__file__).resolve().parents[1] / "artifacts"
ART.mkdir(exist_ok=True)

t0 = time.time()
report = probe.input_space_report()
json.dump(report, open(ART / "input_space.json", "w"), indent=1)
print(f"input-space report: {len(report['waveforms'])} waveforms")

sweep = probe.output_sweep(n=8000)
json.dump(sweep, open(ART / "sweep.json", "w"))
from collections import Counter
print("sweep regimes:", Counter(r["regime"] for r in sweep))

presets = probe.mine_presets(sweep)
for k, v in presets.items():
    got = v[0]["dE_to_target"] if v else None
    print(f"  {k:12s} n={len(v)} best dE00={got}")

creative = probe.creative_presets(sweep)
print("creative:", list(creative.keys()))
if "hidden_watermark" in creative:
    hw = creative["hidden_watermark"]
    print(f"  watermark dE normal={hw['dE_at_normal']} at75={hw['dE_at_75deg']}")

json.dump({"named": presets, "creative": creative},
          open(ART / "presets.json", "w"), indent=1)
print(f"done in {time.time() - t0:.0f}s")
