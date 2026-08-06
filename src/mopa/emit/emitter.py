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
