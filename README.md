# MOPA Laser Hypothesizer

Predicts the optical effects (interference colors vs viewing angle, diffraction,
regime boundaries) of engraving average-content stainless steel with an OmTech
LYF-60W (60 W JPT M7-family MOPA fiber laser, 1064 nm), so you can anticipate
results without exhaustively marking test strips.

## Deliverables

- `artifacts/dist/mopa_panel.html` — the control panel. One self-contained file,
  no network, opens in any browser. Sliders mirror LightBurn names (EZCad aliases
  shown); the predicted view shows color swatches at six viewing angles under
  daylight/LED, spectral reflectance, a diffraction diagram, regime badge, and
  derived quantities. A preset dropdown carries the manufacturer colour-card
  recipes, model-mined named colors, and four creative effects.
- `artifacts/dist/mopa_shop_guide.html` — step-by-step shop-floor instructions
  (safety, focus, calibration burn, compiling, test coupon, real job) written
  for someone who has never used any of this; printable.
- `artifacts/dist/index.html` — landing page linking the three pages above
  (keep the dist files in one folder so its relative links work).
- `src/mopa/` — the Python physics engine (ground truth). The JS in the panel is
  a function-for-function mirror, parity-tested to ~1e-12.

## Model (5 layers)

A energy bookkeeping (exact) -> B thermal (analytic, softened) -> C surface state
(oxide growth/phases/texture, semi-empirical, 6 calibratable constants) ->
D optics (transfer-matrix thin film + gratings, exact given C) -> E colorimetry
(CIE, exact). Honesty: uncalibrated absolute color ~ dE00 10-20 per the
literature; trends/ordering/angle behavior/regimes are the reliable part.
Calibration on the manufacturer colour card typically reaches dE00 2-5.

## Ground truth

- OmTech LYF-60W manual V20240830 (machine envelope).
- JPT M7 waveform table: 16 discrete pulse widths, per-waveform max PRF and
  cut-off frequency (below cut-off the source holds peak power and average power
  collapses) — `data/machine/jpt_m7_waveforms.json` with provenance.
- LightBurn Colour Card (manufacturer download): 12 recipes for the 60W-M7,
  used as anchors, presets, and the default calibration grid. The card asks for
  8/10/55 ns — not real M7 waveforms; the constraint engine flags the snap.

## Workflow

```
pip install numpy scipy pytest colour-science tmm --break-system-packages
python3 scripts/prep_data.py      # regenerate bundled data (needs /tmp/ridb clone)
python3 -m pytest                 # 25 tests: constraints, TMM vs reference, anchors, calibration round-trip
python3 scripts/run_probe.py      # input-space report + 8000-pt sweep + preset mining
python3 scripts/build_panel.py    # emit artifacts/dist/mopa_panel.html
python3 scripts/build_compiler.py # emit artifacts/dist/mopa_image_compiler.html
python3 scripts/build_pages.py    # emit shop guide + landing page
python3 scripts/parity_dump.py && node tests/js/parity.test.mjs
```

## Calibration

Mark the colour card once on your stock, open the panel's Calibration drawer,
set each patch to the color you saw (daylight, straight on), press Fit. Export
the JSON to keep it; import it into future panel builds. The same fit exists in
Python (`mopa.calibrate.fit`) with multi-starts and a conditioning report.
