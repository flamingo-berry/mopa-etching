"""Build artifacts/dist/mopa_panel.html from templates + mined presets."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from mopa.emit.emitter import build_panel  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
presets_path = ROOT / "artifacts" / "presets.json"
presets = json.load(open(presets_path)) if presets_path.exists() else {}
out = build_panel(ROOT / "artifacts" / "dist" / "mopa_panel.html", presets)
size = out.stat().st_size / 1024
print(f"built {out} ({size:.0f} kB)")
