// Python <-> JS parity test. Run: node tests/js/parity.test.mjs
// Requires artifacts/data.json + artifacts/parity_reference.json (scripts/parity_dump.py).
import { readFileSync } from "fs";
import { createRequire } from "module";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const require = createRequire(import.meta.url);
const factory = require(join(root, "src", "mopa", "emit", "templates", "physics.js"));

const DATA = JSON.parse(readFileSync(join(root, "artifacts", "data.json")));
const REF = JSON.parse(readFileSync(join(root, "artifacts", "parity_reference.json")));
const PHY = factory(DATA);

let worstH = 0, worstLab = 0, worstRGB = 0, regimeMismatch = 0, worstR = 0;
for (const row of REF.rows) {
  const s = row.settings;
  const p = PHY.predict(s, "304", REF.calib, [0, 45, 75], false);
  if (p.regime !== row.regime) regimeMismatch++;
  worstH = Math.max(worstH, Math.abs(p.H_nm - row.H_nm));
  const rsum = p.R[0].reduce((a, b) => a + b, 0);
  worstR = Math.max(worstR, Math.abs(rsum - row.R0_sum));
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      worstLab = Math.max(worstLab, Math.abs(p.lab_d65[i][j] - row.lab_d65[i][j]));
      worstRGB = Math.max(worstRGB,
        Math.abs(255 * p.srgb.D65[i][j] - 255 * row.srgb_d65[i][j]));
    }
  }
}
console.log(`rows: ${REF.rows.length}`);
console.log(`regime mismatches: ${regimeMismatch}`);
console.log(`worst |dH|: ${worstH.toExponential(2)} nm`);
console.log(`worst |dR0sum|: ${worstR.toExponential(2)}`);
console.log(`worst |dLab|: ${worstLab.toExponential(2)}`);
console.log(`worst |dRGB255|: ${worstRGB.toExponential(2)} / 255`);
const ok = regimeMismatch === 0 && worstH < 1e-6 && worstLab < 1e-6 && worstRGB < 0.5;
console.log(ok ? "PARITY OK" : "PARITY FAIL");
process.exit(ok ? 0 : 1);
