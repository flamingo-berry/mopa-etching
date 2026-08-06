/* MOPA Image Compiler. Uses PHY (physics engine factory), DATA (shared blob),
 * ATLAS (settings + baked Labs at [0,45,60,75] deg). All client-side. */
"use strict";
const PHY_ENG = PHY(DATA);
const $ = (id) => document.getElementById(id);
const hex = (rgb) => "#" + rgb.map((x) => Math.round(255 * Math.min(Math.max(x, 0), 1)).toString(16).padStart(2, "0")).join("");
const ATL_ANGLES = ATLAS.angles; // [0,45,60,75]

// ------------------------------------------------ color helpers (sRGB <-> Lab, D65)
function srgbToLab(r, g, b) {
  const f = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
  const rl = f(r), gl = f(g), bl = f(b);
  const X = 100 * (0.4124 * rl + 0.3576 * gl + 0.1805 * bl);
  const Y = 100 * (0.2126 * rl + 0.7152 * gl + 0.0722 * bl);
  const Z = 100 * (0.0193 * rl + 0.1192 * gl + 0.9505 * bl);
  const wn = [95.047, 100.0, 108.883];
  const ff = (t) => (t > 0.008856 ? Math.cbrt(t) : t * 7.787 + 16 / 116);
  const fx = ff(X / wn[0]), fy = ff(Y / wn[1]), fz = ff(Z / wn[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
const dE76 = (a, b) => {
  const d0 = a[0] - b[0], d1 = a[1] - b[1], d2 = a[2] - b[2];
  return Math.sqrt(d0 * d0 + d1 * d1 + d2 * d2);
};

// ------------------------------------------------ atlas access
// entry i: settings + labs[angleIdx] = [L,a,b]; labs recomputable after calibration import
const atlas = ATLAS.rows.map((r) => ({
  settings: { power_pct: r[0], speed_mm_s: r[1], freq_khz: r[2], pulse_ns: r[3],
    interval_mm: r[4], passes: r[5], hatch_angle_deg: 0, defocus_mm: 0, hatch_angle2_deg: null },
  labs: [[r[6], r[7], r[8]], [r[9], r[10], r[11]], [r[12], r[13], r[14]], [r[15], r[16], r[17]]],
}));
let calib = Object.assign({}, DATA.calib_default);
let calibCustom = false;

function angIdx(deg) { return ATL_ANGLES.indexOf(deg); }

async function recomputeAtlas() {
  const busy = $("busy");
  busy.style.display = "block";
  for (let i = 0; i < atlas.length; i++) {
    const p = PHY_ENG.predict(atlas[i].settings, state.material, calib, ATL_ANGLES, false);
    atlas[i].labs = p.lab_d65;
    if (i % 60 === 0) {
      busy.value = (100 * i) / atlas.length;
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  busy.style.display = "none";
}

// ------------------------------------------------ state + inputs
const state = {
  material: "304",
  imgs: { main: null, reveal: null, flip: null },   // {w,h,data:Uint8ClampedArray}
  widthMm: 100, pitchMm: 0.2,
  mode: "full",
  K: 10, dither: true, angleOpt: false, flipOn: false,
  baseColor: "#b03080", baseChan: "m", revealSrc: "chan", revealChan: "c",
  revealAng: 60, encoder: "pairs", KL: 5,
  iridChan: "lum",
  cmyTheta: 60, cmyIntensity: "halftone", cmyLevels: 4, cmyThresh: 0.5,
  cmyDither: "diffusion", cmyCell: 4, cmyK: "black",
  result: null,   // {layers, gridW, gridH, previews, notes}
};

function loadImageInto(slot, file) {
  const img = new Image();
  img.onload = () => {
    state.imgs[slot] = img;
    if (slot === "main") $("drop-main").textContent = `${file.name} (${img.naturalWidth}×${img.naturalHeight})`;
    if (slot === "reveal") $("drop-reveal").textContent = `reveal: ${file.name}`;
    if (slot === "flip") $("drop-flip").textContent = `flip: ${file.name}`;
    schedule();
  };
  img.src = URL.createObjectURL(file);
}
function wireDrop(dropId, fileId, slot) {
  const d = $(dropId), f = $(fileId);
  d.addEventListener("click", () => f.click());
  d.addEventListener("dragover", (e) => e.preventDefault());
  d.addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer.files[0]) loadImageInto(slot, e.dataTransfer.files[0]);
  });
  f.addEventListener("change", () => f.files[0] && loadImageInto(slot, f.files[0]));
}

function sampleGrid(img, W, H) {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  cx.drawImage(img, 0, 0, W, H);
  return cx.getImageData(0, 0, W, H).data;
}
function channelOf(data, i, chan) {
  const r = data[4 * i] / 255, g = data[4 * i + 1] / 255, b = data[4 * i + 2] / 255;
  if (chan === "lum") return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (chan === "c") return 1 - r;
  if (chan === "m") return 1 - g;
  return 1 - b; // "y"
}

// ------------------------------------------------ k-means (Lab, k-means++)
function kmeansLab(labs, K, iters = 14) {
  const n = labs.length;
  const cents = [labs[Math.floor(n / 2)].slice()];
  while (cents.length < K) {
    let best = 0, bi = 0;
    for (let i = 0; i < n; i += 7) {
      let dmin = 1e9;
      for (const c of cents) dmin = Math.min(dmin, dE76(labs[i], c));
      if (dmin > best) { best = dmin; bi = i; }
    }
    cents.push(labs[bi].slice());
  }
  const assign = new Int32Array(n);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      let dmin = 1e9, a = 0;
      for (let k = 0; k < cents.length; k++) {
        const d = dE76(labs[i], cents[k]);
        if (d < dmin) { dmin = d; a = k; }
      }
      assign[i] = a;
    }
    const sum = cents.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const s = sum[assign[i]];
      s[0] += labs[i][0]; s[1] += labs[i][1]; s[2] += labs[i][2]; s[3]++;
    }
    for (let k = 0; k < cents.length; k++)
      if (sum[k][3] > 0) cents[k] = [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]];
  }
  return cents;
}

// ------------------------------------------------ palette matching
function shiftOf(e, ai) { return PHY_ENG.deltaE00(e.labs[0], e.labs[ai]); }
function bestAtlasEntry(targetLab, angleOpt) {
  const ai = angIdx(60);
  let best = null, bs = 1e9;
  for (const e of atlas) {
    let score = dE76(targetLab, e.labs[0]);
    if (score > bs + 15) continue;
    score = PHY_ENG.deltaE00(targetLab, e.labs[0]);
    if (angleOpt) score -= 0.45 * shiftOf(e, ai);
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}
function labToSrgbArr(lab) { return PHY_ENG.labToSrgb(lab, "D65"); }

// metamer pair near a target head-on Lab: match at 0, split at reveal angle.
// Strict pass first; if the target sits in a sparse gamut region, retry with a
// wider candidate radius and looser head-on match (the base image stays coherent
// because all pixels of a tone move together).
function pairSearch(targetLab0, revealAngleDeg) {
  const ai = angIdx(revealAngleDeg);
  for (const [radius, d0max, minSplit] of [[9, 3.5, 5], [16, 4.5, 5], [24, 5.5, 4]]) {
    const cands = [];
    for (const e of atlas) {
      const d = dE76(targetLab0, e.labs[0]);
      if (d < radius) cands.push([d, e]);
    }
    cands.sort((a, b) => a[0] - b[0]);
    const pool = cands.slice(0, 110).map((x) => x[1]);
    let best = null, bs = -1e9;
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const d0 = PHY_ENG.deltaE00(pool[i].labs[0], pool[j].labs[0]);
        if (d0 > d0max) continue;
        const dr = PHY_ENG.deltaE00(pool[i].labs[ai], pool[j].labs[ai]);
        if (dr < minSplit) continue;
        const fit = 0.5 * (PHY_ENG.deltaE00(targetLab0, pool[i].labs[0])
                         + PHY_ENG.deltaE00(targetLab0, pool[j].labs[0]));
        const score = dr - 1.5 * d0 - 0.6 * fit;
        if (score > bs) { bs = score; best = [pool[i], pool[j], d0, dr]; }
      }
    }
    if (best) return best;
  }
  return null; // [alpha, beta, d0, dReveal] or null
}

// single-bitmap family search: power-only metamers within one family.
// Long pulse widths are where power ramps self-intersect head-on (found at
// 250-500 ns in the Python probe), so sampling is stratified toward them.
async function familyScan(revealAngleDeg) {
  const rng = (n) => Math.floor(Math.random() * n);
  const powers = [];
  for (let P = 12; P <= 78; P += 3) powers.push(P);
  const longTau = atlas.filter((e) => e.settings.pulse_ns >= 150);
  const midTau = atlas.filter((e) => e.settings.pulse_ns >= 45 && e.settings.pulse_ns < 150);
  const pick = (t) => (t % 3 === 2 ? atlas[rng(atlas.length)]
    : t % 3 === 1 && midTau.length ? midTau[rng(midTau.length)]
    : longTau.length ? longTau[rng(longTau.length)] : atlas[rng(atlas.length)]);
  let best = null, bs = -1e9;
  const busy = $("busy");
  busy.style.display = "block";
  for (let t = 0; t < 48; t++) {
    const fs = pick(t).settings;
    const L0 = [], LR = [], ok = [];
    for (const P of powers) {
      const s = Object.assign({}, fs, { power_pct: P });
      const p = PHY_ENG.predict(s, state.material, calib, [0, revealAngleDeg], false);
      L0.push(p.lab_d65[0]); LR.push(p.lab_d65[1]); ok.push(p.regime === "oxide_color");
    }
    for (let i = 0; i < powers.length; i++) {
      for (let j = i + 2; j < powers.length; j++) {
        if (!(ok[i] && ok[j])) continue;
        const d0 = PHY_ENG.deltaE00(L0[i], L0[j]);
        if (d0 > 4) continue;
        const dr = PHY_ENG.deltaE00(LR[i], LR[j]);
        const score = dr - 2 * d0;
        if (score > bs) {
          bs = score;
          best = { fs, Pa: powers[i], Pb: powers[j], d0, dr, powers, L0: L0.slice(), LR: LR.slice() };
        }
      }
    }
    busy.value = (100 * t) / 48;
    await new Promise((r) => setTimeout(r, 0));
  }
  busy.style.display = "none";
  return best;
}

// ------------------------------------------------ encoders
function gridDims() {
  const img = state.imgs.main;
  const W = Math.max(8, Math.round(state.widthMm / state.pitchMm));
  const H = Math.max(8, Math.round(W * img.naturalHeight / img.naturalWidth));
  const cap = 620;
  const sc = Math.min(1, cap / Math.max(W, H));
  return [Math.round(W * sc), Math.round(H * sc)];
}

function encodeFull() {
  const [W, H] = gridDims();
  const data = sampleGrid(state.imgs.main, W, H);
  const n = W * H;
  const labs = new Array(n);
  for (let i = 0; i < n; i++)
    labs[i] = srgbToLab(data[4 * i] / 255, data[4 * i + 1] / 255, data[4 * i + 2] / 255);
  const cents = kmeansLab(labs, state.K);
  const seen = new Map();
  const palette = [];
  for (const c of cents) {
    const e = bestAtlasEntry(c, state.angleOpt);
    const key = JSON.stringify(e.settings);
    if (!seen.has(key)) {
      seen.set(key, palette.length);
      palette.push({ entry: e, requested: c,
        dE: PHY_ENG.deltaE00(c, e.labs[0]).toFixed(1) });
    }
  }
  // assignment with optional Floyd-Steinberg in Lab
  const assign = new Int32Array(n);
  const work = labs.map((l) => l.slice());
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let bi = 0, bd = 1e9;
      for (let k = 0; k < palette.length; k++) {
        const d = dE76(work[i], palette[k].entry.labs[0]);
        if (d < bd) { bd = d; bi = k; }
      }
      assign[i] = bi;
      if (state.dither) {
        const pl = palette[bi].entry.labs[0];
        const err = [work[i][0] - pl[0], work[i][1] - pl[1], work[i][2] - pl[2]];
        const push = (xx, yy, f) => {
          if (xx < 0 || xx >= W || yy >= H) return;
          const j = yy * W + xx;
          work[j][0] += err[0] * f; work[j][1] += err[1] * f; work[j][2] += err[2] * f;
        };
        push(x + 1, y, 7 / 16); push(x - 1, y + 1, 3 / 16);
        push(x, y + 1, 5 / 16); push(x + 1, y + 1, 1 / 16);
      }
    }
  }
  // optional two-image azimuth flip: checkerboard interleave second image
  let layers, notes = [];
  if (state.flipOn && state.imgs.flip) {
    const dataB = sampleGrid(state.imgs.flip, W, H);
    const labsB = new Array(n);
    for (let i = 0; i < n; i++)
      labsB[i] = srgbToLab(dataB[4 * i] / 255, dataB[4 * i + 1] / 255, dataB[4 * i + 2] / 255);
    const assignB = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      let bi = 0, bd = 1e9;
      for (let k = 0; k < palette.length; k++) {
        const d = dE76(labsB[i], palette[k].entry.labs[0]);
        if (d < bd) { bd = d; bi = k; }
      }
      assignB[i] = bi;
    }
    layers = [];
    for (let f = 0; f < 2; f++) {
      for (let k = 0; k < palette.length; k++) {
        const mask = new Uint8Array(n);
        let cnt = 0;
        for (let i = 0; i < n; i++) {
          const cell = ((i % W) + Math.floor(i / W)) % 2;
          const src = f === 0 ? assign : assignB;
          if (cell === f && src[i] === k) { mask[i] = 1; cnt++; }
        }
        if (!cnt) continue;
        const st = Object.assign({}, palette[k].entry.settings,
          { hatch_angle_deg: f === 0 ? 0 : 90,
            interval_mm: Math.min(palette[k].entry.settings.interval_mm, 0.004) });
        layers.push({ name: `${f === 0 ? "A" : "B"}-${k}`, settings: st, mask,
          srgb0: labToSrgbArr(palette[k].entry.labs[0]), pal: k });
      }
    }
    notes.push("azimuth flip: image A on even checkerboard cells (hatch 0 deg), image B on odd cells (hatch 90 deg), fine interval forced - experimental, grating-dependent");
  } else {
    layers = palette.map((p, k) => {
      const mask = new Uint8Array(n);
      let cnt = 0;
      for (let i = 0; i < n; i++) if (assign[i] === k) { mask[i] = 1; cnt++; }
      return { name: `color-${k}`, settings: p.entry.settings, mask,
        srgb0: labToSrgbArr(p.entry.labs[0]), pal: k, count: cnt };
    }).filter((l) => l.count > 0);
  }
  // previews
  const ai60 = angIdx(60);
  const pv = {
    original: (i) => [data[4 * i] / 255, data[4 * i + 1] / 255, data[4 * i + 2] / 255],
    head_on: (i) => labToSrgbArr(palette[assign[i]].entry.labs[0]),
    tilted_60: (i) => labToSrgbArr(palette[assign[i]].entry.labs[ai60]),
  };
  return { W, H, layers, palette, previews: pv, notes,
    previewOrder: ["original", "head_on", "tilted_60"] };
}

function encodeDualPairs() {
  const [W, H] = gridDims();
  const data = sampleGrid(state.imgs.main, W, H);
  const n = W * H;
  const A = new Float32Array(n);
  for (let i = 0; i < n; i++) A[i] = channelOf(data, i, state.baseChan);
  let B = new Float32Array(n);
  if (state.revealSrc === "image" && state.imgs.reveal) {
    const dr = sampleGrid(state.imgs.reveal, W, H);
    for (let i = 0; i < n; i++) B[i] = channelOf(dr, i, "lum");
  } else {
    for (let i = 0; i < n; i++) B[i] = channelOf(data, i, state.revealChan);
  }
  // base tone targets: steel gray -> base color, KL levels (level 0 = unmarked)
  const bc = state.baseColor;
  let bl = srgbToLab(parseInt(bc.slice(1, 3), 16) / 255,
    parseInt(bc.slice(3, 5), 16) / 255, parseInt(bc.slice(5, 7), 16) / 255);
  // clamp chroma toward the achievable oxide gamut (screen colors overshoot steel)
  const C = Math.hypot(bl[1], bl[2]);
  if (C > 38) { const s = 38 / C; bl = [bl[0], bl[1] * s, bl[2] * s]; }
  const steel = [76, 0.5, 4];
  const KL = state.KL;
  const tones = [];
  const notes = [];
  for (let l = 1; l <= KL; l++) {
    const t = l / KL;
    const target = [steel[0] + t * (bl[0] - steel[0]), t * bl[1], steel[2] + t * (bl[2] - steel[2])];
    const pair = pairSearch(target, state.revealAng);
    if (pair) {
      tones.push({ target, alpha: pair[0], beta: pair[1], d0: pair[2], dr: pair[3] });
    } else {
      const e = bestAtlasEntry(target, false);
      tones.push({ target, alpha: e, beta: e, d0: 0, dr: 0 });
      notes.push(`tone ${l}: no metamer pair found - reveal disabled at this tone`);
    }
  }
  // per-pixel: dithered tone level from A; variant from B
  const levelIdx = new Int32Array(n);
  const errA = Float32Array.from(A);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const l = Math.round(errA[i] * KL);
      const li = Math.min(Math.max(l, 0), KL);
      levelIdx[i] = li;
      const err = errA[i] - li / KL;
      const push = (xx, yy, f) => {
        if (xx < 0 || xx >= W || yy >= H) return;
        errA[yy * W + xx] += err * f;
      };
      push(x + 1, y, 7 / 16); push(x - 1, y + 1, 3 / 16);
      push(x, y + 1, 5 / 16); push(x + 1, y + 1, 1 / 16);
    }
  }
  const layers = [];
  for (let l = 1; l <= KL; l++) {
    const tone = tones[l - 1];
    for (const v of ["alpha", "beta"]) {
      const mask = new Uint8Array(n);
      let cnt = 0;
      for (let i = 0; i < n; i++) {
        if (levelIdx[i] !== l) continue;
        const isBeta = B[i] > 0.5;
        if ((v === "beta") === isBeta) { mask[i] = 1; cnt++; }
      }
      if (!cnt) continue;
      if (v === "beta" && tone.alpha === tone.beta) continue;
      layers.push({ name: `tone${l}-${v === "alpha" ? "a" : "b"}`,
        settings: tone[v].settings, mask,
        srgb0: labToSrgbArr(tone[v].labs[0]), pal: l - 1, pair: v, tone });
    }
  }
  const ar = angIdx(state.revealAng);
  const toneOf = (i) => tones[Math.max(levelIdx[i] - 1, 0)];
  const pv = {
    original: (i) => [data[4 * i] / 255, data[4 * i + 1] / 255, data[4 * i + 2] / 255],
    head_on: (i) => {
      if (levelIdx[i] === 0) return labToSrgbArr(steel);
      const t = toneOf(i);
      return labToSrgbArr((B[i] > 0.5 ? t.beta : t.alpha).labs[0]);
    },
  };
  pv[`tilted_${state.revealAng}`] = (i) => {
    if (levelIdx[i] === 0) return labToSrgbArr(steel);
    const t = toneOf(i);
    return labToSrgbArr((B[i] > 0.5 ? t.beta : t.alpha).labs[ar]);
  };
  return { W, H, layers, palette: tones.map((t) => ({ entry: t.alpha,
    requested: t.target, dE: PHY_ENG.deltaE00(t.target, t.alpha.labs[0]).toFixed(1),
    pairInfo: t })), previews: pv, notes,
    previewOrder: ["original", "head_on", `tilted_${state.revealAng}`] };
}

async function encodeDualSingle() {
  const [W, H] = gridDims();
  const data = sampleGrid(state.imgs.main, W, H);
  const n = W * H;
  const A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) A[i] = channelOf(data, i, state.baseChan);
  if (state.revealSrc === "image" && state.imgs.reveal) {
    const dr = sampleGrid(state.imgs.reveal, W, H);
    for (let i = 0; i < n; i++) B[i] = channelOf(dr, i, "lum");
  } else {
    for (let i = 0; i < n; i++) B[i] = channelOf(data, i, state.revealChan);
  }
  const fam = await familyScan(state.revealAng);
  const notes = [];
  if (!fam || fam.dr < 5) {
    notes.push("no usable power-metamer family found with the current calibration - try the paired-layers encoder instead");
  }
  const Pmin = 12, Pmax = 78;
  // ramp LUT at 1% steps for previews
  const lut0 = [], lutR = [];
  for (let P = Pmin; P <= Pmax; P++) {
    const idx = fam.powers.findIndex((q) => q >= P);
    const i2 = Math.min(Math.max(idx, 1), fam.powers.length - 1);
    const t = (P - fam.powers[i2 - 1]) / (fam.powers[i2] - fam.powers[i2 - 1]);
    const mix = (a, b) => a.map((x, k) => x + t * (b[k] - x));
    lut0.push(mix(fam.L0[i2 - 1], fam.L0[i2]));
    lutR.push(mix(fam.LR[i2 - 1], fam.LR[i2]));
  }
  const gray = new Float32Array(n); // power per pixel
  const win = 5; // percent window around metamer powers
  const inWin = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let P = Pmin + A[i] * (Pmax - Pmin);
    const dA = Math.abs(P - fam.Pa), dB = Math.abs(P - fam.Pb);
    if (Math.min(dA, dB) < win) {
      P = B[i] > 0.5 ? fam.Pb : fam.Pa;
      inWin[i] = 1;
    }
    gray[i] = P;
  }
  const layers = [{
    name: "grayscale", settings: Object.assign({}, fam.fs, { power_pct: Pmax }),
    gray, grayMin: Pmin, grayMax: Pmax, isGray: true,
    srgb0: labToSrgbArr(lut0[Math.floor(lut0.length / 2)]),
  }];
  notes.push(`single-bitmap family: ${fam.fs.pulse_ns} ns, ${fam.fs.freq_khz} kHz, ${fam.fs.speed_mm_s} mm/s, interval ${fam.fs.interval_mm} mm; metamer powers ${fam.Pa}% / ${fam.Pb}% (dE0=${fam.d0.toFixed(1)}, dE${state.revealAng}=${fam.dr.toFixed(1)}). LightBurn: image mode = Grayscale, min power ${Pmin}%, max power ${Pmax}%. The reveal only operates in tones near the metamer band (hatched in preview).`);
  const lu = (P, lut) => lut[Math.min(Math.max(Math.round(P - Pmin), 0), lut.length - 1)];
  const pv = {
    original: (i) => [data[4 * i] / 255, data[4 * i + 1] / 255, data[4 * i + 2] / 255],
    head_on: (i) => labToSrgbArr(lu(gray[i], lut0)),
  };
  pv[`tilted_${state.revealAng}`] = (i) => labToSrgbArr(lu(gray[i], lutR));
  pv["reveal_zone"] = (i) => inWin[i] ? [1, 0.3, 0.3] : labToSrgbArr(lu(gray[i], lut0)).map((x) => x * 0.4);
  return { W, H, layers, palette: [], previews: pv, notes,
    previewOrder: ["original", "head_on", `tilted_${state.revealAng}`, "reveal_zone"] };
}

async function encodeIridescent() {
  const [W, H] = gridDims();
  const data = sampleGrid(state.imgs.main, W, H);
  const n = W * H;
  // use the baked gradient preset family if available, else scan
  let fs, ramp = null;
  const g = DATA.presets && DATA.presets.creative && DATA.presets.creative.iridescent_gradient;
  if (g) { fs = g.base_settings; }
  else { fs = atlas[0].settings; }
  const Pmin = 10, Pmax = 78;
  const powers = [], L0 = [], LR = [];
  for (let P = Pmin; P <= Pmax; P += 2) {
    const p = PHY_ENG.predict(Object.assign({}, fs, { power_pct: P }),
      state.material, calib, [0, 60], false);
    powers.push(P); L0.push(p.lab_d65[0]); LR.push(p.lab_d65[1]);
  }
  const gray = new Float32Array(n);
  for (let i = 0; i < n; i++)
    gray[i] = Pmin + channelOf(data, i, state.iridChan) * (Pmax - Pmin);
  const lu = (P, lut) => {
    const idx = Math.min(Math.max(Math.round((P - Pmin) / 2), 0), lut.length - 1);
    return lut[idx];
  };
  const layers = [{ name: "iridescent", settings: Object.assign({}, fs, { power_pct: Pmax }),
    gray, grayMin: Pmin, grayMax: Pmax, isGray: true,
    srgb0: labToSrgbArr(L0[Math.floor(L0.length / 2)]) }];
  const pv = {
    original: (i) => [data[4 * i] / 255, data[4 * i + 1] / 255, data[4 * i + 2] / 255],
    head_on: (i) => labToSrgbArr(lu(gray[i], L0)),
    tilted_60: (i) => labToSrgbArr(lu(gray[i], LR)),
  };
  return { W, H, layers, palette: [],
    notes: [`iridescent ramp family: ${fs.pulse_ns} ns, ${fs.freq_khz} kHz, ${fs.speed_mm_s} mm/s, interval ${fs.interval_mm} mm; LightBurn image mode = Grayscale, min power ${Pmin}%, max power ${Pmax}%`],
    previews: pv, previewOrder: ["original", "head_on", "tilted_60"] };
}

// ------------------------------------------------ CMY cycle mode
// One color image -> C/M/Y(/K) separations. The three chromatic channels get
// settings picked so each shows its own hue head-on AND lands on the NEXT
// channel's hue at tilt theta (C->M->Y->C). This rides the thin-film blue-shift:
// tilting walks every point backward through the interference thickness ramp,
// so cyan (1st-order cyan) falls back through blue to purple/magenta, magenta
// (1st-order purple) falls back to gold/yellow, and yellow (2nd-order yellow)
// falls back through pale green to cyan - one shared physical shift, three hues.
const CMY_ROLES = ["c", "m", "y"];
const CMY_NEXT = { c: "m", m: "y", y: "c" };
// muted in-gamut Lab anchors for the head-on channel hues (steel oxide gamut)
const CMY_ANCHORS = { c: [52, -16, -30], m: [45, 26, -24], y: [70, 4, 44] };
const CMY_STEEL = [76, 0.5, 4];
const CMY_SCREEN_DEG = { c: 15, m: 75, y: 0, k: 45 }; // classic print screen angles
const CMY_NAMES = { c: "cyan", m: "magenta", y: "yellow", k: "black" };

let cmyCache = { key: "", labs: null };
async function cmyAtlasLabs(theta) {
  const key = [theta, state.material, calibCustom ? JSON.stringify(calib) : "d"].join("|");
  if (cmyCache.key === key) return cmyCache.labs;
  const ai = ATL_ANGLES.indexOf(theta);
  let labs;
  if (ai >= 0) {
    labs = atlas.map((e) => [e.labs[0], e.labs[ai]]);
  } else {
    labs = new Array(atlas.length);
    const busy = $("busy");
    busy.style.display = "block";
    for (let i = 0; i < atlas.length; i++) {
      const p = PHY_ENG.predict(atlas[i].settings, state.material, calib, [0, theta], false);
      labs[i] = [p.lab_d65[0], p.lab_d65[1]];
      if (i % 60 === 0) {
        busy.value = (100 * i) / atlas.length;
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    busy.style.display = "none";
  }
  cmyCache = { key, labs };
  return labs;
}

// pick the settings triple: a constrained cyclic search. Each role's pool is
// entries whose head-on hue sits in that role's hue sector with enough chroma;
// the cost is the three cycle links (role@theta vs next-role@0, hue-weighted)
// plus a mild pull toward the ideal anchors. Pure anchor-matching gives vivid
// hues with a ragged cycle; pure cycle-matching gives a perfect cycle of muddy
// near-metamers - the sector/chroma/separation constraints hold the middle.
const cmyHueOf = (l) => ((Math.atan2(l[2], l[1]) * 180) / Math.PI + 360) % 360;
const cmyHueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
// hue-focused link metric: compress lightness so "reads as that hue" dominates
const cmyLinkD = (a, b) => PHY_ENG.deltaE00(
  [50 + 0.3 * (a[0] - 50), a[1], a[2]], [50 + 0.3 * (b[0] - 50), b[1], b[2]])
  + 0.15 * Math.abs(a[0] - b[0]);

function cmyPickTriple(labs) {
  const anchorHue = {};
  for (const r of CMY_ROLES) anchorHue[r] = cmyHueOf(CMY_ANCHORS[r]);
  const attempt = ({ sector, minChroma, minSep }) => {
    const pools = {};
    for (const r of CMY_ROLES) {
      pools[r] = [];
      for (let i = 0; i < labs.length; i++) {
        const l0 = labs[i][0];
        if (Math.hypot(l0[1], l0[2]) < minChroma) continue;
        if (cmyHueDist(cmyHueOf(l0), anchorHue[r]) > sector) continue;
        pools[r].push(i);
      }
      if (!pools[r].length) return null;
    }
    let best = null, bs = 1e9;
    for (const a of pools.c) {
      const bcands = pools.m.map((b) => [cmyLinkD(labs[a][1], labs[b][0]), b])
        .sort((x, y) => x[0] - y[0]).slice(0, 10);
      for (const [dab, b] of bcands) {
        if (PHY_ENG.deltaE00(labs[a][0], labs[b][0]) < minSep) continue;
        const ccands = pools.y.map((c) => [cmyLinkD(labs[b][1], labs[c][0]), c])
          .sort((x, y) => x[0] - y[0]).slice(0, 10);
        for (const [dbc, c] of ccands) {
          if (PHY_ENG.deltaE00(labs[b][0], labs[c][0]) < minSep
            || PHY_ENG.deltaE00(labs[c][0], labs[a][0]) < minSep) continue;
          const dca = cmyLinkD(labs[c][1], labs[a][0]);
          const anch = PHY_ENG.deltaE00(labs[a][0], CMY_ANCHORS.c)
            + PHY_ENG.deltaE00(labs[b][0], CMY_ANCHORS.m)
            + PHY_ENG.deltaE00(labs[c][0], CMY_ANCHORS.y);
          const cost = dab + dbc + dca + 0.3 * anch;
          if (cost < bs) { bs = cost; best = { c: a, m: b, y: c }; }
        }
      }
    }
    return best;
  };
  // relax progressively if the (possibly calibrated) gamut can't fill a sector
  for (const cfg of [{ sector: 55, minChroma: 15, minSep: 15 },
                     { sector: 70, minChroma: 10, minSep: 10 },
                     { sector: 180, minChroma: 0, minSep: 5 }]) {
    const p = attempt(cfg);
    if (p) { p.relaxed = cfg.sector > 55; return p; }
  }
  return null;
}

function cmySeparate(data, n, useK) {
  const sep = { c: new Float32Array(n), m: new Float32Array(n),
    y: new Float32Array(n), k: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    let c = 1 - data[4 * i] / 255, m = 1 - data[4 * i + 1] / 255, y = 1 - data[4 * i + 2] / 255;
    if (useK) {
      const k = Math.min(c, m, y), d = 1 - k;
      sep.k[i] = k;
      c = d > 1e-6 ? (c - k) / d : 0;
      m = d > 1e-6 ? (m - k) / d : 0;
      y = d > 1e-6 ? (y - k) / d : 0;
    }
    sep.c[i] = c; sep.m[i] = m; sep.y[i] = y;
  }
  return sep;
}

// vector error diffusion: each pixel becomes steel or ONE full-strength channel;
// the residual coverage error diffuses so blends become interleaved dots
function cmyAssignDiffusion(sep, W, H, chans) {
  const n = W * H, nc = chans.length;
  const work = new Float32Array(n * nc);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < nc; c++) { const v = sep[chans[c]][i]; work[i * nc + c] = v; s += v; }
    if (s > 1) for (let c = 0; c < nc; c++) work[i * nc + c] /= s;
  }
  const out = new Int8Array(n).fill(-1);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let bi = -1, bd = 0;
      for (let c = 0; c < nc; c++) { const v = work[i * nc + c]; bd += v * v; }
      for (let c = 0; c < nc; c++) {
        let d = 0;
        for (let c2 = 0; c2 < nc; c2++) {
          const v = work[i * nc + c2] - (c2 === c ? 1 : 0);
          d += v * v;
        }
        if (d < bd) { bd = d; bi = c; }
      }
      out[i] = bi;
      const push = (xx, yy, f) => {
        if (xx < 0 || xx >= W || yy >= H) return;
        const j = (yy * W + xx) * nc;
        for (let c = 0; c < nc; c++) work[j + c] += (work[i * nc + c] - (bi === c ? 1 : 0)) * f;
      };
      push(x + 1, y, 7 / 16); push(x - 1, y + 1, 3 / 16);
      push(x, y + 1, 5 / 16); push(x + 1, y + 1, 1 / 16);
    }
  }
  return out;
}

// Ben Day: AM dot screens, one rotated square grid per channel, round dots whose
// area tracks the channel value; where dots collide the stronger channel wins
function cmyAssignBenday(sep, W, H, chans, cellPx) {
  const out = new Int8Array(W * H).fill(-1);
  for (let ci = 0; ci < chans.length; ci++) {
    const ch = chans[ci];
    const a = (CMY_SCREEN_DEG[ch] * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const v = sep[ch][i];
        if (v <= 0.01) continue;
        const u = (x * ca + y * sa) / cellPx, w = (-x * sa + y * ca) / cellPx;
        const du = u - Math.round(u), dw = w - Math.round(w);
        const rad = v >= 0.95 ? 1.0 : Math.sqrt(v / Math.PI); // area fraction = v; >=95% floods the cell
        if (du * du + dw * dw <= rad * rad) {
          if (out[i] === -1 || v > sep[chans[out[i]]][i]) out[i] = ci;
        }
      }
    }
  }
  return out;
}

function cmyOwnerArgmax(sep, n, chans, KL) {
  const out = new Int8Array(n).fill(-1);
  const floor = 1 / (2 * KL);
  for (let i = 0; i < n; i++) {
    let bi = -1, bv = floor;
    for (let c = 0; c < chans.length; c++) {
      const v = sep[chans[c]][i];
      if (v > bv) { bv = v; bi = c; }
    }
    out[i] = bi;
  }
  return out;
}

const cmyLerpLab = (a, b, t) => [0, 1, 2].map((j) => a[j] + t * (b[j] - a[j]));
// tone-ramp level: closest entry to (steel->role hue at t) head-on AND
// (steel->next hue at t) tilted, so mid-tones cycle coherently too
function cmyRampEntry(labs, roleLab0, nextLab0, t) {
  const t0 = cmyLerpLab(CMY_STEEL, roleLab0, t);
  const tt = cmyLerpLab(CMY_STEEL, nextLab0, t);
  let bi = 0, bs = 1e9;
  for (let i = 0; i < labs.length; i++) {
    const d = PHY_ENG.deltaE00(labs[i][0], t0) + 1.2 * PHY_ENG.deltaE00(labs[i][1], tt);
    if (d < bs) { bs = d; bi = i; }
  }
  return bi;
}

function cmyKEntry(theta) {
  const me = DATA.presets && DATA.presets.creative && DATA.presets.creative.metallic_extremes;
  const mirror = state.cmyK === "mirror";
  const src = mirror
    ? (me && me.mirror_bright ? me.mirror_bright.settings : null)
    : (me && me.super_black ? me.super_black.settings : null);
  const fallback = mirror
    ? { power_pct: 64, speed_mm_s: 3400, freq_khz: 3795, pulse_ns: 2, interval_mm: 0.01,
        hatch_angle_deg: 0, passes: 1, defocus_mm: 0, hatch_angle2_deg: null }
    : { power_pct: 75, speed_mm_s: 2265, freq_khz: 2058, pulse_ns: 2, interval_mm: 0.0394,
        hatch_angle_deg: 0, passes: 3, defocus_mm: 0, hatch_angle2_deg: null };
  const settings = src || fallback;
  const p = PHY_ENG.predict(settings, state.material, calib, [0, theta], false);
  return { settings, labs: [p.lab_d65[0], p.lab_d65[1]] };
}

async function encodeCmyCycle() {
  const [W, H] = gridDims();
  const data = sampleGrid(state.imgs.main, W, H);
  const n = W * H;
  const theta = state.cmyTheta;
  const labs = await cmyAtlasLabs(theta);
  if (!cmyCache.pick) cmyCache.pick = cmyPickTriple(labs); // triple depends only on labs; reuse per theta/material/calib
  const pick = cmyCache.pick;
  if (!pick) throw new Error("no CMY triple found in the gamut atlas");
  const useK = state.cmyK !== "none";
  const sep = cmySeparate(data, n, useK);
  const chans = useK ? ["c", "m", "y", "k"] : ["c", "m", "y"];
  if (state.cmyIntensity === "threshold") {
    for (const ch of chans) {
      const a = sep[ch];
      for (let i = 0; i < n; i++) a[i] = a[i] >= state.cmyThresh ? 1 : 0;
    }
  }
  const kInfo = useK ? cmyKEntry(theta) : null;
  const ramp = state.cmyIntensity === "ramp";
  const KL = ramp ? state.cmyLevels : 1;
  const own = ramp ? cmyOwnerArgmax(sep, n, chans, KL)
    : state.cmyDither === "benday" ? cmyAssignBenday(sep, W, H, chans, state.cmyCell)
    : cmyAssignDiffusion(sep, W, H, chans);

  const layers = [];
  const pix = new Int16Array(n).fill(-1);
  const notes = [];
  const addLayer = (name, settings, l0, lt, memberFn) => {
    const mask = new Uint8Array(n);
    let cnt = 0;
    for (let i = 0; i < n; i++) {
      if (memberFn(i)) { mask[i] = 1; pix[i] = layers.length; cnt++; }
    }
    if (!cnt) return;
    const pv0 = labToSrgbArr(l0), pvT = labToSrgbArr(lt);
    layers.push({ name, settings, mask, srgb0: pv0, pv0, pvT, count: cnt });
  };
  for (let ci = 0; ci < chans.length; ci++) {
    const ch = chans[ci];
    const isK = ch === "k";
    if (isK && state.cmyK === "mirror") {
      // mirror is binary: gloss, not tone, carries it
      addLayer("mirror", kInfo.settings, kInfo.labs[0], kInfo.labs[1],
        (i) => own[i] === ci && sep.k[i] >= 0.5);
      continue;
    }
    if (!ramp) {
      const l0 = isK ? kInfo.labs[0] : labs[pick[ch]][0];
      const lt = isK ? kInfo.labs[1] : labs[pick[ch]][1];
      const st = isK ? kInfo.settings : atlas[pick[ch]].settings;
      addLayer(CMY_NAMES[ch], st, l0, lt, (i) => own[i] === ci);
      continue;
    }
    const roleLab0 = isK ? kInfo.labs[0] : labs[pick[ch]][0];
    const nextLab0 = isK ? kInfo.labs[0] : labs[pick[CMY_NEXT[ch]]][0];
    for (let l = 1; l <= KL; l++) {
      const ei = cmyRampEntry(labs, roleLab0, nextLab0, l / KL);
      addLayer(`${CMY_NAMES[ch]}-L${l}`, atlas[ei].settings, labs[ei][0], labs[ei][1],
        (i) => own[i] === ci
          && Math.min(Math.max(Math.round(sep[ch][i] * KL), 1), KL) === l);
    }
  }

  // cycle quality report: each role's tilted color vs the next role's head-on color
  const q = CMY_ROLES.map((r) => {
    const [l0, lt] = labs[pick[r]];
    return `${CMY_NAMES[r][0].toUpperCase()}→${CMY_NAMES[CMY_NEXT[r]][0].toUpperCase()} ` +
      `ΔE ${PHY_ENG.deltaE00(lt, labs[pick[CMY_NEXT[r]]][0]).toFixed(1)}`;
  });
  const idq = CMY_ROLES.map((r) =>
    `${CMY_NAMES[r][0].toUpperCase()} ΔE ${PHY_ENG.deltaE00(labs[pick[r]][0], CMY_ANCHORS[r]).toFixed(1)}`);
  $("cmy-status").textContent =
    `cycle at ${theta}°: ${q.join(" · ")} (lower = cleaner cycle; <5 good, <10 usable)` +
    ` — head-on hue fit: ${idq.join(" · ")}`;
  notes.push(`CMY cycle: head-on each channel shows its own hue; at ${theta}° tilt C→M, M→Y, Y→C. ` +
    "The oxide gamut mutes screen CMY; judge by the previews. Calibrate on the colour card first for trustworthy absolutes.");
  if (pick.relaxed)
    notes.push("The gamut couldn't fill all three hue sectors at these settings - hue constraints were relaxed; expect looser C/M/Y identity.");
  if (state.cmyDither === "benday" && !ramp)
    notes.push(`Ben Day screens: cell ${state.cmyCell} px = ${(state.cmyCell * state.pitchMm).toFixed(2)} mm at screen angles C 15° / M 75° / Y 0° / K 45°.`);
  if (state.cmyK === "mirror")
    notes.push("Mirror K renders tan in the diffuse preview; on metal it reads as bright specular steel that flashes at the mirror angle.");
  if (state.cmyK === "black")
    notes.push("K preview shows the model's uncalibrated hypothesis (dark violet); deep-dose magnetite blacks typically mark closer to neutral black than predicted (vendor black-anneal charts).");

  const steelRgb = labToSrgbArr(CMY_STEEL);
  const pv = {
    original: (i) => [data[4 * i] / 255, data[4 * i + 1] / 255, data[4 * i + 2] / 255],
    head_on: (i) => (pix[i] < 0 ? steelRgb : layers[pix[i]].pv0),
  };
  pv[`tilted_${theta}`] = (i) => (pix[i] < 0 ? steelRgb : layers[pix[i]].pvT);
  return { W, H, layers, pix, thetaMax: theta,
    palette: CMY_ROLES.map((r) => ({ entry: atlas[pick[r]], requested: CMY_ANCHORS[r],
      dE: PHY_ENG.deltaE00(labs[pick[r]][0], CMY_ANCHORS[r]).toFixed(1) })),
    previews: pv, notes, previewOrder: ["original", "head_on", `tilted_${theta}`] };
}

// ---------------- CMY angle-sweep GIF ----------------
// The per-pixel layer assignment is angle-independent; only each layer's color
// moves. So the animation is one LZW-encoded index frame reused with a
// different local color table per frame - encode once, restyle per angle.
function cmyGifLzw(indices, minCodeSize) {
  const out = [];
  let cur = 0, curBits = 0;
  const emit = (code, size) => {
    cur |= code << curBits; curBits += size;
    while (curBits >= 8) { out.push(cur & 255); cur >>= 8; curBits -= 8; }
  };
  const CLEAR = 1 << minCodeSize, EOI = CLEAR + 1;
  let dict = new Map(), next = EOI + 1, codeSize = minCodeSize + 1;
  emit(CLEAR, codeSize);
  let prev = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prev << 8) | k;
    if (dict.has(key)) { prev = dict.get(key); continue; }
    emit(prev, codeSize);
    dict.set(key, next);
    if (next === 1 << codeSize && codeSize < 12) codeSize++;
    next++;
    if (next === 4096) {
      emit(CLEAR, codeSize);
      dict = new Map(); next = EOI + 1; codeSize = minCodeSize + 1;
    }
    prev = k;
  }
  emit(prev, codeSize);
  emit(EOI, codeSize);
  if (curBits > 0) out.push(cur & 255);
  return out;
}

function cmyBuildGif(W, H, palettes, delaysCs, lzw, minCodeSize, palBits) {
  const bytes = [];
  const u16 = (v) => bytes.push(v & 255, (v >> 8) & 255);
  const str = (s) => { for (const ch of s) bytes.push(ch.charCodeAt(0)); };
  str("GIF89a"); u16(W); u16(H); bytes.push(0x70, 0, 0);            // no global table
  bytes.push(0x21, 0xff, 0x0b); str("NETSCAPE2.0"); bytes.push(3, 1); u16(0); bytes.push(0); // loop forever
  const palLen = 1 << palBits;
  for (let f = 0; f < palettes.length; f++) {
    bytes.push(0x21, 0xf9, 4, 0x04, delaysCs[f] & 255, (delaysCs[f] >> 8) & 255, 0, 0);
    bytes.push(0x2c); u16(0); u16(0); u16(W); u16(H);
    bytes.push(0x80 | (palBits - 1));
    for (let c = 0; c < palLen; c++) {
      const rgb = palettes[f][c] || [0, 0, 0];
      bytes.push(rgb[0], rgb[1], rgb[2]);
    }
    bytes.push(minCodeSize);
    for (let off = 0; off < lzw.length; off += 255) {
      const nblk = Math.min(255, lzw.length - off);
      bytes.push(nblk);
      for (let j = 0; j < nblk; j++) bytes.push(lzw[off + j]);
    }
    bytes.push(0);
  }
  bytes.push(0x3b);
  return new Uint8Array(bytes);
}

async function cmyMakeGif() {
  if (state.mode !== "cmy" || !state.result || !state.result.pix) {
    $("cmy-status").textContent = "compute a CMY-cycle result first (load an image with CMY cycle selected)";
    return;
  }
  const btn = $("cmy-gif");
  btn.disabled = true;
  const busy = $("busy");
  busy.style.display = "block";
  try {
    const res = state.result;
    const theta = res.thetaMax;
    const STEPS = 21;
    const angles = [];
    for (let i = 0; i < STEPS; i++) angles.push((theta * i) / (STEPS - 1));
    // per-angle colors: steel via bare-substrate Fresnel, layers via full predict
    const nSub = PHY_ENG.substrateNk(state.material);
    const rgb255 = (lab) => PHY_ENG.labToSrgb(lab, "D65")
      .map((x) => Math.round(255 * Math.min(Math.max(x, 0), 1)));
    const palettes = [];
    for (let a = 0; a < angles.length; a++) {
      const phi = angles[a];
      const Rs = PHY_ENG.reflectanceUnpol([], nSub, phi);
      const steelLab = PHY_ENG.xyzToLab(PHY_ENG.spectrumToXyz(Rs, "D65"), "D65");
      const pal = [rgb255(steelLab)];
      for (const l of res.layers) {
        const p = PHY_ENG.predict(l.settings, state.material, calib, [phi], false);
        pal.push(rgb255(p.lab_d65[0]));
      }
      palettes.push(pal);
      busy.value = (100 * a) / angles.length;
      await new Promise((r) => setTimeout(r, 0));
    }
    // index frame (shared by all frames), subsampled to keep the file sane
    const sub = Math.max(1, Math.ceil(Math.max(res.W, res.H) / 480));
    const Ws = Math.ceil(res.W / sub), Hs = Math.ceil(res.H / sub);
    const indices = new Uint8Array(Ws * Hs);
    for (let y = 0; y < Hs; y++)
      for (let x = 0; x < Ws; x++)
        indices[y * Ws + x] = res.pix[(y * sub) * res.W + (x * sub)] + 1;
    const nColors = res.layers.length + 1;
    const palBits = Math.max(1, Math.ceil(Math.log2(nColors)));
    const minCodeSize = Math.max(2, palBits);
    const lzw = cmyGifLzw(indices, minCodeSize);
    // ping-pong 0 -> theta -> 0, holding both endpoints
    const order = [], delays = [];
    for (let i = 0; i < STEPS; i++) { order.push(i); delays.push(i === STEPS - 1 ? 60 : 7); }
    for (let i = STEPS - 2; i >= 1; i--) { order.push(i); delays.push(7); }
    order.push(0); delays.push(60);
    const bytes = cmyBuildGif(Ws, Hs, order.map((i) => palettes[i]), delays,
      lzw, minCodeSize, palBits);
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/gif" }));
    const out = $("cmy-gif-out");
    out.innerHTML = "";
    const img = document.createElement("img");
    img.src = url;
    img.style.maxWidth = "100%";
    img.style.imageRendering = "pixelated";
    out.appendChild(img);
    const a = $("cmy-gif-dl");
    a.href = url;
    a.style.display = "";
    a.textContent = `download GIF (${(bytes.length / 1048576).toFixed(1)} MB)`;
  } finally {
    busy.style.display = "none";
    btn.disabled = false;
  }
}

// ------------------------------------------------ rendering
function renderResult(res) {
  state.result = res;
  const pvHost = $("previews");
  pvHost.innerHTML = "";
  for (const key of res.previewOrder) {
    const fn = res.previews[key];
    const cv = document.createElement("canvas");
    cv.width = res.W; cv.height = res.H;
    const cx = cv.getContext("2d");
    const im = cx.createImageData(res.W, res.H);
    for (let i = 0; i < res.W * res.H; i++) {
      const rgb = fn(i);
      im.data[4 * i] = 255 * rgb[0]; im.data[4 * i + 1] = 255 * rgb[1];
      im.data[4 * i + 2] = 255 * rgb[2]; im.data[4 * i + 3] = 255;
    }
    cx.putImageData(im, 0, 0);
    const d = document.createElement("div");
    d.className = "pv";
    d.appendChild(cv);
    const cap = document.createElement("div");
    cap.className = "cap";
    cap.textContent = key.replace(/_/g, " ");
    d.appendChild(cap);
    pvHost.appendChild(d);
  }
  const pal = $("palette");
  pal.innerHTML = "";
  for (const l of res.layers) {
    const row = document.createElement("div");
    row.className = "palrow";
    const st = l.settings;
    const cnt = l.isGray ? "grayscale" : `${l.mask.reduce((a, b) => a + b, 0)} px`;
    row.innerHTML =
      `<b>${l.name}</b><div class="chip" style="background:${hex(l.srgb0)}"></div>` +
      `<span class="set">${st.power_pct}% · ${st.speed_mm_s} mm/s · ${st.freq_khz} kHz · ` +
      `${PHY_ENG.snapPulse(st.pulse_ns)} ns · ${st.interval_mm} mm · ∠${st.hatch_angle_deg || 0}° · ×${st.passes}</span>` +
      `<span class="set">${cnt}</span>`;
    pal.appendChild(row);
  }
  $("mode-status").textContent = (res.notes || []).join("  •  ");
}

// ------------------------------------------------ export: PNG masks, ZIP, lbrn2
function maskToCanvas(l, W, H) {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const cx = cv.getContext("2d");
  const im = cx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    let v;
    if (l.isGray) {
      // grayscale power map: darker = less power? LightBurn grayscale: black = max power
      // convention chosen: black (0) = max power, white = min power; noted in README
      v = 255 * (1 - (l.gray[i] - l.grayMin) / (l.grayMax - l.grayMin));
    } else {
      v = l.mask[i] ? 0 : 255; // black = mark
    }
    im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = v;
    im.data[4 * i + 3] = 255;
  }
  cx.putImageData(im, 0, 0);
  return cv;
}
function canvasPngBytes(cv) {
  const b64 = cv.toDataURL("image/png").split(",")[1];
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// minimal STORE zip
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStore(files) { // files: [{name, bytes}]
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const nameB = enc.encode(f.name);
    const crc = crc32(f.bytes);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, f.bytes.length, true);
    head.setUint32(22, f.bytes.length, true);
    head.setUint16(26, nameB.length, true);
    parts.push(new Uint8Array(head.buffer), nameB, f.bytes);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(6, 20, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, f.bytes.length, true);
    cd.setUint32(24, f.bytes.length, true);
    cd.setUint16(28, nameB.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), nameB);
    offset += 30 + nameB.length + f.bytes.length;
  }
  let cdSize = 0;
  for (const c of central) cdSize += c.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const blobs = parts.concat(central, [new Uint8Array(end.buffer)]);
  return new Blob(blobs, { type: "application/zip" });
}

function lbrn2Text(res) {
  const wMm = state.widthMm;
  const hMm = wMm * res.H / res.W;
  const xml = [];
  xml.push('<?xml version="1.0" encoding="UTF-8"?>');
  xml.push('<LightBurnProject AppVersion="1.2.04" FormatVersion="1" MaterialHeight="0" MirrorX="False" MirrorY="False">');
  res.layers.forEach((l, i) => {
    const st = l.settings;
    xml.push(`    <CutSetting type="Image">`);
    xml.push(`        <index Value="${i}"/>`);
    xml.push(`        <name Value="${l.name}"/>`);
    xml.push(`        <maxPower Value="${st.power_pct}"/>`);
    xml.push(`        <minPower Value="${l.isGray ? l.grayMin : st.power_pct}"/>`);
    xml.push(`        <speed Value="${st.speed_mm_s}"/>`);
    xml.push(`        <frequency Value="${Math.round(st.freq_khz * 1000)}"/>`);
    xml.push(`        <QPulseWidth Value="${PHY_ENG.snapPulse(st.pulse_ns)}"/>`);
    xml.push(`        <interval Value="${st.interval_mm}"/>`);
    xml.push(`        <angle Value="${st.hatch_angle_deg || 0}"/>`);
    xml.push(`        <numPasses Value="${st.passes}"/>`);
    xml.push(`        <ditherMode Value="${l.isGray ? "grayscale" : "none"}"/>`);
    xml.push(`        <priority Value="${i}"/>`);
    xml.push(`    </CutSetting>`);
  });
  res.layers.forEach((l, i) => {
    const cv = maskToCanvas(l, res.W, res.H);
    const b64 = cv.toDataURL("image/png").split(",")[1];
    const sx = wMm / res.W, sy = hMm / res.H;
    xml.push(`    <Shape Type="Bitmap" CutIndex="${i}" W="${res.W}" H="${res.H}" Gamma="1" Contrast="0" Brightness="0" EnhanceAmount="0" Data="${b64}">`);
    xml.push(`        <XForm>${sx} 0 0 ${sy} ${(87.5 - wMm / 2).toFixed(3)} ${(87.5 - hMm / 2).toFixed(3)}</XForm>`);
    xml.push(`    </Shape>`);
  });
  xml.push('</LightBurnProject>');
  return xml.join("\n");
}

function settingsCsv(res) {
  const rows = ["layer,order,file,mode,power_pct,min_power_pct,speed_mm_s,freq_khz,qpulse_ns,interval_mm,scan_angle_deg,passes,predicted_hex_head_on"];
  res.layers.forEach((l, i) => {
    const st = l.settings;
    rows.push([l.name, i, `${l.name}.png`, l.isGray ? "image-grayscale" : "image-threshold",
      st.power_pct, l.isGray ? l.grayMin : st.power_pct, st.speed_mm_s, st.freq_khz,
      PHY_ENG.snapPulse(st.pulse_ns), st.interval_mm, st.hatch_angle_deg || 0,
      st.passes, hex(l.srgb0)].join(","));
  });
  return rows.join("\n");
}
function readmeText(res) {
  const wMm = state.widthMm, hMm = (wMm * res.H / res.W).toFixed(1);
  return [
    "MOPA Image Compiler output - OmTech LYF-60W, stainless steel",
    "",
    `Physical size: ${wMm} x ${hMm} mm at ${state.pitchMm} mm/pixel (${res.W} x ${res.H} px).`,
    "",
    "OPTION A - open project.lbrn2 directly in LightBurn (EXPERIMENTAL).",
    "  Reconstructed from the manufacturer colour-card file format. Verify every",
    "  layer's settings against settings.csv before running. If it fails to open",
    "  or layers look wrong, use option B.",
    "",
    "OPTION B - manual import (always works):",
    "  1. Drag each PNG mask into LightBurn; place all at the same position/size",
    `     (${wMm} x ${hMm} mm).`,
    "  2. Assign each image its own layer; set the layer to Image mode.",
    "  3. For *-threshold layers: Image Mode = Threshold. Black pixels mark.",
    "  4. For *-grayscale layers: Image Mode = Grayscale; set Min Power and Max",
    "     Power from settings.csv (black = max power).",
    "  5. Copy power/speed/frequency/Q-pulse/interval/scan-angle/passes for each",
    "     layer from settings.csv.",
    "  6. Mark layers in the CSV order. Focus once; do not refocus between layers.",
    "",
    "Notes:",
    ...(res.notes || []).map((x) => "  - " + x),
    "",
    "Predictions are hypotheses from a physical model. Run the explorer's",
    "colour-card calibration and re-export for better absolute color.",
  ].join("\n");
}

function download(name, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
}
function exportZip() {
  const res = state.result;
  if (!res) return;
  const enc = new TextEncoder();
  const files = [];
  res.layers.forEach((l) => {
    files.push({ name: `${l.name}.png`, bytes: canvasPngBytes(maskToCanvas(l, res.W, res.H)) });
  });
  files.push({ name: "settings.csv", bytes: enc.encode(settingsCsv(res)) });
  files.push({ name: "README.txt", bytes: enc.encode(readmeText(res)) });
  files.push({ name: "project.lbrn2", bytes: enc.encode(lbrn2Text(res)) });
  // previews
  for (const key of res.previewOrder) {
    const cv = document.createElement("canvas");
    cv.width = res.W; cv.height = res.H;
    const cx = cv.getContext("2d");
    const im = cx.createImageData(res.W, res.H);
    for (let i = 0; i < res.W * res.H; i++) {
      const rgb = res.previews[key](i);
      im.data[4 * i] = 255 * rgb[0]; im.data[4 * i + 1] = 255 * rgb[1];
      im.data[4 * i + 2] = 255 * rgb[2]; im.data[4 * i + 3] = 255;
    }
    cx.putImageData(im, 0, 0);
    files.push({ name: `preview_${key}.png`, bytes: canvasPngBytes(cv) });
  }
  download("mopa_image_layers.zip", zipStore(files));
  $("export-status").textContent = `ZIP: ${res.layers.length} masks + settings.csv + README + lbrn2 + previews`;
}
function exportLbrn2() {
  const res = state.result;
  if (!res) return;
  download("mopa_image.lbrn2", new Blob([lbrn2Text(res)], { type: "application/xml" }));
  $("export-status").textContent = "lbrn2 downloaded - experimental; verify against settings.csv (also inside the ZIP)";
}

// ------------------------------------------------ pipeline driver
let pending = null;
function schedule() {
  clearTimeout(pending);
  pending = setTimeout(run, 200);
}
let running = false;
async function run() {
  if (!state.imgs.main || running) return;
  running = true;
  $("mode-status").textContent = "computing…";
  try {
    const [W, H] = gridDims();
    $("grid-info").textContent =
      `grid ${W} × ${H} px → ${(W * state.pitchMm).toFixed(0)} × ${(H * state.pitchMm).toFixed(0)} mm (field limit 175 × 175)`;
    let res;
    if (state.mode === "full") res = encodeFull();
    else if (state.mode === "dual")
      res = state.encoderMode === "single" || state.encoder === "single"
        ? await encodeDualSingle() : encodeDualPairs();
    else if (state.mode === "cmy") res = await encodeCmyCycle();
    else res = await encodeIridescent();
    renderResult(res);
  } catch (err) {
    $("mode-status").textContent = "error: " + err.message;
    console.error(err);
  }
  running = false;
}

// ------------------------------------------------ wiring
function wire() {
  wireDrop("drop-main", "file-main", "main");
  wireDrop("drop-reveal", "file-reveal", "reveal");
  wireDrop("drop-flip", "file-flip", "flip");
  $("material").addEventListener("change", async (e) => {
    state.material = e.target.value;
    if (calibCustom) await recomputeAtlas();
    schedule();
  });
  const num = (id, key, lo, hi, isInt) => {
    $(id).addEventListener("change", () => {
      const v = parseFloat($(id).value);
      if (Number.isFinite(v)) state[key] = Math.min(Math.max(isInt ? Math.round(v) : v, lo), hi);
      $(id).value = state[key];
      schedule();
    });
  };
  num("width-mm", "widthMm", 5, 175, false);
  num("pitch-mm", "pitchMm", 0.05, 1.0, false);
  num("kcolors", "K", 2, 16, true);
  num("klevels", "KL", 2, 8, true);
  document.querySelectorAll('input[name="mode"]').forEach((r) =>
    r.addEventListener("change", () => {
      state.mode = r.value;
      $("box-full").style.display = r.value === "full" ? "" : "none";
      $("box-dual").style.display = r.value === "dual" ? "" : "none";
      $("box-irid").style.display = r.value === "irid" ? "" : "none";
      schedule();
    }));
  document.querySelectorAll('input[name="encoder"]').forEach((r) =>
    r.addEventListener("change", () => { state.encoder = r.value; schedule(); }));
  $("dither").addEventListener("change", (e) => { state.dither = e.target.checked; schedule(); });
  $("angleopt").addEventListener("change", (e) => { state.angleOpt = e.target.checked; schedule(); });
  $("flip").addEventListener("change", (e) => {
    state.flipOn = e.target.checked;
    $("drop-flip").style.display = e.target.checked ? "" : "none";
    schedule();
  });
  $("basecolor").addEventListener("change", (e) => { state.baseColor = e.target.value; schedule(); });
  $("basechan").addEventListener("change", (e) => { state.baseChan = e.target.value; schedule(); });
  $("revealsrc").addEventListener("change", (e) => {
    state.revealSrc = e.target.value;
    $("drop-reveal").style.display = e.target.value === "image" ? "" : "none";
    $("revealchan").style.display = e.target.value === "chan" ? "" : "none";
    schedule();
  });
  $("revealchan").addEventListener("change", (e) => { state.revealChan = e.target.value; schedule(); });
  $("revealang").addEventListener("change", (e) => { state.revealAng = +e.target.value; schedule(); });
  $("iridchan").addEventListener("change", (e) => { state.iridChan = e.target.value; schedule(); });
  // CMY cycle mode (additive; the box-toggle listener leaves the original handler untouched)
  document.querySelectorAll('input[name="mode"]').forEach((r) =>
    r.addEventListener("change", () => {
      $("box-cmy").style.display = r.value === "cmy" ? "" : "none";
    }));
  num("cmy-theta", "cmyTheta", 20, 80, true);
  num("cmy-levels", "cmyLevels", 2, 8, true);
  num("cmy-cell", "cmyCell", 2, 12, true);
  $("cmy-intensity").addEventListener("change", (e) => {
    state.cmyIntensity = e.target.value;
    $("cmy-ramp-box").style.display = e.target.value === "ramp" ? "" : "none";
    $("cmy-thresh-box").style.display = e.target.value === "threshold" ? "" : "none";
    schedule();
  });
  $("cmy-dither").addEventListener("change", (e) => {
    state.cmyDither = e.target.value;
    $("cmy-cell-box").style.display = e.target.value === "benday" ? "" : "none";
    schedule();
  });
  $("cmy-thresh").addEventListener("input", (e) => {
    state.cmyThresh = parseFloat(e.target.value) / 100;
    $("cmy-thresh-val").textContent = `${e.target.value}%`;
    schedule();
  });
  $("cmy-k").addEventListener("change", (e) => { state.cmyK = e.target.value; schedule(); });
  $("cmy-gif").addEventListener("click", cmyMakeGif);
  $("calib-import").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then(async (t) => {
      const j = JSON.parse(t);
      calib = Object.assign({}, DATA.calib_default, j.calib || j);
      calibCustom = true;
      $("calib-status").textContent = "custom calibration active - recomputing atlas…";
      await recomputeAtlas();
      $("calib-status").textContent = "custom calibration active";
      schedule();
    });
  });
  $("dl-zip").addEventListener("click", exportZip);
  $("dl-lbrn2").addEventListener("click", exportLbrn2);
}
wire();
