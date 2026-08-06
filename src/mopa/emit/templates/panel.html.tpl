<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MOPA Laser Hypothesizer — OmTech LYF-60W · stainless steel</title>
<style>/*__CSS__*/</style>
</head>
<body>
<main>
  <header>
    <h1>MOPA Laser Hypothesizer</h1>
    <span class="sub">OmTech LYF-60W · 60 W JPT M7 MOPA · 1064 nm · stainless steel</span>
    <span class="spacer"></span>
    <div class="toggles">
      <label>steel <span class="help" tabindex="0" data-tip="Alloy assumed for the substrate optics. 304 and 316 share austenitic optical constants; 430 is ferritic. Composition shifts the oxide mix slightly." data-pos="below">?</span> <select id="material">
        <option value="304" selected>304</option>
        <option value="316">316</option>
        <option value="430">430</option>
      </select></label>
      <label>light <span class="help" tabindex="0" data-tip="Illuminant for the predicted swatches: CIE D65 daylight or a 4000 K LED shop light. Oxide colors are mildly metameric - they can shift between the two." data-pos="below">?</span> <select id="illum">
        <option value="D65" selected>daylight (D65)</option>
        <option value="LED">LED shop light</option>
      </select></label>
      <label><input type="checkbox" id="bands"> uncertainty</label> <span class="help" tabindex="0" data-tip="Adds a plus/minus dE00 radius under each swatch: each of the six model constants is swept over its plausible range and the worst color shift is reported. A gauge of how much to trust the absolute color." data-pos="below">?</span>
    </div>
  </header>

  <div class="cols">
    <div id="left">
      <div class="card">
        <h2>Suggested settings<span class="help" tabindex="0" data-tip="Recipes from three sources: the manufacturer colour card shipped for this machine, model-mined named colors from an 8000-point sweep of the valid input space, and four creative effects. Picking one loads its parameters into the sliders below.">?</span></h2>
        <select id="presets" style="width:100%"></select>
        <div id="preset-notes" class="notes" style="margin-top:8px"></div>
        <div id="preset-extra"></div>
      </div>

      <div class="card">
        <h2>Marking parameters — LightBurn <span class="pill">EZCad alias below each</span><span class="help" tabindex="0" data-tip="The knobs you actually set in LightBurn (EZCad name in gray). Every slider is bounded by the manual and the JPT M7 source tables; warnings appear when a setting is legal in software but behaves surprisingly in hardware.">?</span></h2>
        <div id="controls"></div>
        <div class="warnbox" id="warnings"></div>
        <div class="btnrow">
          <button id="copy-settings">Copy settings</button>
          <button id="reset-settings">Reset</button>
        </div>
      </div>

      <details class="card" id="calib-drawer">
        <summary>Calibration — fit the model to your steel (uses the manufacturer colour card) <span class="help" tabindex="0" data-tip="The semi-empirical constants (oxide kinetics, porosity, pigment blend) vary between steel lots and machines. Mark the colour card once, enter the colors you observe, and Fit adjusts the six constants; literature suggests this takes absolute error from dE00 10-20 down to 2-5." data-pos="below">?</span></summary>
        <div class="notes" style="margin:6px 0 10px">
          Mark the LightBurn colour card once on your stock, then set each patch to the
          color you actually see (daylight, viewed straight on). Uncheck patches you
          didn't mark. Fit adjusts the six model constants.
        </div>
        <div id="calib-rows"></div>
        <div class="btnrow">
          <button id="fit-btn">Fit model to observations</button>
          <button id="calib-reset">Reset constants</button>
          <button id="calib-export">Export</button>
          <label style="display:inline-block"><input type="file" id="calib-import" hidden>
            <button onclick="document.getElementById('calib-import').click()">Import</button></label>
        </div>
        <div class="fit-status" id="fit-status"></div>
        <div id="calib-sliders" style="margin-top:10px"></div>
      </details>
    </div>

    <div id="right">
      <div class="card">
        <h2>Predicted color vs viewing angle<span class="help" tabindex="0" data-tip="Predicted sRGB of the marked surface at six viewing angles under the chosen light, with hex codes. The shift with angle comes from the interference phase in the oxide film - the effect you saw as gold from one angle, blue from another.">?</span> <span id="regime" class="regime"></span></h2>
        <div class="swatches" id="swatches"></div>
        <div class="swrow2" id="swatches2"></div>
      </div>

      <div class="card">
        <h2>Spectral reflectance R(&lambda;) by viewing angle<span class="help" tabindex="0" data-tip="Fraction of light reflected at each wavelength, one curve per viewing angle (light 0 deg to dark 75 deg). The broad dips and peaks are thin-film interference; they are what the eye integrates into a color.">?</span></h2>
        <canvas id="spectrum" height="240"></canvas>
      </div>

      <div class="card">
        <h2>Diffraction diagram<span class="help" tabindex="0" data-tip="Where surface gratings throw each wavelength for the chosen light angle. Colored fan = LIPSS ripples (about 1.03 um period; marginal with ns pulses, so tagged speculative). Faint fan = the hatch lines acting as a coarse grating when the interval is a few um. This is the mechanism behind angle-dependent color flips.">?</span> <span id="diff-tag" class="spec-tag"></span></h2>
        <div class="toggles" style="margin-bottom:6px; flex-wrap:wrap">
          <label style="display:inline-flex;align-items:center;gap:8px">light at
            <span class="help" tabindex="0" data-tip="Angle of the incoming directional light used for the diffraction diagram, measured from the surface normal." data-pos="below">?</span>
            <input type="range" id="alpha-range" min="0" max="85" step="1" style="width:150px">
            <span class="valwrap"><input type="text" class="valbox" id="alpha-val" inputmode="decimal" autocomplete="off" spellcheck="false"><span class="unit">°</span></span>
          </label>
          <span class="sub" id="diff-note"></span>
        </div>
        <canvas id="diffraction" height="230"></canvas>
      </div>

      <div class="card">
        <h2>Derived quantities<span class="help" tabindex="0" data-tip="Intermediate physics computed from your settings - the quantities that actually decide the outcome. Hover each one for what it means.">?</span></h2>
        <div class="readouts" id="readouts"></div>
        <div class="phasebar" id="phasebar"></div>
        <div class="phaselegend">oxide phase mix<span class="help" tabindex="0" data-tip="Volume fractions of the grown oxide: Cr2O3 is transparent (clean interference colors), Fe2O3 acts as a red-brown pigment, Fe3O4 darkens toward black. The mix follows peak temperature and pulse width; the Cr/Fe partition slider calibrates it." data-pos="below">?</span>: <span style="color:#8fd39a">Cr&#8322;O&#8323;</span> ·
          <span style="color:#dfa48a">Fe&#8322;O&#8323;</span> ·
          <span style="color:#9aa3b5">Fe&#8323;O&#8324;</span>
          &nbsp;&nbsp; oxide thickness <span id="Hband" class="v"></span></div>
      </div>

      <footer>
        <b>How honest is this?</b> Layers that are exact physics: energy bookkeeping,
        thin-film interference (transfer-matrix), grating geometry, colorimetry.
        Layers that are semi-empirical: oxide growth rate, phase mix, texture — the
        literature puts uncalibrated absolute color at &Delta;E&#8320;&#8320; &asymp; 10–20
        (hue ordering, trends, angle behavior and regime boundaries are reliable);
        after a one-card calibration &Delta;E&#8320;&#8320; &asymp; 2–5 is typical.
        A dense oxide film alone blue-shifts only ~9% with angle — a full gold&rarr;blue
        flip like you've seen needs the porous cap and/or grating component, which is
        exactly what the model exposes. Pulse widths snap to the 16 real M7 waveforms;
        below each waveform's cut-off frequency the source silently drops average power.
      </footer>
    </div>
  </div>
</main>
<script>
const DATA = "__DATA__";
//__PHYSICS_JS__
//__PANEL_JS__
</script>
</body>
</html>
