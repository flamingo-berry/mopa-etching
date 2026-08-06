<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MOPA Image Compiler — image → LightBurn layers · OmTech LYF-60W</title>
<style>/*__CSS__*/
.previews { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pv { text-align: center; }
.pv canvas { image-rendering: pixelated; width: 100%; }
.pv .cap { font-size: 11.5px; color: var(--ink3); margin-top: 3px; }
.palrow { display: grid; grid-template-columns: 30px 26px 1fr auto; gap: 8px;
  align-items: center; font-size: 11.5px; margin-bottom: 4px; }
.palrow .chip { width: 26px; height: 20px; border-radius: 4px; border: 1px solid var(--border); }
.palrow .chip2 { width: 18px; height: 14px; border-radius: 3px; border: 1px solid var(--border); }
.palrow .set { color: var(--ink3); font-size: 10.5px; }
.drop { border: 2px dashed var(--border); border-radius: 8px; padding: 18px;
  text-align: center; color: var(--ink3); font-size: 12.5px; cursor: pointer; }
.drop.small { padding: 8px; }
.drop:hover { border-color: var(--accent); color: var(--ink2); }
.modebox { border-left: 2px solid var(--border); padding-left: 10px; margin: 8px 0 4px; }
.radio-row { display: flex; gap: 14px; flex-wrap: wrap; font-size: 13px; margin-bottom: 6px; }
.optrow { display: flex; gap: 10px; align-items: center; flex-wrap: wrap;
  font-size: 12.5px; margin: 6px 0; color: var(--ink2); }
.optrow select, .optrow input[type="color"] { font-size: 12px; }
.status { font-size: 12px; color: var(--warn); min-height: 16px; margin-top: 6px; }
progress { width: 100%; height: 6px; }
</style>
</head>
<body>
<main>
  <header>
    <h1>MOPA Image Compiler</h1>
    <span class="sub">raster image → LightBurn layers + MOPA parameters · OmTech LYF-60W · stainless steel</span>
    <span class="spacer"></span>
    <div class="toggles">
      <label>steel <select id="material">
        <option value="304" selected>304</option>
        <option value="316">316</option>
        <option value="430">430</option>
      </select></label>
    </div>
  </header>

  <div class="cols">
    <div id="left">
      <div class="card">
        <h2>Source image<span class="help" tabindex="0" data-tip="Any raster image (photo, painting, logo). It is resampled to the marking grid: one grid cell = one dot of pixel-pitch size on the metal. Larger physical size or finer pitch = more cells = longer marking time.">?</span></h2>
        <div class="drop" id="drop-main">click or drop an image here</div>
        <input type="file" id="file-main" accept="image/*" hidden>
        <div class="optrow">physical width
          <span class="valwrap"><input type="text" class="valbox" id="width-mm" value="100"><span class="unit">mm</span></span>
          pixel pitch
          <span class="valwrap"><input type="text" class="valbox" id="pitch-mm" value="0.2"><span class="unit">mm</span></span>
        </div>
        <div class="hint" id="grid-info">field limit 175 × 175 mm</div>
      </div>

      <div class="card">
        <h2>Mode<span class="help" tabindex="0" data-tip="Full color: quantize to the reachable palette, faithful head-on. Dual view: a base channel shown head-on plus a second channel revealed as the part tilts (metamer pairs). Iridescent: one grayscale pass sweeping the whole interference ramp - the image shimmers and morphs with angle.">?</span></h2>
        <div class="radio-row">
          <label><input type="radio" name="mode" value="full" checked> full color</label>
          <label><input type="radio" name="mode" value="dual"> dual view (angle reveal)</label>
          <label><input type="radio" name="mode" value="irid"> iridescent</label>
          <label><input type="radio" name="mode" value="cmy"> CMY cycle
            <span class="help" tabindex="0" data-tip="One color image is separated into cyan / magenta / yellow (optionally black) channels. Each channel is marked with settings chosen so that head-on it shows its own hue, and at the chosen tilt angle the hues rotate one step: cyan reads magenta, magenta reads yellow, yellow reads cyan. Tilting the part cycles the whole image's colors." data-pos="below">?</span></label>
        </div>

        <div class="modebox" id="box-full">
          <div class="optrow">palette size
            <span class="valwrap"><input type="text" class="valbox" id="kcolors" value="10"></span>
            <label><input type="checkbox" id="dither" checked> dithering</label>
            <label><input type="checkbox" id="angleopt"> angle-optimized palette
              <span class="help" tabindex="0" data-tip="Prefers palette entries with strong coherent angle shifts, so the whole image visibly swings hue as you tilt it. Costs a little head-on fidelity." data-pos="below">?</span></label>
          </div>
          <div class="optrow"><label><input type="checkbox" id="flip"> two-image azimuth flip (experimental)
            <span class="help" tabindex="0" data-tip="Interleaves a second image on a checkerboard with hatch angles 0/90 deg. Under directional light, rotating the part 90 deg swaps which image dominates. Grating-dependent - the most speculative effect." data-pos="below">?</span></label></div>
          <div class="drop small" id="drop-flip" style="display:none">second image for the flip</div>
          <input type="file" id="file-flip" accept="image/*" hidden>
        </div>

        <div class="modebox" id="box-dual" style="display:none">
          <div class="optrow">base color <input type="color" id="basecolor" value="#b03080">
            base channel <select id="basechan">
              <option value="lum">luminance</option>
              <option value="m" selected>magenta</option>
              <option value="c">cyan</option>
              <option value="y">yellow</option>
            </select>
            <span class="help" tabindex="0" data-tip="Head-on the piece reads as a monochrome image in the base color: each pixel's base-channel value sets how saturated the base color is. Example: base channel = magenta renders the painting's magenta content." data-pos="below">?</span>
          </div>
          <div class="optrow">reveal <select id="revealsrc">
              <option value="chan" selected>channel of same image</option>
              <option value="image">second image / mask</option>
            </select>
            <select id="revealchan">
              <option value="c" selected>cyan</option>
              <option value="y">yellow</option>
              <option value="m">magenta</option>
              <option value="lum">luminance</option>
            </select>
            at <select id="revealang">
              <option>45</option><option selected>60</option><option>75</option>
            </select>°
            <span class="help" tabindex="0" data-tip="The reveal channel appears as the part tilts to the chosen angle: for each base tone the encoder finds two settings that match head-on but diverge when tilted, and the reveal channel picks between them per pixel. Regions with no base-channel content can appear; regions with no reveal content fade." data-pos="below">?</span>
          </div>
          <div class="drop small" id="drop-reveal" style="display:none">reveal image / mask</div>
          <input type="file" id="file-reveal" accept="image/*" hidden>
          <div class="optrow">encoder
            <label><input type="radio" name="encoder" value="pairs" checked> paired layers (robust)</label>
            <label><input type="radio" name="encoder" value="single"> single bitmap (experimental)</label>
            <span class="help" tabindex="0" data-tip="Paired layers: each base tone becomes two binary layers (metamer twins); full reveal control. Single bitmap: ONE grayscale pass in LightBurn grayscale mode - the model hunts for a settings family whose power ramp self-intersects head-on; the reveal then only works in tones near that intersection, marked in the preview. Fewer files, more constrained." data-pos="below">?</span>
          </div>
          <div class="optrow">base tones
            <span class="valwrap"><input type="text" class="valbox" id="klevels" value="5"></span>
          </div>
        </div>

        <div class="modebox" id="box-irid" style="display:none">
          <div class="optrow">drive channel <select id="iridchan">
              <option value="lum" selected>luminance</option>
              <option value="m">magenta</option>
              <option value="c">cyan</option>
              <option value="y">yellow</option>
            </select>
            <span class="help" tabindex="0" data-tip="One grayscale layer in LightBurn grayscale image mode: pixel gray drives power, power drives oxide thickness, thickness drives the interference color ramp. Head-on the image renders through the gold-purple-blue ramp; tilting slides every tone backward through it - a full-image shimmer." data-pos="below">?</span>
          </div>
        </div>
        <div class="modebox" id="box-cmy" style="display:none">
          <div class="optrow">tilt &theta;
            <span class="valwrap"><input type="text" class="valbox" id="cmy-theta" value="60"><span class="unit">°</span></span>
            <span class="help" tabindex="0" data-tip="Viewing angle from the surface normal at which the color cycle completes: at 0 deg each channel shows its own hue; at theta each shows the next one (C to M, M to Y, Y to C). Tilting from 0 to theta sweeps the cycle. 45-75 deg is the practical range; larger theta gives a stronger, more reliable shift. At 45/60/75 deg the search uses the baked atlas instantly; other angles trigger a one-time recompute (progress bar)." data-pos="below">?</span>
          </div>
          <div class="optrow">intensity <select id="cmy-intensity">
              <option value="halftone" selected>halftone coverage (dot density)</option>
              <option value="ramp">quantized tone ramp</option>
              <option value="threshold">binary threshold</option>
            </select>
            <span class="help" tabindex="0" data-tip="What a channel's strength means on the metal. Halftone coverage: fraction of dots marked at full hue - hue exact at both angles, intensity is dot density (newsprint style). Quantized tone ramp: N levels interpolating steel toward the hue, each level's settings searched so it ALSO lands on the cycled hue at theta - smoother, but weak tones cycle less reliably. Binary threshold: above the cutoff marks at full strength (slider sets the cutoff)." data-pos="below">?</span>
            <span id="cmy-ramp-box" style="display:none">levels
              <span class="valwrap"><input type="text" class="valbox" id="cmy-levels" value="4"></span></span>
            <span id="cmy-thresh-box" style="display:none">cutoff
              <input type="range" id="cmy-thresh" min="5" max="95" step="1" value="50" style="width:110px">
              <span id="cmy-thresh-val">50%</span></span>
          </div>
          <div class="optrow">dots <select id="cmy-dither">
              <option value="diffusion" selected>error diffusion</option>
              <option value="benday">Ben Day dot screens</option>
            </select>
            <span class="help" tabindex="0" data-tip="How overlapping channels share pixels (a spot can only be burned once, so the separations must become disjoint). Error diffusion: proportional per-pixel assignment, blends read smoothly. Ben Day: classic round dot screens at the print screen angles (C 15, M 75, Y 0, K 45 deg) - the comic-book look. Ignored in tone-ramp mode, where the strongest channel owns each pixel." data-pos="below">?</span>
            <span id="cmy-cell-box" style="display:none">cell
              <span class="valwrap"><input type="text" class="valbox" id="cmy-cell" value="4"></span> px</span>
          </div>
          <div class="optrow">black (K) <select id="cmy-k">
              <option value="black" selected>stays black</option>
              <option value="mirror">mirror-bright remelt</option>
              <option value="none">no K — CMY only</option>
            </select>
            <span class="help" tabindex="0" data-tip="Optional fourth channel extracted as min(C,M,Y). Stays black: magnetite-rich light-trapping recipe, dark and angle-stable - anchors the image while CMY cycle around it. Mirror-bright: light remelt polish; the diffuse preview shows it tan, but on metal it reads as bright specular steel that flashes at the mirror angle (always marked full-strength). No K: three channels only." data-pos="below">?</span>
          </div>
          <div class="optrow"><button id="cmy-gif">Angle-sweep GIF (0° → θ → 0°)</button>
            <span class="help" tabindex="0" data-tip="Renders the predicted marked image at 21 viewing angles from head-on to theta and packs them into a looping animated GIF (ping-pong sweep with holds at both ends) - a preview of the color carousel as you swoop the part. Same physics as the previews; generated entirely in this page." data-pos="below">?</span>
            <a id="cmy-gif-dl" style="display:none" download="mopa_cmy_cycle_sweep.gif">download GIF</a>
          </div>
          <div id="cmy-gif-out"></div>
          <div class="status" id="cmy-status"></div>
        </div>

        <div class="status" id="mode-status"></div>
        <progress id="busy" value="0" max="100" style="display:none"></progress>
      </div>

      <div class="card">
        <h2>Calibration<span class="help" tabindex="0" data-tip="Import the JSON exported from the explorer's calibration drawer. All palette matching and metamer searches then use your fitted constants instead of literature defaults - strongly recommended before committing metal.">?</span></h2>
        <div class="btnrow">
          <label style="display:inline-block"><input type="file" id="calib-import" hidden>
            <button onclick="document.getElementById('calib-import').click()">Import calibration</button></label>
          <span class="sub" id="calib-status">using literature defaults</span>
        </div>
      </div>

      <div class="card">
        <h2>Export<span class="help" tabindex="0" data-tip="The ZIP always works: per-layer PNG masks, a settings sheet (CSV), a README with import steps, and previews. The .lbrn2 is a best-effort LightBurn project reconstructed from the manufacturer card's file format - open it first on a scrap run; if LightBurn rejects it, use the ZIP. The same lbrn2 is also inside the ZIP.">?</span></h2>
        <div class="btnrow">
          <button id="dl-lbrn2">Download .lbrn2</button>
          <button id="dl-zip">Download ZIP (masks + sheet)</button>
        </div>
        <div class="status" id="export-status"></div>
      </div>
    </div>

    <div id="right">
      <div class="card">
        <h2>Layers &amp; palette<span class="help" tabindex="0" data-tip="Each row is one marking layer: predicted color chip(s), the exact LightBurn parameters, and the model's dE00 to the requested color. In dual-view mode paired rows show the head-on twin chips plus their tilted split.">?</span></h2>
        <div id="palette"></div>
      </div>
      <div class="card">
        <h2>Predicted previews<span class="help" tabindex="0" data-tip="Rendered with the same physics engine as the explorer: each pixel shows its layer's predicted color at the given viewing angle under D65. These are hypotheses - calibrate before trusting absolutes.">?</span></h2>
        <div class="previews" id="previews"></div>
      </div>
      <footer>
        Predictions use the same 5-layer physical model as the explorer (exact optics +
        semi-empirical oxide kinetics). Uncalibrated absolute color is honest to
        &Delta;E&#8320;&#8320; &asymp; 10&ndash;20; import a calibration for &asymp; 2&ndash;5.
        The .lbrn2 export is reconstructed from the manufacturer card's format and marked
        experimental; the ZIP of masks + settings sheet is the guaranteed path.
      </footer>
    </div>
  </div>
</main>
<script>
const DATA = "__DATA__";
const ATLAS = "__ATLAS__";
//__PHYSICS_JS__
//__COMPILER_JS__
</script>
</body>
</html>
