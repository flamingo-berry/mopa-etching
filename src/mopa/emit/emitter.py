"""Emit the single-file HTML control panel (and the JSON data blob it embeds)."""
import json
from pathlib import Path

import numpy as np

from .. import materials as M
from .. import machine as MA
from ..forward import Calib, _PIGMENT_LAB, asdict_calib

ROOT = Path(__file__).resolve().parents[3]
TPL = Path(__file__).resolve().parent / "templates"


def build_data(presets=None):
    lam = M.lam_grid()
    nk_names = ["steel_austenitic", "steel_ferritic", "cr2o3", "fe2o3", "fe3o4"]
    nk = {name: [[round(float(v.real), 6), round(float(v.imag), 6)] for v in M.nk(name)]
          for name in nk_names}
    data = {
        "lam": [float(x) for x in lam],
        "cmf": [[round(float(v), 6) for v in row] for row in M.cmfs()],
        "illum": {n: [round(float(v), 6) for v in M.illuminant(n)] for n in ("D65", "LED")},
        "nk": nk,
        "nk1064": {k: [v.real, v.imag] for k, v in M.nk_1064().items()},
        "machine": MA.LYF,
        "waveforms": [MA.WAVEFORMS[t] for t in MA.TAUS],
        "pigment": {k: [float(x) for x in v] for k, v in _PIGMENT_LAB.items()},
        "calib_default": asdict_calib(Calib()),
        "calib_ranges": Calib.RANGES,
        "aliases": json.load(open(ROOT / "data" / "ui_aliases.json")),
        "card": json.load(open(ROOT / "data" / "anchors" / "lightburn_colour_card_60w.json")),
        "presets": presets or {},
    }
    return data


def build_panel(out_path, presets=None):
    data = build_data(presets)
    html = (TPL / "panel.html.tpl").read_text()
    html = html.replace("/*__CSS__*/", (TPL / "panel.css").read_text())
    html = html.replace("//__PHYSICS_JS__", (TPL / "physics.js").read_text())
    html = html.replace("//__PANEL_JS__", (TPL / "panel.js").read_text())
    html = html.replace('"__DATA__"', json.dumps(data, separators=(",", ":")))
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html)
    return out


def build_static(template_name, out_path):
    """Static pages (shop guide, landing): CSS splice only, no data blob."""
    html = (TPL / template_name).read_text()
    html = html.replace("/*__CSS__*/", (TPL / "panel.css").read_text())
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html)
    return out


def build_guide(out_path):
    return build_static("guide.html.tpl", out_path)


def build_landing(out_path):
    return build_static("landing.html.tpl", out_path)


def build_compiler(out_path, presets=None, atlas=None):
    data = build_data(presets)
    html = (TPL / "compiler.html.tpl").read_text()
    html = html.replace("/*__CSS__*/", (TPL / "panel.css").read_text())
    html = html.replace("//__PHYSICS_JS__", (TPL / "physics.js").read_text())
    html = html.replace("//__COMPILER_JS__", (TPL / "compiler.js").read_text())
    html = html.replace('"__DATA__"', json.dumps(data, separators=(",", ":")))
    html = html.replace('"__ATLAS__"', json.dumps(atlas or {}, separators=(",", ":")))
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html)
    return out
