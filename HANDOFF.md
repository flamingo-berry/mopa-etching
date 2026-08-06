# Maintainer notes — MOPA Laser Hypothesizer

Read this before changing anything. It covers the invariants, the build, and
the sharp edges. The README covers what the project is.

## The one rule that matters

Python (`src/mopa/*.py`) is ground truth. `src/mopa/emit/templates/physics.js`
is a function-for-function mirror of it. Any physics change lands in BOTH
languages, then this must pass:

```bash
python3 scripts/parity_dump.py && node tests/js/parity.test.mjs
```

UI and encoder logic (`panel.js`, `compiler.js`) is JS-only and exempt.

## Architecture

Five-layer forward model: **A** energy bookkeeping (exact) → **B** thermal
(analytic, softened) → **C** surface state (oxide growth/phases/texture,
semi-empirical, 6 calibratable constants) → **D** optics (transfer-matrix thin
film, Bruggeman EMA porous cap, gratings — exact given C) → **E** CIE
colorimetry (exact).

Pages are built by template substitution: `emitter.py` splices `panel.css`,
`physics.js`, per-page JS, and a minified JSON data blob into `*.html.tpl`,
producing one self-contained file. Builds are deterministic.

## Build and test

```bash
pip install numpy scipy pytest        # colour-science/tmm optional (1 test skips without tmm)
python3 -m pytest
python3 scripts/build_panel.py        # dist/mopa_panel.html
python3 scripts/build_compiler.py     # dist/mopa_image_compiler.html
python3 scripts/build_pages.py        # dist/mopa_shop_guide.html + index.html
```

GitHub Pages serves `artifacts/dist/` via `.github/workflows/pages.yml` on
every push to main.

## Data that does not regenerate here

`artifacts/atlas.json` (2,400-entry gamut atlas) and `artifacts/presets.json`
(mined named colors and effects) are committed outputs. Their generators
(`build_atlas.py`, `run_probe.py`) need `artifacts/sweep.json`, which is large
and not committed; `scripts/prep_data.py` needs external source databases.
Do not delete the committed artifacts unless you can re-run the sweep.
Everything else in `artifacts/` regenerates.

## Project conventions

1. Additive-only UI changes. Do not alter existing modes' behavior or layout.
2. Pages stay self-contained: no network requests, no CDN libraries.
3. Machine honesty: emit only valid M7 waveform values (snap via `snapPulse`);
   keep the honesty footers (uncalibrated ΔE00 ≈ 10–20, calibrated ≈ 2–5)
   intact in any new UI.
4. Style: compact, comment only non-obvious physics/UX constraints, no
   frameworks, `$()` helper, one `state` object per page.

## Verified vs provenance-trusted

Verified against public documentation: LightBurn galvo image modes, per-layer
Frequency + Q-Pulse Width, the 16 pulsed M7 waveforms, 1–4000 kHz, the
below-cutoff average-power collapse, the 175×175 mm / 7000 mm/s envelope, and
that LightBurn does not validate pulse widths. Provenance-trusted only: exact
per-waveform f0/max-PRF numbers (JPT manual, recorded with provenance in
`data/machine/jpt_m7_waveforms.json`), the ~32 µm computed spot radius.
`.lbrn2` export follows a community reverse-engineering — keep it labeled
experimental.

## Known limitations

- Y→C is the weakest CMY-cycle link (~ΔE 13.5 at default calibration); the
  status line always reports it.
- Achievable chroma is modest (15–20 vs screen ~100); previews are honest.
- The angle-sweep GIF exists only in CMY mode; dual view and iridescent would
  benefit from the same treatment.
- The panel fit assumes head-on D65 observations; multi-angle calibration
  would directly constrain porosity, the constant the CMY cycle depends on
  most.
- The in-browser fit is single-start Nelder–Mead; the Python fit has
  multi-starts. Porting that would harden the panel's Fit button.
