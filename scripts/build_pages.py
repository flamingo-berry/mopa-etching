"""Build the static pages: artifacts/dist/mopa_shop_guide.html + index.html."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from mopa.emit.emitter import build_guide, build_landing  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
for out in (build_guide(ROOT / "artifacts" / "dist" / "mopa_shop_guide.html"),
            build_landing(ROOT / "artifacts" / "dist" / "index.html")):
    print(f"built {out} ({out.stat().st_size / 1024:.0f} kB)")
