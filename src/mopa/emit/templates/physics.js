/* MOPA Hypothesizer physics engine - function-for-function mirror of src/mopa/*.py
 * Loadable in browser (window.PHY) and node (module.exports). DATA is injected:
 * {lam, cmf, illum:{D65,LED}, nk:{...}, nk1064, machine, waveforms, pigment, calib}.
 * Complex numbers are [re, im] pairs. Parity-tested against Python to ~1e-9. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory;
  else root.PHY = factory;
})(typeof self !== "undefined" ? self : this, (function () {
  "use strict";

  // ---------- complex helpers ----------
  const C = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
    mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
    div: (a, b) => {
      const d = b[0] * b[0] + b[1] * b[1];
      return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
    },
    scale: (a, s) => [a[0] * s, a[1] * s],
    conj: (a) => [a[0], -a[1]],
    abs2: (a) => a[0] * a[0] + a[1] * a[1],
    sqrt: (a) => {
      const r = Math.hypot(a[0], a[1]);
      const re = Math.sqrt(Math.max((r + a[0]) / 2, 0));
      let im = Math.sqrt(Math.max((r - a[0]) / 2, 0));
      if (a[1] < 0) im = -im;
      return [re, im];
    },
    cos: (a) => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])],
    sin: (a) => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])],
  };

  return function build(DATA) {
    const M = DATA.machine, WF = DATA.waveforms;
    const TAUS = WF.map((w) => w.tau_ns);
    const LAM = DATA.lam, NL = LAM.length;
    const CONST = {
      RHO: 7850.0, CP: 500.0, KTH: 16.2, T_AMB: 293.0, T_MELT: 1700.0,
      T_VAP: 2950.0, L_MELT: 266e3, L_VAP: 6500e3, A_COLD: 0.40, DT_SAT: 2400.0,
    };
    CONST.DIFF = CONST.KTH / (CONST.RHO * CONST.CP);

    // ---------- machine.py ----------
    function snapPulse(ns) {
      let best = TAUS[0];
      for (const t of TAUS) if (Math.abs(t - ns) < Math.abs(best - ns)) best = t;
      return best;
    }
    const wfOf = (tau) => WF[TAUS.indexOf(snapPulse(tau))];
    function freqBounds(tau) { return [1.0, wfOf(tau).fmax_khz]; }
    function cutoffKhz(tau) { return wfOf(tau).f0_khz; }
    function avgPowerW(powerPct, freqKhz, tau) {
      const f0 = cutoffKhz(tau);
      let p = (powerPct / 100) * M.rated_power_W;
      if (freqKhz < f0) p *= freqKhz / f0;
      return p;
    }
    function pulseEnergyMJ(powerPct, freqKhz, tau) {
      return avgPowerW(powerPct, freqKhz, tau) / Math.max(freqKhz, 1e-9);
    }
    function spotRadiusUm(defocusMm) {
      return M.spot_radius_um * Math.sqrt(1 + Math.pow(defocusMm / M.rayleigh_mm, 2));
    }
    function validate(s) {
      const v = [];
      const tau = snapPulse(s.pulse_ns);
      if (Math.abs(tau - s.pulse_ns) > 1e-9)
        v.push({ kind: "note", param: "pulse_ns", message: `${s.pulse_ns} ns is not a valid M7 waveform; source will use ${tau} ns (LightBurn does not warn about this)` });
      const [fmin, fmax] = freqBounds(tau);
      if (s.freq_khz < fmin || s.freq_khz > fmax)
        v.push({ kind: "error", param: "freq_khz", message: `frequency ${s.freq_khz} kHz outside [${fmin}, ${fmax}] for ${tau} ns` });
      const f0 = cutoffKhz(tau);
      if (s.freq_khz < f0)
        v.push({ kind: "advisory", param: "freq_khz", message: `below cut-off ${f0} kHz for ${tau} ns: average power collapses to ${Math.round(100 * s.freq_khz / f0)}% of the set value (peak power held constant)` });
      const [slo, shi] = M.speed_mm_s_range;
      if (s.speed_mm_s < slo || s.speed_mm_s > shi)
        v.push({ kind: "error", param: "speed_mm_s", message: `speed outside [${slo}, ${shi}] mm/s` });
      if (s.power_pct < 0 || s.power_pct > 100)
        v.push({ kind: "error", param: "power_pct", message: "power outside 0-100%" });
      else if (s.power_pct > M.power_pct_life_warning)
        v.push({ kind: "advisory", param: "power_pct", message: "manual: sustained >80% power significantly shortens source life" });
      else if (s.power_pct > M.power_pct_advisory[1])
        v.push({ kind: "advisory", param: "power_pct", message: "manual advisory range is 10-75%" });
      if (s.interval_mm <= 0) v.push({ kind: "error", param: "interval_mm", message: "interval must be > 0" });
      if (s.passes < 1) v.push({ kind: "error", param: "passes", message: "passes must be >= 1" });
      if (Math.abs(s.defocus_mm) > 5) v.push({ kind: "advisory", param: "defocus_mm", message: "defocus beyond +/-5 mm is far out of focus" });
      return v;
    }

    // ---------- energy.py ----------
    function energyState(s) {
      const tau = snapPulse(s.pulse_ns);
      const P = avgPowerW(s.power_pct, s.freq_khz, tau);
      const E_mJ = pulseEnergyMJ(s.power_pct, s.freq_khz, tau);
      const w_um = spotRadiusUm(s.defocus_mm);
      const w_cm = w_um * 1e-4;
      const F_p = (2 * E_mJ * 1e-3) / (Math.PI * w_cm * w_cm);
      const v_cm = s.speed_mm_s * 0.1, dy_cm = s.interval_mm * 0.1;
      const F_acc = (s.passes * P) / Math.max(v_cm * dy_cm, 1e-12);
      const p_um = (s.speed_mm_s * 1000) / (s.freq_khz * 1000);
      const d_um = 2 * w_um;
      const phi_x = 1 - p_um / d_um;
      const phi_y = 1 - (s.interval_mm * 1000) / d_um;
      const N_x = Math.max(d_um / p_um, 1e-9);
      const lines = Math.max(d_um / (s.interval_mm * 1000), 1.0);
      const N_eff = N_x * lines * s.passes;
      return { P_avg_W: P, E_pulse_mJ: E_mJ, F_p, F_acc, p_um, phi_x, phi_y, N_x, N_eff, w_um };
    }

    // ---------- thermal.py ----------
    const soften = (dT) => dT / (1 + dT / CONST.DT_SAT);
    function peakDTsingle(F_p, tauNs, A) {
      const F = F_p * 1e4, tau = tauNs * 1e-9;
      return (2 * A * F) / (CONST.RHO * CONST.CP * Math.sqrt(Math.PI * CONST.DIFF * tau));
    }
    function dwellDT(P, w_um, v_mm_s, A, etaHeat) {
      const w = w_um * 1e-6, v = Math.max(v_mm_s * 1e-3, 1e-6);
      const q = (etaHeat * A * P) / (Math.PI * w * w);
      const t_d = (2 * w) / v;
      const dT = (2 * q * Math.sqrt((CONST.DIFF * t_d) / Math.PI)) / CONST.KTH;
      const pe = (v * w) / (2 * CONST.DIFF);
      return dT / Math.sqrt(1 + 4 / Math.max(pe, 1e-3));
    }
    const interpass = (N) => Math.min(1 + 0.10 * Math.log1p(N / 10), 1.6);
    function temperatures(s, es, A, etaHeat) {
      const dTd = dwellDT(es.P_avg_W, es.w_um, s.speed_mm_s, A, etaHeat);
      const tau = snapPulse(s.pulse_ns);
      const dTp = peakDTsingle(es.F_p, tau, A) * etaHeat;
      const Tf = CONST.T_AMB + soften(dTd * interpass(es.N_eff));
      const Tp = CONST.T_AMB + soften(dTd * interpass(es.N_eff) + dTp);
      return [Tf, Tp];
    }
    const absorptance = (H, Aox = 0.80) =>
      CONST.A_COLD + (Aox - CONST.A_COLD) * (1 - Math.exp(-H / 60.0));
    const ablationFluence = (tauNs) => 15.0 * Math.sqrt(tauNs / 10.0);
    function regime(s, es, Tf, H) {
      const tau = snapPulse(s.pulse_ns);
      if (es.F_p > ablationFluence(tau)) return "engrave_ablate";
      if (Tf !== null && Tf > 1.15 * CONST.T_MELT) return "melt_texture";
      if (H !== null && H < 15.0) return "no_effect";
      return "oxide_color";
    }

    // ---------- oxide.py ----------
    function thermalDose(s, es, Tf, Tp, T_A) {
      const tau_s = snapPulse(s.pulse_ns) * 1e-9;
      const n = Math.min(es.N_eff, 2000);
      const tb = 1 / (s.freq_khz * 1e3);
      const spike = 1.5 * tau_s * Math.exp(-T_A / Math.max(Tp, CONST.T_AMB + 1));
      const dwell = 0.5 * tb * Math.exp(-T_A / Math.max(Tf, CONST.T_AMB + 1));
      return n * (spike + dwell);
    }
    const oxideThicknessNm = (dose, B) => Math.sqrt(Math.max(2 * B * dose, 0)) * 1e9;
    function phaseFractions(Tp, tauNs, kCrFe) {
      const tauTerm = 1 / (1 + Math.exp(-Math.log(tauNs / 30.0) * 1.2));
      const heat = Math.min(Math.max((Tp - 1100) / 900, 0), 2);
      const fMag = Math.min(Math.max(0.10 + 0.45 * Math.tanh(Math.max(heat - 0.9, 0) * 1.6), 0), 0.85);
      const crBase = (0.25 + 0.5 * tauTerm) * kCrFe;
      const fCr = Math.min(Math.max(crBase * (1 - fMag), 0.05), 0.9);
      const fHe = Math.max(1 - fMag - fCr, 0.02);
      const tot = fCr + fHe + fMag;
      return { cr2o3: fCr / tot, fe2o3: fHe / tot, fe3o4: fMag / tot };
    }

    // ---------- materials.py: bruggeman EMA ----------
    function bruggeman(epsList, fracs, nIter = 60) {
      const tot = fracs.reduce((a, b) => a + b, 0);
      const fr = fracs.map((f) => f / tot);
      const n = epsList[0].length;
      const out = new Array(n);
      for (let k = 0; k < n; k++) {
        let e = [0, 0];
        for (let i = 0; i < fr.length; i++) e = C.add(e, C.scale(epsList[i][k], fr[i]));
        for (let it = 0; it < nIter; it++) {
          let num = [0, 0], den = [0, 0];
          for (let i = 0; i < fr.length; i++) {
            const d = C.add(epsList[i][k], C.scale(e, 2));
            num = C.add(num, C.scale(C.div(epsList[i][k], d), fr[i]));
            den = C.add(den, C.scale(C.div([1, 0], d), fr[i]));
          }
          e = C.div(num, den);
        }
        out[k] = e;
      }
      return out;
    }
    function nkArr(name) { return DATA.nk[name].map((p) => [p[0], p[1]]); }
    function oxideMixtureNk(phases, porosity) {
      const comps = ["cr2o3", "fe2o3", "fe3o4"].map(nkArr);
      let eps = comps.map((c) => c.map((m) => C.mul(m, m)));
      let fracs = [phases.cr2o3 || 0, phases.fe2o3 || 0, phases.fe3o4 || 0];
      if (porosity > 0) {
        eps.push(new Array(NL).fill([1, 0]));
        fracs = fracs.map((f) => f * (1 - porosity)).concat([porosity]);
      }
      return bruggeman(eps, fracs).map((e) => {
        let m = C.sqrt(e);
        if (m[1] < 0) m = C.scale(m, -1);
        return m;
      });
    }
    function stack(H, phases, porosity) {
      const Hd = 0.7 * H, Hc = 0.3 * H;
      const layers = [];
      if (Hc > 0.5) layers.push([oxideMixtureNk(phases, porosity), Hc]);
      if (Hd > 0.5) layers.push([oxideMixtureNk(phases, 0), Hd]);
      return layers;
    }

    // ---------- tmm.py (Macleod convention N = n - ik, inputs are n + ik) ----------
    function cosThetaC(N, n0sin0) {
      const s = C.div([n0sin0, 0], N);
      let ct = C.sqrt(C.sub([1, 0], C.mul(s, s)));
      if (C.mul(N, ct)[1] > 0) ct = C.scale(ct, -1);
      return ct;
    }
    function reflectance(layers, nSub, thetaDeg, pol) {
      const th = (thetaDeg * Math.PI) / 180;
      const n0sin0 = Math.sin(th), ct0 = Math.cos(th);
      const R = new Array(NL);
      for (let k = 0; k < NL; k++) {
        const Ns = C.conj(nSub[k]);
        const eta0 = pol === "s" ? [ct0, 0] : [1 / ct0, 0];
        const cts = cosThetaC(Ns, n0sin0);
        const etaS = pol === "s" ? C.mul(Ns, cts) : C.div(Ns, cts);
        let B = [1, 0], Cc = etaS;
        for (let li = layers.length - 1; li >= 0; li--) {
          const N = C.conj(layers[li][0][k]);
          const d = layers[li][1];
          const ct = cosThetaC(N, n0sin0);
          const eta = pol === "s" ? C.mul(N, ct) : C.div(N, ct);
          const beta = C.scale(C.mul(N, ct), (2 * Math.PI * d) / LAM[k]);
          const cb = C.cos(beta), sb = C.sin(beta);
          const Bn = C.add(C.mul(cb, B), C.mul(C.mul([0, 1], C.div(sb, eta)), Cc));
          const Cn = C.add(C.mul(C.mul([0, 1], C.mul(eta, sb)), B), C.mul(cb, Cc));
          B = Bn; Cc = Cn;
        }
        const r = C.div(C.sub(C.scale(B, eta0[0]), Cc), C.add(C.scale(B, eta0[0]), Cc));
        R[k] = C.abs2(r);
      }
      return R;
    }
    function reflectanceUnpol(layers, nSub, thetaDeg) {
      const s = reflectance(layers, nSub, thetaDeg, "s");
      const p = reflectance(layers, nSub, thetaDeg, "p");
      return s.map((x, i) => 0.5 * (x + p[i]));
    }

    // ---------- color.py ----------
    function spectrumToXyz(R, illumName) {
      const S = DATA.illum[illumName], cmf = DATA.cmf;
      let kd = 0;
      for (let i = 0; i < NL; i++) kd += S[i] * cmf[i][1];
      const k = 100 / kd;
      const xyz = [0, 0, 0];
      for (let i = 0; i < NL; i++)
        for (let j = 0; j < 3; j++) xyz[j] += S[i] * R[i] * cmf[i][j];
      return xyz.map((x) => k * x);
    }
    function whiteXyz(illumName) { return spectrumToXyz(new Array(NL).fill(1), illumName); }
    const M_SRGB = [
      [3.2406, -1.5372, -0.4986],
      [-0.9689, 1.8758, 0.0415],
      [0.0557, -0.2040, 1.0570],
    ];
    function xyzToSrgb(xyz) {
      const v = xyz.map((x) => x / 100);
      const lin = M_SRGB.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
      const oog = lin.some((x) => x < -0.003 || x > 1.003);
      const rgb = lin.map((x) => {
        x = Math.min(Math.max(x, 0), 1);
        return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(x, 1e-9), 1 / 2.4) - 0.055;
      }).map((x) => Math.min(Math.max(x, 0), 1));
      return [rgb, oog];
    }
    function xyzToLab(xyz, illumName) {
      const wn = whiteXyz(illumName);
      const f = (t) => (t > Math.pow(6 / 29, 3) ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29);
      const [fx, fy, fz] = xyz.map((x, i) => f(x / wn[i]));
      return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
    }
    function labToSrgb(lab, illumName) {
      const wn = whiteXyz(illumName);
      const fy = (lab[0] + 16) / 116, fx = fy + lab[1] / 500, fz = fy - lab[2] / 200;
      const finv = (t) => (t > 6 / 29 ? t * t * t : 3 * (6 / 29) ** 2 * (t - 4 / 29));
      const xyz = [wn[0] * finv(fx), wn[1] * finv(fy), wn[2] * finv(fz)];
      return xyzToSrgb(xyz)[0];
    }
    function deltaE00(lab1, lab2) {
      const [L1, a1, b1] = lab1, [L2, a2, b2] = lab2;
      const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
      const Cb = 0.5 * (C1 + C2);
      const G = 0.5 * (1 - Math.sqrt(Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7))));
      const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
      const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
      const h1p = b1 === 0 && a1p === 0 ? 0 : ((Math.atan2(b1, a1p) * 180) / Math.PI + 360) % 360;
      const h2p = b2 === 0 && a2p === 0 ? 0 : ((Math.atan2(b2, a2p) * 180) / Math.PI + 360) % 360;
      const dLp = L2 - L1, dCp = C2p - C1p;
      let dhp = 0;
      if (C1p * C2p !== 0) {
        const dh = h2p - h1p;
        dhp = dh > 180 ? dh - 360 : dh < -180 ? dh + 360 : dh;
      }
      const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI) / 360);
      const Lbp = 0.5 * (L1 + L2), Cbp = 0.5 * (C1p + C2p);
      let hbp;
      if (C1p * C2p === 0) hbp = h1p + h2p;
      else {
        const hs = h1p + h2p, d = Math.abs(h1p - h2p);
        hbp = d > 180 ? (hs < 360 ? 0.5 * (hs + 360) : 0.5 * (hs - 360)) : 0.5 * hs;
      }
      const rad = (x) => (x * Math.PI) / 180;
      const T = 1 - 0.17 * Math.cos(rad(hbp - 30)) + 0.24 * Math.cos(rad(2 * hbp))
        + 0.32 * Math.cos(rad(3 * hbp + 6)) - 0.20 * Math.cos(rad(4 * hbp - 63));
      const dth = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
      const Rc = 2 * Math.sqrt(Math.pow(Cbp, 7) / (Math.pow(Cbp, 7) + Math.pow(25, 7)));
      const Sl = 1 + (0.015 * Math.pow(Lbp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
      const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
      const Rt = -Math.sin(rad(2 * dth)) * Rc;
      return Math.sqrt(Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2)
        + Rt * (dCp / Sc) * (dHp / Sh));
    }
    function wavelengthToSrgb(lamNm) {
      const R = LAM.map((L) => Math.exp(-0.5 * Math.pow((L - lamNm) / 8, 2)));
      let xyz = spectrumToXyz(R, "D65");
      if (xyz[1] > 1e-6) xyz = xyz.map((x) => (x / xyz[1]) * 60);
      return xyzToSrgb(xyz)[0];
    }

    // ---------- surface.py ----------
    function lipssState(s, es, regimeName) {
      const tau = snapPulse(s.pulse_ns);
      const nearThr = 1 / (1 + Math.exp(-(es.F_p - 2)));
      const overlap = Math.min(Math.max(es.phi_x, 0), 1) * Math.min(Math.max(es.phi_y, 0), 1);
      const shortP = 1 / (1 + Math.exp((tau - 60) / 30));
      let cov = 0;
      if (regimeName === "oxide_color" || regimeName === "melt_texture")
        cov = Math.min(Math.max(0.55 * nearThr * overlap * shortP * Math.tanh(es.N_eff / 30), 0), 0.5);
      return { period_um: 1.03, coverage: cov, orientation_deg: s.hatch_angle_deg,
               dloa_deg: 25.0, speculative: cov < 0.25 };
    }
    function roughnessRaUm(s, es) {
      const fTerm = Math.pow(20 / Math.max(s.freq_khz, 5), 0.45);
      const iTerm = s.interval_mm > 0 ? Math.pow(s.interval_mm / 0.02, 0.30) : 1;
      const dTerm = Math.tanh(es.F_acc / 400) + 0.2;
      const Ra = 0.20 + 1.05 * fTerm * Math.min(Math.max(iTerm, 0.3), 3) * dTerm;
      return Math.min(Math.max(Ra, 0.05), 2.5);
    }

    // ---------- forward.py ----------
    const PIGMENT = DATA.pigment; // {cr2o3:[L,a,b], fe2o3:..., fe3o4:...}
    const ANGLES = [0, 15, 30, 45, 60, 75];
    function substrateNk(material) {
      return nkArr(material === "430" ? "steel_ferritic" : "steel_austenitic");
    }
    function predict(s, material, calib, angles, withBands) {
      angles = angles || ANGLES;
      const es = energyState(s);
      const warnings = validate(s).map((v) => `[${v.kind}] ${v.param}: ${v.message}`);
      let A = CONST.A_COLD, H = 0, Tf = CONST.T_AMB, Tp = CONST.T_AMB;
      for (let it = 0; it < 2; it++) {
        [Tf, Tp] = temperatures(s, es, A, calib.eta_heat);
        const dose = thermalDose(s, es, Tf, Tp, calib.T_A);
        H = oxideThicknessNm(dose, calib.B);
        A = absorptance(H);
      }
      const reg = regime(s, es, Tf, H);
      if (reg === "no_effect") H = Math.min(H, 3.0);
      const phases = phaseFractions(Tp, snapPulse(s.pulse_ns), calib.k_CrFe);
      const lip = lipssState(s, es, reg);
      const Ra = roughnessRaUm(s, es);
      const nSub = substrateNk(material);
      const layers = stack(H, phases, calib.porosity);
      let R = angles.map((th) => reflectanceUnpol(layers, nSub, th));
      if (reg === "melt_texture") R = R.map((row) => row.map((x) => 0.6 * x + 0.08));
      if (reg === "engrave_ablate") R = R.map((row) => row.map((x) => 0.25 * x + 0.05));
      const w = calib.w_interference;
      const pig = [0, 1, 2].map((i) =>
        phases.cr2o3 * PIGMENT.cr2o3[i] + phases.fe2o3 * PIGMENT.fe2o3[i] + phases.fe3o4 * PIGMENT.fe3o4[i]);
      const srgb = {}, lab65 = [], oogs = {};
      for (const illum of ["D65", "LED"]) {
        srgb[illum] = []; oogs[illum] = [];
        for (let i = 0; i < angles.length; i++) {
          const xyz = spectrumToXyz(R[i], illum);
          const labF = xyzToLab(xyz, illum);
          const lab = [0, 1, 2].map((j) => w * labF[j] + (1 - w) * pig[j]);
          if (illum === "D65") lab65.push(lab);
          srgb[illum].push(labToSrgb(lab, illum));
          oogs[illum].push(xyzToSrgb(xyz)[1]);
        }
      }
      const pred = {
        settings: s, regime: reg, H_nm: H, phases, T_floor_K: Tf, T_peak_K: Tp,
        A_1064: A, energy: es, angles, R, srgb, lab_d65: lab65, oog: oogs,
        lipss: lip, Ra_um: Ra, warnings, bands_de00: null,
      };
      if (withBands) pred.bands_de00 = bands(s, material, calib, angles, lab65);
      return pred;
    }
    const CALIB_RANGES = {
      B: [3e-7, 8e-6], T_A: [15000, 32000], eta_heat: [0.4, 0.9],
      porosity: [0.05, 0.55], w_interference: [0.3, 1.0], k_CrFe: [0.5, 1.8],
    };
    function bands(s, material, calib, angles, labRef) {
      const radius = angles.map(() => 0);
      for (const name of Object.keys(CALIB_RANGES)) {
        for (const val of CALIB_RANGES[name]) {
          const c2 = Object.assign({}, calib); c2[name] = val;
          const p2 = predict(s, material, c2, angles, false);
          for (let i = 0; i < angles.length; i++)
            radius[i] = Math.max(radius[i], deltaE00(labRef[i], p2.lab_d65[i]));
        }
      }
      return radius;
    }

    // ---------- grating.py ----------
    function diffractedWavelengths(periodUm, alphaDeg, betaDeg, orders) {
      const out = [];
      const s = Math.sin((alphaDeg * Math.PI) / 180) + Math.sin((betaDeg * Math.PI) / 180);
      for (const m of orders) {
        const lam = (periodUm * 1000 * s) / m;
        if (lam >= 380 && lam <= 780) out.push({ m, lam_nm: lam, beta_deg: betaDeg });
      }
      return out;
    }
    function fan(periodUm, alphaDeg, m, nBeta) {
      const out = [];
      for (let i = 0; i < (nBeta || 121); i++) {
        const b = -85 + (170 * i) / ((nBeta || 121) - 1);
        const lam = (periodUm * 1000 * (Math.sin((alphaDeg * Math.PI) / 180) + Math.sin((b * Math.PI) / 180))) / m;
        if (lam >= 380 && lam <= 780) out.push([b, lam]);
      }
      return out;
    }

    // ---------- calibrate: Nelder-Mead on normalized calib params ----------
    function nelderMead(f, x0, maxIter) {
      const n = x0.length, alpha = 1, gamma = 2, rho = 0.5, sigma = 0.5;
      let simplex = [x0.slice()];
      for (let i = 0; i < n; i++) {
        const x = x0.slice(); x[i] = Math.min(x[i] + 0.15, 1);
        simplex.push(x);
      }
      let fv = simplex.map(f);
      for (let it = 0; it < (maxIter || 220); it++) {
        const idx = fv.map((v, i) => i).sort((a, b) => fv[a] - fv[b]);
        simplex = idx.map((i) => simplex[i]); fv = idx.map((i) => fv[i]);
        const cen = new Array(n).fill(0);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cen[j] += simplex[i][j] / n;
        const xr = cen.map((c, j) => Math.min(Math.max(c + alpha * (c - simplex[n][j]), 0), 1));
        const fr = f(xr);
        if (fr < fv[0]) {
          const xe = cen.map((c, j) => Math.min(Math.max(c + gamma * (c - simplex[n][j]), 0), 1));
          const fe = f(xe);
          if (fe < fr) { simplex[n] = xe; fv[n] = fe; } else { simplex[n] = xr; fv[n] = fr; }
        } else if (fr < fv[n - 1]) { simplex[n] = xr; fv[n] = fr; }
        else {
          const xc = cen.map((c, j) => Math.min(Math.max(c + rho * (simplex[n][j] - c), 0), 1));
          const fc = f(xc);
          if (fc < fv[n]) { simplex[n] = xc; fv[n] = fc; }
          else for (let i = 1; i <= n; i++) {
            simplex[i] = simplex[i].map((x, j) => simplex[0][j] + sigma * (x - simplex[0][j]));
            fv[i] = f(simplex[i]);
          }
        }
      }
      const best = fv.indexOf(Math.min.apply(null, fv));
      return { x: simplex[best], f: fv[best] };
    }
    const calibFromNorm = (u) => {
      const c = {};
      Object.keys(CALIB_RANGES).forEach((k, i) => {
        const [lo, hi] = CALIB_RANGES[k];
        c[k] = k === "B" ? Math.exp(Math.log(lo) + u[i] * (Math.log(hi) - Math.log(lo)))
                         : lo + u[i] * (hi - lo);
      });
      return c;
    };
    const normFromCalib = (c) =>
      Object.keys(CALIB_RANGES).map((k) => {
        const [lo, hi] = CALIB_RANGES[k];
        return k === "B" ? (Math.log(c[k]) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))
                         : (c[k] - lo) / (hi - lo);
      });
    function fitCalib(observations, material, startCalib) {
      // observations: [{settings, lab}] with lab observed under D65-ish light
      const obj = (u) => {
        const c = calibFromNorm(u);
        let sum = 0;
        for (const o of observations) {
          const p = predict(o.settings, material, c, [0], false);
          sum += deltaE00(p.lab_d65[0], o.lab);
        }
        return sum / observations.length;
      };
      const res = nelderMead(obj, normFromCalib(startCalib), 200);
      return { calib: calibFromNorm(res.x), meanDE00: res.f };
    }

    return {
      C: CONST, TAUS, LAM, ANGLES, CALIB_RANGES,
      snapPulse, freqBounds, cutoffKhz, avgPowerW, pulseEnergyMJ, spotRadiusUm,
      validate, energyState, temperatures, regime, ablationFluence,
      thermalDose, oxideThicknessNm, phaseFractions, bruggeman, oxideMixtureNk,
      stack, reflectance, reflectanceUnpol, spectrumToXyz, xyzToSrgb, xyzToLab,
      labToSrgb, deltaE00, wavelengthToSrgb, lipssState, roughnessRaUm,
      predict, bands, diffractedWavelengths, fan, fitCalib, calibFromNorm,
      normFromCalib, substrateNk,
    };
  };
})());
