<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shop Guide — MOPA color marking, step by step · OmTech LYF-60W</title>
<style>/*__CSS__*/
main { max-width: 900px; }
.guide h2 { font-size: 16px; text-transform: none; letter-spacing: 0; color: var(--ink);
  margin: 0 0 8px; font-weight: 650; }
.guide h2 .stepnum { display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px; border-radius: 50%; background: var(--accent); color: #10131a;
  font-size: 13px; font-weight: 700; margin-right: 8px; vertical-align: -3px; }
.guide h2 .est { color: var(--ink3); font-size: 12px; font-weight: 400; margin-left: 8px; }
.guide p, .guide li { font-size: 13.5px; line-height: 1.6; color: var(--ink); }
.guide li { margin-bottom: 7px; }
.guide .aside { color: var(--ink2); }
.guide code, .files code { background: var(--surface2); border: 1px solid var(--border);
  border-radius: 4px; padding: 1px 5px; font-size: 12px;
  font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.files table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.files th, .files td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border);
  vertical-align: top; line-height: 1.5; }
.files th { color: var(--ink3); font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
.files td:first-child { white-space: nowrap; }
.callout { border-left: 3px solid var(--warn); background: var(--surface2);
  border-radius: 0 7px 7px 0; padding: 9px 12px; font-size: 13px; margin: 10px 0; }
.callout.danger { border-left-color: var(--err); }
.callout.good { border-left-color: var(--ok); }
.toc { display: flex; flex-wrap: wrap; gap: 8px; margin: 2px 0 4px; }
.toc a { font-size: 12px; text-decoration: none; border: 1px solid var(--border);
  border-radius: 14px; padding: 3px 11px; background: var(--surface); }
.toc a:hover { border-color: var(--accent); }
.kbd { color: var(--accent); font-weight: 600; }
@media print {
  :root { --bg: #ffffff; --surface: #ffffff; --surface2: #f2f3f5; --border: #c8ccd2;
    --ink: #101317; --ink2: #3d444d; --ink3: #5c646e; --accent: #1d5c96;
    --warn: #8a6413; --err: #a03325; --ok: #2e6b36; }
  .noprint { display: none !important; }
  .card { break-inside: avoid; }
  a { color: var(--ink); text-decoration: none; }
}
</style>
</head>
<body>
<main class="guide">
  <header>
    <h1>Shop Guide — laser color marking, step by step</h1>
    <span class="sub">OmTech LYF-60W · 60 W JPT M7 MOPA · stainless steel · written for first-timers</span>
    <span class="spacer"></span>
    <button class="noprint" onclick="window.print()">Print this guide</button>
  </header>

  <div class="toc noprint">
    <a href="#files">The files</a><a href="#s1">1 Safety</a><a href="#s2">2 Focus</a>
    <a href="#s3">3 Calibrate</a><a href="#s4">4 Compile</a><a href="#s5">5 Test</a>
    <a href="#s6">6 Burn</a><a href="#s7">7 Inspect</a>
  </div>

  <div class="card">
    <h2>What you're about to do</h2>
    <p>This machine doesn't print with ink. It fires invisible infrared laser pulses that grow a
    microscopically thin oxide skin on stainless steel — and that skin has color, like the rainbow
    on an oil slick. Different settings grow different thicknesses, which give different colors.
    Your job: teach the prediction tools what <i>your</i> machine and <i>your</i> steel do
    (once), then let them compute the settings for each job.</p>
    <p>Four machine settings come up constantly: <b>Power</b> (how strong), <b>Speed</b> (how fast
    the beam sweeps), <b>Frequency</b> (pulses per second), and <b>Q-Pulse&nbsp;Width</b> (how long
    each pulse lasts, in nanoseconds — this machine has only 16 real values, and the tools always
    hand you legal ones). <b>LightBurn</b> is the program on the shop computer that drives the
    laser; everything you send to the machine goes through it.</p>
  </div>

  <div class="card files" id="files">
    <h2>The files, and what each one is for</h2>
    <table>
      <tr><th>File</th><th>What it is / when you use it</th></tr>
      <tr><td><code>mopa_panel.html</code></td>
        <td>"The Panel" — settings explorer and calibration. Opens in any browser, no internet
        needed. Used in Step 3, and any time you want to preview a single recipe.</td></tr>
      <tr><td><code>mopa_image_compiler.html</code></td>
        <td>"The Compiler" — turns a picture into ready-to-run laser jobs. Used in Steps 4–5.</td></tr>
      <tr><td><code>mopa_calibration.json</code></td>
        <td>Created by YOU in Step 3 (Export button). The tuning fingerprint of your machine +
        steel. Imported in Step 4; keep it with the job records forever.</td></tr>
      <tr><td><code>mopa_image_layers.zip</code></td>
        <td>Created by YOU in Step 4 (Download ZIP button). Contains everything below.</td></tr>
      <tr><td>· layer <code>.png</code> files</td>
        <td>Black-and-white stencils, one per settings group — in CMY-cycle mode literally
        <code>cyan.png</code>, <code>magenta.png</code>, <code>yellow.png</code>,
        <code>black.png</code>; in full-color mode <code>color-0.png</code>,
        <code>color-1.png</code>, … <b>Black pixels = the laser marks there.</b>
        Imported into LightBurn in Step 6.</td></tr>
      <tr><td>· <code>settings.csv</code></td>
        <td>One row per stencil: <code>layer, order, file, mode, power_pct, min_power_pct,
        speed_mm_s, freq_khz, qpulse_ns, interval_mm, scan_angle_deg, passes,
        predicted_hex_head_on</code>. Your master reference — every number you type in Step 6
        comes from here.</td></tr>
      <tr><td>· <code>README.txt</code></td>
        <td>The import steps, packed inside the ZIP so they travel with the job.</td></tr>
      <tr><td>· <code>project.lbrn2</code></td>
        <td>Pre-built LightBurn project with layers and settings filled in. <b>Experimental</b> —
        convenient, but verify every layer against <code>settings.csv</code>.</td></tr>
      <tr><td>· <code>preview_*.png</code></td>
        <td>Predicted pictures (original / head-on / tilted). Show the boss or customer before
        burning. Do NOT import these into LightBurn.</td></tr>
      <tr><td><code>mopa_cmy_cycle_sweep.gif</code></td>
        <td>Animation of the tilt effect, made by the Compiler's "Angle-sweep GIF" button.</td></tr>
    </table>
    <p class="aside" style="margin-bottom:0">The other folders in the project
    (<code>src/</code>, <code>scripts/</code>, <code>data/</code>, <code>tests/</code>) are engine
    source code — you never need them to run jobs.</p>
  </div>

  <div class="card" id="s1">
    <h2><span class="stepnum">1</span>Safety — every session <span class="est">5 min, non-negotiable</span></h2>
    <div class="callout danger">Laser safety glasses rated <b>OD 5+ at 1064&nbsp;nm</b> on before
    the machine is armed. The beam is invisible and reflects off shiny metal, and it permanently
    damages eyes.</div>
    <ul>
      <li>Enclosure/shield in place; never disable an interlock.</li>
      <li>Fume extractor running — laser-marking steel makes fine metal-oxide smoke you must not breathe.</li>
      <li>Anything missing → stop and get your supervisor. Nothing below is worth doing without this step.</li>
    </ul>
  </div>

  <div class="card" id="s2">
    <h2><span class="stepnum">2</span>Material and focus <span class="est">15 min</span></h2>
    <ul>
      <li>Clamp a flat offcut of the <b>same alloy and same surface finish</b> as the real job
        (ask what the stock is — 304 is the common default; brushed vs. polished steel give
        different colors, so always practice on the same stuff). Wipe with isopropyl alcohol.</li>
      <li>Focus the head using this machine's procedure: crank the Z column until the two red
        guide dots converge into one (or use the focus ruler from the accessory kit).</li>
    </ul>
    <div class="callout">The focus sweet spot is about ±2&nbsp;mm — the thickness of two credit
    cards. Bad focus is the #1 reason colors come out washed-out gray. After focusing,
    <b>do not touch the height crank or move the part again.</b></div>
  </div>

  <div class="card" id="s3">
    <h2><span class="stepnum">3</span>Calibrate — teach the tools your steel <span class="est">~1 hour, once per steel/finish</span></h2>
    <ol>
      <li>Double-click <code>mopa_panel.html</code>. Click the bar labeled
        <span class="kbd">Calibration — fit the model to your steel</span> near the bottom left.
        It unfolds into 12 recipes named <b>C00–C09, C25, C29900</b>, each with its numbers, e.g.
        <code>30% · 1000 mm/s · 280 kHz · 20 ns · 0.003 mm</code>.</li>
      <li>In LightBurn: draw twelve 10×10&nbsp;mm squares (Rectangle tool). Give each square its
        own layer (select it, click a color in the palette strip at the bottom). Double-click each
        layer in the <b>Cuts / Layers</b> panel, set it to <b>Fill</b>, and type in one recipe's
        Power, Speed, Frequency (kHz), <b>Q-Pulse Width</b> (ns) and <b>Line Interval</b> (the mm
        number). Engrave a small text label next to each square so you know which is which.</li>
      <li>Burn the grid on your focused scrap from Step 2.</li>
      <li>Take the piece to a window or outside — <b>real daylight</b>, not shop fluorescents —
        and hold it flat, facing you.</li>
      <li>Back in the Panel's Calibration drawer: click each recipe's little <b>color swatch</b>
        and adjust the picker until it matches the real square. Uncheck any square that failed or
        you skipped (minimum 4 checked; all 12 is better — if economizing, include at least one
        short-pulse recipe like C01 (8&nbsp;ns) and one long-pulse like C02 (60&nbsp;ns)).</li>
      <li>Click <span class="kbd">Fit model to observations</span>. After a few seconds it prints
        a score — <b>mean ΔE00 under 5 is good</b>.</li>
      <li>Click <span class="kbd">Export</span> → your browser downloads
        <code>mopa_calibration.json</code>. Save it in the job folder.</li>
    </ol>
    <div class="callout">If LightBurn has no "Q-Pulse Width" box, the device profile isn't set up
    as a MOPA source — fix that under <b>Edit → Device Settings</b> (or ask whoever installed
    LightBurn) before going further.</div>
    <p class="aside">You do NOT repeat this per job or per recipe. One calibration covers
    everything until the steel, the finish, or the lens condition changes.</p>
  </div>

  <div class="card" id="s4">
    <h2><span class="stepnum">4</span>Compile the artwork <span class="est">15 min</span></h2>
    <ol>
      <li>Double-click <code>mopa_image_compiler.html</code>.</li>
      <li>In the <b>Calibration</b> card, click <span class="kbd">Import calibration</span> and
        pick <code>mopa_calibration.json</code>. The label changes from "using literature
        defaults" to <b>"custom calibration active"</b> after a ~1-minute progress bar.</li>
      <li>Set the <b>steel</b> dropdown (top right).</li>
      <li><b>Source image</b> card: drag the customer's picture onto the drop box. Set
        <b>physical width</b> in mm. Leave <b>pixel pitch</b> at 0.2&nbsp;mm unless told otherwise.</li>
      <li><b>Mode</b> card: <b>full color</b> is the simple faithful option; <b>CMY cycle</b> makes
        the colors rotate as the part tilts (set tilt θ to 60–75°, leave intensity on "halftone
        coverage" and dots on "error diffusion" to start). The orange status line reports cycle
        quality, e.g. <code>C→M ΔE 6.1</code> — <b>under 10 per link is usable, under 5 is good</b>.</li>
      <li>Check the <b>Predicted previews</b> (original / head on / tilted). In CMY mode you can
        press <span class="kbd">Angle-sweep GIF (0° → θ → 0°)</span> for an animation of the tilt.</li>
      <li>Click <span class="kbd">Download ZIP (masks + sheet)</span> →
        <code>mopa_image_layers.zip</code>. Unzip it into the job folder.</li>
    </ol>
  </div>

  <div class="card" id="s5">
    <h2><span class="stepnum">5</span>Small test first <span class="est">30 min</span></h2>
    <ul>
      <li>Repeat Step 4 with <b>physical width set to ~20&nbsp;mm</b> and burn the mini version on
        scrap using Step 6's procedure.</li>
      <li>Judge it under a <b>directional light</b> — desk lamp, flashlight, or sun. Diffuse
        ceiling panels hide the tilt effect. Face-on first, then tilt to your θ.</li>
      <li>Colors wrong across the board? Go back to Step 3, correct the observed patch colors,
        <span class="kbd">Fit</span>, <span class="kbd">Export</span>, re-import in Step 4.
        One or two loops is normal.</li>
    </ul>
    <div class="callout good">Never run the real part first. This 30-minute loop is where jobs are
    saved or scrapped.</div>
  </div>

  <div class="card" id="s6">
    <h2><span class="stepnum">6</span>The real burn</h2>
    <ol>
      <li>In LightBurn, drag in <b>every layer <code>.png</code></b> from the ZIP (the ones listed
        in <code>settings.csv</code>'s <code>file</code> column — NOT the
        <code>preview_*.png</code> files).</li>
      <li>Give all images <b>identical position and size</b>: select each and type the same
        numbers into <b>XPos, YPos, Width, Height</b> in the top toolbar. They are printing plates
        — they must stack exactly.</li>
      <li>Each image on its own layer. In the layer's cut settings set
        <b>Image Mode = Threshold</b>. (Rows whose <code>mode</code> column says
        <code>image-grayscale</code> use <b>Image Mode = Grayscale</b> with Min Power from
        <code>min_power_pct</code> instead — only some compiler modes produce these.)</li>
      <li>Copy each layer's numbers from <code>settings.csv</code>:
        <code>power_pct</code> → Max Power, <code>speed_mm_s</code> → Speed,
        <code>freq_khz</code> → Frequency, <code>qpulse_ns</code> → Q-Pulse Width,
        <code>interval_mm</code> → Line Interval, <code>scan_angle_deg</code> → Scan Angle,
        <code>passes</code> → Number of Passes.</li>
      <li>Or open <code>project.lbrn2</code> from the ZIP with all of this pre-filled — it's
        experimental, so verify every layer against the CSV before trusting it.</li>
      <li>Press <b>Frame</b> to trace the outline on the part and confirm placement. Then run the
        layers <b>in the <code>order</code> column's sequence</b>.</li>
    </ol>
    <div class="callout danger">Type Q-Pulse Width values <b>exactly</b> as the CSV lists them.
    LightBurn accepts wrong values without warning — the machine just quietly does something
    different. And never move, re-clamp, or refocus the part between layers.</div>
  </div>

  <div class="card" id="s7">
    <h2><span class="stepnum">7</span>Inspect and file <span class="est">10 min</span></h2>
    <ul>
      <li>Judge the finished part like the test piece: directional light, face-on, then tilted —
        and demo it to the customer the same way; that's where the effect performs.</li>
      <li>Save <code>mopa_calibration.json</code>, the ZIP, the GIF, and a note of steel
        type / finish / date together in a job folder.</li>
      <li>Next job on the same steel skips Step 3 entirely and takes under an hour end to end.</li>
    </ul>
  </div>

  <footer>
    The two habits that separate clean results from scrap: <b>focus carefully and never disturb
    the part mid-job</b>, and <b>fix wrong colors at the calibration level</b> (the Step 3 → 5
    loop), not by hand-tweaking individual layer numbers — the CSV numbers only mean what the
    calibration made them mean. Predictions are hypotheses from a physical model: trends and the
    tilt behavior are reliable; absolute colors are honest to ΔE00 ≈ 10–20 uncalibrated and ≈ 2–5
    after the one-card calibration.
  </footer>
</main>
</body>
</html>
