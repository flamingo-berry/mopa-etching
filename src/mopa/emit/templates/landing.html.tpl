<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MOPA Color Marking Toolkit · OmTech LYF-60W · stainless steel</title>
<style>/*__CSS__*/
main { max-width: 980px; }
.hero { padding: 26px 2px 6px; }
.hero h1 { font-size: 26px; margin: 0 0 6px; font-weight: 700; }
.hero p { color: var(--ink2); font-size: 14px; max-width: 66ch; line-height: 1.6; margin: 0; }
.tools { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 18px; }
@media (max-width: 860px) { .tools { grid-template-columns: 1fr; } }
.tool { display: flex; flex-direction: column; }
.tool h2 { font-size: 16px; text-transform: none; letter-spacing: 0; color: var(--ink);
  font-weight: 650; margin-bottom: 2px; }
.tool .tag { font-size: 11px; color: var(--ink3); text-transform: uppercase;
  letter-spacing: 0.07em; margin-bottom: 8px; }
.tool p { font-size: 13px; color: var(--ink2); line-height: 1.55; margin: 0 0 8px; }
.tool ul { margin: 0 0 12px; padding-left: 18px; }
.tool li { font-size: 12.5px; color: var(--ink2); line-height: 1.55; margin-bottom: 4px; }
.tool .go { margin-top: auto; }
.tool .go a { display: inline-block; text-decoration: none; font-size: 13px; font-weight: 650;
  background: var(--surface2); border: 1px solid var(--border); border-radius: 7px;
  padding: 8px 14px; }
.tool .go a:hover { border-color: var(--accent); }
.flow { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 13px;
  color: var(--ink2); }
.flow .fstep { background: var(--surface2); border: 1px solid var(--border); border-radius: 7px;
  padding: 7px 12px; }
.flow .fstep b { color: var(--ink); }
.flow .arr { color: var(--ink3); }
.stripe { height: 6px; border-radius: 3px; margin-bottom: 12px;
  background: linear-gradient(90deg, #c8a24a, #a8683c, #7c4a78, #3d5f9c, #3f8f96, #7ba05a); }
</style>
</head>
<body>
<main>
  <div class="hero">
    <h1>MOPA Color Marking Toolkit</h1>
    <p>Predict, plan and run color marks on stainless steel with the OmTech LYF-60W
    (60&nbsp;W JPT M7 MOPA fiber laser, 1064&nbsp;nm) — without burning a hundred test strips.
    Three self-contained pages, no internet, no install: open them in any browser.
    <b>Keep all the files in this folder together</b> so the links below keep working.</p>
  </div>

  <div class="tools">
    <div class="card tool">
      <div class="stripe"></div>
      <h2>Control Panel</h2>
      <div class="tag">explore settings · calibrate</div>
      <p>Sliders for every LightBurn parameter with live physics: predicted color at six viewing
      angles, spectral curves, diffraction, regime warnings.</p>
      <ul>
        <li>Presets: manufacturer colour card, mined named colors, creative effects</li>
        <li>The <b>Calibration drawer</b> — fit the model to your steel once, export the JSON</li>
        <li>Flags settings that are legal in software but behave surprisingly in hardware</li>
      </ul>
      <div class="go"><a href="mopa_panel.html">Open the Panel →</a></div>
    </div>

    <div class="card tool">
      <div class="stripe"></div>
      <h2>Image Compiler</h2>
      <div class="tag">image → laser jobs</div>
      <p>Drop in a picture; get per-layer stencil PNGs, a settings sheet and a LightBurn project,
      computed against your calibration.</p>
      <ul>
        <li>Modes: full color · dual view (angle reveal) · iridescent · <b>CMY cycle</b>
          (hues rotate C→M→Y→C as the part tilts)</li>
        <li>Halftone / tone-ramp / threshold intensity, error-diffusion or Ben Day dots</li>
        <li>Angle-sweep GIF preview of the tilt effect</li>
      </ul>
      <div class="go"><a href="mopa_image_compiler.html">Open the Compiler →</a></div>
    </div>

    <div class="card tool">
      <div class="stripe"></div>
      <h2>Shop Guide</h2>
      <div class="tag">step-by-step · printable</div>
      <p>The whole workflow for someone who has never touched any of this: safety, focusing,
      the one-time calibration burn, compiling, test coupons, and the real job.</p>
      <ul>
        <li>Names every file and every button, with the exact numbers to type where</li>
        <li>Common failure modes and the habits that avoid them</li>
        <li>Print button for a shop-wall copy</li>
      </ul>
      <div class="go"><a href="mopa_shop_guide.html">Open the Guide →</a></div>
    </div>
  </div>

  <div class="card" style="margin-top:14px">
    <h2>Which one do I open?</h2>
    <div class="flow">
      <span class="fstep"><b>First time</b> (or new steel): Guide steps 1–3, using the
        <b>Panel</b> to calibrate</span>
      <span class="arr">→</span>
      <span class="fstep"><b>Each job</b>: <b>Compiler</b> — import calibration, drop image,
        download ZIP</span>
      <span class="arr">→</span>
      <span class="fstep"><b>At the machine</b>: Guide steps 5–7 with the ZIP's
        <code>settings.csv</code></span>
    </div>
  </div>

  <footer>
    Predictions come from a 5-layer physical model (energy → thermal → oxide → thin-film optics →
    colorimetry). Exact layers: energy bookkeeping, interference, gratings, colorimetry;
    semi-empirical layers: oxide kinetics, phase mix, texture. Uncalibrated absolute color is
    honest to ΔE00 ≈ 10–20; after the one-card calibration ≈ 2–5. Trends, hue ordering and
    angle behavior are the reliable part. Pulse widths always snap to the 16 real JPT M7
    waveforms; below each waveform's cut-off frequency the source silently reduces average power
    — the tools account for both.
  </footer>
</main>
</body>
</html>
