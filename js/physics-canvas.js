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

/* FIG. 2: Continuous Gravitational Waves (2.5D Warped Spacetime SMBHB + Phase-Locked PTA Terms) */
function drawContinuousWaves(ctx, w, h, t, opts = {}) {
  const pal = getPalette();
  ctx.clearRect(0, 0, w, h);

  const safeT = Number.isFinite(t) ? t : 0;
  const compact = w < 460;
  const speed = Number.isFinite(opts.speed) ? opts.speed : 1;
  const amp = Number.isFinite(opts.intensity) ? opts.intensity : 1;
  const ampScale = Math.min(Math.max(amp, 0.35), 1.35);

  const smoothstep = (e0, e1, x) => {
    const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return u * u * (3 - 2 * u);
  };

  // --- Left panel: Gently inclined 2.5D unequal-mass SMBHB & quadrupole spacetime sheet ---
  const splitX = w * 0.48;
  const cx = splitX * 0.46;
  const cy = (h - 14) * 0.50 + 2;
  const cosI = 0.76; // gentle tilt (~40 deg): preserves spiral clarity while showing real 3D wave height
  const sinI = Math.sqrt(1 - cosI * cosI);

  const rObs = Math.max(
    26,
    Math.min(splitX - cx - (compact ? 18 : 22), cx - 10, (cy - 15) / cosI)
  );
  const rOuter = rObs * 1.20;

  // Exact quadrupole relation: omega_GW = 2 * omega_orb, constant wave speed cWave
  const omegaOrb = 1.05 * speed;
  const omegaGW = 2 * omegaOrb;
  const orb = omegaOrb * safeT;
  const cWave = Math.max(13, rObs * 0.21);
  const kOrb = omegaOrb / cWave;
  const kGW = 2 * kOrb;

  // Unequal-mass binary orbiting shared barycenter (q = m2 / m1 = 0.65, m1*r1 = m2*r2)
  const q = 0.65;
  const mu1 = 1 / (1 + q);
  const mu2 = q / (1 + q);
  const sep = Math.min(22, Math.max(13, rObs * 0.31));
  const r1 = mu2 * sep; // heavier BH (inner orbit)
  const r2 = mu1 * sep; // lighter BH (outer orbit)
  const rStart = Math.max(r2 + 4.5, 13);

  const bx1 = Math.cos(orb) * r1;
  const by1 = Math.sin(orb) * r1;
  const bx2 = -Math.cos(orb) * r2;
  const by2 = -Math.sin(orb) * r2;

  const wavePeak = Math.min(8.2, rObs * 0.125) * ampScale;
  const wellDepth = Math.min(9.5, rObs * 0.145);
  const eps2 = Math.pow(Math.max(7.5, sep * 0.52), 2);

  // Quadrupole metric perturbation h(X, Y, t) with smooth near-zone emergence & 1/R far-zone decay
  const evalWaveZ = (X, Y) => {
    const R = Math.hypot(X, Y);
    if (R < 1e-3) return 0;
    const phi = Math.atan2(Y, X);
    const nearRamp = smoothstep(r2 * 0.65, rStart + 5, R);
    const invR = rStart / Math.max(R, rStart);
    const env = nearRamp * Math.pow(invR, 0.85);
    // Retarded outgoing m = 2 quadrupole phase: 2*phi - 2*omega_orb*t + k_GW*R
    return wavePeak * env * Math.cos(2 * phi - 2 * orb + kGW * R);
  };

  // Total 2.5D surface elevation: outgoing quadrupole wave + mass-weighted binary curvature wells
  const evalSurfaceZ = (X, Y) => {
    const d1Sq = (X - bx1) * (X - bx1) + (Y - by1) * (Y - by1);
    const d2Sq = (X - bx2) * (X - bx2) + (Y - by2) * (Y - by2);
    const well = -wellDepth * (mu1 / (1 + d1Sq / eps2) + mu2 / (1 + d2Sq / eps2));
    return evalWaveZ(X, Y) + well;
  };

  const project = (X, Y, Z) => ({
    x: cx + X,
    y: cy + Y * cosI - Z * sinI,
  });

  // --- 1. Render 2.5D Warped Spacetime Fabric (clipped cleanly to left panel) ---
  ctx.save();
  ctx.beginPath();
  ctx.rect(4, 4, splitX - 8, h - 18);
  ctx.clip();

  const spanX = Math.max(rOuter * 1.08, splitX * 0.54);
  const spanY = Math.max(rOuter * 1.08, (cy - 4) / cosI);
  const cols = compact ? 14 : 18;
  const rows = compact ? 12 : 16;
  const sub = 2;
  const nx = cols * sub;
  const ny = rows * sub;
  const verts = new Array((ny + 1) * (nx + 1));

  for (let iy = 0; iy <= ny; iy += 1) {
    const Y = -spanY + (2 * spanY * iy) / ny;
    for (let ix = 0; ix <= nx; ix += 1) {
      const X = -spanX + (2 * spanX * ix) / nx;
      const wZ = evalWaveZ(X, Y);
      const totZ = evalSurfaceZ(X, Y);
      const p = project(X, Y, totZ);
      const ellR = Math.hypot(X / spanX, Y / spanY);
      const fade = 1 - smoothstep(0.62, 1.0, ellR);
      verts[iy * (nx + 1) + ix] = {
        x: p.x,
        y: p.y,
        hNorm: wZ / Math.max(1e-3, wavePeak * 0.72),
        fade,
      };
    }
  }

  // Height- and radial-fade-batched wireframe passes (cool slate wells/troughs -> warm oxblood crests)
  const latticePasses = [
    { min: -99,  max: -0.22, rgb: pal.slateRgb,   a: 0.44, lw: 0.88 },
    { min: -0.22, max: 0.22, rgb: pal.slateRgb,   a: 0.24, lw: 0.78 },
    { min:  0.22, max: 0.56, rgb: pal.oxbloodRgb, a: 0.42, lw: 0.94 },
    { min:  0.56, max:  99,  rgb: pal.oxbloodRgb, a: 0.72, lw: 1.12 },
  ];

  for (let b = 0; b < latticePasses.length; b += 1) {
    const lp = latticePasses[b];
    // Split into outer-faded & inner-crisp sub-passes for smooth organic vignetting
    for (let ring = 0; ring < 2; ring += 1) {
      const fMin = ring === 0 ? 0.06 : 0.48;
      const fMax = ring === 0 ? 0.48 : 1.01;
      const alphaScale = ring === 0 ? 0.44 : 1.0;

      ctx.beginPath();
      for (let iy = 0; iy <= ny; iy += sub) {
        for (let ix = 0; ix < nx; ix += 1) {
          const p = verts[iy * (nx + 1) + ix];
          const qPt = verts[iy * (nx + 1) + ix + 1];
          const f = 0.5 * (p.fade + qPt.fade);
          const hn = 0.5 * (p.hNorm + qPt.hNorm);
          if (f >= fMin && f < fMax && hn >= lp.min && hn < lp.max) {
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(qPt.x, qPt.y);
          }
        }
      }
      for (let ix = 0; ix <= nx; ix += sub) {
        for (let iy = 0; iy < ny; iy += 1) {
          const p = verts[iy * (nx + 1) + ix];
          const qPt = verts[(iy + 1) * (nx + 1) + ix];
          const f = 0.5 * (p.fade + qPt.fade);
          const hn = 0.5 * (p.hNorm + qPt.hNorm);
          if (f >= fMin && f < fMax && hn >= lp.min && hn < lp.max) {
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(qPt.x, qPt.y);
          }
        }
      }
      ctx.strokeStyle = rgbaOf(lp.rgb, lp.a * alphaScale);
      ctx.lineWidth = lp.lw;
      ctx.stroke();
    }
  }

  // --- 2. Outgoing Quadrupole Wavefront Crests & Troughs Riding the 2.5D Mesh ---
  const drawSpiralArm = (phaseOffset, isTrough) => {
    const segs = 28;
    const stepsPerSeg = 4;
    const totalSteps = segs * stepsPerSeg;

    for (let seg = 0; seg < segs; seg += 1) {
      const uMid = (seg + 0.5) / segs;
      const rMid = rStart + uMid * (rOuter - rStart);
      const nearIn = smoothstep(0.0, 0.14, uMid);
      const invR = rStart / rMid;
      const outerOut = 1 - smoothstep(0.74, 1.0, uMid);
      const fade = nearIn * Math.pow(invR, 0.85) * outerOut;
      if (fade < 0.015) continue;

      ctx.beginPath();
      for (let k = 0; k <= stepsPerSeg; k += 1) {
        const u = (seg * stepsPerSeg + k) / totalSteps;
        const R = rStart + u * (rOuter - rStart);
        // Exact crest locus: phi(R, t) = omega_orb * t - k_orb * R + phaseOffset
        const phi = orb - kOrb * R + phaseOffset;
        const X = Math.cos(phi) * R;
        const Y = Math.sin(phi) * R;
        const p = project(X, Y, evalSurfaceZ(X, Y));
        if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }

      if (!isTrough) {
        // Subtle luminous ribbon glow underneath positive-strain crests
        ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.22 * fade * ampScale);
        ctx.lineWidth = 3.8 * (0.65 + 0.35 * invR);
        ctx.stroke();
      }

      ctx.strokeStyle = isTrough
        ? rgbaOf(pal.slateRgb, 0.36 * fade)
        : rgbaOf(pal.oxbloodRgb, Math.min(0.96, 0.92 * fade * (0.7 + 0.3 * ampScale)));
      ctx.lineWidth = isTrough ? 0.95 : 1.65 * (0.7 + 0.3 * invR);
      ctx.setLineDash(isTrough ? [2.5, 3] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };

  drawSpiralArm(Math.PI * 0.5, true);
  drawSpiralArm(Math.PI * 1.5, true);
  drawSpiralArm(0, false);
  drawSpiralArm(Math.PI, false);

  // --- 3. Projected Barycentric Orbits, Barycenter & Depth-Sorted SMBHs ---
  const zBary = evalSurfaceZ(0, 0) * 0.45;
  const pBary = project(0, 0, zBary);

  ctx.strokeStyle = pal.orbitLine;
  ctx.lineWidth = 0.95;
  ctx.setLineDash([2.5, 2.5]);
  ctx.beginPath(); ctx.ellipse(pBary.x, pBary.y, r1, r1 * cosI, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(pBary.x, pBary.y, r2, r2 * cosI, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  // Antipodal separation line through shared barycenter
  const pBH1 = project(bx1, by1, zBary);
  const pBH2 = project(bx2, by2, zBary);
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.38);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(pBH1.x, pBH1.y);
  ctx.lineTo(pBH2.x, pBH2.y);
  ctx.stroke();

  // Barycenter cross (+)
  ctx.strokeStyle = pal.inkMuted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pBary.x - 2.6, pBary.y); ctx.lineTo(pBary.x + 2.6, pBary.y);
  ctx.moveTo(pBary.x, pBary.y - 2.6); ctx.lineTo(pBary.x, pBary.y + 2.6);
  ctx.stroke();

  // Sort black holes back-to-front by orbital Y so nearer BH cleanly overlaps farther BH
  const bhs = [
    { p: pBH1, Y: by1, rad: 4.8, core: pal.ink, ring: pal.oxbloodSoft, haloRgb: pal.slateRgb },
    { p: pBH2, Y: by2, rad: 3.5, core: pal.oxblood, ring: pal.ink, haloRgb: pal.oxbloodRgb },
  ].sort((a, b) => a.Y - b.Y);

  bhs.forEach((bh) => {
    const halo = ctx.createRadialGradient(bh.p.x, bh.p.y, bh.rad * 0.5, bh.p.x, bh.p.y, bh.rad * 2.7);
    halo.addColorStop(0, rgbaOf(bh.haloRgb, 0.38));
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(bh.p.x, bh.p.y, bh.rad * 2.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(bh.p.x, bh.p.y, bh.rad + 1.8, 0, Math.PI * 2);
    ctx.strokeStyle = bh.ring;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(bh.p.x, bh.p.y, bh.rad, 0, Math.PI * 2);
    ctx.fillStyle = bh.core;
    ctx.fill();
  });

  // --- 4. Earth Observer Riding the Spacetime Sheet + Phase-Locked Quadrupole Tidal Ring ---
  const propPhase = kGW * rObs; // exact propagation phase from barycenter to Earth marker
  const evalEarthAt = (tPrime) => Math.cos(omegaGW * tPrime - propPhase);
  const hEarthNow = evalEarthAt(safeT);

  const pObs = project(rObs, 0, evalSurfaceZ(rObs, 0));
  const pObsBase = project(rObs, 0, 0);

  // Subtle vertical displacement stem showing Earth bobbing on the passing GW crest/trough
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.45);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(pObsBase.x, pObsBase.y);
  ctx.lineTo(pObs.x, pObs.y);
  ctx.stroke();

  // Propagation ray from near-zone boundary to Earth observer
  const pRay0 = project(rStart, 0, evalSurfaceZ(rStart, 0));
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.36);
  ctx.lineWidth = 0.9;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(pRay0.x, pRay0.y);
  ctx.lineTo(pObs.x - 7, pObs.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Traceless +-polarization test-mass ring oscillating in exact lockstep with h_E(t)
  const ringR = compact ? 5.6 : 6.6;
  const tidalEps = 0.30 * hEarthNow * Math.min(ampScale, 1.15);
  const rxTidal = ringR * (1 - tidalEps);
  const ryTidal = ringR * (1 + tidalEps);

  // Soft tidal halo
  const obsGlow = ctx.createRadialGradient(pObs.x, pObs.y, 1, pObs.x, pObs.y, ringR * 1.9);
  obsGlow.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.25));
  obsGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = obsGlow;
  ctx.beginPath();
  ctx.arc(pObs.x, pObs.y, ringR * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.88);
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.ellipse(pObs.x, pObs.y, rxTidal, ryTidal, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Four cardinal test masses on the ring so quadrupole stretch/squeeze reads instantly
  ctx.fillStyle = pal.oxblood;
  [
    [pObs.x + rxTidal, pObs.y],
    [pObs.x - rxTidal, pObs.y],
    [pObs.x, pObs.y + ryTidal],
    [pObs.x, pObs.y - ryTidal],
  ].forEach(([tx, ty]) => {
    ctx.beginPath();
    ctx.arc(tx, ty, 1.15, 0, Math.PI * 2);
    ctx.fill();
  });

  // Earth core marker
  ctx.fillStyle = pal.ink;
  ctx.beginPath();
  ctx.arc(pObs.x, pObs.y, 2.0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // end left-panel clip

  // Left-panel typography (unclipped for razor-sharp rendering)
  ctx.fillStyle = pal.inkMuted;
  ctx.font = compact ? '7.6px "JetBrains Mono", monospace' : '8.4px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.fillText("Earth", pObs.x, Math.max(12, pObs.y - ryTidal - 4.5));
  ctx.textAlign = "left";
  ctx.fillText(
    compact ? "f_GW = 2 f_orb" : "f_GW = 2 f_orb · h ∝ 1/r",
    10,
    h - 9
  );

  // --- Right panel: Phase-Locked Earth Term h_E(t) & Retarded Pulsar Term h_P(t − tau_p) ---
  const gx = splitX + (compact ? 10 : 14);
  const gy = 22;
  const gw = w - gx - 14;
  const gh = h - 44;

  // Reserved top legend strip ensures zero overlap with waveforms
  const legBand = compact ? 19 : 20;
  const plotTop = gy + legBand + 4;
  const plotBot = gy + gh - 6;
  const midY = (plotTop + plotBot) * 0.5;
  const maxHalf = Math.max(12, (plotBot - plotTop) * 0.43);
  const hAmp = maxHalf * Math.min(Math.max(amp, 0.4), 1.08);

  const windowT = 10; // fixed strip-chart duration [s]; u=0 is past (t-T), u=1 is now (t)
  const plotW = gw - 4;
  const nowX = gx + plotW;

  // Mildly evolving SMBHB across pulsar light-travel delay tau_p: f_P < f_E, h_0,P / h_0,E = (f_P / f_E)^(2/3)
  const pulsarFreqRatio = 0.84;
  const pulsarAmpRatio = Math.pow(pulsarFreqRatio, 2 / 3);
  const pulsarPhaseLag = 1.85;

  const evalEarth = (u) => evalEarthAt(safeT - (1 - u) * windowT);
  const evalPulsar = (u) => {
    const tPrime = safeT - (1 - u) * windowT;
    return pulsarAmpRatio * Math.cos(pulsarFreqRatio * omegaGW * tPrime - propPhase + pulsarPhaseLag);
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(gx, gy, gw, gh);
  ctx.clip();

  // Subtle scrolling vertical time-grid ticks (oscilloscope strip-chart feel)
  const dtGrid = 2.0;
  const firstTickT = Math.ceil((safeT - windowT) / dtGrid) * dtGrid;
  ctx.strokeStyle = pal.grid;
  ctx.globalAlpha = 0.36;
  ctx.lineWidth = 0.8;
  for (let tg = firstTickT; tg <= safeT; tg += dtGrid) {
    const u = 1 - (safeT - tg) / windowT;
    const tx = gx + u * plotW;
    ctx.beginPath();
    ctx.moveTo(tx, plotTop - 2);
    ctx.lineTo(tx, plotBot + 2);
    ctx.stroke();
  }

  // Faint ±h_0,E amplitude envelope guides
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(gx, midY - hAmp); ctx.lineTo(gx + gw, midY - hAmp);
  ctx.moveTo(gx, midY + hAmp); ctx.lineTo(gx + gw, midY + hAmp);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Crisp zero-strain baseline & subtle legend divider
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(gx, midY); ctx.lineTo(gx + gw, midY);
  ctx.stroke();

  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.16);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(gx, gy + legBand); ctx.lineTo(gx + gw, gy + legBand);
  ctx.stroke();

  // Sample Earth & Pulsar waveforms
  const samples = 150;
  const xs = new Array(samples + 1);
  const yE = new Array(samples + 1);
  const yP = new Array(samples + 1);
  for (let i = 0; i <= samples; i += 1) {
    const u = i / samples;
    xs[i] = gx + u * plotW;
    yE[i] = midY - evalEarth(u) * hAmp;
    yP[i] = midY - evalPulsar(u) * hAmp;
  }

  // Translucent ribbon between h_E(t) and h_P(t − tau_p) visualizing PTA differential response Δh(t)
  const ribGrad = ctx.createLinearGradient(gx, 0, nowX, 0);
  ribGrad.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.03));
  ribGrad.addColorStop(1, rgbaOf(pal.oxbloodRgb, 0.15));
  ctx.beginPath();
  ctx.moveTo(xs[0], yE[0]);
  for (let i = 1; i <= samples; i += 1) ctx.lineTo(xs[i], yE[i]);
  for (let i = samples; i >= 0; i -= 1) ctx.lineTo(xs[i], yP[i]);
  ctx.closePath();
  ctx.fillStyle = ribGrad;
  ctx.fill();

  // Present-time vertical guide & live Δh(t) differential span bar at u = 1
  ctx.strokeStyle = pal.grid;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(nowX, plotTop);
  ctx.lineTo(nowX, plotBot);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.55);
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(nowX, yP[samples]);
  ctx.lineTo(nowX, yE[samples]);
  ctx.stroke();

  // Pulsar term h_P(t − tau_p) (dashed SLATE)
  ctx.beginPath();
  for (let i = 0; i <= samples; i += 1) {
    if (i === 0) ctx.moveTo(xs[i], yP[i]); else ctx.lineTo(xs[i], yP[i]);
  }
  ctx.strokeStyle = pal.slate;
  ctx.lineWidth = 1.35;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Soft bloom behind Earth term h_E(t)
  ctx.beginPath();
  for (let i = 0; i <= samples; i += 1) {
    if (i === 0) ctx.moveTo(xs[i], yE[i]); else ctx.lineTo(xs[i], yE[i]);
  }
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.22);
  ctx.lineWidth = 4.4;
  ctx.stroke();

  // Crisp Earth term h_E(t) (solid OXBLOOD, phase-locked to Earth tidal ring)
  ctx.strokeStyle = pal.oxblood;
  ctx.lineWidth = 1.85;
  ctx.stroke();

  // Live present-time readout dots at u = 1
  ctx.fillStyle = pal.slate;
  ctx.beginPath();
  ctx.arc(nowX, yP[samples], 2.2, 0, Math.PI * 2);
  ctx.fill();

  const dotGlow = ctx.createRadialGradient(nowX, yE[samples], 0.5, nowX, yE[samples], 7.5);
  dotGlow.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.55));
  dotGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = dotGlow;
  ctx.beginPath();
  ctx.arc(nowX, yE[samples], 7.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.oxblood;
  ctx.beginPath();
  ctx.arc(nowX, yE[samples], 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Single-row inline legend in the reserved top strip
  ctx.font = compact ? '7.4px "JetBrains Mono", monospace' : '8.2px "JetBrains Mono", monospace';
  const earthLbl = gw >= 205 ? "Earth h_E(t)" : "h_E(t)";
  const pulsarLbl = gw >= 205 ? "Pulsar h_P(t−τ_p)" : "h_P(t−τ_p)";
  const swatchW = 11;
  const gap = 5;
  const itemGap = compact ? 10 : 14;
  const wE = swatchW + gap + ctx.measureText(earthLbl).width;
  const wP = swatchW + gap + ctx.measureText(pulsarLbl).width;
  const legY = gy + 10.5;
  const legStartX = Math.max(gx + 6, gx + gw - (wE + itemGap + wP) - 6);

  ctx.strokeStyle = pal.oxblood;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(legStartX, legY);
  ctx.lineTo(legStartX + swatchW, legY);
  ctx.stroke();
  ctx.fillStyle = pal.oxblood;
  ctx.fillText(earthLbl, legStartX + swatchW + gap, legY + 3);

  const pX = legStartX + wE + itemGap;
  ctx.strokeStyle = pal.slate;
  ctx.lineWidth = 1.35;
  ctx.setLineDash([3, 2]);
  ctx.beginPath();
  ctx.moveTo(pX, legY);
  ctx.lineTo(pX + swatchW, legY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = pal.slate;
  ctx.fillText(pulsarLbl, pX + swatchW + gap, legY + 3);

  ctx.restore();
  drawAxesFrame(ctx, gx, gy, gw, gh, "time t", "h(t): Earth & Pulsar terms");
}

/* FIG. 3: Stochastic Nanohertz GW Background (SMBHB-Driven Spacetime Sea + PTA Sensitivity Curve) */
function drawNhzWaves(ctx, w, h, t, opts = {}) {
  const pal = getPalette();
  ctx.clearRect(0, 0, w, h);

  const safeT = Number.isFinite(t) ? t : 0;
  const compact = w < 440;
  const speed = Number.isFinite(opts.speed) ? opts.speed : 1;
  const amp = Math.min(Math.max(Number.isFinite(opts.intensity) ? opts.intensity : 1, 0.25), 1.45);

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

  // --- Physical Constants for PTA Band (10^-10 to 10^-7 Hz) ---
  const logFMin = -10;             // 10^-10 Hz
  const logFMax = -7;              // 10^-7 Hz
  const fSgwbMin = 1e-10;          // SGWB lower plotting bound
  const f1Yr = 1 / 31557600;       // f_ref = 1 yr^-1 ≈ 3.1688e-8 Hz (Julian year)
  const f2Yr = 2 * f1Yr;           // 2 yr^-1 parallax harmonic
  const A_SGWB = 2.0e-15;          // Standard PTA SGWB amplitude A ≈ 2e-15

  // Exact standard SMBHB SGWB characteristic strain: h_c(f) = A * (f / f_ref)^(-2/3)
  const evalSgwbStrain = (f) => A_SGWB * Math.pow(f / f1Yr, -2 / 3);
  const evalSgwbLogH = (f) => Math.log10(evalSgwbStrain(f));

  // Calibrated Moore, Taylor & Gair (2015) / Hazboun et al. (2019) PTA model (matches FIG. 1)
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

  // --- 6 Sprinkled SMBHBs Driving the Local Spacetime Patch (linked to spectrum) ---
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
      sep: Math.max(3.8, Math.min(6.0, halfS * (0.098 - 0.012 * Math.log10(fRel + 0.5)))),
      omegaOrb,
      omegaGW,
      kGW,
      phi0: b.phi0,
      weight,
      dimple: (2.4 + 0.9 * Math.min(1.4, weight)) * Math.min(amp, 1.2),
    };
  });

  // Distant isotropic plane waves from unresolved cosmological SMBHBs outside the patch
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

  const waveAmp = Math.min(2.65, halfS * 0.041) * amp;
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
        const phase = 2 * th - b.omegaGW * safeT + b.kGW * r + b.phi0;
        zWave += b.weight * nearRamp * farDecay * Math.cos(phase);
      }
    }

    for (let m = 0; m < numFarModes; m += 1) {
      const md = farModes[m];
      zWave += md.weight * Math.cos(md.kx * u + md.ky * v - md.omega * safeT + md.phi0);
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

  // Subtle ambient volumetric glow anchoring the floating spacetime patch
  const ambR = halfS * 1.45;
  const ambGrad = ctx.createRadialGradient(leftCx, leftCy + 2, 4, leftCx, leftCy + 2, ambR);
  ambGrad.addColorStop(0, rgbaOf(pal.slateRgb, 0.09));
  ambGrad.addColorStop(0.65, rgbaOf(pal.oxbloodRgb, 0.03));
  ambGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = ambGrad;
  ctx.beginPath();
  ctx.arc(leftCx, leftCy + 2, ambR, 0, Math.PI * 2);
  ctx.fill();

  // Flat Minkowski (Z = 0) reference perimeter & vertical corner altitude stems
  const cornersUV = [
    [-halfS, -halfS],
    [halfS, -halfS],
    [halfS, halfS],
    [-halfS, halfS],
  ];
  const baseCorners = cornersUV.map(([u, v]) => project(u, v, 0));
  const waveCorners = cornersUV.map(([u, v]) => project(u, v, evalZ(u, v)));

  ctx.strokeStyle = pal.grid;
  ctx.globalAlpha = 0.50;
  ctx.lineWidth = 0.85;
  ctx.setLineDash([2.5, 3]);
  ctx.beginPath();
  baseCorners.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.36);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  for (let c = 0; c < 4; c += 1) {
    ctx.moveTo(baseCorners[c].x, baseCorners[c].y);
    ctx.lineTo(waveCorners[c].x, waveCorners[c].y);
  }
  ctx.stroke();

  // Tiny anchor dots tying the displaced corners to flat Minkowski Z = 0
  for (let c = 0; c < 4; c += 1) {
    ctx.fillStyle = rgbaOf(pal.slateRgb, 0.42);
    ctx.beginPath();
    ctx.arc(baseCorners[c].x, baseCorners[c].y, 1.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgbaOf(pal.oxbloodRgb, 0.55);
    ctx.beginPath();
    ctx.arc(waveCorners[c].x, waveCorners[c].y, 1.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Evaluate warped spacetime mesh vertices
  const cols = compact ? 12 : 16;
  const rows = compact ? 12 : 16;
  const sub = 2;
  const nx = cols * sub;
  const ny = rows * sub;
  const verts = new Array((ny + 1) * (nx + 1));
  const zScale = Math.max(1e-3, waveAmp * 2.45);

  for (let iy = 0; iy <= ny; iy += 1) {
    const v = -halfS + (2 * halfS * iy) / ny;
    for (let ix = 0; ix <= nx; ix += 1) {
      const u = -halfS + (2 * halfS * ix) / nx;
      const Z = evalZ(u, v);
      const p = project(u, v, Z);
      verts[iy * (nx + 1) + ix] = { x: p.x, y: p.y, zNorm: Z / zScale };
    }
  }

  // Translucent continuous fabric silhouette fill beneath the wireframe
  const tracePerimeter = () => {
    ctx.beginPath();
    for (let ix = 0; ix <= nx; ix += 1) {
      const p = verts[ix];
      if (ix === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    for (let iy = 1; iy <= ny; iy += 1) {
      const p = verts[iy * (nx + 1) + nx];
      ctx.lineTo(p.x, p.y);
    }
    for (let ix = nx - 1; ix >= 0; ix -= 1) {
      const p = verts[ny * (nx + 1) + ix];
      ctx.lineTo(p.x, p.y);
    }
    for (let iy = ny - 1; iy >= 0; iy -= 1) {
      const p = verts[iy * (nx + 1)];
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  };

  const sheetGrad = ctx.createLinearGradient(leftCx, leftCy - halfS * cosI, leftCx, leftCy + halfS * cosI);
  sheetGrad.addColorStop(0, rgbaOf(pal.slateRgb, 0.04));
  sheetGrad.addColorStop(0.55, rgbaOf(pal.slateRgb, 0.08));
  sheetGrad.addColorStop(1, rgbaOf(pal.oxbloodRgb, 0.06));
  tracePerimeter();
  ctx.fillStyle = sheetGrad;
  ctx.fill();

  // Helper to batch wireframe segments matching a zNorm interval
  const traceBandSegments = (zMin, zMax) => {
    ctx.beginPath();
    for (let iy = 0; iy <= ny; iy += sub) {
      for (let ix = 0; ix < nx; ix += 1) {
        const p = verts[iy * (nx + 1) + ix];
        const qPt = verts[iy * (nx + 1) + ix + 1];
        const z = 0.5 * (p.zNorm + qPt.zNorm);
        if (z >= zMin && z < zMax) {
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
        if (z >= zMin && z < zMax) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(qPt.x, qPt.y);
        }
      }
    }
  };

  // Soft luminous bloom pass on constructive-interference crests
  traceBandSegments(0.42, 99);
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.18 * Math.min(amp, 1.25));
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Height-shaded wireframe passes (cool slate wells/troughs -> warm oxblood crests)
  const bands = [
    { min: -99,   max: -0.58, color: rgbaOf(pal.slateRgb, 0.62),   lw: 0.94 },
    { min: -0.58, max: -0.15, color: rgbaOf(pal.slateRgb, 0.34),   lw: 0.82 },
    { min: -0.15, max:  0.18, color: rgbaOf(pal.slateRgb, 0.22),   lw: 0.76 },
    { min:  0.18, max:  0.54, color: rgbaOf(pal.oxbloodRgb, 0.52), lw: 0.98 },
    { min:  0.54, max:  99,   color: rgbaOf(pal.oxbloodRgb, 0.90), lw: 1.28 },
  ];

  for (let b = 0; b < bands.length; b += 1) {
    const bd = bands[b];
    traceBandSegments(bd.min, bd.max);
    ctx.strokeStyle = bd.color;
    ctx.lineWidth = bd.lw;
    ctx.stroke();
  }

  // Depth-lit active sheet perimeter (back edges softer, front two edges crisper)
  ctx.beginPath();
  for (let ix = 0; ix <= nx; ix += 1) {
    const p = verts[ix];
    if (ix === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.34);
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.beginPath();
  for (let iy = 0; iy <= ny; iy += 1) {
    const p = verts[iy * (nx + 1)];
    if (iy === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.44);
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.beginPath();
  for (let iy = 0; iy <= ny; iy += 1) {
    const p = verts[iy * (nx + 1) + nx];
    if (iy === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  for (let ix = nx - 1; ix >= 0; ix -= 1) {
    const p = verts[ny * (nx + 1) + ix];
    ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.62);
  ctx.lineWidth = 1.15;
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
    const orbAngle = b.omegaOrb * safeT - 0.5 * b.phi0;
    const r1 = (b.q / (1 + b.q)) * b.sep;
    const r2 = (1 / (1 + b.q)) * b.sep;
    const colRgb = b.inBand ? pal.oxbloodRgb : pal.slateRgb;

    // Subtle expanding GW emission ripple rings phase-locked to each binary's omega_GW
    for (let ring = 0; ring < 2; ring += 1) {
      const phaseU = ((((b.omegaGW * safeT - b.phi0) / (Math.PI * 2)) + ring * 0.5) % 1 + 1) % 1;
      const rRip = b.sep * 0.85 + phaseU * b.sep * 2.6;
      const rAlpha = Math.sin(phaseU * Math.PI) * (1 - phaseU) * (b.inBand ? 0.42 : 0.24);
      if (rAlpha > 0.015) {
        ctx.strokeStyle = rgbaOf(colRgb, rAlpha);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.ellipse(center.x, center.y, rRip, rRip * cosI, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Soft local emission halo
    const glowR = b.sep * 2.3;
    const halo = ctx.createRadialGradient(center.x, center.y, 0.5, center.x, center.y, glowR);
    halo.addColorStop(0, rgbaOf(colRgb, b.inBand ? 0.30 : 0.20));
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(center.x, center.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Projected micro-orbit ring
    ctx.strokeStyle = rgbaOf(colRgb, b.inBand ? 0.42 : 0.34);
    ctx.lineWidth = 0.75;
    ctx.setLineDash([1.8, 2]);
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, r2 + 1.1, (r2 + 1.1) * cosI, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Two orbiting black holes with fine separation bar (theme-safe photon rings)
    const bh1 = project(b.u + Math.cos(orbAngle) * r1, b.v + Math.sin(orbAngle) * r1, zCenter);
    const bh2 = project(b.u - Math.cos(orbAngle) * r2, b.v - Math.sin(orbAngle) * r2, zCenter);

    ctx.strokeStyle = rgbaOf(colRgb, 0.45);
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(bh1.x, bh1.y);
    ctx.lineTo(bh2.x, bh2.y);
    ctx.stroke();

    const pair = [
      { p: bh1, rad: 2.2, core: pal.ink, ring: b.inBand ? pal.oxbloodSoft : pal.slate },
      { p: bh2, rad: 1.55, core: b.inBand ? pal.oxblood : pal.slate, ring: pal.ink },
    ].sort((a, c) => a.p.depth - c.p.depth);

    pair.forEach((bh) => {
      ctx.beginPath();
      ctx.arc(bh.p.x, bh.p.y, bh.rad + 0.9, 0, Math.PI * 2);
      ctx.strokeStyle = bh.ring;
      ctx.lineWidth = 0.95;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(bh.p.x, bh.p.y, bh.rad, 0, Math.PI * 2);
      ctx.fillStyle = bh.core;
      ctx.fill();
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

  // --- 2. Right Panel: PTA Sensitivity Curve & Exact SGWB (10^-10 – 10^-7 Hz) ---
  const gx = splitX + (compact ? 10 : 14);
  const gy = 22;
  const gw = w - gx - 14;
  const gh = h - 44;

  // Reserved top legend strip ensures zero overlap with curves or orbital spikes
  const legBand = compact ? 18 : 19;
  const plotTop = gy + legBand;
  const plotH = Math.max(30, gh - legBand);

  const logHMin = -16.1;
  const logHMax = -12.1;

  const xOfF = (f) => gx + ((Math.log10(f) - logFMin) / (logFMax - logFMin)) * gw;
  const yOfLogH = (lh) => plotTop + plotH - ((lh - logHMin) / (logHMax - logHMin)) * plotH;

  ctx.save();
  ctx.beginPath();
  ctx.rect(gx, gy, gw, gh);
  ctx.clip();

  // Faint minor log-decade vertical gridlines + major log-log gridlines
  ctx.strokeStyle = pal.grid;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 0.7;
  for (let dec = -10; dec < -7; dec += 1) {
    [2, 3, 5].forEach((m) => {
      const x = xOfF(m * Math.pow(10, dec));
      ctx.beginPath(); ctx.moveTo(x, plotTop); ctx.lineTo(x, gy + gh); ctx.stroke();
    });
  }

  ctx.globalAlpha = 0.52;
  ctx.lineWidth = 0.85;
  [-9, -8].forEach((lf) => {
    const x = xOfF(Math.pow(10, lf));
    ctx.beginPath(); ctx.moveTo(x, plotTop); ctx.lineTo(x, gy + gh); ctx.stroke();
  });
  [-15, -14, -13].forEach((lh) => {
    const y = yOfLogH(lh);
    ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx + gw, y); ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // Legend divider rule
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.16);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(gx, plotTop);
  ctx.lineTo(gx + gw, plotTop);
  ctx.stroke();

  // Faint vertical dashed reference at f = 1 yr^-1
  const x1Yr = xOfF(f1Yr);
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.28);
  ctx.lineWidth = 0.8;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(x1Yr, plotTop);
  ctx.lineTo(x1Yr, gy + gh);
  ctx.stroke();
  ctx.setLineDash([]);

  // High-resolution frequency grid across 10^-10 to 10^-7 Hz (razor-sharp 1 yr^-1 & 2 yr^-1 spikes)
  const N = 400;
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

  // Soft gradient fill inside the PTA sensitivity bucket (mirrors FIG. 1 detector envelope)
  const ptaFillGrad = ctx.createLinearGradient(0, plotTop, 0, yOfLogH(-15.3));
  ptaFillGrad.addColorStop(0, rgbaOf(pal.slateRgb, 0.02));
  ptaFillGrad.addColorStop(1, rgbaOf(pal.slateRgb, 0.11));
  ctx.beginPath();
  ctx.moveTo(xArr[0], plotTop);
  for (let i = 0; i <= N; i += 1) ctx.lineTo(xArr[i], yPta[i]);
  ctx.lineTo(xArr[N], plotTop);
  ctx.closePath();
  ctx.fillStyle = ptaFillGrad;
  ctx.fill();

  // Glowing gradient PTA detection wedge where SGWB rises above the PTA sensitivity floor
  let wedgeStart = -1;
  let wedgeEnd = -1;
  for (let i = 0; i <= N; i += 1) {
    if (fArr[i] >= fSgwbMin && ySgwb[i] < yPta[i]) {
      if (wedgeStart < 0) wedgeStart = i;
      wedgeEnd = i;
    }
  }
  if (wedgeStart >= 0 && wedgeEnd > wedgeStart) {
    const wedgeGrad = ctx.createLinearGradient(0, yOfLogH(-13.3), 0, yOfLogH(-15.2));
    wedgeGrad.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.22));
    wedgeGrad.addColorStop(1, rgbaOf(pal.oxbloodRgb, 0.06));
    ctx.beginPath();
    ctx.moveTo(xArr[wedgeStart], ySgwb[wedgeStart]);
    for (let i = wedgeStart + 1; i <= wedgeEnd; i += 1) ctx.lineTo(xArr[i], ySgwb[i]);
    for (let i = wedgeEnd; i >= wedgeStart; i -= 1) ctx.lineTo(xArr[i], yPta[i]);
    ctx.closePath();
    ctx.fillStyle = wedgeGrad;
    ctx.fill();
  }

  // Subtle finite-population cosmic-variance ribbon around the SGWB power law (widens at high f)
  const logFSgwbMin = Math.log10(fSgwbMin);
  const envSteps = 60;
  ctx.beginPath();
  for (let i = 0; i <= envSteps; i += 1) {
    const u = i / envSteps;
    const f = Math.pow(10, logFSgwbMin + u * (logFMax - logFSgwbMin));
    const spread = 0.05 + 0.15 * u * u;
    const x = xOfF(f);
    const y = yOfLogH(evalSgwbLogH(f) + spread);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = envSteps; i >= 0; i -= 1) {
    const u = i / envSteps;
    const f = Math.pow(10, logFSgwbMin + u * (logFMax - logFSgwbMin));
    const spread = 0.06 + 0.22 * u * u;
    ctx.lineTo(xOfF(f), yOfLogH(evalSgwbLogH(f) - spread));
  }
  ctx.closePath();
  ctx.fillStyle = rgbaOf(pal.oxbloodRgb, 0.08);
  ctx.fill();

  // Unresolved SMBHB population cloud (steeply denser at low f: dN/dlnf ~ f^-8/3)
  const popCount = compact ? 52 : 76;
  for (let i = 0; i < popCount; i += 1) {
    const r1 = hash01(i * 13 + 2);
    const r2 = hash01(i * 29 + 9);
    const r3 = hash01(i * 41 + 5);
    const logF = logFSgwbMin + 0.03 + Math.pow(r1, 1.72) * (logFMax - logFSgwbMin - 0.06);
    const f = Math.pow(10, logF);
    const drop = 0.24 + Math.pow(r2, 0.78) * 1.42;
    const lh = evalSgwbLogH(f) - drop;
    if (lh < logHMin + 0.08) continue;

    const shimmer = 0.7 + 0.3 * Math.sin(safeT * (0.8 + r3 * 1.4) * speed + r3 * 6.28);
    ctx.fillStyle = rgbaOf(pal.slateRgb, (0.20 + 0.22 * (1 - drop / 1.75)) * shimmer);
    ctx.beginPath();
    ctx.arc(xOfF(f), yOfLogH(lh), 1.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Exact SGWB curve: h_c(f) = A * (f / 1 yr^-1)^(-2/3) with soft bloom + crisp core
  const xCut = xOfF(fSgwbMin);
  const yCut = yOfLogH(evalSgwbLogH(fSgwbMin));
  const xEnd = xOfF(Math.pow(10, logFMax));
  const yEnd = yOfLogH(evalSgwbLogH(Math.pow(10, logFMax)));

  ctx.beginPath();
  ctx.moveTo(xCut, yCut);
  ctx.lineTo(xEnd, yEnd);
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.22);
  ctx.lineWidth = 4.5;
  ctx.stroke();

  ctx.strokeStyle = pal.oxblood;
  ctx.lineWidth = 1.85;
  ctx.stroke();

  // PTA Sensitivity Curve h_c^PTA(f) with subtle backing halo + crisp core
  ctx.beginPath();
  for (let i = 0; i <= N; i += 1) {
    if (i === 0) ctx.moveTo(xArr[i], yPta[i]); else ctx.lineTo(xArr[i], yPta[i]);
  }
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.20);
  ctx.lineWidth = 3.8;
  ctx.stroke();

  ctx.strokeStyle = pal.slate;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Highlighted individual SMBHBs directly linked to the 6 binaries orbiting on the left
  binaries.forEach((b) => {
    const bx = xOfF(b.f);
    const breath = 0.03 * Math.sin(b.omegaGW * safeT * 0.5 + b.phi0) * Math.min(amp, 1.2);
    const by = yOfLogH(b.logH + breath);
    const colRgb = b.inBand ? pal.oxbloodRgb : pal.slateRgb;

    const dotGlow = ctx.createRadialGradient(bx, by, 0.6, bx, by, 6.2);
    dotGlow.addColorStop(0, rgbaOf(colRgb, b.inBand ? 0.42 : 0.28));
    dotGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = dotGlow;
    ctx.beginPath();
    ctx.arc(bx, by, 6.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.openDotBg;
    ctx.beginPath();
    ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = b.inBand ? pal.oxblood : pal.slate;
    ctx.beginPath();
    ctx.arc(bx, by, 1.75, 0, Math.PI * 2);
    ctx.fill();
  });

  // Annotate yearly orbital sensitivity-loss spikes (1 yr^-1 & 2 yr^-1)
  const y1Yr = yOfLogH(evalPtaLogH(f1Yr));
  const x2Yr = xOfF(f2Yr);
  const y2Yr = yOfLogH(evalPtaLogH(f2Yr));

  ctx.fillStyle = pal.inkMuted;
  ctx.font = compact ? '7.0px "JetBrains Mono", monospace' : '7.6px "JetBrains Mono", monospace';
  ctx.textAlign = "right";
  ctx.fillText("1 yr⁻¹", x1Yr - 4, Math.max(plotTop + 10, y1Yr + 4));
  if (!compact && gw >= 190) {
    ctx.textAlign = "center";
    ctx.fillText("2 yr⁻¹", Math.min(x2Yr, gx + gw - 14), Math.max(plotTop + 10, y2Yr - 4));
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
  ctx.fillText("10⁻⁸", xOfF(1e-8), botY);
  ctx.textAlign = "right";
  ctx.fillText("10⁻⁷", gx + gw - 3, botY);
  ctx.textAlign = "left";

  // Clean single-row legend in the reserved top strip (adaptive labels, zero curve overlap)
  ctx.font = compact ? '7.2px "JetBrains Mono", monospace' : '8.0px "JetBrains Mono", monospace';
  const lblSgwb = gw >= 205 ? "SGWB f⁻²/³" : "SGWB";
  const lblPta = gw >= 205 ? "PTA sensitivity" : "PTA sens.";
  const swatchW = 10;
  const gap = 4.5;
  const itemGap = compact ? 10 : 14;
  const w1 = swatchW + gap + ctx.measureText(lblSgwb).width;
  const w2 = swatchW + gap + ctx.measureText(lblPta).width;
  const legY = gy + legBand * 0.52;
  const legStartX = Math.max(gx + 6, gx + gw - (w1 + itemGap + w2) - 6);

  ctx.strokeStyle = pal.oxblood;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(legStartX, legY);
  ctx.lineTo(legStartX + swatchW, legY);
  ctx.stroke();
  ctx.fillStyle = pal.oxblood;
  ctx.fillText(lblSgwb, legStartX + swatchW + gap, legY + 3);

  const pX = legStartX + w1 + itemGap;
  ctx.strokeStyle = pal.slate;
  ctx.lineWidth = 1.55;
  ctx.beginPath();
  ctx.moveTo(pX, legY);
  ctx.lineTo(pX + swatchW, legY);
  ctx.stroke();
  ctx.fillStyle = pal.slate;
  ctx.fillText(lblPta, pX + swatchW + gap, legY + 3);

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

  const hd = hellingsDowns;
  const smoothstep = (e0, e1, x) => {
    const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return u * u * (3 - 2 * u);
  };

  const cfg = opts || {};
  const safeT = Number.isFinite(t) ? t : 0;
  const compact = w < 460;
  const speed = Number.isFinite(cfg.speed) ? cfg.speed : 1;
  const snr = Math.max(0.35, Math.min(2.5, Number.isFinite(cfg.intensity) ? cfg.intensity : 1));

  // --- Left panel: Galactic MSP sky array around SSB/Earth with correlated timing residuals ---
  const splitX = w * (compact ? 0.41 : 0.43);
  const cx = splitX * 0.5;
  const cy = (h - 10) * 0.49;
  const netR = Math.max(36, Math.min(cx - 14, cy - 14));

  const pulsars = [
    { deg: 12,  rFrac: 0.88, phi0: 0.12, spin: 4.8 },
    { deg: 40,  rFrac: 0.74, phi0: 0.58, spin: 5.9 },
    { deg: 74,  rFrac: 0.94, phi0: 0.31, spin: 4.3 },
    { deg: 95,  rFrac: 0.77, phi0: 0.79, spin: 6.2 },
    { deg: 134, rFrac: 0.86, phi0: 0.44, spin: 5.1 },
    { deg: 178, rFrac: 0.92, phi0: 0.05, spin: 4.6 },
    { deg: 218, rFrac: 0.75, phi0: 0.67, spin: 5.5 },
    { deg: 256, rFrac: 0.90, phi0: 0.24, spin: 4.9 },
    { deg: 298, rFrac: 0.78, phi0: 0.86, spin: 6.0 },
    { deg: 334, rFrac: 0.84, phi0: 0.49, spin: 5.3 },
  ];

  const nodes = pulsars.map((p) => {
    const ang = (p.deg * Math.PI) / 180;
    const r = netR * p.rFrac;
    return {
      ang,
      r,
      x: cx + Math.cos(ang) * r,
      y: cy + Math.sin(ang) * r,
      phi0: p.phi0,
      spin: p.spin,
    };
  });

  // Shortest signed angular separation between two pulsar nodes
  const pairGeom = (pair) => {
    const pA = nodes[pair[0]];
    const pB = nodes[pair[1]];
    let dAng = pB.ang - pA.ang;
    while (dAng > Math.PI) dAng -= 2 * Math.PI;
    while (dAng <= -Math.PI) dAng += 2 * Math.PI;
    const xiRad = Math.abs(dAng);
    return { idxA: pair[0], idxB: pair[1], pA, pB, dAng, xiRad, hdVal: hd(xiRad) };
  };

  // Representative pulsar pairs spanning the Hellings–Downs curve (28°, 60°, 83°, 138°, 166°)
  const samplePairs = [[0, 1], [2, 4], [0, 3], [1, 5], [0, 5]];
  const pairPhase = Math.max(0, safeT * 0.27 * Math.abs(speed));
  const pairIdx = Math.floor(pairPhase) % samplePairs.length;
  const nextPairIdx = (pairIdx + 1) % samplePairs.length;
  const fracInPair = pairPhase - Math.floor(pairPhase);
  const blend = smoothstep(0.84, 1.0, fracInPair); // clean hold, smooth transition at cycle end

  const currPair = pairGeom(samplePairs[pairIdx]);
  const nextPair = pairGeom(samplePairs[nextPairIdx]);

  // Smoothly interpolated angular separation along the HD curve for the right-panel cursor
  const xiDisplay = currPair.xiRad + (nextPair.xiRad - currPair.xiRad) * blend;
  const xiDegDisplay = (xiDisplay * 180) / Math.PI;
  const hdDisplay = hd(xiDisplay);

  // Per-pulsar active weight [0..1] for seamless crossfading between pairs
  const getActiveRole = (i) => {
    const wCurrA = i === currPair.idxA ? 1 - blend : 0;
    const wCurrB = i === currPair.idxB ? 1 - blend : 0;
    const wNextA = i === nextPair.idxA ? blend : 0;
    const wNextB = i === nextPair.idxB ? blend : 0;
    return {
      weight: Math.min(1, wCurrA + wCurrB + wNextA + wNextB),
      wA: wCurrA + wNextA,
      wB: wCurrB + wNextB,
    };
  };

  // --- 1. Sky-Dome Backdrop, Sweeping GW Wavefronts & Observatory Graticule ---
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, netR + 4, 0, Math.PI * 2);
  ctx.clip();

  // Subtle radial sky-field depth vignette
  const skyGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, netR + 4);
  skyGrad.addColorStop(0, rgbaOf(pal.slateRgb, 0.08));
  skyGrad.addColorStop(0.75, rgbaOf(pal.slateRgb, 0.03));
  skyGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(cx - netR - 6, cy - netR - 6, (netR + 6) * 2, (netR + 6) * 2);

  // Soft translucent passing GW crest/trough wave bands sweeping across the Galactic array
  const gwAngle = -0.45;
  const gwLambda = Math.max(26, netR * 0.52);
  const gwShift = ((safeT * 13.5 * speed) % gwLambda + gwLambda) % gwLambda;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(gwAngle);
  for (let x = -netR - gwLambda * 1.5; x <= netR + gwLambda * 1.5; x += gwLambda) {
    const xCrest = x + gwShift;
    const bandW = gwLambda * 0.44;
    const wGrad = ctx.createLinearGradient(xCrest - bandW, 0, xCrest + bandW, 0);
    wGrad.addColorStop(0, "rgba(0,0,0,0)");
    wGrad.addColorStop(0.5, rgbaOf(pal.oxbloodRgb, 0.075));
    wGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = wGrad;
    ctx.fillRect(xCrest - bandW, -netR - 8, bandW * 2, (netR + 8) * 2);

    ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.14);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(xCrest, -netR - 8);
    ctx.lineTo(xCrest, netR + 8);
    ctx.stroke();
  }
  ctx.restore();

  // Polar celestial graticule (spokes + concentric distance rings + outer azimuth ticks)
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.10);
  ctx.lineWidth = 0.75;
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * netR * 0.98, cy + Math.sin(a) * netR * 0.98);
    ctx.lineTo(cx - Math.cos(a) * netR * 0.98, cy - Math.sin(a) * netR * 0.98);
    ctx.stroke();
  }

  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.18);
  ctx.lineWidth = 0.85;
  ctx.setLineDash([2, 3]);
  ctx.beginPath(); ctx.arc(cx, cy, netR * 0.48, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, netR * 0.97, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  // Fine observatory bezel ticks around outer ring
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.28);
  ctx.lineWidth = 0.8;
  for (let deg = 0; deg < 360; deg += 15) {
    const a = (deg * Math.PI) / 180;
    const rIn = deg % 45 === 0 ? netR * 0.92 : netR * 0.95;
    const rOut = netR * 0.985;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
    ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
    ctx.stroke();
  }

  ctx.restore();

  // --- 2. Shaded Angular Separation Wedge(s) xi ---
  const arcR = Math.min(28, netR * 0.36);
  const drawWedge = (pg, alpha) => {
    if (alpha <= 0.01) return;
    const wedgeGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, arcR);
    wedgeGrad.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.04 * alpha));
    wedgeGrad.addColorStop(1, rgbaOf(pal.oxbloodRgb, 0.22 * alpha));

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, arcR, pg.pA.ang, pg.pA.ang + pg.dAng, pg.dAng < 0);
    ctx.closePath();
    ctx.fillStyle = wedgeGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, arcR, pg.pA.ang, pg.pA.ang + pg.dAng, pg.dAng < 0);
    ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.92 * alpha);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Subtle arc anchor dots on the two active sightlines
    [pg.pA.ang, pg.pA.ang + pg.dAng].forEach((a) => {
      ctx.fillStyle = rgbaOf(pal.oxbloodRgb, 0.9 * alpha);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * arcR, cy + Math.sin(a) * arcR, 1.5, 0, Math.PI * 2);
      ctx.fill();
    });

    const midAng = pg.pA.ang + pg.dAng * 0.5;
    ctx.fillStyle = rgbaOf(pal.oxbloodRgb, alpha);
    ctx.font = compact ? '600 8.5px "JetBrains Mono", monospace' : '600 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText("ξ", cx + Math.cos(midAng) * (arcR + 9), cy + Math.sin(midAng) * (arcR + 9) + 3);
    ctx.textAlign = "left";
  };

  drawWedge(currPair, 1 - blend);
  drawWedge(nextPair, blend);

  // --- 3. Pulsar Sightlines, Streaked Radio Pulse Trains & Spinning MSPs ---
  const pulseSpeed = netR * 0.42 * speed;
  const pulseSpacing = Math.max(17, netR * 0.30);
  const gwPhase = safeT * 2.4 * speed;
  const corrRho = Math.max(-1, Math.min(1, 2 * hdDisplay));
  const timingShiftAmp = Math.min(3.8, pulseSpacing * 0.17) * Math.min(snr, 1.3);

  nodes.forEach((p, i) => {
    const { weight, wA, wB } = getActiveRole(i);
    const isHighlighted = weight > 0.02;

    // Line of sight from MSP to SSB
    if (isHighlighted) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(cx, cy);
      ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.18 * weight);
      ctx.lineWidth = 3.4;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(cx, cy);
    ctx.strokeStyle = isHighlighted
      ? rgbaOf(pal.oxbloodRgb, 0.25 + 0.52 * weight)
      : rgbaOf(pal.slateRgb, 0.22);
    ctx.lineWidth = 0.85 + 0.65 * weight;
    ctx.stroke();

    // HD-correlated timing-residual perturbation on active pulsar pair
    let residualShift = 0;
    if (wA > 0 || wB > 0) {
      const orth = Math.sqrt(Math.max(0, 1 - corrRho * corrRho));
      const shiftA = timingShiftAmp * Math.sin(gwPhase);
      const shiftB = timingShiftAmp * (corrRho * Math.sin(gwPhase) + 0.35 * orth * Math.cos(gwPhase));
      residualShift = wA * shiftA + wB * shiftB;
    }

    // Radio wave packets moving inward at uniform speed c (comet-streaked pulses)
    const dirX = (cx - p.x) / p.r;
    const dirY = (cy - p.y) / p.r;
    const rawDist = safeT * pulseSpeed + p.phi0 * pulseSpacing + residualShift;
    const startDist = ((rawDist % pulseSpacing) + pulseSpacing) % pulseSpacing;
    const streakLen = isHighlighted ? 6.5 : 4.2;

    ctx.lineCap = "round";
    for (let d = startDist; d < p.r - 6.5; d += pulseSpacing) {
      const rx = p.x + dirX * d;
      const ry = p.y + dirY * d;
      const tailD = Math.max(0, d - streakLen);
      const tx = p.x + dirX * tailD;
      const ty = p.y + dirY * tailD;

      const pGrad = ctx.createLinearGradient(tx, ty, rx, ry);
      pGrad.addColorStop(0, "rgba(0,0,0,0)");
      pGrad.addColorStop(1, rgbaOf(pal.oxbloodRgb, isHighlighted ? 0.45 + 0.50 * weight : 0.44));
      ctx.strokeStyle = pGrad;
      ctx.lineWidth = isHighlighted ? 1.7 + 0.7 * weight : 1.3;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(rx, ry);
      ctx.stroke();

      ctx.fillStyle = isHighlighted ? rgbaOf(pal.oxbloodRgb, 0.65 + 0.35 * weight) : rgbaOf(pal.oxbloodRgb, 0.54);
      ctx.beginPath();
      ctx.arc(rx, ry, isHighlighted ? 1.55 + 0.65 * weight : 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineCap = "butt";

    // Rotating lighthouse radio beam on active MSPs
    if (isHighlighted) {
      const beamAng = safeT * p.spin * speed + p.phi0 * 6.28;
      const beamR = 7.5 + 2.2 * weight;
      const beamHalf = 0.26;
      [0, Math.PI].forEach((off) => {
        const a0 = beamAng + off - beamHalf;
        const a1 = beamAng + off + beamHalf;
        const bGrad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, beamR);
        bGrad.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.42 * weight));
        bGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.arc(p.x, p.y, beamR, a0, a1);
        ctx.closePath();
        ctx.fillStyle = bGrad;
        ctx.fill();
      });

      const halo = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 8.5);
      halo.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.36 * weight));
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Millisecond pulsar core
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5 + 1.15 * weight, 0, Math.PI * 2);
    ctx.fillStyle = isHighlighted && weight > 0.35 ? C_OXBLOOD : C_SLATE;
    ctx.fill();

    if (isHighlighted) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = C_INK;
      ctx.globalAlpha = 0.75 * weight;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  });

  // Earth / Solar System Barycenter hub with subtle breathing reception rings
  const ssbPulse = 0.5 + 0.5 * Math.sin(gwPhase);
  const ssbGlow = ctx.createRadialGradient(cx, cy, 1.5, cx, cy, 12.5);
  ssbGlow.addColorStop(0, rgbaOf(pal.slateRgb, 0.30));
  ssbGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = ssbGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 7.0 + ssbPulse * 2.0, 0, Math.PI * 2);
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.14 + 0.18 * (1 - ssbPulse));
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
  ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.45);
  ctx.lineWidth = 0.95;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 4.1, 0, Math.PI * 2);
  ctx.fillStyle = C_INK;
  ctx.fill();

  ctx.fillStyle = C_INK_MUTED;
  ctx.font = compact ? '7.8px "JetBrains Mono", monospace' : '8.6px "JetBrains Mono", monospace';
  ctx.fillText("SSB / Earth · MSP Array", 10, h - 8);

  // --- Right panel: Calibrated Hellings–Downs Correlation Curve ---
  const gx = splitX + (compact ? 30 : 36);
  const gy = 22;
  const gw = Math.max(40, w - gx - (compact ? 14 : 18));
  const gh = Math.max(40, h - 54);

  const yMin = -0.32;
  const yMax = 0.62;
  const toX = (rad) => gx + (rad / Math.PI) * gw;
  const toY = (val) => gy + ((yMax - val) / (yMax - yMin)) * gh;
  const yZero = toY(0);

  ctx.font = compact ? '7.8px "JetBrains Mono", monospace' : '8.6px "JetBrains Mono", monospace';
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

  // Sample exact Hellings–Downs curve & angular-dependent cosmic-variance half-width
  const samples = 130;
  const xs = new Array(samples + 1);
  const ys = new Array(samples + 1);
  const vals = new Array(samples + 1);
  const cvEnv = new Array(samples + 1);

  for (let i = 0; i <= samples; i += 1) {
    const rad = (i / samples) * Math.PI;
    vals[i] = hd(rad);
    xs[i] = toX(rad);
    ys[i] = toY(vals[i]);
    const cHalf = Math.cos(rad * 0.5);
    const cFull = Math.cos(rad);
    cvEnv[i] = (0.036 / Math.sqrt(snr)) * (0.72 + 0.55 * cHalf * cHalf + 0.22 * cFull * cFull);
  }

  // Smooth gradient quadrupolar lobe fills (warm oxblood above 0, cool slate below 0)
  ctx.save();
  ctx.beginPath();
  ctx.rect(gx, gy, gw, Math.max(0, yZero - gy));
  ctx.clip();
  const posGrad = ctx.createLinearGradient(0, toY(0.5), 0, yZero);
  posGrad.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.16));
  posGrad.addColorStop(1, rgbaOf(pal.oxbloodRgb, 0.01));
  ctx.beginPath();
  ctx.moveTo(xs[0], yZero);
  for (let i = 0; i <= samples; i += 1) ctx.lineTo(xs[i], ys[i]);
  ctx.lineTo(xs[samples], yZero);
  ctx.closePath();
  ctx.fillStyle = posGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(gx, yZero, gw, Math.max(0, gy + gh - yZero));
  ctx.clip();
  const negGrad = ctx.createLinearGradient(0, yZero, 0, toY(-0.2));
  negGrad.addColorStop(0, rgbaOf(pal.slateRgb, 0.02));
  negGrad.addColorStop(1, rgbaOf(pal.slateRgb, 0.16));
  ctx.beginPath();
  ctx.moveTo(xs[0], yZero);
  for (let i = 0; i <= samples; i += 1) ctx.lineTo(xs[i], ys[i]);
  ctx.lineTo(xs[samples], yZero);
  ctx.closePath();
  ctx.fillStyle = negGrad;
  ctx.fill();
  ctx.restore();

  // 1-sigma cosmic variance band around the Hellings–Downs curve
  ctx.beginPath();
  for (let i = 0; i <= samples; i += 1) {
    const yt = toY(vals[i] + cvEnv[i]);
    if (i === 0) ctx.moveTo(xs[i], yt); else ctx.lineTo(xs[i], yt);
  }
  for (let i = samples; i >= 0; i -= 1) {
    ctx.lineTo(xs[i], toY(vals[i] - cvEnv[i]));
  }
  ctx.closePath();
  ctx.fillStyle = rgbaOf(pal.oxbloodRgb, 0.08);
  ctx.fill();

  // Soft bloom underneath the exact Hellings–Downs curve
  ctx.beginPath();
  for (let i = 0; i <= samples; i += 1) {
    if (i === 0) ctx.moveTo(xs[i], ys[i]); else ctx.lineTo(xs[i], ys[i]);
  }
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.22);
  ctx.lineWidth = 4.6;
  ctx.stroke();

  // Crisp exact Hellings–Downs curve (a != b)
  ctx.strokeStyle = C_OXBLOOD;
  ctx.lineWidth = 1.9;
  ctx.stroke();

  // Open circle at xi -> 0+ indicating distinct-pair limit Gamma_ab(0+) = 0.5
  ctx.beginPath();
  ctx.arc(toX(0), toY(0.5), 2.9, 0, Math.PI * 2);
  ctx.fillStyle = pal.openDotBg;
  ctx.fill();
  ctx.strokeStyle = C_OXBLOOD;
  ctx.lineWidth = 1.45;
  ctx.stroke();

  // Simulated angular-binned PTA cross-correlations (sigma_b ~ 1 / sqrt(sin(xi) * SNR))
  const binZ = [0.42, -0.58, 0.35, -0.45, 0.28, -0.62, 0.52, -0.34, 0.48];
  const nBins = binZ.length;
  const binStep = Math.PI / nBins;

  for (let b = 0; b < nBins; b += 1) {
    const rad = ((b + 0.5) / nBins) * Math.PI;
    const sigma = 0.055 / Math.sqrt((Math.sin(rad) + 0.12) * snr);
    const val = hd(rad) + binZ[b] * sigma;
    const x = toX(rad);
    const y = toY(val);
    const yTop = toY(val + sigma);
    const yBot = toY(val - sigma);
    const nearActive = Math.max(0, 1 - Math.abs(rad - xiDisplay) / (binStep * 0.95));

    // Subtle violin-like soft vertical uncertainty glow behind error bar
    ctx.strokeStyle = nearActive > 0.25
      ? rgbaOf(pal.oxbloodRgb, 0.18 * nearActive)
      : rgbaOf(pal.slateRgb, 0.14);
    ctx.lineWidth = 3.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.lineTo(x, yBot);
    ctx.stroke();
    ctx.lineCap = "butt";

    // Crisp 1-sigma error bar
    ctx.strokeStyle = nearActive > 0.35
      ? rgbaOf(pal.oxbloodRgb, 0.55 + 0.3 * nearActive)
      : rgbaOf(pal.slateRgb, 0.80);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, yTop); ctx.lineTo(x, yBot);
    ctx.moveTo(x - 2.3, yTop); ctx.lineTo(x + 2.3, yTop);
    ctx.moveTo(x - 2.3, yBot); ctx.lineTo(x + 2.3, yBot);
    ctx.stroke();

    // Clean publication-style ringed marker
    ctx.fillStyle = pal.openDotBg;
    ctx.beginPath();
    ctx.arc(x, y, 2.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = nearActive > 0.4 ? C_OXBLOOD : C_SLATE;
    ctx.beginPath();
    ctx.arc(x, y, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Highlight active pair (xi, Gamma(xi)) synchronized smoothly with left panel
  const ax = toX(xiDisplay);
  const ay = toY(hdDisplay);

  ctx.strokeStyle = pal.oxbloodMid;
  ctx.lineWidth = 0.95;
  ctx.setLineDash([2, 2.5]);
  ctx.beginPath();
  ctx.moveTo(ax, gy + gh);
  ctx.lineTo(ax, ay);
  ctx.moveTo(gx, ay);
  ctx.lineTo(ax, ay);
  ctx.stroke();
  ctx.setLineDash([]);

  // Small axis projection ticks for (xi, Gamma)
  ctx.fillStyle = C_OXBLOOD;
  ctx.fillRect(ax - 1, gy + gh - 3, 2, 3);
  ctx.fillRect(gx, ay - 1, 3, 2);

  // Soft glowing cursor aura riding along the HD curve
  const pulseR = 5.4 + 0.9 * Math.sin(safeT * 3.2 * speed);
  const curGlow = ctx.createRadialGradient(ax, ay, 0.8, ax, ay, 10.5);
  curGlow.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.45));
  curGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = curGlow;
  ctx.beginPath();
  ctx.arc(ax, ay, 10.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ax, ay, pulseR, 0, Math.PI * 2);
  ctx.strokeStyle = C_OXBLOOD_SOFT;
  ctx.lineWidth = 1.35;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(ax, ay, 2.9, 0, Math.PI * 2);
  ctx.fillStyle = C_OXBLOOD;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ax, ay, 1.0, 0, Math.PI * 2);
  ctx.fillStyle = pal.openDotBg;
  ctx.fill();

  // Clean top-right readout pill for the active pair
  ctx.font = compact ? '7.6px "JetBrains Mono", monospace' : '8.4px "JetBrains Mono", monospace';
  const sign = hdDisplay >= 0 ? "+" : "−";
  const readout = `ξ = ${Math.round(xiDegDisplay)}° · Γ = ${sign}${Math.abs(hdDisplay).toFixed(2)}`;
  const pillPadX = 6;
  const pillH = compact ? 14 : 15.5;
  const pillW = ctx.measureText(readout).width + pillPadX * 2;
  const pillX = gx + gw - pillW - 5;
  const pillY = gy + 5;

  ctx.fillStyle = pal.openDotBg;
  ctx.globalAlpha = 0.84;
  ctx.fillRect(pillX, pillY, pillW, pillH);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.35);
  ctx.lineWidth = 0.85;
  ctx.strokeRect(pillX, pillY, pillW, pillH);

  ctx.fillStyle = C_OXBLOOD;
  ctx.fillText(readout, pillX + pillPadX, pillY + pillH - (compact ? 4 : 4.5));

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

  // --- PANEL I: 2.5D FLRW Expansion Cone, Comoving Worldlines & GW Redshift/Damping ---
  const drawFlrwPanel = (x0, y0) => {
    const midY = y0 + ph * 0.52;
    const marginX = compact ? 7 : 11;
    const innerW = pw - 2 * marginX;
    const scaleA = (u) => 0.22 + 0.78 * (0.58 * Math.pow(u, 0.58) + 0.42 * Math.pow(u, 2.25));
    const halfH = (u) => ph * 0.39 * scaleA(u);
    const ellRx = (u) => Math.max(2.2, halfH(u) * 0.21);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 1, y0 + 1, pw - 2, ph - 2);
    ctx.clip();

    const coneGrad = ctx.createLinearGradient(x0 + marginX, midY, x0 + pw - marginX, midY);
    coneGrad.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.14));
    coneGrad.addColorStop(0.24, rgbaOf(pal.slateRgb, 0.10));
    coneGrad.addColorStop(1, rgbaOf(pal.slateRgb, 0.05));

    ctx.beginPath();
    for (let i = 0; i <= 60; i += 1) {
      const u = i / 60;
      const px = x0 + marginX + u * innerW;
      const py = midY - halfH(u);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.ellipse(
      x0 + marginX + innerW,
      midY,
      ellRx(1),
      halfH(1),
      0,
      -Math.PI * 0.5,
      Math.PI * 0.5
    );
    for (let i = 60; i >= 0; i -= 1) {
      const u = i / 60;
      ctx.lineTo(x0 + marginX + u * innerW, midY + halfH(u));
    }
    ctx.closePath();
    ctx.fillStyle = coneGrad;
    ctx.fill();

    const throatR = Math.max(8, halfH(0) * 1.9);
    const throatGlow = ctx.createRadialGradient(
      x0 + marginX, midY, 1,
      x0 + marginX, midY, throatR
    );
    throatGlow.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.34));
    throatGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = throatGlow;
    ctx.beginPath();
    ctx.arc(x0 + marginX, midY, throatR, 0, Math.PI * 2);
    ctx.fill();

    const sliceUs = [0.14, 0.36, 0.58, 0.80, 1.0];
    ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.22);
    ctx.lineWidth = 0.85;
    ctx.setLineDash([2, 2.5]);
    sliceUs.forEach((u) => {
      const px = x0 + marginX + u * innerW;
      ctx.beginPath();
      ctx.ellipse(px, midY, ellRx(u), halfH(u), 0, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    [-0.68, -0.34, 0, 0.34, 0.68].forEach((frac) => {
      ctx.beginPath();
      for (let i = 0; i <= 48; i += 1) {
        const u = i / 48;
        const px = x0 + marginX + u * innerW;
        const py = midY + frac * halfH(u);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = frac === 0 ? pal.grid : rgbaOf(pal.slateRgb, 0.20);
      ctx.setLineDash(frac === 0 ? [] : [2, 3]);
      ctx.lineWidth = 0.85;
      ctx.stroke();
    });
    ctx.setLineDash([]);

    const galBase = (((safeT * 0.075 * Math.abs(speed)) % 1) + 1) % 1;
    [
      { frac: -0.68, off: 0.00 },
      { frac:  0.68, off: 0.38 },
      { frac: -0.34, off: 0.67 },
    ].forEach(({ frac, off }) => {
      const u = ((galBase + off) % 0.88) + 0.08;
      const gx = x0 + marginX + u * innerW;
      const gy = midY + frac * halfH(u);
      ctx.fillStyle = rgbaOf(pal.slateRgb, 0.24);
      ctx.beginPath();
      ctx.arc(gx, gy, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C_SLATE;
      ctx.beginPath();
      ctx.arc(gx, gy, 1.85, 0, Math.PI * 2);
      ctx.fill();
    });

    const envAmp = (a) => ph * 0.072 * Math.min(amp, 1.28) * (0.28 / a);
    ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.26);
    ctx.lineWidth = 0.85;
    ctx.setLineDash([2, 2.5]);
    [-1, 1].forEach((sgn) => {
      ctx.beginPath();
      for (let i = 0; i <= 60; i += 1) {
        const u = i / 60;
        const px = x0 + marginX + u * innerW;
        const py = midY + sgn * envAmp(scaleA(u));
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    });
    ctx.setLineDash([]);

    const steps = 150;
    const k0 = 19.0;
    let cumPhi = 0;
    const wx = new Array(steps + 1);
    const wy = new Array(steps + 1);
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const a = scaleA(u);
      if (i > 0) cumPhi += (k0 / a) * (1 / steps);
      wx[i] = x0 + marginX + u * innerW;
      wy[i] = midY - Math.sin(cumPhi - safeT * 3.1 * speed) * envAmp(a);
    }

    ctx.beginPath();
    ctx.moveTo(wx[0], midY);
    for (let i = 0; i <= steps; i += 1) ctx.lineTo(wx[i], wy[i]);
    ctx.lineTo(wx[steps], midY);
    ctx.closePath();
    ctx.fillStyle = rgbaOf(pal.oxbloodRgb, 0.12);
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      if (i === 0) ctx.moveTo(wx[i], wy[i]); else ctx.lineTo(wx[i], wy[i]);
    }
    ctx.strokeStyle = C_OXBLOOD;
    ctx.lineWidth = 1.85;
    ctx.stroke();

    sliceUs.forEach((u, idx) => {
      const px = x0 + marginX + u * innerW;
      ctx.beginPath();
      ctx.ellipse(px, midY, ellRx(u), halfH(u), 0, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.strokeStyle = idx === sliceUs.length - 1 ? C_SLATE : rgbaOf(pal.slateRgb, 0.34);
      ctx.lineWidth = idx === sliceUs.length - 1 ? 1.3 : 0.9;
      ctx.stroke();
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

    ctx.fillStyle = C_OXBLOOD;
    ctx.beginPath();
    ctx.arc(wx[0], wy[0], 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = C_INK;
    ctx.beginPath();
    ctx.arc(wx[steps], midY, 2.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = C_INK_MUTED;
    ctx.font = compact ? '7.5px "JetBrains Mono", monospace' : '8.2px "JetBrains Mono", monospace';
    ctx.fillText("z ≫ 1", x0 + marginX, y0 + 13);
    const todayLbl = "a₀ = 1";
    ctx.fillText(todayLbl, x0 + pw - marginX - ctx.measureText(todayLbl).width, y0 + 13);
    if (!compact) {
      ctx.fillStyle = C_SLATE;
      ctx.fillText("a(t)", x0 + pw * 0.49, midY - halfH(0.52) - 5);
    }
    ctx.restore();
  };

  // --- PANEL II: First-Order Phase Transition — Bubble Nucleation, Sound Shells & Collisions ---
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
        age: cycle - s.t0,
        r: Math.max(0, (cycle - s.t0) * vWall),
      }))
      .filter((b) => b.r > 0.5);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 1, y0 + 1, pw - 2, ph - 2);
    ctx.clip();

    ctx.strokeStyle = C_GRID;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 0.8;
    const stepG = compact ? 18 : 24;
    for (let gx = x0 + stepG; gx < x0 + pw; gx += stepG) {
      ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx, y0 + ph); ctx.stroke();
    }
    for (let gy = y0 + stepG; gy < y0 + ph; gy += stepG) {
      ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + pw, gy); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    active.forEach((b) => {
      const grad = ctx.createRadialGradient(b.x, b.y, b.r * 0.12, b.x, b.y, Math.max(1, b.r));
      grad.addColorStop(0, rgbaOf(pal.slateRgb, 0.03 * fade));
      grad.addColorStop(0.76, rgbaOf(pal.slateRgb, 0.08 * fade));
      grad.addColorStop(1, rgbaOf(pal.slateRgb, 0.24 * fade));
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      if (b.age > 0 && b.age < 0.085) {
        const nf = 1 - b.age / 0.085;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 3.5 * (1 - nf), 0, Math.PI * 2);
        ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.45 * nf * fade);
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    });

    const nArc = 96;
    ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.82 * fade);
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
          if (dx * dx + dy * dy < (bj.r - 0.5) * (bj.r - 0.5)) {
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

      ctx.fillStyle = rgbaOf(pal.slateRgb, 0.58 * fade);
      ctx.beginPath();
      ctx.arc(bi.x, bi.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    });

    const chordSteps = 16;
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

        const visibleSegs = [];
        for (let s = 0; s < chordSteps; s += 1) {
          const u0 = -1 + (2 * s) / chordSteps;
          const u1 = -1 + (2 * (s + 1)) / chordSteps;
          const um = 0.5 * (u0 + u1);
          const px = mx + rx * um;
          const py = my + ry * um;
          let insideOther = false;
          for (let k = 0; k < active.length; k += 1) {
            if (k === i || k === j) continue;
            const bk = active[k];
            const ex = px - bk.x, ey = py - bk.y;
            if (ex * ex + ey * ey < (bk.r - 0.5) * (bk.r - 0.5)) {
              insideOther = true;
              break;
            }
          }
          if (!insideOther) {
            visibleSegs.push([mx + rx * u0, my + ry * u0, mx + rx * u1, my + ry * u1]);
          }
        }

        if (visibleSegs.length > 0) {
          ctx.beginPath();
          visibleSegs.forEach(([xA, yA, xB, yB]) => { ctx.moveTo(xA, yA); ctx.lineTo(xB, yB); });
          ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.24 * fade);
          ctx.lineWidth = 4.2;
          ctx.lineCap = "round";
          ctx.stroke();

          ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.92 * fade);
          ctx.lineWidth = 1.75;
          ctx.stroke();
          ctx.lineCap = "butt";
        }

        const tCol = 0.5 * (d / vWall + bi.t0 + bj.t0);
        const dtCol = cycle - tCol;
        if (dtCol > 0 && dtCol < 0.44) {
          for (let wv = 0; wv < 2; wv += 1) {
            const age = dtCol - wv * 0.06;
            if (age <= 0) continue;
            const rGW = age * vWall * 1.65;
            const wAlpha = Math.exp(-age * 5.0) * 0.62 * Math.min(amp, 1.35) * fade;
            ctx.beginPath();
            ctx.arc(mx, my, rGW, 0, Math.PI * 2);
            ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, wAlpha);
            ctx.lineWidth = wv === 0 ? 1.15 : 0.9;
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
    const cy = y0 + ph * 0.47;
    const scale = Math.min(pw, ph) * 0.365;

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
      const depth = vy * sX + rz * cX;
      return { x: rx, y: -ry, z: depth };
    };
    const projPt = (vx, vy, vz) => {
      const p = projVec(vx, vy, vz);
      return { x: cx + p.x * scale, y: cy + p.y * scale, z: p.z };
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
      return { pt: projPt(X, Y, Z), X, Y, Z, beta };
    };

    const tau = safeT * 1.15 * speed;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 1, y0 + 1, pw - 2, ph - 2);
    ctx.clip();

    const nPts = 120;
    const pts = new Array(nPts + 1);
    let maxBeta = 0;
    for (let i = 0; i <= nPts; i += 1) {
      pts[i] = evalString((i / nPts) * Math.PI * 2, tau);
      if (pts[i].beta > maxBeta) maxBeta = pts[i].beta;
    }

    const floorY = y0 + ph * 0.83;
    ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.16);
    ctx.lineWidth = 0.85;
    ctx.setLineDash([2.5, 3]);
    ctx.beginPath();
    ctx.ellipse(cx, floorY, scale * 0.92, scale * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    for (let i = 0; i <= nPts; i += 2) {
      const p = pts[i];
      const sx = cx + (p.X * cY + p.Z * sY) * scale;
      const sy = floorY + (-p.X * sY + p.Z * cY) * scale * 0.22;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.strokeStyle = rgbaOf(pal.slateRgb, 0.18);
    ctx.lineWidth = 1.0;
    ctx.stroke();

    const tauSinceCusp = (((tau - Math.PI * 0.5) % Math.PI) + Math.PI) % Math.PI;
    const burstAge = tauSinceCusp / Math.PI;

    if (burstAge < 0.76) {
      const cyCusp = 0.5 * (cPhi - (1 - (2 * alpha) / 3));
      const czCusp = 0.5 * (sPhi - 2 * sAlpha);
      const cusps = [
        { pos: projPt(0, cyCusp, czCusp), dir: projVec(-1, 0, 0) },
        { pos: projPt(0, -cyCusp, -czCusp), dir: projVec(1, 0, 0) },
      ];

      cusps.forEach((c) => {
        const ang = Math.atan2(c.dir.y, c.dir.x);
        const coneHalf = 0.30;
        const coneR = Math.max(8, (0.28 + burstAge * 1.35) * scale);
        const coneFade = Math.pow(Math.max(0, 1 - burstAge / 0.76), 1.5) * Math.min(amp, 1.3);

        const beamGrad = ctx.createRadialGradient(c.pos.x, c.pos.y, 1, c.pos.x, c.pos.y, coneR);
        beamGrad.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.26 * coneFade));
        beamGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.beginPath();
        ctx.moveTo(c.pos.x, c.pos.y);
        ctx.arc(c.pos.x, c.pos.y, coneR, ang - coneHalf, ang + coneHalf);
        ctx.closePath();
        ctx.fillStyle = beamGrad;
        ctx.fill();

        for (let k = 0; k < 3; k += 1) {
          const age = burstAge - k * 0.08;
          if (age <= 0) continue;
          const rArc = 7 + age * scale * 1.48;
          const bAlpha = Math.pow(Math.max(0, 1 - age / 0.72), 1.35) * 0.78 * Math.min(amp, 1.35);
          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, rArc, ang - coneHalf, ang + coneHalf);
          ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, bAlpha);
          ctx.lineWidth = k === 0 ? 1.5 : 1.15;
          ctx.stroke();
        }

        if (burstAge < 0.18) {
          const flash = 1 - burstAge / 0.18;
          const fGrad = ctx.createRadialGradient(c.pos.x, c.pos.y, 0.5, c.pos.x, c.pos.y, 10);
          fGrad.addColorStop(0, rgbaOf(pal.oxbloodRgb, 0.65 * flash));
          fGrad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = fGrad;
          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, 10, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, 3.0 + (1 - flash) * 5.2, 0, Math.PI * 2);
          ctx.strokeStyle = C_OXBLOOD_SOFT;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = C_OXBLOOD;
          ctx.fill();
        }
      });
    }

    const segs = new Array(nPts);
    for (let i = 0; i < nPts; i += 1) {
      const p0 = pts[i], p1 = pts[i + 1];
      segs[i] = {
        x0: p0.pt.x, y0: p0.pt.y,
        x1: p1.pt.x, y1: p1.pt.y,
        z: 0.5 * (p0.pt.z + p1.pt.z),
        b: 0.5 * (p0.beta + p1.beta),
      };
    }
    segs.sort((a, b) => a.z - b.z);

    const [sR, sG, sB] = pal.slateRgb;
    const [oR, oG, oB] = pal.oxbloodRgb;
    ctx.lineCap = "round";

    for (let i = 0; i < nPts; i += 1) {
      const sg = segs[i];
      const hot = Math.max(0, Math.min(1, (sg.b - 0.56) / 0.40));
      const depthNorm = Math.max(0, Math.min(1, (sg.z + 1.1) / 2.2));
      const rCol = Math.round(sR + (oR - sR) * hot);
      const gCol = Math.round(sG + (oG - sG) * hot);
      const bCol = Math.round(sB + (oB - sB) * hot);
      const segAlpha = 0.55 + 0.45 * depthNorm;

      if (hot > 0.35) {
        ctx.beginPath();
        ctx.moveTo(sg.x0, sg.y0);
        ctx.lineTo(sg.x1, sg.y1);
        ctx.strokeStyle = rgbaOf(pal.oxbloodRgb, 0.24 * hot * segAlpha);
        ctx.lineWidth = 4.2 + hot * 1.4;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(sg.x0, sg.y0);
      ctx.lineTo(sg.x1, sg.y1);
      ctx.strokeStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${segAlpha.toFixed(3)})`;
      ctx.lineWidth = (1.25 + 0.45 * depthNorm) + hot * 1.05;
      ctx.stroke();
    }
    ctx.lineCap = "butt";

    ctx.fillStyle = maxBeta > 0.90 ? C_OXBLOOD : C_INK_MUTED;
    ctx.font = compact ? '7.5px "JetBrains Mono", monospace' : '8.2px "JetBrains Mono", monospace';
    ctx.fillText(`v_max = ${maxBeta.toFixed(2)}c`, x0 + 6, y0 + 13);
    ctx.restore();
  };

  drawFlrwPanel(panels[0].x, padT);
  drawFoptPanel(panels[1].x, padT);
  drawStringPanel(panels[2].x, padT);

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