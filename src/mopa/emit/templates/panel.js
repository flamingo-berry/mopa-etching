/* Panel UI. PHY = physics engine factory; DATA = embedded data blob. */
"use strict";
const PHY_ENG = PHY(DATA);
const $ = (id) => document.getElementById(id);
const hex = (rgb) => "#" + rgb.map((x) => Math.round(255 * x).toString(16).padStart(2, "0")).join("");
const TAUS = PHY_ENG.TAUS;

// Pairs a free-typed number box with a range slider (or any control). Typing any
// value works even when the slider itself only has coarse presets/steps; Enter or
// blur commits (clamped to [min,max]); Escape or an unparsable value reverts.
function wireTypedInput(boxEl, opts) {
  const commit = () => {
    const v0 = parseFloat(boxEl.value.trim());
    if (!Number.isFinite(v0)) { opts.resync(); return; }
    let v = v0;
    if (opts.min !== undefined) v = Math.max(v, opts.min);
    if (opts.max !== undefined) v = Math.min(v, opts.max);
    if (opts.isInt) v = Math.round(v);
    opts.onCommit(v);
  };
  boxEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { commit(); boxEl.blur(); }
    else if (e.key === "Escape") { opts.resync(); boxEl.blur(); }
  });
  boxEl.addEventListener("blur", commit);
  boxEl.addEventListener("focus", () => boxEl.select());
}

// ---------------- state ----------------
const state = {
  s: { power_pct: 30, speed_mm_s: 1000, freq_khz: 280, pulse_ns: 20,
       interval_mm: 0.003, hatch_angle_deg: 0, passes: 1, defocus_mm: 0,
       hatch_angle2_deg: null },
  material: "304", illum: "D65", bands: false,
  calib: Object.assign({}, DATA.calib_default),
  alpha: 45,
};
const DEFAULT_S = Object.assign({}, state.s);

// ---------------- controls ----------------
const log = Math.log, exp = Math.exp;
const CTLS = [
  { key: "pulse_ns", lb: "Q-Pulse Width", ez: "Q Pulse Width", unit: "ns",
    kind: "index", values: TAUS,
    fmt: (v) => Number.isInteger(v) ? String(v) : v.toFixed(1),
    tip: "How long each pulse lasts. Short pulses (2-9 ns) dump their energy into a ~0.1 um skin: hot, shallow, Fe-rich oxide. Long pulses (100-500 ns) heat ~1 um deep: gentler, Cr-rich oxide with cleaner interference colors. The M7 source has only these 16 waveforms - type any value and the panel will show what it actually snaps to." },
  { key: "freq_khz", lb: "Frequency", ez: "Frequency", unit: "kHz",
    kind: "log", min: 1, max: 4000, fmt: (v) => v >= 100 ? Math.round(v) : v.toFixed(1),
    tip: "Pulses per second. With speed it sets the pulse pitch and how much heat accumulates between pulses. Each pulse width has a cut-off frequency: below it (red zone) the source holds peak power constant and quietly reduces average power." },
  { key: "power_pct", lb: "Max Power", ez: "Power (%)", unit: "%",
    kind: "lin", min: 0, max: 100, step: 0.5,
    tip: "Percent of the 60 W rated average power; scales pulse energy and heating. The manual advises 10-75% and warns that sustained running above 80% shortens source life." },
  { key: "speed_mm_s", lb: "Speed", ez: "Speed", unit: "mm/s",
    kind: "log", min: 1, max: 7000, fmt: (v) => Math.round(v),
    tip: "Scan speed of the beam. Slower means more pulses per spot and a larger accumulated dose, so thicker oxide and a later color in the gold-purple-blue sequence." },
  { key: "interval_mm", lb: "Interval", ez: "Hatch Line Space", unit: "mm",
    kind: "log", min: 0.001, max: 0.5, fmt: (v) => v.toFixed(4),
    tip: "Spacing between hatch fill lines. Below the ~0.064 mm spot the lines overlap and multiply the dose. At a few micrometers the hatch itself acts as a diffraction grating - one of the angle-effect levers." },
  { key: "hatch_angle_deg", lb: "Scan Angle", ez: "Hatch Angle", unit: "°",
    kind: "lin", min: 0, max: 180, step: 1,
    tip: "Direction of the hatch lines. Does not change the diffuse color, but rotates the diffraction fans in azimuth - the knob behind the angle-flip dual-image effect (two interleaved fields at 0 and 90 deg)." },
  { key: "passes", lb: "Number of Passes", ez: "Loop Count", unit: "",
    kind: "lin", min: 1, max: 10, step: 1,
    tip: "How many times the whole pattern repeats. Dose adds up linearly - the same lever as slowing down, without changing pulse overlap or peak temperature." },
  { key: "defocus_mm", lb: "Z Offset (defocus)", ez: "manual focus column", unit: "mm",
    kind: "lin", min: -3, max: 3, step: 0.1,
    tip: "Distance out of focus (this machine focuses manually via the Z column). Defocus enlarges the ~64 um spot, lowering fluence and softening every effect; some published recipes defocus on purpose." },
];

function sliderPos(c, v) {
  if (c.kind === "index") return c.values.indexOf(PHY_ENG.snapPulse(v));
  if (c.kind === "log") return 1000 * (log(v) - log(c.min)) / (log(c.max) - log(c.min));
  return v;
}
function sliderVal(c, pos) {
  if (c.kind === "index") return c.values[Math.round(pos)];
  if (c.kind === "log") return exp(log(c.min) + (pos / 1000) * (log(c.max) - log(c.min)));
  return parseFloat(pos);
}
function buildControls() {
  const host = $("controls");
  host.innerHTML = "";
  for (const c of CTLS) {
    const div = document.createElement("div");
    div.className = "ctl";
    const rmin = c.kind === "index" ? 0 : c.kind === "log" ? 0 : c.min;
    const rmax = c.kind === "index" ? c.values.length - 1 : c.kind === "log" ? 1000 : c.max;
    const rstep = c.kind === "index" ? 1 : c.kind === "log" ? 1 : c.step;
    const helpIcon = c.tip
      ? `<span class="help" tabindex="0" data-tip="${c.tip}" data-pos="below">?</span>`
      : "";
    div.innerHTML =
      `<div class="row1"><label>${c.lb}${helpIcon} <span class="alias">${c.ez}</span></label>` +
      `<span class="valwrap"><input type="text" class="valbox" id="val-${c.key}" ` +
      `inputmode="decimal" autocomplete="off" spellcheck="false"><span class="unit">${c.unit}</span></span></div>` +
      `<input type="range" id="in-${c.key}" min="${rmin}" max="${rmax}" step="${rstep}">` +
      (c.key === "freq_khz" ? `<div class="freq-track" id="freq-track"></div>` : "") +
      `<div class="hint" id="hint-${c.key}"></div>`;
    host.appendChild(div);
    const rangeEl = div.querySelector("input[type=range]");
    const boxEl = div.querySelector(".valbox");
    rangeEl.value = sliderPos(c, state.s[c.key]);
    rangeEl.addEventListener("input", () => {
      state.s[c.key] = sliderVal(c, parseFloat(rangeEl.value));
      if (c.key === "pulse_ns") clampFreq();
      update();
    });
    const absMin = c.kind === "index" ? Math.min.apply(null, c.values) : c.min;
    const absMax = c.kind === "index" ? Math.max.apply(null, c.values) : c.max;
    wireTypedInput(boxEl, {
      min: absMin, max: absMax, isInt: c.key === "passes",
      resync: refreshControlLabels,
      onCommit: (v) => {
        state.s[c.key] = v;
        rangeEl.value = sliderPos(c, v);
        if (c.key === "pulse_ns") clampFreq();
        update();
      },
    });
  }
}
function clampFreq() {
  const [fmin, fmax] = PHY_ENG.freqBounds(state.s.pulse_ns);
  if (state.s.freq_khz > fmax) state.s.freq_khz = fmax;
  if (state.s.freq_khz < fmin) state.s.freq_khz = fmin;
  const c = CTLS.find((x) => x.key === "freq_khz");
  $("in-freq_khz").value = sliderPos(c, state.s.freq_khz);
}
function refreshControlLabels() {
  for (const c of CTLS) {
    const v = state.s[c.key];
    const shown = c.fmt ? c.fmt(v) : (c.step && c.step >= 1 ? Math.round(v) : v.toFixed(1));
    const box = $("val-" + c.key);
    if (document.activeElement !== box) box.value = shown;
  }
  const tau = PHY_ENG.snapPulse(state.s.pulse_ns);
  const f0 = PHY_ENG.cutoffKhz(tau), [fmin, fmax] = PHY_ENG.freqBounds(tau);
  $("hint-pulse_ns").textContent = `16 real M7 waveforms; this one allows ${fmin}–${fmax} kHz, full power above ${f0} kHz`;
  const cutpct = 100 * (log(f0) - log(1)) / (log(fmax) - log(1));
  const track = $("freq-track");
  if (track) track.style.setProperty("--cutpct", `${Math.min(cutpct, 100).toFixed(1)}%`);
  $("hint-freq_khz").innerHTML =
    `<span class="zone">red zone = below cut-off ${f0} kHz: average power collapses</span>`;
  $("hint-power_pct").textContent = "manual advisory 10–75%; >80% sustained shortens source life";
  $("hint-interval_mm").textContent = "spot Ø ≈ 64 µm at focus — intervals below ~0.064 mm overlap lines";
}

// ---------------- prediction + rendering ----------------
let pred = null, bandTimer = null;
function update() {
  refreshControlLabels();
  pred = PHY_ENG.predict(state.s, state.material, state.calib, PHY_ENG.ANGLES, false);
  render();
  if (state.bands) {
    clearTimeout(bandTimer);
    bandTimer = setTimeout(() => {
      pred.bands_de00 = PHY_ENG.bands(state.s, state.material, state.calib,
        PHY_ENG.ANGLES, pred.lab_d65);
      renderSwatches();
    }, 300);
  }
}

function render() {
  const badge = $("regime");
  badge.className = "regime " + pred.regime;
  badge.textContent = { oxide_color: "oxide color", melt_texture: "melt texture",
    engrave_ablate: "engrave / ablate", no_effect: "no visible effect" }[pred.regime];
  renderSwatches();
  renderWarnings();
  renderSpectrum();
  renderDiffraction();
  renderReadouts();
}

function renderSwatches() {
  const host = $("swatches");
  host.innerHTML = "";
  const other = state.illum === "D65" ? "LED" : "D65";
  pred.angles.forEach((th, i) => {
    const d = document.createElement("div");
    d.className = "sw";
    const c = hex(pred.srgb[state.illum][i]);
    const band = pred.bands_de00 ? `<div class="band">±ΔE ${pred.bands_de00[i].toFixed(0)}</div>` : "";
    const oog = pred.oog[state.illum][i] ? `<span class="oog" title="out of sRGB gamut">!</span>` : "";
    d.innerHTML = `<div class="chip" style="background:${c}">${oog}</div>` +
      `<div class="ang">${th}°</div><div class="hex">${c}</div>${band}`;
    host.appendChild(d);
  });
  const h2 = $("swatches2");
  h2.innerHTML = "";
  pred.angles.forEach((th, i) => {
    const d = document.createElement("div");
    d.innerHTML = `<div class="chip2" style="background:${hex(pred.srgb[other][i])}"></div>`;
    h2.appendChild(d.firstChild);
  });
  const cap = document.createElement("div");
  cap.className = "cap";
  cap.textContent = `thin row: same angles under ${other === "D65" ? "daylight (D65)" : "LED shop light"}`;
  h2.appendChild(cap);
}

function renderWarnings() {
  const host = $("warnings");
  host.innerHTML = "";
  for (const w of pred.warnings) {
    const kind = w.match(/^\[(\w+)\]/)[1];
    const div = document.createElement("div");
    div.className = kind;
    div.textContent = w.replace(/^\[\w+\]\s*/, "");
    host.appendChild(div);
  }
}

// sequential single-hue ramp for angle series (angle = magnitude), light -> dark
const ANGLE_RAMP = ["#cfe3f5", "#a8cdec", "#82b6e2", "#5f9dd3", "#417fba", "#2c5f96"];
function renderSpectrum() {
  const cv = $("spectrum"), ctx = cv.getContext("2d");
  const W = cv.width = cv.clientWidth * 2, H = cv.height = 480;
  ctx.scale(1, 1);
  ctx.clearRect(0, 0, W, H);
  const mL = 70, mR = 60, mT = 24, mB = 44;
  const x = (lam) => mL + ((lam - 380) / 400) * (W - mL - mR);
  const y = (R) => H - mB - R * (H - mT - mB);
  ctx.strokeStyle = "#2c323c"; ctx.fillStyle = "#6d7684";
  ctx.font = "20px system-ui"; ctx.lineWidth = 1;
  for (let g = 0; g <= 1.0001; g += 0.25) {
    ctx.beginPath(); ctx.moveTo(mL, y(g)); ctx.lineTo(W - mR, y(g)); ctx.stroke();
    ctx.fillText(g.toFixed(2), 8, y(g) + 6);
  }
  for (let lam = 400; lam <= 780; lam += 100) {
    ctx.fillText(`${lam}`, x(lam) - 18, H - 12);
  }
  ctx.fillText("nm", W - mR + 14, H - 12);
  pred.R.forEach((row, i) => {
    ctx.strokeStyle = ANGLE_RAMP[i]; ctx.lineWidth = 3;
    ctx.beginPath();
    DATA.lam.forEach((lam, k) => {
      const px = x(lam), py = y(row[k]);
      k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    });
    ctx.stroke();
    if (i === 0 || i === pred.R.length - 1) {
      ctx.fillStyle = ANGLE_RAMP[i];
      ctx.fillText(`${pred.angles[i]}°`, W - mR + 6, y(row[row.length - 1]) + 6);
      ctx.fillStyle = "#6d7684";
    }
  });
}

function renderDiffraction() {
  const cv = $("diffraction"), ctx = cv.getContext("2d");
  const W = cv.width = cv.clientWidth * 2, H = cv.height = 460;
  ctx.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H - 40, Rr = Math.min(W / 2 - 40, H - 80);
  // surface
  ctx.strokeStyle = "#8b93a0"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(30, cy); ctx.lineTo(W - 30, cy); ctx.stroke();
  // normal
  ctx.strokeStyle = "#3a414d"; ctx.setLineDash([8, 8]); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - Rr); ctx.stroke();
  ctx.setLineDash([]);
  const ray = (deg, len, color, wdt) => {
    const a = ((90 - deg) * Math.PI) / 180;
    ctx.strokeStyle = color; ctx.lineWidth = wdt;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + len * Math.cos(a) * (deg < 0 ? 1 : 1), cy - len * Math.sin(a));
    ctx.stroke();
  };
  const alpha = state.alpha;
  ray(-alpha, Rr, "#e8eaed", 4);                 // incident (drawn left of normal)
  ctx.font = "20px system-ui"; ctx.fillStyle = "#a8b0bb";
  ctx.fillText("light", cx - Rr * Math.sin((alpha * Math.PI) / 180) - 55,
               cy - Rr * Math.cos((alpha * Math.PI) / 180) + 0);
  ray(alpha, Rr * 0.92, "#8b93a0", 3);           // specular
  ctx.fillText("specular", cx + Rr * 0.92 * Math.sin((alpha * Math.PI) / 180) - 30,
               cy - Rr * 0.92 * Math.cos((alpha * Math.PI) / 180) - 8);
  // LIPSS fans m = +/-1
  const cov = pred.lipss.coverage;
  let drewFan = false;
  if (cov > 0.02) {
    for (const m of [1, -1]) {
      const pts = PHY_ENG.fan(pred.lipss.period_um, alpha, m, 161);
      for (const [b, lam] of pts) {
        const rgb = PHY_ENG.wavelengthToSrgb(lam);
        ctx.globalAlpha = Math.min(0.15 + 1.6 * cov, 0.9);
        ray(b, Rr * 0.8, hex(rgb), 3);
        ctx.globalAlpha = 1;
        drewFan = true;
      }
    }
  }
  // hatch grating fan (only when interval acts as a visible grating)
  const p_um = state.s.interval_mm * 1000;
  if (p_um <= 5.0) {
    for (let m = 1; m <= 8; m++) {
      const pts = PHY_ENG.fan(p_um / 1000, alpha, m, 161);
      for (const [b, lam] of pts) {
        ctx.globalAlpha = 0.25 / Math.sqrt(m);
        ray(b, Rr * 0.6, hex(PHY_ENG.wavelengthToSrgb(lam)), 2);
        ctx.globalAlpha = 1;
        drewFan = true;
      }
    }
  }
  $("diff-tag").textContent = pred.lipss.speculative && cov > 0.02
    ? "LIPSS component speculative at these settings" : "";
  $("diff-note").textContent = drewFan
    ? `fans rotate with Scan Angle (${Math.round(state.s.hatch_angle_deg)}°); colors = wavelengths thrown per view angle`
    : (cov <= 0.02 && p_um > 5
      ? "no significant grating at these settings — color is thin-film interference only"
      : "");
}

function renderReadouts() {
  const e = pred.energy;
  const rows = [
    ["avg power", `${e.P_avg_W.toFixed(1)} W`,
     "Average optical power actually emitted, after the cut-off rule. Below a waveform's cut-off frequency this is less than the power slider implies."],
    ["pulse energy", `${(e.E_pulse_mJ * 1000).toFixed(1)} µJ`,
     "Energy per pulse = average power / frequency, capped by the waveform's maximum (up to ~2 mJ for long pulses)."],
    ["peak fluence F_p", `${e.F_p.toFixed(2)} J/cm²`,
     "Energy density at the center of a single pulse (Gaussian peak). Drives the per-pulse temperature spike; the ablation boundary scales as the square root of pulse width."],
    ["areal dose F_acc", `${e.F_acc.toFixed(0)} J/cm²`,
     "Average energy per area = power / (speed x interval) x passes. Frequency-independent - two settings with equal dose but different pulse width still mark differently, which is exactly the MOPA advantage."],
    ["pulse pitch", `${e.p_um.toFixed(2)} µm`,
     "Distance between consecutive pulses along a scan line = speed / frequency."],
    ["overlap along line", `${(100 * Math.max(e.phi_x, -1)).toFixed(0)} %`,
     "How much consecutive spots overlap (spot is ~64 um at focus). Negative would mean gaps between pulses."],
    ["pulses per spot", `${e.N_x.toFixed(0)}`,
     "How many pulses hit a given point during one line pass."],
    ["effective N per point", `${e.N_eff.toFixed(0)}`,
     "Pulses per point including overlapping hatch lines and passes - the total dose multiplier the oxide integrates."],
    ["spot Ø", `${(2 * e.w_um).toFixed(0)} µm`,
     "Beam diameter at the work surface; grows with Z offset (defocus)."],
    ["T floor / peak", `${Math.round(pred.T_floor_K)} / ${Math.round(pred.T_peak_K)} K`,
     "Modeled background temperature between pulses / peak temperature during a pulse. Oxide growth is exponential in these, which is why small setting changes move colors a lot."],
    ["absorptance @1064", pred.A_1064.toFixed(2),
     "Fraction of the laser light absorbed. Cold polished steel ~0.40, rising toward ~0.8 as oxide grows - a self-reinforcing loop the model iterates."],
    ["oxide thickness H", `${pred.H_nm.toFixed(0)} nm`,
     "Predicted oxide film thickness. Roughly 20-130 nm spans the first interference order: gold, brown, purple, blue, cyan, then second-order yellow."],
    ["roughness Ra", `${pred.Ra_um.toFixed(2)} µm`,
     "Modeled surface roughness. Higher frequency smooths the melt; wide intervals and heavy dose roughen. Controls gloss more than hue."],
    ["LIPSS coverage", `${(100 * pred.lipss.coverage).toFixed(0)} %${pred.lipss.speculative ? " (spec.)" : ""}`,
     "Estimated area fraction covered by sub-micrometer ripples. Marginal with nanosecond pulses, so treated as speculative unless overlap, fluence and short pulses all line up."],
    ["grating period", `${pred.lipss.period_um.toFixed(2)} µm`,
     "Ripple spacing, close to the 1.064 um laser wavelength. Sets where the diffraction fan lands; a ~1 um grating spreads the whole visible band in first order."],
  ];
  $("readouts").innerHTML = rows.map(
    ([k, v, tip]) => `<div><span class="k">${k}<span class="help" tabindex="0" data-tip="${tip}">?</span></span><span class="v">${v}</span></div>`).join("");
  const ph = pred.phases;
  $("phasebar").innerHTML =
    `<div style="width:${100 * ph.cr2o3}%;background:#4f7d58"></div>` +
    `<div style="width:${100 * ph.fe2o3}%;background:#8a5b47"></div>` +
    `<div style="width:${100 * ph.fe3o4}%;background:#3f4552"></div>`;
  $("Hband").textContent = `${pred.H_nm.toFixed(0)} nm`;
}

// ---------------- presets ----------------
function buildPresets() {
  const sel = $("presets");
  sel.innerHTML = `<option value="">— pick a target effect or recipe —</option>`;
  const groups = [];
  const P = DATA.presets;
  if (DATA.card && DATA.card.recipes) {
    const g = document.createElement("optgroup");
    g.label = "Manufacturer colour card (LightBurn, 60W-M7)";
    DATA.card.recipes.forEach((r, i) => {
      const o = document.createElement("option");
      o.value = `card:${i}`;
      o.textContent = `${r.name} — ${r.power_pct}% · ${r.speed_mm_s} mm/s · ${r.freq_khz} kHz · ${r.pulse_ns} ns · ${r.interval_mm} mm`;
      g.appendChild(o);
    });
    groups.push(g);
  }
  if (P.named) {
    const g = document.createElement("optgroup");
    g.label = "Named colors (model-mined)";
    for (const [name, arr] of Object.entries(P.named)) {
      arr.slice(0, 1).forEach((p, j) => {
        const o = document.createElement("option");
        o.value = `named:${name}:${j}`;
        o.textContent = `${name} (model ΔE ${p.dE_to_target})`;
        g.appendChild(o);
      });
    }
    groups.push(g);
  }
  if (P.creative) {
    const g = document.createElement("optgroup");
    g.label = "Creative effects — beyond flat logo fields";
    const names = {
      angle_flip_dual_image: "angle-flip dual image (rotate part → image swaps)",
      iridescent_gradient: "iridescent gradient (smooth color ramp)",
      hidden_watermark: "hidden watermark (appears when tilted)",
      metallic_extremes: "metallic extremes (super-black / mirror)",
    };
    for (const k of Object.keys(P.creative)) {
      const o = document.createElement("option");
      o.value = `creative:${k}`;
      o.textContent = names[k] || k;
      g.appendChild(o);
    }
    groups.push(g);
  }
  groups.forEach((g) => sel.appendChild(g));
  sel.addEventListener("change", applyPreset);
}
function applySettings(sd) {
  for (const k of Object.keys(state.s)) if (k in sd) state.s[k] = sd[k];
  for (const c of CTLS) $("in-" + c.key).value = sliderPos(c, state.s[c.key]);
  clampFreq();
  update();
}
function applyPreset() {
  const v = $("presets").value;
  $("preset-notes").textContent = "";
  $("preset-extra").innerHTML = "";
  if (!v) return;
  const [kind, a, b] = v.split(":");
  if (kind === "card") {
    const r = DATA.card.recipes[+a];
    applySettings({ power_pct: r.power_pct, speed_mm_s: r.speed_mm_s,
      freq_khz: r.freq_khz, pulse_ns: r.pulse_ns, interval_mm: r.interval_mm,
      passes: r.passes });
    $("preset-notes").textContent =
      "Manufacturer recipe. Note: the card file requests a pulse width the M7 source " +
      "doesn't have in some rows — the panel snaps to the real waveform and predicts that.";
  } else if (kind === "named") {
    const p = DATA.presets.named[a][+b];
    applySettings(p.settings);
    $("preset-notes").textContent =
      `Mined from an 8000-point sweep of the valid input space; closest robust match to "${a}".`;
  } else if (kind === "creative") {
    const c = DATA.presets.creative[a];
    $("preset-notes").textContent = c.notes || "";
    if (a === "iridescent_gradient") {
      applySettings(c.base_settings);
      const ramp = document.createElement("div");
      ramp.className = "ramp";
      c.power_ramp.forEach((st) => {
        const d = document.createElement("div");
        d.style.background = hex(st.srgb);
        d.title = `${st.power_pct}% → H ${st.H_nm} nm`;
        ramp.appendChild(d);
      });
      $("preset-extra").appendChild(ramp);
      const cap = document.createElement("div");
      cap.className = "notes";
      cap.style.marginTop = "4px";
      cap.textContent = `power ${c.power_ramp[0].power_pct}% → ${c.power_ramp[c.power_ramp.length - 1].power_pct}%, hover ramp for H`;
      $("preset-extra").appendChild(cap);
    } else if (a === "angle_flip_dual_image") {
      applySettings(c.field_A);
      addAB("field A (0°)", c.field_A, "field B (90°)", c.field_B);
    } else if (a === "hidden_watermark") {
      applySettings(c.background);
      addAB("background", c.background, "watermark", c.watermark);
      $("preset-notes").textContent += `\nPredicted ΔE00: ${c.dE_at_normal} head-on → ${c.dE_at_75deg} at 75°.`;
    } else if (a === "metallic_extremes") {
      applySettings(c.super_black.settings);
      addAB("super-black", c.super_black.settings,
            "mirror-bright", c.mirror_bright ? c.mirror_bright.settings : null);
    }
  }
}
function addAB(nameA, sA, nameB, sB) {
  const div = document.createElement("div");
  div.className = "btnrow";
  const bA = document.createElement("button");
  bA.textContent = `apply ${nameA}`;
  bA.onclick = () => applySettings(sA);
  div.appendChild(bA);
  if (sB) {
    const bB = document.createElement("button");
    bB.textContent = `apply ${nameB}`;
    bB.onclick = () => applySettings(sB);
    div.appendChild(bB);
  }
  $("preset-extra").appendChild(div);
}

// ---------------- calibration ----------------
function buildCalib() {
  const host = $("calib-rows");
  host.innerHTML = "";
  DATA.card.recipes.forEach((r, i) => {
    const s = { power_pct: r.power_pct, speed_mm_s: r.speed_mm_s, freq_khz: r.freq_khz,
      pulse_ns: r.pulse_ns, interval_mm: r.interval_mm, passes: r.passes,
      hatch_angle_deg: 0, defocus_mm: 0, hatch_angle2_deg: null };
    const p = PHY_ENG.predict(s, state.material, state.calib, [0], false);
    const row = document.createElement("div");
    row.className = "calrow";
    row.innerHTML = `<b>${r.name}</b>` +
      `<span class="params">${r.power_pct}% · ${r.speed_mm_s} mm/s · ${r.freq_khz} kHz · ${r.pulse_ns} ns · ${r.interval_mm} mm</span>` +
      `<input type="color" id="cal-c-${i}" value="${hex(p.srgb.D65[0])}">` +
      `<input type="checkbox" id="cal-u-${i}" checked>`;
    host.appendChild(row);
  });
  buildCalibSliders();
}
const CAL_LABELS = { B: "oxide growth rate B", T_A: "activation temp T_A",
  eta_heat: "heat retention η", porosity: "cap porosity",
  w_interference: "interference vs pigment", k_CrFe: "Cr/Fe partition" };
const CAL_TIPS = {
  B: "Effective oxide growth-rate prefactor (Wagner law). A laser-regime value - transient melt-assisted oxidation runs orders of magnitude faster than furnace kinetics. Scales all thicknesses up or down together.",
  T_A: "Activation temperature of oxide growth - how steeply growth responds to temperature. Higher means colors bunch up near the hot settings.",
  eta_heat: "Fraction of absorbed pulse energy retained as heat (the rest is lost to plume, radiation, ejecta). Literature: ~0.4 for ps pulses, 0.6-0.9 for ns.",
  porosity: "Air fraction of the outer third of the oxide film. More porosity lowers its refractive index and strengthens the color shift with viewing angle - a key part of the gold-to-blue flip.",
  w_interference: "Blend between structural (thin-film interference) color and the intrinsic pigment color of the oxides. The literature genuinely disagrees on which dominates, so it is a slider, not an assumption.",
  k_CrFe: "Shifts the oxide phase mix between Cr-rich (transparent, clean interference colors) and Fe-rich (darker, more pigment-like).",
};
function buildCalibSliders() {
  const host = $("calib-sliders");
  host.innerHTML = "<div class='notes' style='margin-bottom:6px'>Model constants (drag to explore; Fit sets them):</div>";
  for (const k of Object.keys(PHY_ENG.CALIB_RANGES)) {
    const [lo, hi] = PHY_ENG.CALIB_RANGES[k];
    const div = document.createElement("div");
    div.className = "ctl";
    div.innerHTML = `<div class="row1"><label>${CAL_LABELS[k]}` +
      `<span class="help" tabindex="0" data-tip="${CAL_TIPS[k]}">?</span></label>` +
      `<input type="text" class="valbox wide" id="cval-${k}" inputmode="decimal" ` +
      `autocomplete="off" spellcheck="false"></div>` +
      `<input type="range" id="cin-${k}" min="0" max="1000" step="1">`;
    host.appendChild(div);
    const rangeEl = div.querySelector("input[type=range]");
    const boxEl = div.querySelector(".valbox");
    const toPos = (v) => k === "B"
      ? 1000 * (log(v) - log(lo)) / (log(hi) - log(lo))
      : 1000 * (v - lo) / (hi - lo);
    const toVal = (p) => k === "B"
      ? exp(log(lo) + (p / 1000) * (log(hi) - log(lo)))
      : lo + (p / 1000) * (hi - lo);
    rangeEl.value = toPos(state.calib[k]);
    rangeEl.addEventListener("input", () => {
      state.calib[k] = toVal(parseFloat(rangeEl.value));
      refreshCalibLabels();
      update();
    });
    wireTypedInput(boxEl, {
      min: lo, max: hi,
      resync: refreshCalibLabels,
      onCommit: (v) => {
        state.calib[k] = v;
        rangeEl.value = toPos(v);
        refreshCalibLabels();
        update();
      },
    });
  }
  refreshCalibLabels();
}
function refreshCalibLabels() {
  for (const k of Object.keys(PHY_ENG.CALIB_RANGES)) {
    const v = state.calib[k];
    const box = $("cval-" + k);
    if (document.activeElement !== box) {
      box.value = k === "B" ? v.toExponential(2) : k === "T_A" ? Math.round(v) : v.toFixed(3);
    }
  }
}
function hexToLab(h) {
  const rgb = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  const Mi = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]];
  const xyz = Mi.map((row) => 100 * (row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]));
  return PHY_ENG.xyzToLab(xyz, "D65");
}
function runFit() {
  const obs = [];
  DATA.card.recipes.forEach((r, i) => {
    if (!$("cal-u-" + i).checked) return;
    obs.push({
      settings: { power_pct: r.power_pct, speed_mm_s: r.speed_mm_s, freq_khz: r.freq_khz,
        pulse_ns: r.pulse_ns, interval_mm: r.interval_mm, passes: r.passes,
        hatch_angle_deg: 0, defocus_mm: 0, hatch_angle2_deg: null },
      lab: hexToLab($("cal-c-" + i).value),
    });
  });
  if (obs.length < 4) { $("fit-status").textContent = "need at least 4 patches"; return; }
  $("fit-status").textContent = "fitting… (a few seconds)";
  setTimeout(() => {
    const res = PHY_ENG.fitCalib(obs, state.material, state.calib);
    state.calib = Object.assign({}, state.calib, res.calib);
    buildCalibSliders();
    update();
    $("fit-status").textContent =
      `fit done — mean ΔE00 over ${obs.length} patches: ${res.meanDE00.toFixed(2)} ` +
      (res.meanDE00 < 5 ? "(good)" : "(model limits reached — trust trends over absolutes)");
  }, 30);
}

// ---------------- top bar + misc ----------------
function wire() {
  $("material").addEventListener("change", (e) => { state.material = e.target.value; update(); });
  $("illum").addEventListener("change", (e) => { state.illum = e.target.value; update(); });
  $("bands").addEventListener("change", (e) => { state.bands = e.target.checked; update(); });
  const alphaRange = $("alpha-range"), alphaBox = $("alpha-val");
  alphaRange.value = state.alpha;
  alphaBox.value = state.alpha;
  alphaRange.addEventListener("input", () => {
    state.alpha = parseFloat(alphaRange.value);
    alphaBox.value = state.alpha;
    renderDiffraction();
  });
  wireTypedInput(alphaBox, {
    min: 0, max: 85,
    resync: () => { alphaBox.value = state.alpha; },
    onCommit: (v) => {
      state.alpha = v;
      alphaRange.value = v;
      alphaBox.value = v;
      renderDiffraction();
    },
  });
  $("fit-btn").addEventListener("click", runFit);
  $("calib-reset").addEventListener("click", () => {
    state.calib = Object.assign({}, DATA.calib_default);
    buildCalibSliders(); update();
    $("fit-status").textContent = "constants reset to literature defaults";
  });
  $("calib-export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ calib: state.calib, material: state.material }, null, 1)],
      { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mopa_calibration.json";
    a.click();
  });
  $("calib-import").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then((t) => {
      const j = JSON.parse(t);
      state.calib = Object.assign({}, DATA.calib_default, j.calib || j);
      buildCalibSliders(); update();
      $("fit-status").textContent = "calibration imported";
    });
  });
  $("copy-settings").addEventListener("click", () => {
    const s = state.s, tau = PHY_ENG.snapPulse(s.pulse_ns);
    const txt = `LightBurn: Power ${s.power_pct.toFixed(1)}% | Speed ${Math.round(s.speed_mm_s)} mm/s | ` +
      `Freq ${s.freq_khz >= 100 ? Math.round(s.freq_khz) : s.freq_khz.toFixed(1)} kHz | Q-Pulse ${tau} ns | ` +
      `Interval ${s.interval_mm.toFixed(4)} mm | Angle ${Math.round(s.hatch_angle_deg)}° | ` +
      `Passes ${s.passes} | Z ${s.defocus_mm.toFixed(1)} mm`;
    navigator.clipboard && navigator.clipboard.writeText(txt);
    $("copy-settings").textContent = "Copied ✓";
    setTimeout(() => ($("copy-settings").textContent = "Copy settings"), 1200);
  });
  $("reset-settings").addEventListener("click", () => applySettings(DEFAULT_S));
}

buildControls();
buildPresets();
buildCalib();
wire();
update();
