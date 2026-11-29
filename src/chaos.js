// The chaos meter: how fast the sensitivity ghost parts from the real system.
//
// The ghost starts a millionth of the system's size away. In a chaotic system the
// gap grows exponentially, Δ(t) ≈ Δ₀·e^(λt), until it's as big as the system; λ is
// the (largest) Lyapunov exponent and 1/λ the Lyapunov time, the time over which
// errors grow e-fold. In a regular system the gap grows only like a power of time
// (typically ∝ t). The fit below tells the two apart by which describes the data
// better. Pure (no DOM), for the tests.

// The exponential phase is measured between these gaps (as fractions of the system's
// size): above the starting nudge (1e-6), and below saturation.
export const FIT_LOW = 1e-5;
export const FIT_HIGH = 1e-2;
const MIN_DECADES = 1.5; // the window must span at least this much growth
const MIN_SAMPLES = 8;
const SKIP = 30;          // steps (0.5 s at 1×) ignored at the start: the gap's initial transient
const REGULAR_SPAN = 20;  // call it regular only once the run is this many times longer than SKIP
const MAX_SAMPLES = 4000;

// Samples of the gap, as (t, r): t is time since the ghost was seeded (steps), r the
// gap over the system's size.
export class ChaosLog {
    constructor() {
        this.t = [];
        this.r = [];
        this.final = null; // a chaotic verdict whose window has closed (see lyapunovFit)
    }

    // Adds a sample if it's later than the last one (time can run backwards: see trim).
    add(t, r) {
        const n = this.t.length;
        if (!(r > 0) || (n && t <= this.t[n - 1])) return;
        this.t.push(t);
        this.r.push(r);
        if (this.t.length > MAX_SAMPLES) {
            // Halve the resolution: keep every other sample, so a long run stays bounded.
            this.t = this.t.filter((_, i) => i % 2 === 0);
            this.r = this.r.filter((_, i) => i % 2 === 0);
        }
    }

    // Drops samples later than t (the run was reversed past them).
    trim(t) {
        let n = this.t.length;
        while (n && this.t[n - 1] > t) n--;
        this.t.length = n;
        this.r.length = n;
        if (this.final && this.final.t1 > t) this.final = null;
    }

    get length() {
        return this.t.length;
    }
}

// Least-squares line y = a + b·x; returns { a, b, rss } (rss: residual sum of squares).
function line(xs, ys) {
    const n = xs.length;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) {
        sx += xs[i];
        sy += ys[i];
        sxx += xs[i] * xs[i];
        sxy += xs[i] * ys[i];
    }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    const a = (sy - b * sx) / n;
    let rss = 0;
    for (let i = 0; i < n; i++) rss += (ys[i] - a - b * xs[i]) ** 2;
    return { a, b, rss };
}

// Fits the gap's growth. Returns one of:
//   { kind: 'measuring' }  too early to tell
//   { kind: 'chaotic', lambda, lyapunovTime, t0, t1, a }  ln r ≈ a + λ·t on [t0, t1]
//   { kind: 'regular', power, t0, t1, a }  ln r ≈ a + power·ln t on [t0, t1], so far
//   { kind: 'saturated' }  the copies have fully parted, without a clean exponential phase
// lambda is per step and lyapunovTime in steps.
//
// Chaotic: within the window where the gap grows from FIT_LOW to FIT_HIGH, it grows by
// at least MIN_DECADES and an exponential fits better than a power of t (the fits'
// residuals are the quality test). λ is the average growth rate across the window,
// ln(r_end / r_start) / (t_end − t_start): growth often comes in bursts at close
// encounters, and a least-squares slope through a burst depends on how densely it was
// sampled (i.e. on the time speed), while the end-to-end rate doesn't. Once the window
// has reached FIT_HIGH the verdict is final, and kept (see ChaosLog.final).
// Regular: the run has lasted REGULAR_SPAN times longer than its first measured moment,
// the gap hasn't saturated, and a power of t fits better than an exponential.
export function lyapunovFit(log) {
    if (log.final) return log.final;
    const { t, r } = log;
    const first = t.findIndex((x) => x >= SKIP);
    if (first < 0) return { kind: 'measuring' };

    const saturated = r.findIndex((x, i) => i >= first && x >= FIT_HIGH);
    const end = saturated < 0 ? r.length - 1 : saturated;
    const start = r.findIndex((x, i) => i >= first && x >= FIT_LOW);
    if (start >= 0 && end - start + 1 >= MIN_SAMPLES && Math.log10(r[end] / r[start]) >= MIN_DECADES) {
        const ts = t.slice(start, end + 1);
        const lr = r.slice(start, end + 1).map(Math.log);
        const exp = line(ts, lr);               // ln r = a + λ t
        const pow = line(ts.map(Math.log), lr); // ln r = a + p ln t
        if (exp.rss <= pow.rss) {
            const lambda = (lr.at(-1) - lr[0]) / (ts.at(-1) - ts[0]);
            const fit = { kind: 'chaotic', lambda, lyapunovTime: 1 / lambda, a: lr[0] - lambda * ts[0], t0: ts[0], t1: ts.at(-1) };
            if (saturated >= 0) log.final = fit;
            return fit;
        }
    }
    if (saturated >= 0) return { kind: 'saturated' };
    if (end - first + 1 < MIN_SAMPLES || t[end] / t[first] < REGULAR_SPAN) return { kind: 'measuring' };
    const ts = t.slice(first, end + 1);
    const lr = r.slice(first, end + 1).map(Math.log);
    const pow = line(ts.map(Math.log), lr);
    if (line(ts, lr).rss < pow.rss) return { kind: 'measuring' }; // looks exponential, not far enough yet
    return { kind: 'regular', power: pow.b, a: pow.a, t0: ts[0], t1: ts.at(-1) };
}
