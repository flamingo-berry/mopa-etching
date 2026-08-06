"""Build artifacts/dist/mopa_image_compiler.html."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from mopa.emit.emitter import build_compiler  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
presets_path = ROOT / "artifacts" / "presets.json"
presets = json.load(open(presets_path)) if presets_path.exists() else {}
atlas = json.load(open(ROOT / "artifacts" / "atlas.json"))
out = build_compiler(ROOT / "artifacts" / "dist" / "mopa_image_compiler.html", presets, atlas)
print(f"built {out} ({out.stat().st_size / 1024:.0f} kB)")
