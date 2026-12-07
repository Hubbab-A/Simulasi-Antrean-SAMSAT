/**
 * Seeded PRNG (mulberry32) dan utilitas distribusi probabilitas.
 * Tidak menggunakan Math.random sama sekali agar deterministik dan mendukung CRN.
 */

export type RNG = () => number;

/**
 * Mulberry32 32-bit PRNG. Mengembalikan nilai uniform pada [0, 1).
 */
export function mulberry32(seed: number): RNG {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Menghasilkan seed turunan yang independen per aliran acak menggunakan bit-mixing SplitMix32.
 */
export function deriveStreamSeed(baseSeed: number, streamIndex: number): number {
  let x = (Math.imul(baseSeed | 0, 0x9e3779b1) ^ Math.imul((streamIndex + 1) | 0, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

export interface RandomStreams {
  /** (a) Kandidat kedatangan dan thinning */
  arrivals: RNG;
  /** (b) Durasi layanan */
  service: RNG;
  /** (c) Kelengkapan berkas */
  completeness: RNG;
  /** (d) Kondisi awal N0 */
  initialQueue: RNG;
}

export function createRandomStreams(seed: number): RandomStreams {
  return {
    arrivals: mulberry32(deriveStreamSeed(seed, 0)),
    service: mulberry32(deriveStreamSeed(seed, 1)),
    completeness: mulberry32(deriveStreamSeed(seed, 2)),
    initialQueue: mulberry32(deriveStreamSeed(seed, 3)),
  };
}

/**
 * Sampel variabel acak Uniform(0, 1) yang dijamin > 0 untuk logaritma aman.
 */
function nextPositiveUniform(rng: RNG): number {
  let u = rng();
  while (u <= 1e-15) {
    u = rng();
  }
  return u;
}

/**
 * Sampel distribusi Eksponensial dengan laju ratePerMinute (> 0).
 */
export function sampleExponential(rng: RNG, ratePerMinute: number): number {
  const u = nextPositiveUniform(rng);
  return -Math.log(u) / ratePerMinute;
}

/**
 * Sampel distribusi Poisson(mean) menggunakan algoritma Knuth.
 */
export function samplePoisson(rng: RNG, mean: number): number {
  if (mean <= 0) return 0;
  const L = Math.exp(-mean);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rng();
  } while (p > L);
  return k - 1;
}

/**
 * Sampel Normal standar N(0, 1) menggunakan transformasi Box-Muller.
 */
export function sampleStandardNormal(rng: RNG): number {
  const u1 = nextPositiveUniform(rng);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Menghitung parameter mu dan sigma log-normal dari mean dan koefisien variasi (CV).
 * sigma^2 = ln(1 + CV^2), mu = ln(mean) - sigma^2 / 2
 */
export function computeLogNormalParams(mean: number, cv: number): { mu: number; sigma: number } {
  const sigma2 = Math.log(1 + cv * cv);
  const sigma = Math.sqrt(sigma2);
  const mu = Math.log(mean) - sigma2 / 2;
  return { mu, sigma };
}

/**
 * Sampel distribusi Log-Normal dari mean dan koefisien variasi (CV).
 */
export function sampleLogNormal(rng: RNG, mean: number, cv: number): number {
  if (mean <= 0) return 0;
  const { mu, sigma } = computeLogNormalParams(mean, cv);
  const z = sampleStandardNormal(rng);
  return Math.exp(mu + sigma * z);
}
