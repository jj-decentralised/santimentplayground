/* Lightweight stats utils (no external deps). */

export function mean(xs: number[]): number {
  let s = 0;
  let n = 0;
  for (const x of xs) {
    if (!Number.isFinite(x)) continue;
    s += x;
    n++;
  }
  return n > 0 ? s / n : NaN;
}

export function variance(xs: number[], mu?: number): number {
  const m = mu ?? mean(xs);
  let s = 0;
  let n = 0;
  for (const x of xs) {
    if (!Number.isFinite(x)) continue;
    const d = x - m;
    s += d * d;
    n++;
  }
  if (n < 2) return NaN;
  return s / (n - 1);
}

export function std(xs: number[], mu?: number): number {
  const v = variance(xs, mu);
  return Number.isFinite(v) ? Math.sqrt(v) : NaN;
}

export function pearsonCorr(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const xi = x[i];
    const yi = y[i];
    if (!Number.isFinite(xi) || !Number.isFinite(yi)) continue;
    sx += xi;
    sy += yi;
    sxx += xi * xi;
    syy += yi * yi;
    sxy += xi * yi;
    k++;
  }
  if (k < 2) return NaN;
  const cov = (sxy - (sx * sy) / k) / (k - 1);
  const vx = (sxx - (sx * sx) / k) / (k - 1);
  const vy = (syy - (sy * sy) / k) / (k - 1);
  if (!(vx > 0) || !(vy > 0)) return NaN;
  return cov / Math.sqrt(vx * vy);
}

export function rank(xs: number[]): number[] {
  const indexed = xs
    .map((v, i) => ({ v, i }))
    .filter((p) => Number.isFinite(p.v))
    .sort((a, b) => a.v - b.v);

  const ranks = new Array(xs.length).fill(NaN);
  let i = 0;
  while (i < indexed.length) {
    let j = i + 1;
    while (j < indexed.length && indexed[j].v === indexed[i].v) j++;
    const avgRank = (i + 1 + j) / 2; // 1-indexed ranks averaged for ties
    for (let k = i; k < j; k++) ranks[indexed[k].i] = avgRank;
    i = j;
  }
  return ranks;
}

export function spearmanCorr(x: number[], y: number[]): number {
  return pearsonCorr(rank(x), rank(y));
}

export function correlationMatrix(series: number[][], method: "pearson" | "spearman"): number[][] {
  const n = series.length;
  const out: number[][] = Array.from({ length: n }, () => new Array(n).fill(NaN));
  for (let i = 0; i < n; i++) {
    out[i][i] = 1;
    for (let j = i + 1; j < n; j++) {
      const c = method === "spearman" ? spearmanCorr(series[i], series[j]) : pearsonCorr(series[i], series[j]);
      out[i][j] = c;
      out[j][i] = c;
    }
  }
  return out;
}

export function rollingCorrelation(x: number[], y: number[], window: number, method: "pearson" | "spearman" = "pearson"): number[] {
  const n = Math.min(x.length, y.length);
  const w = Math.max(2, Math.floor(window));
  const out = new Array(n).fill(NaN);
  const corr = method === "spearman" ? spearmanCorr : pearsonCorr;
  for (let i = w - 1; i < n; i++) {
    const xs = x.slice(i - w + 1, i + 1);
    const ys = y.slice(i - w + 1, i + 1);
    out[i] = corr(xs, ys);
  }
  return out;
}

export function crossCorrelationByLag(x: number[], y: number[], maxLag: number, method: "pearson" | "spearman"): Array<{ lag: number; corr: number }> {
  const n = Math.min(x.length, y.length);
  const L = Math.max(1, Math.floor(maxLag));
  const corr = method === "spearman" ? spearmanCorr : pearsonCorr;
  const out: Array<{ lag: number; corr: number }> = [];
  for (let lag = -L; lag <= L; lag++) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let t = 0; t < n; t++) {
      const j = t + lag;
      if (j < 0 || j >= n) continue;
      xs.push(x[t]);
      ys.push(y[j]);
    }
    out.push({ lag, corr: corr(xs, ys) });
  }
  return out;
}

// --- distributions (for p-values) ---

// Lanczos approximation for log-gamma.
export function logGamma(z: number): number {
  const p = [
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    // Reflection formula
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < p.length; i++) x += p[i] / (z + i + 1);
  const t = z + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(x: number, a: number, b: number): number {
  const maxIter = 200;
  const eps = 3e-14;
  const fpmin = 1e-30;

  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (!(x >= 0 && x <= 1)) return NaN;
  if (x === 0) return 0;
  if (x === 1) return 1;
  const lbeta = logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const bt = Math.exp(lbeta);
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(x, a, b)) / a;
  }
  return 1 - (bt * betacf(1 - x, b, a)) / b;
}

export function studentTCdf(t: number, df: number): number {
  if (!Number.isFinite(t) || !Number.isFinite(df) || df <= 0) return NaN;
  const x = df / (df + t * t);
  const a = df / 2;
  const b = 0.5;
  const ib = regularizedIncompleteBeta(x, a, b);
  if (!Number.isFinite(ib)) return NaN;
  if (t >= 0) return 1 - 0.5 * ib;
  return 0.5 * ib;
}

export function fCdf(x: number, d1: number, d2: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(d1) || !Number.isFinite(d2) || d1 <= 0 || d2 <= 0) return NaN;
  if (x <= 0) return 0;
  const z = (d1 * x) / (d1 * x + d2);
  return regularizedIncompleteBeta(z, d1 / 2, d2 / 2);
}

export function twoSidedPValueFromT(t: number, df: number): number {
  const cdf = studentTCdf(t, df);
  if (!Number.isFinite(cdf)) return NaN;
  const p = 2 * Math.min(cdf, 1 - cdf);
  return Math.max(0, Math.min(1, p));
}

export function upperTailPValueFromF(f: number, d1: number, d2: number): number {
  const cdf = fCdf(f, d1, d2);
  if (!Number.isFinite(cdf)) return NaN;
  const p = 1 - cdf;
  return Math.max(0, Math.min(1, p));
}

// --- OLS + HAC ---

export type OlsResult = {
  beta: number[];
  se: number[];
  tStat: number[];
  pValue: number[];
  r2: number;
  n: number;
  k: number;
  X: number[][];
  y: number[];
  residuals: number[];
  sse: number;
  sigma2: number;
  xtxInv: number[][];
};

function transpose(A: number[][]): number[][] {
  const m = A.length;
  const n = A[0]?.length ?? 0;
  const out = Array.from({ length: n }, () => new Array(m).fill(0));
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) out[j][i] = A[i][j];
  return out;
}

function matMul(A: number[][], B: number[][]): number[][] {
  const m = A.length;
  const n = B[0]?.length ?? 0;
  const p = B.length;
  const out = Array.from({ length: m }, () => new Array(n).fill(0));
  for (let i = 0; i < m; i++) {
    for (let k = 0; k < p; k++) {
      const aik = A[i][k];
      for (let j = 0; j < n; j++) out[i][j] += aik * B[k][j];
    }
  }
  return out;
}

function matVecMul(A: number[][], x: number[]): number[] {
  const m = A.length;
  const n = A[0]?.length ?? 0;
  const out = new Array(m).fill(0);
  for (let i = 0; i < m; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) s += A[i][j] * x[j];
    out[i] = s;
  }
  return out;
}

function identity(n: number): number[][] {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
}

export function invertMatrix(A: number[][]): number[][] {
  const n = A.length;
  const M = A.map((r) => [...r]);
  const I = identity(n);

  for (let i = 0; i < n; i++) {
    // pivot
    let maxRow = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[maxRow][i])) maxRow = r;
    }
    if (Math.abs(M[maxRow][i]) < 1e-12) throw new Error("Singular matrix");
    if (maxRow !== i) {
      [M[i], M[maxRow]] = [M[maxRow], M[i]];
      [I[i], I[maxRow]] = [I[maxRow], I[i]];
    }

    const pivot = M[i][i];
    for (let j = 0; j < n; j++) {
      M[i][j] /= pivot;
      I[i][j] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = M[r][i];
      for (let j = 0; j < n; j++) {
        M[r][j] -= factor * M[i][j];
        I[r][j] -= factor * I[i][j];
      }
    }
  }
  return I;
}

export function ols(X: number[][], y: number[]): OlsResult {
  const n = y.length;
  const k = X[0]?.length ?? 0;
  if (n === 0 || k === 0) throw new Error("Empty regression inputs");
  if (X.length !== n) throw new Error("X/y length mismatch");

  // Filter non-finite rows
  const Xf: number[][] = [];
  const yf: number[] = [];
  for (let i = 0; i < n; i++) {
    const row = X[i];
    const yi = y[i];
    if (!Number.isFinite(yi)) continue;
    let ok = true;
    for (const v of row) if (!Number.isFinite(v)) ok = false;
    if (!ok) continue;
    Xf.push(row);
    yf.push(yi);
  }
  const nf = yf.length;
  if (nf < k + 2) throw new Error("Not enough observations");

  const Xt = transpose(Xf);
  const XtX = matMul(Xt, Xf);
  const XtXInv = invertMatrix(XtX);
  const Xty = matVecMul(Xt, yf);
  const beta = matVecMul(XtXInv, Xty);

  const yhat = matVecMul(Xf, beta);
  const residuals = yf.map((yi, i) => yi - yhat[i]);
  const sse = residuals.reduce((s, e) => s + e * e, 0);
  const mu = mean(yf);
  const sst = yf.reduce((s, yi) => s + (yi - mu) * (yi - mu), 0);
  const r2 = sst > 0 ? 1 - sse / sst : NaN;

  const sigma2 = sse / (nf - k);
  const se = beta.map((_, j) => Math.sqrt(Math.max(0, sigma2 * XtXInv[j][j])));
  const tStat = beta.map((b, j) => (se[j] > 0 ? b / se[j] : NaN));
  const df = nf - k;
  const pValue = tStat.map((t) => twoSidedPValueFromT(t, df));

  return { beta, se, tStat, pValue, r2, n: nf, k, X: Xf, y: yf, residuals, sse, sigma2, xtxInv: XtXInv };
}

export function neweyWestCov(X: number[][], residuals: number[], maxLag: number): number[][] {
  const n = residuals.length;
  const k = X[0]?.length ?? 0;
  const L = Math.max(0, Math.floor(maxLag));
  const Xt = transpose(X);
  const XtX = matMul(Xt, X);
  const XtXInv = invertMatrix(XtX);

  const S = Array.from({ length: k }, () => new Array(k).fill(0));

  const addOuter = (a: number[], b: number[], scale: number) => {
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) {
        S[i][j] += scale * a[i] * b[j];
      }
    }
  };

  // Γ0
  for (let t = 0; t < n; t++) {
    const ut = residuals[t];
    const xt = X[t];
    addOuter(xt, xt, ut * ut);
  }

  for (let l = 1; l <= L; l++) {
    const w = 1 - l / (L + 1);
    for (let t = l; t < n; t++) {
      const ut = residuals[t];
      const ul = residuals[t - l];
      const xt = X[t];
      const xl = X[t - l];
      addOuter(xt, xl, w * ut * ul);
      addOuter(xl, xt, w * ut * ul);
    }
  }

  const temp = matMul(XtXInv, S);
  return matMul(temp, XtXInv);
}

export type RegressionSummary = {
  intercept: number;
  slope: number;
  r2: number;
  tStat: number;
  pValue: number;
  n: number;
  se: number;
  hac?: { tStat: number; pValue: number; se: number };
};

export function simpleRegression(x: number[], y: number[], hacLag: number | null): RegressionSummary {
  const X = x.map((xi) => [1, xi]);
  const fit = ols(X, y);
  const intercept = fit.beta[0] ?? NaN;
  const slope = fit.beta[1] ?? NaN;
  const tStat = fit.tStat[1] ?? NaN;
  const pValue = fit.pValue[1] ?? NaN;
  const se = fit.se[1] ?? NaN;

  const out: RegressionSummary = { intercept, slope, r2: fit.r2, tStat, pValue, n: fit.n, se };
  if (hacLag != null && hacLag >= 1) {
    const cov = neweyWestCov(fit.X, fit.residuals, hacLag);
    const seHac = Math.sqrt(Math.max(0, cov[1]?.[1] ?? NaN));
    const tHac = seHac > 0 ? slope / seHac : NaN;
    out.hac = { se: seHac, tStat: tHac, pValue: twoSidedPValueFromT(tHac, fit.n - fit.k) };
  }
  return out;
}

export type GrangerResult = { lag: number; fStat: number; pValue: number; nObs: number; df2: number };

export function grangerCausality(y: number[], x: number[], maxLag: number): GrangerResult[] {
  const n = Math.min(y.length, x.length);
  const results: GrangerResult[] = [];
  const Lmax = Math.max(1, Math.floor(maxLag));
  for (let L = 1; L <= Lmax; L++) {
    const yDep: number[] = [];
    const XR: number[][] = [];
    const XU: number[][] = [];
    for (let t = L; t < n; t++) {
      const rowR = [1];
      const rowU = [1];
      let ok = Number.isFinite(y[t]);
      for (let i = 1; i <= L; i++) {
        const yLag = y[t - i];
        const xLag = x[t - i];
        rowR.push(yLag);
        rowU.push(yLag);
        rowU.push(xLag);
        if (!Number.isFinite(yLag) || !Number.isFinite(xLag)) ok = false;
      }
      if (!ok) continue;
      yDep.push(y[t]);
      XR.push(rowR);
      XU.push(rowU);
    }
    const nObs = yDep.length;
    const kU = 1 + 2 * L;
    if (nObs < kU + 2) continue;
    const r = ols(XR, yDep);
    const u = ols(XU, yDep);
    const df1 = L;
    const df2 = nObs - kU;
    const num = (r.sse - u.sse) / df1;
    const den = u.sse / df2;
    const fStat = den > 0 ? num / den : NaN;
    const pValue = upperTailPValueFromF(fStat, df1, df2);
    results.push({ lag: L, fStat, pValue, nObs, df2 });
  }
  return results;
}

// --- PCA (top-k via power iteration) ---

export type PcaResult = {
  means: number[];
  stds: number[];
  components: number[][]; // k x p (each is unit vector)
  explainedVarianceRatio: number[]; // length k
  scores: number[][]; // n x k
};

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function norm(a: number[]): number {
  return Math.sqrt(dot(a, a));
}

function scaleVec(a: number[], c: number): number[] {
  return a.map((x) => x * c);
}

function subVec(a: number[], b: number[]): number[] {
  return a.map((x, i) => x - b[i]);
}

function matVec(A: number[][], v: number[]): number[] {
  const out = new Array(A.length).fill(0);
  for (let i = 0; i < A.length; i++) {
    let s = 0;
    for (let j = 0; j < v.length; j++) s += A[i][j] * v[j];
    out[i] = s;
  }
  return out;
}

export function pcaTopK(X: number[][], k = 2, iterations = 200): PcaResult {
  const rows = X.filter((r) => r.every((v) => Number.isFinite(v)));
  const n = rows.length;
  const p = rows[0]?.length ?? 0;
  if (n < 3 || p < 2) throw new Error("Not enough data for PCA");

  const means = new Array(p).fill(0);
  for (let j = 0; j < p; j++) means[j] = mean(rows.map((r) => r[j]));

  const stds = new Array(p).fill(0);
  for (let j = 0; j < p; j++) stds[j] = std(rows.map((r) => r[j]), means[j]);

  const Z = rows.map((r) => r.map((v, j) => (stds[j] > 0 ? (v - means[j]) / stds[j] : 0)));

  // Covariance matrix C = Z^T Z / (n-1)
  const C = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < n; i++) {
    const zi = Z[i];
    for (let a = 0; a < p; a++) {
      for (let b = a; b < p; b++) {
        C[a][b] += zi[a] * zi[b];
      }
    }
  }
  for (let a = 0; a < p; a++) {
    for (let b = a; b < p; b++) {
      const v = C[a][b] / (n - 1);
      C[a][b] = v;
      C[b][a] = v;
    }
  }
  const totalVar = C.reduce((s, row, i) => s + (row[i] ?? 0), 0);
  if (!(totalVar > 0)) throw new Error("Degenerate covariance matrix");

  const components: number[][] = [];
  const eigenvalues: number[] = [];

  let Cwork = C.map((r) => [...r]);
  const kk = Math.max(1, Math.min(k, p));
  for (let comp = 0; comp < kk; comp++) {
    // deterministic-ish init
    let v = Array.from({ length: p }, (_, i) => (i === comp ? 1 : 1 / p));
    let vNorm = norm(v);
    if (vNorm === 0) vNorm = 1;
    v = scaleVec(v, 1 / vNorm);

    for (let it = 0; it < iterations; it++) {
      let w = matVec(Cwork, v);
      // orthogonalize against previous components
      for (const u of components) {
        const proj = dot(w, u);
        w = subVec(w, scaleVec(u, proj));
      }
      const nrm = norm(w);
      if (nrm === 0) break;
      const vNext = scaleVec(w, 1 / nrm);
      const delta = norm(subVec(vNext, v));
      v = vNext;
      if (delta < 1e-10) break;
    }

    const lambda = dot(v, matVec(Cwork, v));
    components.push(v);
    eigenvalues.push(lambda);

    // Deflate: C = C - lambda * v v^T
    for (let a = 0; a < p; a++) {
      for (let b = 0; b < p; b++) {
        Cwork[a][b] -= lambda * v[a] * v[b];
      }
    }
  }

  const explainedVarianceRatio = eigenvalues.map((l) => (Number.isFinite(l) ? l / totalVar : NaN));

  const scores = Z.map((row) => components.map((v) => dot(row, v)));

  return { means, stds, components, explainedVarianceRatio, scores };
}
