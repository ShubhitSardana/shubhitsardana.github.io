/* ==========================================================================
   Physically Calibrated Gravitational-Wave Figures & Live Simulations
   ========================================================================== */

const LIGHT_PALETTE = {
  ink: "#191816",
  inkMuted: "rgba(25, 24, 22, 0.56)",
  grid: "rgba(25, 24, 22, 0.085)",
  axisBorder: "rgba(25, 24, 22, 0.34)",
  panelBorder: "rgba(25, 24, 22, 0.16)",
  orbitLine: "rgba(25, 24, 22, 0.22)",
  zeroLine: "rgba(25, 24, 22, 0.28)",
  cosmoLine: "rgba(25, 24, 22, 0.42)",
  openDotBg: "#faf8f5",
  oxblood: "#8b261d",
  oxbloodSoft: "rgba(139, 38, 29, 0.24)",
  oxbloodMid: "rgba(139, 38, 29, 0.50)",
  oxbloodRgb: [139, 38, 29],
  slate: "#2a4d5c",
  slateSoft: "rgba(42, 77, 92, 0.32)",
  slateFill: "rgba(42, 77, 92, 0.055)",
  slateRgb: [42, 77, 92],
};

const DARK_PALETTE = {
  ink: "#f1eee8",
  inkMuted: "rgba(241, 238, 232, 0.72)",
  grid: "rgba(241, 238, 232, 0.11)",
  axisBorder: "rgba(241, 238, 232, 0.44)",
  panelBorder: "rgba(241, 238, 232, 0.28)",
  orbitLine: "rgba(241, 238, 232, 0.30)",
  zeroLine: "rgba(241, 238, 232, 0.36)",
  cosmoLine: "rgba(241, 238, 232, 0.54)",
  openDotBg: "#131418",
  oxblood: "#e87a6b",
  oxbloodSoft: "rgba(232, 122, 107, 0.34)",
  oxbloodMid: "rgba(232, 122, 107, 0.62)",
  oxbloodRgb: [232, 122, 107],
  slate: "#7fb3c8",
  slateSoft: "rgba(127, 179, 200, 0.36)",
  slateFill: "rgba(127, 179, 200, 0.095)",
  slateRgb: [127, 179, 200],
};

function getPalette() {
  return document.documentElement.dataset.theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
}

function rgbaOf(rgb, alpha) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Number(alpha).toFixed(3)})`;
}

const SPEC_X_MIN = -10;
const SPEC_X_MAX = 4;
const SPEC_Y_MIN = -25;
const SPEC_Y_MAX = -12;
const LOG10_YR_INV = Math.log10(1 / (365.25 * 86400)); // -7.499

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(canvas.clientWidth || rect.width, 280);
  const h = Math.max(canvas.clientHeight || rect.height, 150);
  const zoomScale = rect.width && canvas.clientWidth ? rect.width / canvas.clientWidth : 1;
  const dpr = Math.min((window.devicePixelRatio || 1) * Math.max(1, zoomScale), 3);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawAxesFrame(ctx, x, y, w, h, xLabel, yLabel) {
  const pal = getPalette();
  ctx.strokeStyle = pal.axisBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = pal.inkMuted;
  ctx.font = '10px "JetBrains Mono", monospace';
  if (xLabel) ctx.fillText(xLabel, x + w - ctx.measureText(xLabel).width - 4, y + h + 14);
  if (yLabel) ctx.fillText(yLabel, x + 4, y - 6);
}

/* Calibrated analytic detector sensitivity curves log10(h_n(f)) */
function ptaCurve(logF, skaBoost = 0) {
  const fMin = -8.75 - skaBoost * 0.2;
  const floor = -15.1 - skaBoost * 1.05;
  const lowWall = logF < fMin ? Math.pow(fMin - logF, 2.2) * 7.5 : 0;
  const highSlope = logF > -8.1 ? 1.5 * (logF + 8.1) : 0;
  const orbitSpike = 0.65 * Math.exp(-Math.pow((logF - LOG10_YR_INV) / 0.055, 2));
  const bowl = logF < -8.1 ? 0.22 * Math.pow(logF + 8.2, 2) : 0;
  return floor + lowWall + bowl + highSlope + orbitSpike;
}

function lisaCurve(logF) {
  const u = logF + 2.45;
  return -20.55 + (u < 0 ? 2.1 * Math.pow(-u, 1.55) : 1.55 * Math.pow(u, 1.45));
}

function groundCurve(logF, nextGen = false) {
  const minF = nextGen ? 2.05 : 2.2;
  const floor = nextGen ? -23.6 : -22.3;
  const wallF = nextGen ? 0.65 : 1.05;
  const u = logF - minF;
  const seismic = logF < wallF + 0.6 ? Math.pow(Math.max(0, wallF + 0.6 - logF), 2.5) * 4.5 : 0;
  const shot = u > 0 ? 1.55 * Math.pow(u, 1.35) : 0.35 * Math.pow(-u, 1.4);
  return floor + seismic + shot;
}

/* FIG. 1: Calibrated Gravitational-Wave Characteristic Strain Spectrum
 * Drop-in replacement using published sensitivity models:
 *  - PTAs: Moore, Taylor & Gair (2015) / Hazboun, Romano & Smith (2019)
 *  - LISA: Robson, Cornish & Liu (2019), 4-yr design + Galactic WD confusion
 *  - Ground: PCHIP-interpolated published ASD curves (aLIGO T1800044, ET-D, CE 40 km)
 */
function drawSpectrum(ctx, w, h, t, opts = {}) {
  // Initialize published detector models once (cached across animation frames)
  if (!drawSpectrum._models) {
    const makeLogAsdToHc = (pairs) => {
      const xs = pairs.map(([f]) => Math.log10(f));
      const ys = pairs.map(([, asd]) => Math.log10(asd));
      const n = xs.length;
      const dx = new Array(n - 1);
      const m = new Array(n - 1);
      for (let i = 0; i < n - 1; i += 1) {
        dx[i] = xs[i + 1] - xs[i];
        m[i] = (ys[i + 1] - ys[i]) / dx[i];
      }
      const slopes = new Array(n);
      slopes[0] = m[0];
      slopes[n - 1] = m[n - 2];
      for (let i = 1; i < n - 1; i += 1) {
        if (m[i - 1] * m[i] <= 0) {
          slopes[i] = 0;
        } else {
          const w1 = 2 * dx[i] + dx[i - 1];
          const w2 = dx[i] + 2 * dx[i - 1];
          slopes[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
        }
      }
      return (lf) => {
        const x = Math.max(xs[0], Math.min(xs[n - 1], lf));
        let lo = 0, hi = n - 2;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (xs[mid + 1] < x) lo = mid + 1; else hi = mid;
        }
        const hStep = dx[lo];
        const s = (x - xs[lo]) / hStep;
        const s2 = s * s, s3 = s2 * s;
        const logAsd =
          (2 * s3 - 3 * s2 + 1) * ys[lo] +
          (s3 - 2 * s2 + s) * hStep * slopes[lo] +
          (-2 * s3 + 3 * s2) * ys[lo + 1] +
          (s3 - s2) * hStep * slopes[lo + 1];
        return 0.5 * lf + logAsd; // h_n(f) = sqrt(f) * ASD(f)
      };
    };

    const ptaModel = (lf, isSka = false) => {
      const f = Math.pow(10, lf);
      const fYr = 1 / 31557600;
      const Np = isSka ? 100 : 25;
      const sigma = isSka ? 1.0e-7 : 7.5e-7; // effective white timing RMS [s]
      const dt = 14 * 86400;                 // biweekly cadence [s]
      const Tobs = (isSka ? 20 : 15) * 31557600;
      const sWhite = ((12 * Math.PI * Math.PI) / Np) * (2 * sigma * sigma * dt) * f * f;
      const quadWall = 1 + Math.pow((1.6 / Tobs) / f, 6); // quadratic spindown subtraction
      const df = 1 / Tobs;
      const spike1Yr = 42 / (1 + Math.pow((f - fYr) / (0.85 * df), 2));
      const spike2Yr = 4.5 / (1 + Math.pow((f - 2 * fYr) / (0.85 * df), 2));
      return 0.5 * Math.log10(f * sWhite * quadWall * (1 + spike1Yr + spike2Yr));
    };

    const lisaModel = (lf) => {
      const f = Math.pow(10, lf);
      const L = 2.5e9;
      const fStar = 19.09e-3;
      const pOms = Math.pow(1.5e-11, 2) * (1 + Math.pow(2.0e-3 / f, 4));
      const pAcc =
        Math.pow(3.0e-15, 2) *
        (1 + Math.pow(4.0e-4 / f, 2)) *
        (1 + Math.pow(f / 8.0e-3, 4));
      const transfer = 1 + 0.6 * Math.pow(f / fStar, 2);
      const sInst = (10 / (3 * L * L)) * (pOms + (4 * pAcc) / Math.pow(2 * Math.PI * f, 4)) * transfer;
      let sConf = 0;
      if (f > 5e-5 && f < 6e-3) {
        const A = 9.0e-45, alpha = 0.138, beta = -221, kappa = 521, gamma = 1680, fk = 0.00113;
        sConf =
          A *
          Math.pow(f, -7 / 3) *
          Math.exp(-Math.pow(f, alpha) + beta * f * Math.sin(kappa * f)) *
          (1 + Math.tanh(gamma * (fk - f)));
      }
      return 0.5 * Math.log10(f * (sInst + Math.max(0, sConf)));
    };

    const aLigoModel = makeLogAsdToHc([
      [9, 2.2e-21], [10, 8.5e-22], [12, 2.0e-22], [15, 7.0e-23], [20, 2.6e-23],
      [30, 1.1e-23], [50, 6.2e-24], [70, 5.0e-24], [100, 4.4e-24], [150, 3.9e-24],
      [200, 3.8e-24], [300, 4.0e-24], [500, 5.0e-24], [700, 6.5e-24], [1000, 9.0e-24],
      [2000, 1.8e-23], [3000, 2.8e-23], [5000, 4.8e-23],
    ]);

    const etDModel = makeLogAsdToHc([
      [2, 2.0e-21], [3, 2.2e-22], [4, 4.5e-23], [5, 1.3e-23], [7, 3.8e-24],
      [10, 1.6e-24], [15, 1.1e-24], [20, 9.5e-25], [30, 7.0e-25], [50, 4.8e-25],
      [100, 3.4e-25], [200, 3.0e-25], [300, 3.1e-25], [500, 3.7e-25], [1000, 5.6e-25],
      [2000, 1.1e-24], [5000, 2.8e-24],
    ]);

    const ceModel = makeLogAsdToHc([
      [5, 1.2e-22], [7, 1.5e-23], [10, 3.0e-24], [15, 9.0e-25], [20, 5.2e-25],
      [30, 3.4e-25], [50, 2.5e-25], [100, 2.2e-25], [200, 2.1e-25], [300, 2.2e-25],
      [500, 2.6e-25], [1000, 4.2e-25], [2000, 9.5e-25], [5000, 3.0e-24],
    ]);

    drawSpectrum._models = { ptaModel, lisaModel, aLigoModel, etDModel, ceModel };
  }

  const { ptaModel, lisaModel, aLigoModel, etDModel, ceModel } = drawSpectrum._models;
  const pal = getPalette();

  ctx.clearRect(0, 0, w, h);
  const compact = w < 460;
  const padL = compact ? 46 : 54, padR = compact ? 16 : 22, padT = 22, padB = 40;
  const pw = w - padL - padR, ph = h - padT - padB;
  const toX = (lf) => padL + ((lf - SPEC_X_MIN) / (SPEC_X_MAX - SPEC_X_MIN)) * pw;
  const toY = (lh) => padT + ((SPEC_Y_MAX - lh) / (SPEC_Y_MAX - SPEC_Y_MIN)) * ph;

  // Calibration constants (Planck 2018: H_0 = 67.4 km s^-1 Mpc^-1)
  const log10YrInv = Math.log10(1 / 31557600); // -7.4991
  const log10OmegaPrefactor = 36.14;           // log10(2 * pi^2 / (3 * H_0^2))
  const log10SgwbAmp = Math.log10(2.5e-15);    // EPTA+InPTA DR2new fiducial

  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  ctx.fillStyle = pal.inkMuted;
  ctx.font = compact ? '8.5px "JetBrains Mono", monospace' : '9.5px "JetBrains Mono", monospace';

  for (let lf = -10; lf <= 4; lf += compact ? 4 : 2) {
    const gx = toX(lf);
    ctx.beginPath(); ctx.moveTo(gx, padT); ctx.lineTo(gx, padT + ph); ctx.stroke();
    const lbl = `10^${lf}`;
    ctx.fillText(lbl, gx - ctx.measureText(lbl).width / 2, padT + ph + 14);
  }
  for (let lh = -25; lh <= -11; lh += compact ? 4 : 2) {
    const gy = toY(lh);
    ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(padL + pw, gy); ctx.stroke();
    ctx.fillText(`10^${lh}`, compact ? 4 : 6, gy + 3);
  }

  ctx.save();
  ctx.beginPath(); ctx.rect(padL, padT, pw, ph); ctx.clip();

  const plotCurve = (f0, f1, fn, color, width = 1.8, dash = [], fillAlpha = 0, steps = 220) => {
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const lf = f0 + ((f1 - f0) * i) / steps;
      const x = toX(lf), y = toY(fn(lf));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
    if (fillAlpha > 0) {
      ctx.lineTo(toX(f1), padT); ctx.lineTo(toX(f0), padT); ctx.closePath();
      ctx.fillStyle = color; ctx.globalAlpha = fillAlpha; ctx.fill(); ctx.globalAlpha = 1;
    }
  };

  // Scale-invariant cosmological background: Omega_GW = 10^-9
  const omegaIntercept = (-9 - log10OmegaPrefactor) / 2; // -22.57
  plotCurve(-9.8, 3.2, (lf) => omegaIntercept - lf, pal.cosmoLine, 1.2, [5, 4]);
  ctx.fillStyle = pal.inkMuted;
  ctx.fillText("Ω_GW = 10⁻⁹ (∝ f⁻¹)", toX(-5.8), toY(-16.5));

  // Detector sensitivity envelopes h_n(f) = sqrt(f * S_n(f))
  plotCurve(-9.5, -5.2, (lf) => ptaModel(lf, false), pal.oxblood, 2.0, [], 0.06, 560);
  plotCurve(-9.6, -4.6, (lf) => ptaModel(lf, true), pal.oxblood, 1.25, [3, 3], 0, 560);
  plotCurve(-5.0, 0.1, lisaModel, pal.inkMuted, 1.8, [], 0.05, 360);
  plotCurve(0.955, 3.70, aLigoModel, pal.slate, 1.9, [], 0.06, 220);
  plotCurve(0.301, 3.70, etDModel, pal.slate, 1.3, [4, 3], 0, 220);
  plotCurve(0.699, 3.70, ceModel, pal.slate, 1.2, [1.5, 2.5], 0, 220);

  // Exact SMBHB Stochastic GW Background power law: h_c(f) = 2.5e-15 * (f / yr^-1)^(-2/3)
  plotCurve(-9.4, -6.7, (lf) => log10SgwbAmp - (2 / 3) * (lf - log10YrInv), pal.oxblood, 2.1, [], 0, 80);

  // Illustrative resolvable CW SMBHBs (above current PTA sensitivity floor)
  [{ lf: -8.55, lh: -14.45 }, { lf: -8.25, lh: -14.55 }, { lf: -7.92, lh: -14.10 }].forEach((s, i) => {
    const x = toX(s.lf), y = toY(s.lh);
    ctx.beginPath(); ctx.arc(x, y, 5.0 + Math.sin(t * 2.5 + i * 1.4) * 1.0, 0, Math.PI * 2);
    ctx.strokeStyle = pal.oxbloodSoft; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fillStyle = pal.oxblood; ctx.fill();
  });

  // GW150914-like stellar-mass BBH inspiral track (M_c = 30.5 M_sun, D_L = 440 Mpc, 15–250 Hz)
  plotCurve(Math.log10(15), Math.log10(250), (lf) => -20.24 - (1 / 6) * lf, pal.slate, 1.6, [], 0, 80);

  // Illustrative spinning neutron-star CW sources resolvable by 3G detectors (ET-D / CE)
  [{ lf: 1.65, lh: -23.05 }, { lf: 2.15, lh: -22.90 }, { lf: 2.60, lh: -22.60 }].forEach((ns, i) => {
    const x = toX(ns.lf), y = toY(ns.lh);
    ctx.beginPath(); ctx.arc(x, y, 4.5 + Math.sin(t * 2.2 + i * 1.3) * 0.9, 0, Math.PI * 2);
    ctx.strokeStyle = pal.slateSoft; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 2.3, 0, Math.PI * 2); ctx.fillStyle = pal.slate; ctx.fill();
  });

  // Curve annotations
  ctx.font = '600 9.8px "JetBrains Mono", monospace';
  ctx.fillStyle = pal.oxblood;
  ctx.fillText("PTAs (EPTA/InPTA)", toX(-9.10), toY(-15.72));
  ctx.fillText("SMBHB SGWB", toX(-6.55), toY(-15.05));
  ctx.font = '8.8px "JetBrains Mono", monospace';
  ctx.fillText("(∝ f⁻²/³)", toX(-6.55), toY(-15.48));
  ctx.fillStyle = pal.inkMuted;
  ctx.fillText("SKA", toX(-8.75), toY(-17.05));
  ctx.fillText("1 yr⁻¹", toX(log10YrInv) + 5, toY(-13.45));
  ctx.font = '600 9.8px "JetBrains Mono", monospace';
  ctx.fillText("LISA (4 yr)", toX(-2.85), toY(-21.75));
  ctx.font = '8.5px "JetBrains Mono", monospace';
  ctx.fillText("WD confusion", toX(-4.15), toY(-20.40));
  ctx.font = '600 9.8px "JetBrains Mono", monospace';
  ctx.fillStyle = pal.slate;
  ctx.fillText("aLIGO (LVK)", toX(1.62), toY(-21.75));
  ctx.font = '9px "JetBrains Mono", monospace';
  ctx.fillText("ET-D", toX(0.10), toY(-23.65));
  ctx.fillText("CE (40 km)", toX(2.15), toY(-24.30));

  // Compact source legend (bottom-left quadrant)
  const legX = padL + 10, legY = padT + ph - 42;
  ctx.font = compact ? '8px "JetBrains Mono", monospace' : '8.8px "JetBrains Mono", monospace';
  ctx.beginPath(); ctx.arc(legX + 5, legY, 4.2, 0, Math.PI * 2);
  ctx.strokeStyle = pal.oxbloodSoft; ctx.lineWidth = 1.1; ctx.stroke();
  ctx.beginPath(); ctx.arc(legX + 5, legY, 2.2, 0, Math.PI * 2); ctx.fillStyle = pal.oxblood; ctx.fill();
  ctx.fillStyle = pal.inkMuted;
  ctx.fillText("CW SMBHBs (PTA band)", legX + 16, legY + 3);

  ctx.beginPath(); ctx.moveTo(legX, legY + 14); ctx.lineTo(legX + 11, legY + 14);
  ctx.strokeStyle = pal.slate; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillText("GW150914-like BBH (∝ f⁻¹/⁶)", legX + 16, legY + 17);

  ctx.beginPath(); ctx.arc(legX + 5, legY + 28, 4.0, 0, Math.PI * 2);
  ctx.strokeStyle = pal.slateSoft; ctx.lineWidth = 1.1; ctx.stroke();
  ctx.beginPath(); ctx.arc(legX + 5, legY + 28, 2.2, 0, Math.PI * 2); ctx.fillStyle = pal.slate; ctx.fill();
  ctx.fillText("Spinning NS CWs (ET-D / CE)", legX + 16, legY + 31);

  // Interactive hover crosshair
  if (opts.pointer?.active) {
    const { x, y } = opts.pointer;
    if (x >= padL && x <= padL + pw && y >= padT && y <= padT + ph) {
      ctx.strokeStyle = pal.oxbloodMid; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ph); ctx.moveTo(padL, y); ctx.lineTo(padL + pw, y); ctx.stroke();
      ctx.setLineDash([]);
      const logF = SPEC_X_MIN + ((x - padL) / pw) * (SPEC_X_MAX - SPEC_X_MIN);
      const logH = SPEC_Y_MAX - ((y - padT) / ph) * (SPEC_Y_MAX - SPEC_Y_MIN);
      const logOmega = log10OmegaPrefactor + 2 * logF + 2 * logH;
      opts.onReadout?.(`f = 10^(${logF.toFixed(2)}) Hz  ·  h_c = 10^(${logH.toFixed(2)})  ·  Ω_GW = 10^(${logOmega.toFixed(2)})`);
    }
  }
  ctx.restore();

  drawAxesFrame(ctx, padL, padT, pw, ph, "", "Characteristic Strain h_c(f)");
  ctx.fillStyle = pal.inkMuted;
  ctx.font = compact ? '9px "JetBrains Mono", monospace' : '10px "JetBrains Mono", monospace';
  const xLbl = "Frequency f [Hz]";
  ctx.fillText(xLbl, padL + (pw - ctx.measureText(xLbl).width) / 2, padT + ph + 30);
}

/* FIG. 2: Continuous Gravitational Waves (Quadrupole SMBHB Emission + PTA Earth/Pulsar Terms) */
function drawContinuousWaves(ctx, w, h, t, opts = {}) {
  const pal = getPalette();
  ctx.clearRect(0, 0, w, h);
  const compact = w < 460;
  const speed = opts.speed ?? 1;
  const amp = opts.intensity ?? 1;

  // --- Left panel: Face-on unequal-mass SMBHB & retarded outgoing quadrupole wave ---
  const splitX = w * 0.46;
  const cx = splitX * 0.49;
  const cy = h * 0.5;
  const maxR = Math.max(28, Math.min(cx - 14, cy - 16));

  // Exact quadrupole relation: omega_GW = 2 * omega_orb, constant wave speed cWave
  const omegaOrb = 1.1 * speed;
  const omegaGW = 2 * omegaOrb;
  const orb = omegaOrb * t;
  const cWave = Math.max(12, maxR * 0.145);
  const kOrb = omegaOrb / cWave;
  const kGW = 2 * kOrb;

  // Unequal-mass binary orbiting shared barycenter (q = m2 / m1 = 0.7)
  const q = 0.7;
  const sep = Math.min(20, maxR * 0.27);
  const r1 = (q / (1 + q)) * sep;     // heavier BH orbit radius
  const r2 = (1 / (1 + q)) * sep;     // lighter BH orbit radius
  const rStart = Math.max(r2 + 4, 12);

  // Helper to draw outgoing spiral arm with 1/r-like radial amplitude taper
  const drawSpiralArm = (phaseOffset, isTrough) => {
    const segs = 28;
    const stepsPerSeg = 4;
    const totalSteps = segs * stepsPerSeg;
    const ampScale = Math.min(Math.max(amp, 0.35), 1.4);

    for (let seg = 0; seg < segs; seg += 1) {
      const uMid = (seg + 0.5) / segs;
      const rMid = rStart + uMid * (maxR - rStart);
      // Geometrical spreading decay + smooth edge fade at r = maxR
      const radialFade = Math.pow(rStart / rMid, 0.55) * (1 - Math.pow(uMid, 4));
      const baseAlpha = isTrough ? 0.26 : 0.78;

      ctx.beginPath();
      for (let k = 0; k <= stepsPerSeg; k += 1) {
        const u = (seg * stepsPerSeg + k) / totalSteps;
        const r = rStart + u * (maxR - rStart);
        // Retarded outgoing phase: theta(r, t) = omega_orb * t - k_orb * r + offset
        const th = orb - kOrb * r + phaseOffset;
        const x = cx + Math.cos(th) * r;
        const y = cy + Math.sin(th) * r;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = pal.oxblood;
      ctx.globalAlpha = Math.min(0.95, baseAlpha * radialFade * (0.65 + 0.35 * ampScale));
      ctx.lineWidth = isTrough ? 1.05 : 1.55;
      ctx.setLineDash(isTrough ? [3, 3] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  };

  // Two positive-strain crests (0, pi) and two negative-strain troughs (pi/2, 3*pi/2)
  drawSpiralArm(0, false);
  drawSpiralArm(Math.PI, false);
  drawSpiralArm(Math.PI * 0.5, true);
  drawSpiralArm(Math.PI * 1.5, true);

  // Concentric barycentric orbits & barycenter marker
  ctx.strokeStyle = pal.orbitLine;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  ctx.beginPath(); ctx.arc(cx, cy, r1, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r2, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  // Barycenter cross
  ctx.strokeStyle = pal.inkMuted;
  ctx.beginPath();
  ctx.moveTo(cx - 2.5, cy); ctx.lineTo(cx + 2.5, cy);
  ctx.moveTo(cx, cy - 2.5); ctx.lineTo(cx, cy + 2.5);
  ctx.stroke();

  // Binary black holes (180 deg apart across barycenter)
  ctx.fillStyle = pal.ink;
  ctx.beginPath();
  ctx.arc(cx + Math.cos(orb) * r1, cy + Math.sin(orb) * r1, 4.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.oxblood;
  ctx.beginPath();
  ctx.arc(cx - Math.cos(orb) * r2, cy - Math.sin(orb) * r2, 3.6, 0, Math.PI * 2);
  ctx.fill();

  // Earth observer reference marker at (r = maxR, theta = 0) phase-locked to right panel
  const obsX = cx + maxR;
  const obsY = cy;
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.42);
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 3]);
  ctx.beginPath(); ctx.moveTo(cx + rStart, cy); ctx.lineTo(obsX, obsY); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = pal.oxblood;
  ctx.beginPath(); ctx.arc(obsX, obsY, 2.5, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = pal.inkMuted;
  ctx.font = compact ? '8px "JetBrains Mono", monospace' : '8.8px "JetBrains Mono", monospace';
  ctx.fillText("f_GW = 2 f_orb", Math.max(8, cx - maxR), Math.min(h - 10, cy + maxR + 12));
  if (!compact) {
    ctx.fillText("Earth", obsX - 24, obsY - 6);
  }

  // --- Right panel: Phase-locked Earth term h_E(t) & retarded Pulsar term h_P(t) ---
  const gx = splitX + 12;
  const gy = 22;
  const gw = w - gx - 14;
  const gh = h - 44;
  const midY = gy + gh * 0.5;

  // Baseline zero-strain line
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(gx, midY); ctx.lineTo(gx + gw, midY); ctx.stroke();

  ctx.save();
  ctx.beginPath(); ctx.rect(gx, gy, gw, gh); ctx.clip();

  const windowT = 10; // fixed strip-chart duration [s]; u=0 is past (t-T), u=1 is now (t)
  const hAmp = gh * 0.32 * Math.min(amp, 1.35);
  const propPhase = kGW * maxR; // exact wave travel phase from barycenter to Earth marker

  // Mildly evolving SMBHB over light-travel delay tau_p: f_P < f_E, h_P / h_E = (f_P / f_E)^(2/3)
  const pulsarFreqRatio = 0.88;
  const pulsarAmpRatio = Math.pow(pulsarFreqRatio, 2 / 3);
  const pulsarPhaseLag = 1.65;

  const evalEarth = (u) => {
    const tPrime = t - (1 - u) * windowT;
    return Math.cos(omegaGW * tPrime - propPhase);
  };
  const evalPulsar = (u) => {
    const tPrime = t - (1 - u) * windowT;
    return pulsarAmpRatio * Math.cos(pulsarFreqRatio * omegaGW * tPrime - propPhase + pulsarPhaseLag);
  };

  // Pulsar term h_P(t) (dashed SLATE)
  ctx.beginPath();
  for (let i = 0; i <= 140; i += 1) {
    const u = i / 140;
    const x = gx + u * gw;
    const y = midY - evalPulsar(u) * hAmp;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = pal.slate;
  ctx.lineWidth = 1.35;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Earth term h_E(t) (solid OXBLOOD, phase-locked to Earth marker on left)
  ctx.beginPath();
  for (let i = 0; i <= 140; i += 1) {
    const u = i / 140;
    const x = gx + u * gw;
    const y = midY - evalEarth(u) * hAmp;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = pal.oxblood;
  ctx.lineWidth = 1.85;
  ctx.stroke();

  // Live present-time readout dot at u = 1 (synced with crest hitting Earth marker)
  const nowY = midY - evalEarth(1) * hAmp;
  ctx.fillStyle = pal.oxblood;
  ctx.beginPath(); ctx.arc(gx + gw - 1, nowY, 2.8, 0, Math.PI * 2); ctx.fill();

  // Compact inline legend (top-right inside plot)
  ctx.font = compact ? '7.8px "JetBrains Mono", monospace' : '8.5px "JetBrains Mono", monospace';
  const legY = gy + 12;
  const legX = gx + gw - (compact ? 112 : 138);
  ctx.strokeStyle = pal.oxblood; ctx.lineWidth = 1.7;
  ctx.beginPath(); ctx.moveTo(legX, legY); ctx.lineTo(legX + 12, legY); ctx.stroke();
  ctx.fillStyle = pal.oxblood;
  ctx.fillText("Earth h_E(t)", legX + 16, legY + 3);

  ctx.strokeStyle = pal.slate; ctx.lineWidth = 1.35; ctx.setLineDash([3, 2]);
  ctx.beginPath(); ctx.moveTo(legX, legY + 13); ctx.lineTo(legX + 12, legY + 13); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = pal.slate;
  ctx.fillText("Pulsar h_P(t−τ_p)", legX + 16, legY + 16);

  ctx.restore();
  drawAxesFrame(ctx, gx, gy, gw, gh, "time t", "h(t): Earth & Pulsar terms");
}

/* FIG. 3: Stochastic Nanohertz GW Background (SMBHB-Driven Spacetime Sea + PTA Sensitivity Curve) */
function drawNhzWaves(ctx, w, h, t, opts = {}) {
  const pal = getPalette();
  ctx.clearRect(0, 0, w, h);

  const compact = w < 440;
  const speed = opts.speed ?? 1;
  const amp = Math.min(Math.max(opts.intensity ?? 1, 0.25), 1.45);

  const hash01 = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };

  // --- Shared Layout & 2.5D Inclined Spacetime Geometry ---
  const splitX = w * 0.485;
  const cosI = 0.56;
  const sinI = Math.sqrt(1 - cosI * cosI);
  const yaw = 0.34;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const rotSpan = cosY + sinY;

  const leftCx = splitX * 0.495;
  const leftCy = (h - 18) * 0.50 + 4;
  const halfS = Math.max(
    24,
    Math.min(
      (splitX * 0.445) / rotSpan,
      ((h - 38) * 0.46 - 8) / (rotSpan * cosI)
    )
  );

  // --- Physical Constants for PTA Band (axis: 10^-10 to 10^-7 Hz; SGWB truncated below 10^-9 Hz) ---
  const logFMin = -10;             // 10^-10 Hz (axis lower bound)
  const logFMax = -7;              // 10^-7 Hz  (axis upper bound)
  const fSgwbMin = 1e-10;           // Truncate SGWB plotting below 10^-9 Hz
  const f1Yr = 1 / 31557600;       // f_ref = 1 yr^-1 ≈ 3.1688e-8 Hz (Julian year)
  const f2Yr = 2 * f1Yr;           // 2 yr^-1 parallax harmonic
  const f3Yr = 3 * f1Yr;           // 3 yr^-1 harmonic
  const A_SGWB = 2.0e-15;          // Standard PTA SGWB amplitude A ≈ 2e-15

  // Exact standard SMBHB SGWB characteristic strain: h_c(f) = A * (f / f_ref)^(-2/3)
  const evalSgwbStrain = (f) => A_SGWB * Math.pow(f / f1Yr, -2 / 3);
  const evalSgwbLogH = (f) => Math.log10(evalSgwbStrain(f));

  // Realistic PTA characteristic strain sensitivity curve h_c^PTA(f):
  // - Steep f^-3 low-frequency wall below ~1/T_obs from quadratic pulsar spin-down fitting
  // - Optimal sensitivity bucket across ~2-6 nHz
  // - White-noise f^(3/2) slope toward higher frequencies
  // - Upward loss-of-sensitivity spikes at 1 yr^-1 (sky position) & 2 yr^-1 (parallax) + 3 yr^-1 harmonic
  
  // Same calibrated Moore, Taylor & Gair (2015) / Hazboun et al. (2019) PTA model as FIG. 1
  const evalPtaLogH = (f) => {
    const Np = 25;
    const sigma = 7.5e-7;
    const dt = 14 * 86400;
    const Tobs = 15 * 31557600;
    const sWhite = ((12 * Math.PI * Math.PI) / Np) * (2 * sigma * sigma * dt) * f * f;
    const quadWall = 1 + Math.pow((1.6 / Tobs) / f, 6);
    const df = 1 / Tobs;
    const spike1Yr = 42 / (1 + Math.pow((f - f1Yr) / (0.85 * df), 2));
    const spike2Yr = 4.5 / (1 + Math.pow((f - f2Yr) / (0.85 * df), 2));
    return 0.5 * Math.log10(f * sWhite * quadWall * (1 + spike1Yr + spike2Yr));
  };

  // --- 6 Sprinkled SMBHBs Driving the Local Spacetime Patch (all >= 10^-9 Hz, linked to spectrum) ---
  const cWave = halfS * 0.42 * speed;
  const binarySpecs = [
    { u: -0.44, v: -0.34, f: 1.5e-9, dropDex: 0.24, phi0: 0.4, q: 0.72 },
    { u:  0.34, v: -0.42, f: 3.1e-9, dropDex: 0.16, phi0: 2.1, q: 0.65 },
    { u: -0.06, v:  0.04, f: 5.4e-9, dropDex: 0.21, phi0: 4.0, q: 0.80 },
    { u:  0.50, v:  0.24, f: 9.8e-9, dropDex: 0.28, phi0: 1.2, q: 0.58 },
    { u: -0.48, v:  0.42, f: 1.9e-8, dropDex: 0.36, phi0: 3.3, q: 0.62 },
    { u:  0.10, v:  0.52, f: 4.3e-8, dropDex: 0.45, phi0: 5.1, q: 0.55 },
  ];

  const binaries = binarySpecs.map((b) => {
    const fRel = b.f / 3.5e-9;
    const omegaOrb = (1.05 * Math.pow(fRel, 0.34)) * speed;
    const omegaGW = 2 * omegaOrb;
    const kGW = omegaGW / Math.max(1e-3, cWave);
    const weight = Math.pow(fRel, -0.38);
    const logH = evalSgwbLogH(b.f) - b.dropDex;
    const inBand = evalSgwbLogH(b.f) > evalPtaLogH(b.f);
    return {
      u: b.u * halfS,
      v: b.v * halfS,
      f: b.f,
      logH,
      inBand,
      q: b.q,
      sep: Math.max(3.6, Math.min(5.8, halfS * (0.095 - 0.012 * Math.log10(fRel + 0.5)))),
      omegaOrb,
      omegaGW,
      kGW,
      phi0: b.phi0,
      weight,
      dimple: (2.3 + 0.9 * Math.min(1.4, weight)) * Math.min(amp, 1.2),
    };
  });

  // Subtle distant isotropic plane waves from unresolved cosmological SMBHBs outside the patch
  const numFarModes = 6;
  const farModes = new Array(numFarModes);
  const kFarMin = (2 * Math.PI) / (halfS * 2.2);
  const kFarMax = (2 * Math.PI) / (halfS * 0.72);
  for (let m = 0; m < numFarModes; m += 1) {
    const frac = (m + 0.4) / numFarModes;
    const k = kFarMin * Math.pow(kFarMax / kFarMin, frac);
    const dir = m * 2.3999632 + 0.7;
    farModes[m] = {
      kx: Math.cos(dir) * k,
      ky: Math.sin(dir) * k,
      omega: cWave * k,
      phi0: hash01(m * 11 + 5) * Math.PI * 2,
      weight: 0.34 * Math.pow(k / kFarMin, -2 / 3),
    };
  }

  const waveAmp = Math.min(2.6, halfS * 0.039) * amp;
  const decayLen = halfS * 1.15;
  const dimpleR2 = Math.pow(Math.max(7.5, halfS * 0.16), 2);

  // Total spacetime metric perturbation Z(u, v, t)
  const evalZ = (u, v, excludeIdx = -1) => {
    let zWave = 0;
    let zWell = 0;

    for (let j = 0; j < binaries.length; j += 1) {
      const b = binaries[j];
      const du = u - b.u;
      const dv = v - b.v;
      const r2 = du * du + dv * dv;

      zWell -= b.dimple / (1 + r2 / dimpleR2);

      if (j === excludeIdx) continue;
      if (r2 > 1e-4) {
        const r = Math.sqrt(r2);
        const th = Math.atan2(dv, du);
        const coreR = b.sep * 1.15;
        const nearRamp = r2 / (r2 + coreR * coreR);
        const farDecay = 1 / (1 + r / decayLen);
        const phase = 2 * th - b.omegaGW * t + b.kGW * r + b.phi0;
        zWave += b.weight * nearRamp * farDecay * Math.cos(phase);
      }
    }

    for (let m = 0; m < numFarModes; m += 1) {
      const md = farModes[m];
      zWave += md.weight * Math.cos(md.kx * u + md.ky * v - md.omega * t + md.phi0);
    }

    return zWave * waveAmp + zWell;
  };

  const project = (u, v, Z) => {
    const xr = u * cosY - v * sinY;
    const yr = u * sinY + v * cosY;
    return {
      x: leftCx + xr,
      y: leftCy + yr * cosI - Z * sinI,
      depth: yr,
    };
  };

  // --- 1. Left Panel: 2.5D Stochastic Spacetime Fabric + Sprinkled SMBHBs ---
  ctx.save();
  ctx.beginPath();
  ctx.rect(4, 4, splitX - 6, h - 18);
  ctx.clip();

  // Flat Minkowski (Z = 0) reference perimeter & corner anchors
  const cornersUV = [
    [-halfS, -halfS],
    [halfS, -halfS],
    [halfS, halfS],
    [-halfS, halfS],
  ];
  const baseCorners = cornersUV.map(([u, v]) => project(u, v, 0));
  const waveCorners = cornersUV.map(([u, v]) => project(u, v, evalZ(u, v)));

  ctx.strokeStyle = pal.grid;
  ctx.globalAlpha = 0.52;
  ctx.lineWidth = 0.85;
  ctx.setLineDash([2.5, 3]);
  ctx.beginPath();
  baseCorners.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.34);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let c = 0; c < 4; c += 1) {
    ctx.moveTo(baseCorners[c].x, baseCorners[c].y);
    ctx.lineTo(waveCorners[c].x, waveCorners[c].y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Warped spacetime mesh vertices
  const cols = compact ? 12 : 15;
  const rows = compact ? 12 : 15;
  const sub = 2;
  const nx = cols * sub;
  const ny = rows * sub;
  const verts = new Array((ny + 1) * (nx + 1));
  const zScale = Math.max(1e-3, waveAmp * 2.55);

  for (let iy = 0; iy <= ny; iy += 1) {
    const v = -halfS + (2 * halfS * iy) / ny;
    for (let ix = 0; ix <= nx; ix += 1) {
      const u = -halfS + (2 * halfS * ix) / nx;
      const Z = evalZ(u, v);
      const p = project(u, v, Z);
      verts[iy * (nx + 1) + ix] = { x: p.x, y: p.y, zNorm: Z / zScale };
    }
  }

  // Height-shaded wireframe passes (slate gravitational wells/troughs -> oxblood crests)
  const bands = [
    { min: -99,   max: -0.58, color: rgbaOf(pal.slateRgb, 0.58),   lw: 0.92 },
    { min: -0.58, max: -0.15, color: rgbaOf(pal.slateRgb, 0.33),   lw: 0.82 },
    { min: -0.15, max:  0.18, color: rgbaOf(pal.slateRgb, 0.22),   lw: 0.76 },
    { min:  0.18, max:  0.56, color: rgbaOf(pal.oxbloodRgb, 0.48), lw: 0.96 },
    { min:  0.56, max:  99,   color: rgbaOf(pal.oxbloodRgb, 0.86), lw: 1.24 },
  ];

  for (let b = 0; b < bands.length; b += 1) {
    const bd = bands[b];
    ctx.beginPath();
    for (let iy = 0; iy <= ny; iy += sub) {
      for (let ix = 0; ix < nx; ix += 1) {
        const p = verts[iy * (nx + 1) + ix];
        const qPt = verts[iy * (nx + 1) + ix + 1];
        const z = 0.5 * (p.zNorm + qPt.zNorm);
        if (z >= bd.min && z < bd.max) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(qPt.x, qPt.y);
        }
      }
    }
    for (let ix = 0; ix <= nx; ix += sub) {
      for (let iy = 0; iy < ny; iy += 1) {
        const p = verts[iy * (nx + 1) + ix];
        const qPt = verts[(iy + 1) * (nx + 1) + ix];
        const z = 0.5 * (p.zNorm + qPt.zNorm);
        if (z >= bd.min && z < bd.max) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(qPt.x, qPt.y);
        }
      }
    }
    ctx.strokeStyle = bd.color;
    ctx.lineWidth = bd.lw;
    ctx.stroke();
  }

  // Crisp active sheet perimeter
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.46);
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  for (let ix = 0; ix <= nx; ix += 1) {
    const p = verts[ix];
    if (ix === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  for (let iy = 1; iy <= ny; iy += 1) ctx.lineTo(verts[iy * (nx + 1) + nx].x, verts[iy * (nx + 1) + nx].y);
  for (let ix = nx - 1; ix >= 0; ix -= 1) ctx.lineTo(verts[ny * (nx + 1) + ix].x, verts[ny * (nx + 1) + ix].y);
  for (let iy = ny - 1; iy >= 0; iy -= 1) ctx.lineTo(verts[iy * (nx + 1)].x, verts[iy * (nx + 1)].y);
  ctx.stroke();

  // Sprinkled SMBHBs seated inside their spacetime dimples (sorted back-to-front)
  const sortedBinaries = binaries
    .map((b, idx) => {
      const zCenter = evalZ(b.u, b.v, idx);
      const center = project(b.u, b.v, zCenter);
      return { b, zCenter, center };
    })
    .sort((a, b) => a.center.depth - b.center.depth);

  sortedBinaries.forEach(({ b, zCenter, center }) => {
    const orbAngle = b.omegaOrb * t - 0.5 * b.phi0;
    const r1 = (b.q / (1 + b.q)) * b.sep;
    const r2 = (1 / (1 + b.q)) * b.sep;

    ctx.strokeStyle = b.inBand ? rgbaOf(pal.oxbloodRgb, 0.36) : rgbaOf(pal.slateRgb, 0.34);
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, r2 + 1.2, (r2 + 1.2) * cosI, 0, 0, Math.PI * 2);
    ctx.stroke();

    const glowR = b.sep * 2.1;
    const halo = ctx.createRadialGradient(center.x, center.y, 0.5, center.x, center.y, glowR);
    halo.addColorStop(0, b.inBand ? rgbaOf(pal.oxbloodRgb, 0.28) : rgbaOf(pal.slateRgb, 0.20));
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(center.x, center.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    const bh1 = project(b.u + Math.cos(orbAngle) * r1, b.v + Math.sin(orbAngle) * r1, zCenter);
    const bh2 = project(b.u - Math.cos(orbAngle) * r2, b.v - Math.sin(orbAngle) * r2, zCenter);
    const pair = [
      { p: bh1, rad: 2.15, stroke: pal.ink },
      { p: bh2, rad: 1.55, stroke: b.inBand ? pal.oxblood : pal.slate },
    ].sort((a, c) => a.p.depth - c.p.depth);

    pair.forEach((bh) => {
      ctx.fillStyle = "#0b0c0f";
      ctx.beginPath();
      ctx.arc(bh.p.x, bh.p.y, bh.rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = bh.stroke;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.arc(bh.p.x, bh.p.y, bh.rad, 0, Math.PI * 2);
      ctx.stroke();
    });
  });

  ctx.restore();

  // Left footer annotation
  ctx.fillStyle = pal.inkMuted;
  ctx.font = compact ? '7.6px "JetBrains Mono", monospace' : '8.3px "JetBrains Mono", monospace';
  ctx.fillText(
    compact ? "Σ SMBHBs · stochastic sheet" : "Σ SMBHBs · stochastic spacetime sea",
    10,
    h - 9
  );

  // --- 2. Right Panel: PTA Sensitivity Curve & Exact SGWB (truncated below 10^-9 Hz) ---
  const gx = splitX + (compact ? 10 : 14);
  const gy = 22;
  const gw = w - gx - 14;
  const gh = h - 44;

  const logHMin = -16.2;
  const logHMax = -12.0;

  const xOfF = (f) => gx + ((Math.log10(f) - logFMin) / (logFMax - logFMin)) * gw;
  const yOfLogH = (lh) => gy + gh - ((lh - logHMin) / (logHMax - logHMin)) * gh;

  ctx.save();
  ctx.beginPath();
  ctx.rect(gx, gy, gw, gh);
  ctx.clip();

  // Subtle log-log gridlines
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 0.8;
  ctx.globalAlpha = 0.5;
  [-9, -8].forEach((lf) => {
    const x = xOfF(Math.pow(10, lf));
    ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy + gh); ctx.stroke();
  });
  [-15, -14, -13].forEach((lh) => {
    const y = yOfLogH(lh);
    ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx + gw, y); ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // High-resolution frequency grid across 10^-10 to 10^-7 Hz
  const N = 240;
  const fArr = new Array(N + 1);
  const xArr = new Array(N + 1);
  const yPta = new Array(N + 1);
  const ySgwb = new Array(N + 1);

  for (let i = 0; i <= N; i += 1) {
    const u = i / N;
    const f = Math.pow(10, logFMin + u * (logFMax - logFMin));
    fArr[i] = f;
    xArr[i] = gx + u * gw;
    yPta[i] = yOfLogH(evalPtaLogH(f));
    ySgwb[i] = yOfLogH(evalSgwbLogH(f));
  }

  // Shaded PTA detection wedge (strictly restricted to f >= 10^-9 Hz where SGWB is plotted)
  ctx.beginPath();
  let inWedge = false;
  let wedgeStart = -1;
  let wedgeEnd = -1;
  for (let i = 0; i <= N; i += 1) {
    if (fArr[i] >= fSgwbMin && ySgwb[i] < yPta[i]) {
      if (!inWedge) {
        inWedge = true;
        wedgeStart = i;
        ctx.moveTo(xArr[i], ySgwb[i]);
      } else {
        ctx.lineTo(xArr[i], ySgwb[i]);
      }
      wedgeEnd = i;
    }
  }
  if (wedgeStart >= 0 && wedgeEnd > wedgeStart) {
    for (let i = wedgeEnd; i >= wedgeStart; i -= 1) {
      ctx.lineTo(xArr[i], yPta[i]);
    }
    ctx.closePath();
    ctx.fillStyle = rgbaOf(pal.oxbloodRgb, 0.14);
    ctx.fill();
  }

  // Unresolved SMBHB population cloud (also truncated to f >= 10^-9 Hz)
  const logFSgwbMin = Math.log10(fSgwbMin);
  const popCount = compact ? 48 : 72;
  for (let i = 0; i < popCount; i += 1) {
    const r1 = hash01(i * 13 + 2);
    const r2 = hash01(i * 29 + 9);
    const r3 = hash01(i * 41 + 5);
    const logF = logFSgwbMin + 0.02 + Math.pow(r1, 1.75) * (logFMax - logFSgwbMin - 0.05);
    const f = Math.pow(10, logF);
    const drop = 0.25 + Math.pow(r2, 0.78) * 1.4;
    const lh = evalSgwbLogH(f) - drop;
    if (lh < logHMin + 0.08) continue;

    const shimmer = 0.7 + 0.3 * Math.sin(t * (0.8 + r3 * 1.4) * speed + r3 * 6.28);
    ctx.fillStyle = rgbaOf(pal.slateRgb, (0.20 + 0.22 * (1 - drop / 1.75)) * shimmer);
    ctx.beginPath();
    ctx.arc(xOfF(f), yOfLogH(lh), 1.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Highlighted individual SMBHBs linked to the 6 binaries orbiting on the left
  binaries.forEach((b) => {
    const bx = xOfF(b.f);
    const breath = 0.03 * Math.sin(b.omegaGW * t * 0.5 + b.phi0) * Math.min(amp, 1.2);
    const by = yOfLogH(b.logH + breath);
    const colRgb = b.inBand ? pal.oxbloodRgb : pal.slateRgb;

    ctx.fillStyle = rgbaOf(colRgb, 0.24);
    ctx.beginPath();
    ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = b.inBand ? pal.oxblood : pal.slate;
    ctx.beginPath();
    ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
    ctx.fill();
  });

  // Exact SGWB curve: h_c(f) = A * (f / 1 yr^-1)^(-2/3), truncated strictly at f >= 10^-9 Hz
  const xCut = xOfF(fSgwbMin);
  const yCut = yOfLogH(evalSgwbLogH(fSgwbMin));
  const xEnd = xOfF(Math.pow(10, logFMax));
  const yEnd = yOfLogH(evalSgwbLogH(Math.pow(10, logFMax)));

  ctx.beginPath();
  ctx.moveTo(xCut, yCut);
  ctx.lineTo(xEnd, yEnd);
  ctx.strokeStyle = pal.oxblood;
  ctx.lineWidth = 1.85;
  ctx.stroke();

  // Clean endpoint marker at the 10^-9 Hz truncation boundary
  ctx.fillStyle = pal.oxblood;
  ctx.beginPath();
  ctx.arc(xCut, yCut, 2.0, 0, Math.PI * 2);
  ctx.fill();

  // PTA Sensitivity Curve h_c^PTA(f) across 10^-10 to 10^-7 Hz
  ctx.beginPath();
  for (let i = 0; i <= N; i += 1) {
    if (i === 0) ctx.moveTo(xArr[i], yPta[i]);
    else ctx.lineTo(xArr[i], yPta[i]);
  }
  ctx.strokeStyle = pal.slate;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  // Annotate yearly orbital sensitivity-loss spikes (1 yr^-1 & 2 yr^-1)
  const x1Yr = xOfF(f1Yr);
  const y1Yr = yOfLogH(evalPtaLogH(f1Yr));
  const x2Yr = xOfF(f2Yr);
  const y2Yr = yOfLogH(evalPtaLogH(f2Yr));

  ctx.fillStyle = pal.inkMuted;
  ctx.font = compact ? '7.1px "JetBrains Mono", monospace' : '7.7px "JetBrains Mono", monospace';
  ctx.textAlign = "right";
  ctx.fillText("1 yr⁻¹", x1Yr - 4, Math.max(gy + 10, y1Yr + 5));
  if (!compact && gw >= 195) {
    ctx.textAlign = "center";
    ctx.fillText("2 yr⁻¹", Math.min(x2Yr, gx + gw - 15), Math.max(gy + 10, y2Yr - 4));
  }

  // Interior axis tick annotations
  ctx.textAlign = "left";
  ctx.fillText("10⁻¹³", gx + 3, yOfLogH(-13) - 3);
  ctx.fillText("10⁻¹⁴", gx + 3, yOfLogH(-14) - 3);
  ctx.fillText("10⁻¹⁵", gx + 3, yOfLogH(-15) - 3);

  const botY = gy + gh - 4;
  ctx.textAlign = "left";
  ctx.fillText("10⁻¹⁰", gx + 3, botY);
  ctx.textAlign = "center";
  ctx.fillText("10⁻⁹", xOfF(1e-9), botY);
  ctx.textAlign = "center";
  ctx.fillText("10⁻⁸", xOfF(1e-8), botY);
  ctx.textAlign = "right";
  ctx.fillText("10⁻⁷", gx + gw - 3, botY);
  ctx.textAlign = "left";

  // Compact 2-row legend anchored in the open pocket above the PTA bucket
  ctx.font = compact ? '7.2px "JetBrains Mono", monospace' : '7.9px "JetBrains Mono", monospace';
  const lblSgwb = compact ? "SGWB f⁻²/³" : "SGWB h_c ∝ f⁻²/³";
  const lblPta = compact ? "PTA sens." : "PTA sensitivity";
  const swatchW = 10;
  const maxW = Math.max(ctx.measureText(lblSgwb).width, ctx.measureText(lblPta).width);
  const legW = swatchW + 4 + maxW;
  const openLeft = gx + gw * 0.20;
  const openRight = x1Yr - 30;
  const legX = Math.max(openLeft, openLeft + (openRight - openLeft - legW) * 0.5);
  const legY = gy + 11;

  ctx.strokeStyle = pal.oxblood;
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.moveTo(legX, legY);
  ctx.lineTo(legX + swatchW, legY);
  ctx.stroke();
  ctx.fillStyle = pal.oxblood;
  ctx.fillText(lblSgwb, legX + swatchW + 4, legY + 3);

  ctx.strokeStyle = pal.slate;
  ctx.lineWidth = 1.55;
  ctx.beginPath();
  ctx.moveTo(legX, legY + 11);
  ctx.lineTo(legX + swatchW, legY + 11);
  ctx.stroke();
  ctx.fillStyle = pal.slate;
  ctx.fillText(lblPta, legX + swatchW + 4, legY + 14);

  ctx.restore();
  drawAxesFrame(ctx, gx, gy, gw, gh, "frequency f [Hz]", "characteristic strain h_c(f)");
}

/* FIG. 4: Pulsar Timing Arrays + Exact Hellings–Downs Curve (self-contained drop-in) */
function hellingsDowns(rad) {
  const x = (1 - Math.cos(rad)) / 2;
  return x <= 1e-12 ? 0.5 : 0.5 - 0.25 * x + 1.5 * x * Math.log(x);
}

function drawPTA(ctx, w, h, t, opts) {
  ctx.clearRect(0, 0, w, h);

  const pal = getPalette();
  const C_INK = pal.ink;
  const C_INK_MUTED = pal.inkMuted;
  const C_OXBLOOD = pal.oxblood;
  const C_OXBLOOD_SOFT = pal.oxbloodSoft;
  const C_SLATE = pal.slate;
  const C_GRID = pal.grid;

  const hd = (rad) => {
    const x = (1 - Math.cos(rad)) / 2;
    return x <= 1e-12 ? 0.5 : 0.5 - 0.25 * x + 1.5 * x * Math.log(x);
  };

  const cfg = opts || {};
  const safeT = Number.isFinite(t) ? t : 0;
  const compact = w < 460;
  const speed = Number.isFinite(cfg.speed) ? cfg.speed : 1;
  const snr = Math.max(0.35, Math.min(2.5, Number.isFinite(cfg.intensity) ? cfg.intensity : 1));

  // --- Left panel: Fixed MSP sky array around Earth with constant-c radio pulses ---
  const splitX = w * (compact ? 0.40 : 0.42);
  const cx = splitX * 0.5;
  const cy = h * 0.48;
  const netR = Math.max(36, Math.min(cx - 14, cy - 16));

  const pulsars = [
    { deg: 12,  rFrac: 0.88, phi0: 0.12 },
    { deg: 40,  rFrac: 0.74, phi0: 0.58 },
    { deg: 74,  rFrac: 0.94, phi0: 0.31 },
    { deg: 95,  rFrac: 0.77, phi0: 0.79 },
    { deg: 134, rFrac: 0.86, phi0: 0.44 },
    { deg: 178, rFrac: 0.92, phi0: 0.05 },
    { deg: 218, rFrac: 0.75, phi0: 0.67 },
    { deg: 256, rFrac: 0.90, phi0: 0.24 },
    { deg: 298, rFrac: 0.78, phi0: 0.86 },
    { deg: 334, rFrac: 0.84, phi0: 0.49 },
  ];

  // Representative pulsar pairs spanning the Hellings–Downs curve (28°, 60°, 83°, 138°, 166°)
  const samplePairs = [[0, 1], [2, 4], [0, 3], [1, 5], [0, 5]];
  const pairIdx = Math.floor(Math.max(0, safeT * 0.32 * Math.abs(speed))) % samplePairs.length;
  const [idxA, idxB] = samplePairs[pairIdx];

  const pulseSpeed = netR * 0.42 * speed;
  const pulseSpacing = Math.max(18, netR * 0.32);

  const nodes = pulsars.map((p) => {
    const ang = (p.deg * Math.PI) / 180;
    const r = netR * p.rFrac;
    return { ang, r, x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, phi0: p.phi0 };
  });

  nodes.forEach((p, i) => {
    const isActive = i === idxA || i === idxB;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(cx, cy);
    ctx.strokeStyle = isActive ? rgbaOf(pal.oxbloodRgb, 0.65) : rgbaOf(pal.slateRgb, 0.28);
    ctx.lineWidth = isActive ? 1.45 : 0.95;
    ctx.stroke();

    // Radio pulses moving inward at uniform speed c (independent of pulsar distance)
    const rawDist = safeT * pulseSpeed + p.phi0 * pulseSpacing;
    const startDist = ((rawDist % pulseSpacing) + pulseSpacing) % pulseSpacing;
    for (let d = startDist; d < p.r - 6; d += pulseSpacing) {
      const frac = d / p.r;
      const rx = p.x + (cx - p.x) * frac;
      const ry = p.y + (cy - p.y) * frac;
      ctx.beginPath();
      ctx.arc(rx, ry, isActive ? 2.4 : 1.9, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? C_OXBLOOD : rgbaOf(pal.oxbloodRgb, 0.62);
      ctx.fill();
    }

    // Millisecond pulsar marker
    ctx.beginPath();
    ctx.arc(p.x, p.y, isActive ? 3.8 : 3.0, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? C_OXBLOOD : C_SLATE;
    ctx.fill();
  });

  // Shortest interior angular separation xi between highlighted pair
  const pA = nodes[idxA];
  const pB = nodes[idxB];
  let dAng = pB.ang - pA.ang;
  while (dAng > Math.PI) dAng -= 2 * Math.PI;
  while (dAng <= -Math.PI) dAng += 2 * Math.PI;
  const xiRad = Math.abs(dAng);
  const xiDeg = (xiRad * 180) / Math.PI;
  const hdActive = hd(xiRad);

  const arcR = Math.min(24, netR * 0.30);
  ctx.beginPath();
  ctx.arc(cx, cy, arcR, pA.ang, pA.ang + dAng, dAng < 0);
  ctx.strokeStyle = C_OXBLOOD;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const midAng = pA.ang + dAng * 0.5;
  ctx.fillStyle = C_OXBLOOD;
  ctx.font = compact ? '8.5px "JetBrains Mono", monospace' : '9.5px "JetBrains Mono", monospace';
  ctx.fillText("ξ", cx + Math.cos(midAng) * (arcR + 8) - 3, cy + Math.sin(midAng) * (arcR + 8) + 3);

  // Earth (solar system barycenter) at center
  ctx.beginPath();
  ctx.arc(cx, cy, 5.0, 0, Math.PI * 2);
  ctx.fillStyle = C_INK;
  ctx.fill();

  ctx.fillStyle = C_INK_MUTED;
  ctx.font = compact ? '8px "JetBrains Mono", monospace' : '8.8px "JetBrains Mono", monospace';
  ctx.fillText("SSB / Earth · MSP Array", 10, h - 8);

  // --- Right panel: Calibrated Hellings–Downs correlation curve ---
  const gx = splitX + (compact ? 32 : 38);
  const gy = 22;
  const gw = Math.max(40, w - gx - (compact ? 14 : 18));
  const gh = Math.max(40, h - 54);

  const yMin = -0.32;
  const yMax = 0.62;
  const toX = (rad) => gx + (rad / Math.PI) * gw;
  const toY = (val) => gy + ((yMax - val) / (yMax - yMin)) * gh;

  ctx.font = compact ? '8px "JetBrains Mono", monospace' : '8.8px "JetBrains Mono", monospace';
  const yTicks = [0.5, 0.25, 0, -0.25];
  ctx.textAlign = "right";
  yTicks.forEach((yv) => {
    const y = toY(yv);
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx + gw, y);
    if (yv === 0) {
      ctx.strokeStyle = pal.zeroLine;
      ctx.setLineDash([3, 3]);
    } else {
      ctx.strokeStyle = C_GRID;
      ctx.setLineDash([]);
    }
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = C_INK_MUTED;
    ctx.fillText(yv === 0 ? "0" : yv.toFixed(2), gx - 5, y + 3);
  });

  ctx.textAlign = "center";
  [0, 45, 90, 135, 180].forEach((deg) => {
    const x = toX((deg * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x, gy + gh);
    ctx.strokeStyle = C_GRID;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = C_INK_MUTED;
    ctx.fillText(`${deg}°`, x, gy + gh + 12);
  });
  ctx.textAlign = "left";

  ctx.save();
  ctx.beginPath();
  ctx.rect(gx, gy, gw, gh);
  ctx.clip();

  // Exact Hellings–Downs curve (a != b)
  ctx.beginPath();
  for (let i = 0; i <= 120; i += 1) {
    const rad = (i / 120) * Math.PI;
    const x = toX(rad);
    const y = toY(hd(rad));
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = C_OXBLOOD;
  ctx.lineWidth = 1.9;
  ctx.stroke();

  // Open circle at xi -> 0+ indicating distinct-pair limit Gamma_ab(0+) = 0.5
  ctx.beginPath();
  ctx.arc(toX(0), toY(0.5), 2.8, 0, Math.PI * 2);
  ctx.fillStyle = pal.openDotBg;
  ctx.fill();
  ctx.strokeStyle = C_OXBLOOD;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Simulated angular-binned PTA cross-correlations (sigma_b ~ 1 / sqrt(sin(xi) * SNR))
  const binZ = [0.42, -0.58, 0.35, -0.45, 0.28, -0.62, 0.52, -0.34, 0.48];
  const nBins = binZ.length;
  for (let b = 0; b < nBins; b += 1) {
    const rad = ((b + 0.5) / nBins) * Math.PI;
    const sigma = 0.055 / Math.sqrt((Math.sin(rad) + 0.12) * snr);
    const val = hd(rad) + binZ[b] * sigma;
    const x = toX(rad);
    const y = toY(val);
    const yTop = toY(val + sigma);
    const yBot = toY(val - sigma);

    ctx.strokeStyle = C_SLATE;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, yTop); ctx.lineTo(x, yBot);
    ctx.moveTo(x - 2.5, yTop); ctx.lineTo(x + 2.5, yTop);
    ctx.moveTo(x - 2.5, yBot); ctx.lineTo(x + 2.5, yBot);
    ctx.stroke();

    ctx.fillStyle = C_SLATE;
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Highlight active pair (xi, Gamma(xi)) synchronized with left panel
  const ax = toX(xiRad);
  const ay = toY(hdActive);
  ctx.strokeStyle = pal.oxbloodMid;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.moveTo(ax, gy + gh);
  ctx.lineTo(ax, ay);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(ax, ay, 5.2, 0, Math.PI * 2);
  ctx.strokeStyle = C_OXBLOOD_SOFT;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ax, ay, 2.8, 0, Math.PI * 2);
  ctx.fillStyle = C_OXBLOOD;
  ctx.fill();

  ctx.fillStyle = C_OXBLOOD;
  ctx.font = compact ? '8px "JetBrains Mono", monospace' : '8.6px "JetBrains Mono", monospace';
  const sign = hdActive >= 0 ? "+" : "−";
  const readout = `ξ = ${Math.round(xiDeg)}° · Γ = ${sign}${Math.abs(hdActive).toFixed(2)}`;
  ctx.fillText(readout, gx + gw - ctx.measureText(readout).width - 6, gy + 13);

  ctx.restore();

  // Axes frame (uses global drawAxesFrame if present, otherwise draws its own)
  if (typeof drawAxesFrame === "function") {
    drawAxesFrame(ctx, gx, gy, gw, gh, "", "Γ(ξ) Hellings–Downs");
  } else {
    ctx.strokeStyle = pal.axisBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(gx, gy, gw, gh);
    ctx.fillStyle = C_INK_MUTED;
    ctx.font = compact ? '8.5px "JetBrains Mono", monospace' : '9.5px "JetBrains Mono", monospace';
    ctx.fillText("Γ(ξ) Hellings–Downs", gx, gy - 6);
  }

  ctx.fillStyle = C_INK_MUTED;
  ctx.font = compact ? '8.5px "JetBrains Mono", monospace' : '9.5px "JetBrains Mono", monospace';
  const xLbl = "Angular separation ξ [deg]";
  ctx.fillText(xLbl, gx + (gw - ctx.measureText(xLbl).width) / 2, gy + gh + 27);
}

/* FIG. 5: Cosmology — FLRW Expansion, First-Order Phase Transitions & Nambu–Goto Cosmic String */
function drawCosmology(ctx, w, h, t, opts) {
  ctx.clearRect(0, 0, w, h);

  const pal = getPalette();
  const C_INK = pal.ink;
  const C_INK_MUTED = pal.inkMuted;
  const C_OXBLOOD = pal.oxblood;
  const C_OXBLOOD_SOFT = pal.oxbloodSoft;
  const C_SLATE = pal.slate;
  const C_GRID = pal.grid;

  const cfg = opts || {};
  const safeT = Number.isFinite(t) ? t : 0;
  const speed = Number.isFinite(cfg.speed) ? cfg.speed : 1;
  const amp = Math.max(0.35, Math.min(1.5, Number.isFinite(cfg.intensity) ? cfg.intensity : 1));
  const compact = w < 520;

  const padX = compact ? 8 : 12;
  const padT = compact ? 20 : 22;
  const padB = compact ? 22 : 24;
  const gap = compact ? 6 : 12;
  const pw = Math.max(60, (w - 2 * padX - 2 * gap) / 3);
  const ph = Math.max(60, h - padT - padB);

  const panels = [
    {
      x: padX,
      title: compact ? "I. FLRW" : "I. FLRW EXPANSION",
      sub: compact ? "λ ∝ a, h ∝ a⁻¹" : "λ_GW ∝ a(t) · h ∝ a⁻¹",
    },
    {
      x: padX + pw + gap,
      title: compact ? "II. FOPT" : "II. PHASE TRANSITION",
      sub: compact ? "Bubble collisions" : "True-vacuum collisions",
    },
    {
      x: padX + 2 * (pw + gap),
      title: compact ? "III. STRING" : "III. COSMIC STRING",
      sub: compact ? "Cusp v → c" : "Nambu–Goto cusp (f⁻⁴/³)",
    },
  ];

  panels.forEach((p) => {
    ctx.strokeStyle = pal.panelBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x, padT, pw, ph);

    ctx.fillStyle = C_INK;
    ctx.font = compact ? '600 8px "JetBrains Mono", monospace' : '600 9px "JetBrains Mono", monospace';
    ctx.fillText(p.title, p.x + 2, padT - 6);

    ctx.fillStyle = C_INK_MUTED;
    ctx.font = compact ? '7.5px "JetBrains Mono", monospace' : '8.5px "JetBrains Mono", monospace';
    ctx.fillText(p.sub, p.x + 2, padT + ph + 14);
  });

  // --- PANEL I: FLRW Scale Factor a(t), Comoving Worldlines & GW Redshift/Damping ---
  const drawFlrwPanel = (x0, y0) => {
    const midY = y0 + ph * 0.5;
    const marginX = compact ? 6 : 10;
    const innerW = pw - 2 * marginX;
    const scaleA = (u) => 0.24 + 0.76 * (0.62 * Math.pow(u, 0.62) + 0.38 * Math.pow(u, 2.2));
    const halfH = (u) => ph * 0.42 * scaleA(u);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 1, y0 + 1, pw - 2, ph - 2);
    ctx.clip();

    ctx.beginPath();
    for (let i = 0; i <= 60; i += 1) {
      const u = i / 60;
      const px = x0 + marginX + u * innerW;
      const py = midY - halfH(u);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    for (let i = 60; i >= 0; i -= 1) {
      const u = i / 60;
      ctx.lineTo(x0 + marginX + u * innerW, midY + halfH(u));
    }
    ctx.closePath();
    ctx.fillStyle = pal.slateFill;
    ctx.fill();

    ctx.strokeStyle = C_GRID;
    ctx.lineWidth = 1;
    [0.16, 0.36, 0.56, 0.76, 0.94].forEach((u) => {
      const px = x0 + marginX + u * innerW;
      const hh = halfH(u);
      ctx.beginPath();
      ctx.moveTo(px, midY - hh);
      ctx.lineTo(px, midY + hh);
      ctx.stroke();
    });

    [-0.68, -0.34, 0, 0.34, 0.68].forEach((frac) => {
      ctx.beginPath();
      for (let i = 0; i <= 48; i += 1) {
        const u = i / 48;
        const px = x0 + marginX + u * innerW;
        const py = midY + frac * halfH(u);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = frac === 0 ? pal.panelBorder : rgbaOf(pal.slateRgb, 0.24);
      ctx.setLineDash([2, 3]);
      ctx.lineWidth = 0.9;
      ctx.stroke();
    });
    ctx.setLineDash([]);

    const galU = (((safeT * 0.08 * Math.abs(speed)) % 1) + 1) % 1;
    [-0.68, 0.68].forEach((frac, idx) => {
      const u = ((galU + idx * 0.42) % 0.92) + 0.05;
      const gx = x0 + marginX + u * innerW;
      const gy = midY + frac * halfH(u);
      ctx.fillStyle = C_SLATE;
      ctx.beginPath();
      ctx.arc(gx, gy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });

    [-1, 1].forEach((sgn) => {
      ctx.beginPath();
      for (let i = 0; i <= 60; i += 1) {
        const u = i / 60;
        const px = x0 + marginX + u * innerW;
        const py = midY + sgn * halfH(u);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = C_SLATE;
      ctx.lineWidth = 1.45;
      ctx.stroke();
    });

    const steps = 140;
    const k0 = 18.5;
    let cumPhi = 0;
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const a = scaleA(u);
      if (i > 0) cumPhi += (k0 / a) * (1 / steps);
      const px = x0 + marginX + u * innerW;
      const env = ph * 0.068 * Math.min(amp, 1.3) * (0.31 / a);
      const py = midY - Math.sin(cumPhi - safeT * 3.1 * speed) * env;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = C_OXBLOOD;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = C_INK_MUTED;
    ctx.font = compact ? '7.5px "JetBrains Mono", monospace' : '8.2px "JetBrains Mono", monospace';
    ctx.fillText("z ≫ 1", x0 + marginX, y0 + 13);
    const todayLbl = "a₀ = 1";
    ctx.fillText(todayLbl, x0 + pw - marginX - ctx.measureText(todayLbl).width, y0 + 13);
    if (!compact) {
      ctx.fillStyle = C_SLATE;
      ctx.fillText("a(t)", x0 + pw * 0.52, midY - halfH(0.55) - 5);
    }
    ctx.restore();
  };

  // --- PANEL II: First-Order Phase Transition — Bubble Nucleation & Collisions ---
  const drawFoptPanel = (x0, y0) => {
    const minD = Math.min(pw, ph);
    const seeds = [
      { nx: 0.30, ny: 0.42, t0: 0.00 },
      { nx: 0.63, ny: 0.36, t0: 0.06 },
      { nx: 0.50, ny: 0.68, t0: 0.12 },
      { nx: 0.24, ny: 0.72, t0: 0.20 },
      { nx: 0.76, ny: 0.64, t0: 0.25 },
      { nx: 0.48, ny: 0.23, t0: 0.32 },
      { nx: 0.79, ny: 0.25, t0: 0.38 },
    ];

    const cycle = (((safeT * 0.19 * Math.abs(speed)) % 1) + 1) % 1;
    const fade = cycle > 0.80 ? Math.max(0, 1 - (cycle - 0.80) / 0.20) : 1;
    const vWall = minD * 0.54;

    const active = seeds
      .map((s) => ({
        x: x0 + s.nx * pw,
        y: y0 + s.ny * ph,
        t0: s.t0,
        r: Math.max(0, (cycle - s.t0) * vWall),
      }))
      .filter((b) => b.r > 0.5);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 1, y0 + 1, pw - 2, ph - 2);
    ctx.clip();

    ctx.strokeStyle = C_GRID;
    ctx.lineWidth = 0.8;
    const stepG = compact ? 18 : 24;
    for (let gx = x0 + stepG; gx < x0 + pw; gx += stepG) {
      ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx, y0 + ph); ctx.stroke();
    }
    for (let gy = y0 + stepG; gy < y0 + ph; gy += stepG) {
      ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + pw, gy); ctx.stroke();
    }

    active.forEach((b) => {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = rgbaOf(pal.slateRgb, 0.085 * fade);
      ctx.fill();
    });

    const nArc = 72;
    ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.78 * fade);
    ctx.lineWidth = 1.35;
    active.forEach((bi, i) => {
      let drawing = false;
      ctx.beginPath();
      for (let k = 0; k <= nArc; k += 1) {
        const ang = (k / nArc) * Math.PI * 2;
        const px = bi.x + Math.cos(ang) * bi.r;
        const py = bi.y + Math.sin(ang) * bi.r;
        let interior = false;
        for (let j = 0; j < active.length; j += 1) {
          if (j === i) continue;
          const bj = active[j];
          const dx = px - bj.x, dy = py - bj.y;
          if (dx * dx + dy * dy < (bj.r - 0.6) * (bj.r - 0.6)) {
            interior = true;
            break;
          }
        }
        if (!interior) {
          if (!drawing) { ctx.moveTo(px, py); drawing = true; }
          else ctx.lineTo(px, py);
        } else {
          drawing = false;
        }
      }
      ctx.stroke();

      ctx.fillStyle = rgbaOf(pal.slateRgb, 0.62 * fade);
      ctx.beginPath();
      ctx.arc(bi.x, bi.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    });

    for (let i = 0; i < active.length; i += 1) {
      for (let j = i + 1; j < active.length; j += 1) {
        const bi = active[i], bj = active[j];
        const dx = bj.x - bi.x, dy = bj.y - bi.y;
        const d = Math.hypot(dx, dy);
        if (d < 1e-3 || d >= bi.r + bj.r || d <= Math.abs(bi.r - bj.r)) continue;

        const a = (bi.r * bi.r - bj.r * bj.r + d * d) / (2 * d);
        const h2 = bi.r * bi.r - a * a;
        if (h2 <= 0) continue;
        const hc = Math.sqrt(h2);
        const mx = bi.x + (a / d) * dx;
        const my = bi.y + (a / d) * dy;
        const rx = -(dy / d) * hc;
        const ry = (dx / d) * hc;

        ctx.beginPath();
        ctx.moveTo(mx + rx, my + ry);
        ctx.lineTo(mx - rx, my - ry);
        ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.90 * fade);
        ctx.lineWidth = 1.9;
        ctx.stroke();

        const tCol = 0.5 * (d / vWall + bi.t0 + bj.t0);
        const dtCol = cycle - tCol;
        if (dtCol > 0 && dtCol < 0.42) {
          for (let wv = 0; wv < 2; wv += 1) {
            const age = dtCol - wv * 0.055;
            if (age <= 0) continue;
            const rGW = age * vWall * 1.65;
            const wAlpha = Math.exp(-age * 5.2) * 0.65 * Math.min(amp, 1.35) * fade;
            ctx.beginPath();
            ctx.arc(mx, my, rGW, 0, Math.PI * 2);
            ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, wAlpha);
            ctx.lineWidth = 1.1;
            ctx.setLineDash([3, 3]);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }
      }
    }

    ctx.fillStyle = C_INK_MUTED;
    ctx.font = compact ? '7.5px "JetBrains Mono", monospace' : '8.2px "JetBrains Mono", monospace';
    ctx.fillText("v_w < c", x0 + 6, y0 + 13);
    ctx.restore();
  };

  // --- PANEL III: Exact Nambu–Goto Cosmic String Loop (Kibble–Turok 1982 Cusp) ---
  const drawStringPanel = (x0, y0) => {
    const cx = x0 + pw * 0.5;
    const cy = y0 + ph * 0.5;
    const scale = Math.min(pw, ph) * 0.37;

    const alpha = 0.28;
    const sAlpha = Math.sqrt(alpha * (1 - alpha));
    const phiTilt = 1.05;
    const cPhi = Math.cos(phiTilt), sPhi = Math.sin(phiTilt);

    const cY = Math.cos(0.42), sY = Math.sin(0.42);
    const cX = Math.cos(0.49), sX = Math.sin(0.49);
    const projVec = (vx, vy, vz) => {
      const rx = vx * cY + vz * sY;
      const rz = -vx * sY + vz * cY;
      const ry = vy * cX - rz * sX;
      return { x: rx, y: -ry };
    };
    const projPt = (vx, vy, vz) => {
      const p = projVec(vx, vy, vz);
      return { x: cx + p.x * scale, y: cy + p.y * scale };
    };

    const evalString = (sigma, tau) => {
      const u = sigma - tau;
      const v = sigma + tau;

      const ax = (1 - alpha) * Math.sin(u) + (alpha / 3) * Math.sin(3 * u);
      const ay = -(1 - alpha) * Math.cos(u) - (alpha / 3) * Math.cos(3 * u);
      const az = -2 * sAlpha * Math.cos(u);

      const dax = (1 - alpha) * Math.cos(u) + alpha * Math.cos(3 * u);
      const day = (1 - alpha) * Math.sin(u) + alpha * Math.sin(3 * u);
      const daz = 2 * sAlpha * Math.sin(u);

      const bx = Math.sin(v);
      const by = -cPhi * Math.cos(v);
      const bz = -sPhi * Math.cos(v);

      const dbx = Math.cos(v);
      const dby = cPhi * Math.sin(v);
      const dbz = sPhi * Math.sin(v);

      const X = 0.5 * (ax + bx), Y = 0.5 * (ay + by), Z = 0.5 * (az + bz);
      const vx = 0.5 * (dbx - dax), vy = 0.5 * (dby - day), vz = 0.5 * (dbz - daz);
      const beta = Math.min(1, Math.hypot(vx, vy, vz));
      return { pt: projPt(X, Y, Z), beta };
    };

    const tau = safeT * 1.15 * speed;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 1, y0 + 1, pw - 2, ph - 2);
    ctx.clip();

    ctx.beginPath();
    for (let i = 0; i <= 40; i += 1) {
      const u = i / 40;
      const lx = x0 + u * pw;
      const ly = y0 + ph * 0.84 + Math.sin(u * Math.PI * 2.2 - tau * 0.7) * 5;
      if (i === 0) ctx.moveTo(lx, ly); else ctx.lineTo(lx, ly);
    }
    ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.22);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    const tauSinceCusp = (((tau - Math.PI * 0.5) % Math.PI) + Math.PI) % Math.PI;
    const burstAge = tauSinceCusp / Math.PI;

    if (burstAge < 0.72) {
      const cyCusp = 0.5 * (cPhi - (1 - (2 * alpha) / 3));
      const czCusp = 0.5 * (sPhi - 2 * sAlpha);
      const cusps = [
        { pos: projPt(0, cyCusp, czCusp), dir: projVec(-1, 0, 0) },
        { pos: projPt(0, -cyCusp, -czCusp), dir: projVec(1, 0, 0) },
      ];

      cusps.forEach((c) => {
        const ang = Math.atan2(c.dir.y, c.dir.x);
        const coneHalf = 0.34;
        for (let k = 0; k < 3; k += 1) {
          const age = burstAge - k * 0.08;
          if (age <= 0) continue;
          const rArc = 7 + age * scale * 1.45;
          const bAlpha = Math.pow(Math.max(0, 1 - age / 0.68), 1.4) * 0.75 * Math.min(amp, 1.35);
          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, rArc, ang - coneHalf, ang + coneHalf);
          ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, bAlpha);
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        if (burstAge < 0.16) {
          const flash = 1 - burstAge / 0.16;
          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, 3.2 + (1 - flash) * 5, 0, Math.PI * 2);
          ctx.strokeStyle = C_OXBLOOD_SOFT;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, 2.6, 0, Math.PI * 2);
          ctx.fillStyle = C_OXBLOOD;
          ctx.fill();
        }
      });
    }

    const nPts = 110;
    const pts = new Array(nPts + 1);
    let maxBeta = 0;
    for (let i = 0; i <= nPts; i += 1) {
      pts[i] = evalString((i / nPts) * Math.PI * 2, tau);
      if (pts[i].beta > maxBeta) maxBeta = pts[i].beta;
    }

    const [sR, sG, sB] = pal.slateRgb;
    const [oR, oG, oB] = pal.oxbloodRgb;
    for (let i = 0; i < nPts; i += 1) {
      const p0 = pts[i], p1 = pts[i + 1];
      const bMid = 0.5 * (p0.beta + p1.beta);
      const hot = Math.max(0, Math.min(1, (bMid - 0.58) / 0.38));
      const rCol = Math.round(sR + (oR - sR) * hot);
      const gCol = Math.round(sG + (oG - sG) * hot);
      const bCol = Math.round(sB + (oB - sB) * hot);

      ctx.beginPath();
      ctx.moveTo(p0.pt.x, p0.pt.y);
      ctx.lineTo(p1.pt.x, p1.pt.y);
      ctx.strokeStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
      ctx.lineWidth = 1.5 + hot * 1.1;
      ctx.stroke();
    }

    ctx.fillStyle = maxBeta > 0.92 ? C_OXBLOOD : C_INK_MUTED;
    ctx.font = compact ? '7.5px "JetBrains Mono", monospace' : '8.2px "JetBrains Mono", monospace';
    ctx.fillText(`v_max = ${maxBeta.toFixed(2)}c`, x0 + 6, y0 + 13);
    ctx.restore();
  };

  drawFlrwPanel(panels[0].x, padT);
  drawFoptPanel(panels[1].x, padT);
  drawStringPanel(panels[2].x, padT);
}

const SIMULATIONS = { spectrum: drawSpectrum, continuous: drawContinuousWaves, nhz: drawNhzWaves, pta: drawPTA, cosmology: drawCosmology };

export function mountSimulation(canvas, simName, dynamicOptions = {}) {
  const renderFn = SIMULATIONS[simName];
  if (!canvas || !renderFn) return () => {};
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pointer = { active: false, x: 0, y: 0 };
  let rafId = 0, visible = true, disposed = false;

  const onMove = (e) => {
    const r = canvas.getBoundingClientRect();
    const sx = r.width ? (canvas.clientWidth || r.width) / r.width : 1;
    const sy = r.height ? (canvas.clientHeight || r.height) / r.height : 1;
    pointer.active = true;
    pointer.x = (e.clientX - r.left) * sx;
    pointer.y = (e.clientY - r.top) * sy;
    if (reduced) requestAnimationFrame(frame);
  };
  const onLeave = () => { pointer.active = false; dynamicOptions.onResetReadout?.(); if (reduced) requestAnimationFrame(frame); };

  let lastTs = 0;
  let pausedForTheme = false;
  let themePauseTimer = null;

  const onRedraw = (event) => {
    if (!visible || disposed) return;
    if (event?.type === "theme:change") {
      const rect = canvas.getBoundingClientRect();
      const inView = rect.bottom >= -40 && rect.top <= window.innerHeight + 40;
      if (inView) {
        cancelAnimationFrame(rafId);
        const wasPaused = pausedForTheme;
        pausedForTheme = false;
        frame(lastTs || performance.now());
        pausedForTheme = wasPaused;
        return;
      }
    }
    requestAnimationFrame(frame);
  };

  const onThemeTransitionStart = () => {
    pausedForTheme = true;
    cancelAnimationFrame(rafId);
    clearTimeout(themePauseTimer);
    themePauseTimer = setTimeout(() => {
      if (pausedForTheme) onThemeTransitionEnd();
    }, 1050);
  };

  const onThemeTransitionEnd = () => {
    clearTimeout(themePauseTimer);
    if (!pausedForTheme) return;
    pausedForTheme = false;
    if (visible && !disposed && !reduced) {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(frame);
    }
  };

  if (simName === "spectrum") {
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
  }
  window.addEventListener("theme:change", onRedraw);
  window.addEventListener("theme:transition-start", onThemeTransitionStart);
  window.addEventListener("theme:transition-end", onThemeTransitionEnd);
  window.addEventListener("page:zoom", onRedraw);

  function frame(ts) {
    lastTs = ts;
    if (disposed || !visible) return;
    const { ctx, w, h } = setupCanvas(canvas);
    renderFn(ctx, w, h, ts * 0.001, { ...dynamicOptions, pointer });
    if (!reduced && !pausedForTheme) rafId = requestAnimationFrame(frame);
  }

  const obs = new IntersectionObserver(
    (entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      cancelAnimationFrame(rafId);
      if (visible && !disposed && !pausedForTheme) rafId = requestAnimationFrame(frame);
    },
    { threshold: 0, rootMargin: "80px 0px" }
  );
  obs.observe(canvas);
  rafId = requestAnimationFrame(frame);

  return () => {
    disposed = true; cancelAnimationFrame(rafId); clearTimeout(themePauseTimer); obs.disconnect();
    window.removeEventListener("theme:change", onRedraw);
    window.removeEventListener("theme:transition-start", onThemeTransitionStart);
    window.removeEventListener("theme:transition-end", onThemeTransitionEnd);
    window.removeEventListener("page:zoom", onRedraw);
    if (simName === "spectrum") {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
    }
  };
}