// Massless test particles: they feel every body's gravity but pull on nothing, so a
// substep costs O(particles × bodies) instead of O(N²), and thousands are cheap.
// Used for merge debris, tidally disrupted planets, and (Stage 4d) particle presets.
//
// Storage is structure-of-arrays (one typed array per field), which keeps the inner
// loops tight. physics.js's step() drives a Particles object through four hooks,
// called alongside the bodies' own leapfrog: accelerate, kick, drift, absorb.
// No DOM access, so it runs in Node for the tests.
import { SIM } from './config.js';

export const MAX_PARTICLES = 20000;
const ROCHE_FACTOR = 2.44; // fluid-body Roche limit: d = 2.44 · R · (M/m)^(1/3)
const DISRUPT_MASS_RATIO = 10; // only a body at least this much heavier can shred another

export class Particles {
    constructor() {
        this.count = 0;
        this.capacity = 0;
        this.palette = [];         // CSS colours; particles store an index into it
        this.paletteIndex = new Map();
        this.tidal = true;         // whether close passes shred planets (see disrupt)
        this.grow(1024);
    }

    grow(capacity) {
        const copy = (Type, old) => {
            const a = new Type(capacity);
            if (old) a.set(old.subarray(0, this.count));
            return a;
        };
        for (const k of ['x', 'y', 'vx', 'vy', 'ax', 'ay']) this[k] = copy(Float64Array, this[k]);
        this.life = copy(Float32Array, this.life);   // steps left; Infinity for permanent
        this.maxLife = copy(Float32Array, this.maxLife);
        this.color = copy(Uint8Array, this.color);
        this.capacity = capacity;
    }

    colorIndex(css) {
        let i = this.paletteIndex.get(css);
        if (i === undefined) {
            if (this.palette.length === 256) return 0; // palette full: reuse the first
            i = this.palette.length;
            this.palette.push(css);
            this.paletteIndex.set(css, i);
        }
        return i;
    }

    // Adds a particle; returns false (and adds nothing) at the MAX_PARTICLES cap.
    add(x, y, vx, vy, css, life = Infinity) {
        if (this.count >= MAX_PARTICLES) return false;
        if (this.count === this.capacity) this.grow(Math.min(this.capacity * 2, MAX_PARTICLES));
        const i = this.count++;
        this.x[i] = x;
        this.y[i] = y;
        this.vx[i] = vx;
        this.vy[i] = vy;
        this.ax[i] = 0;
        this.ay[i] = 0;
        this.life[i] = life;
        this.maxLife[i] = life;
        this.color[i] = this.colorIndex(css);
        return true;
    }

    // Removes particle i by moving the last one into its slot (order doesn't matter).
    remove(i) {
        const last = --this.count;
        if (i === last) return;
        for (const k of ['x', 'y', 'vx', 'vy', 'ax', 'ay', 'life', 'maxLife', 'color']) this[k][i] = this[k][last];
    }

    // Empties the store, and the palette too, so colours picked over a long session
    // never fill its 256 slots.
    clear() {
        this.count = 0;
        this.palette = [];
        this.paletteIndex = new Map();
    }

    // Gravity from every body, with the same softened (and, in relativistic mode,
    // Paczyński–Wiita) potential the bodies use: a particle is an ordinary body of
    // negligible mass.
    accelerate(bodies, params = SIM) {
        const eps2 = params.softening ** 2;
        const n = this.count;
        const { x, y, ax, ay } = this;
        ax.fill(0, 0, n);
        ay.fill(0, 0, n);
        for (const b of bodies) {
            const bx = b.position.x;
            const by = b.position.y;
            const gm = params.G * b.mass;
            const rs = params.relativistic && b.isBlackHole ? b.radius : 0;
            for (let i = 0; i < n; i++) {
                const dx = bx - x[i];
                const dy = by - y[i];
                const r = Math.sqrt(dx * dx + dy * dy);
                if (r === 0) continue;
                const q = r > rs ? r - rs : 0;
                const q2 = q * q + eps2;
                const s = (gm * q) / (q2 * Math.sqrt(q2) * r);
                ax[i] += s * dx;
                ay[i] += s * dy;
            }
        }
    }

    kick(h) {
        const { vx, vy, ax, ay } = this;
        for (let i = 0; i < this.count; i++) {
            vx[i] += ax[i] * h;
            vy[i] += ay[i] * h;
        }
    }

    drift(h) {
        const { x, y, vx, vy, life } = this;
        const dt = Math.abs(h); // debris ages the same whichever way time runs
        for (let i = 0; i < this.count; i++) {
            x[i] += vx[i] * h;
            y[i] += vy[i] * h;
            life[i] -= dt;
        }
    }

    // Removes particles that hit a body (an ordinary body's surface, or a black
    // hole's horizon) or whose lifetime ran out.
    absorb(bodies) {
        const { x, y, life } = this;
        for (let i = this.count - 1; i >= 0; i--) {
            let gone = life[i] <= 0;
            for (let k = 0; !gone && k < bodies.length; k++) {
                const b = bodies[k];
                const dx = b.position.x - x[i];
                const dy = b.position.y - y[i];
                gone = dx * dx + dy * dy < b.radius * b.radius;
            }
            if (gone) this.remove(i);
        }
    }

    // Tidal disruption: a planet (not a star or black hole) inside the Roche limit of a
    // body at least 10× heavier breaks up into particles carrying its velocity. The
    // particles are massless, so its mass leaves the dynamics. Returns the bodies that
    // remain (the same array if nothing was disrupted).
    disrupt(bodies) {
        if (!this.tidal) return bodies;
        let survivors = bodies;
        for (const b of bodies) {
            if (b.isStar || b.isBlackHole) continue;
            const by = disruptor(b, survivors); // a planet shredded just now can't shred another
            if (!by) continue;
            shred(this, b);
            survivors = survivors.filter((s) => s !== b);
            (this.disrupted ??= []).push({ body: b, by });
        }
        return survivors;
    }

    // Disruptions since the last call ({ body, by } each), for effects and readouts.
    takeDisrupted() {
        const list = this.disrupted ?? [];
        this.disrupted = [];
        return list;
    }
}

// The Roche limit of `body` around `primary`. For a fluid body of radius R and
// mass m: d = 2.44 · R · (M/m)^(1/3).
export function rocheLimit(body, primary) {
    return ROCHE_FACTOR * body.radius * Math.cbrt(primary.mass / body.mass);
}

// The heavier body (by at least DISRUPT_MASS_RATIO) whose Roche limit `body` is
// inside, or null.
export function disruptor(body, bodies) {
    for (const p of bodies) {
        if (p === body || p.mass < DISRUPT_MASS_RATIO * body.mass) continue;
        const d = Math.hypot(p.position.x - body.position.x, p.position.y - body.position.y);
        if (d < rocheLimit(body, p)) return p;
    }
    return null;
}

// Small deterministic PRNG (mulberry32), so debris looks the same on every run.
export function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Replaces a body with a cloud of particles spread over a disc a few times its
// radius, each moving with the body. Tidal forces do the rest: the near side falls
// ahead and the far side lags, so the cloud stretches into a stream.
function shred(particles, body) {
    const rand = rng(Math.round(body.mass * 1000 + body.position.x * 7 + body.position.y * 13));
    const n = Math.round(Math.min(400, 120 + 40 * Math.cbrt(body.mass)));
    const spread = Math.max(body.radius * 3, 4);
    const color = body.color;
    for (let i = 0; i < n; i++) {
        const r = spread * Math.sqrt(rand());
        const a = rand() * Math.PI * 2;
        particles.add(body.position.x + r * Math.cos(a), body.position.y + r * Math.sin(a),
            body.velocity.x, body.velocity.y, color);
    }
}

// Debris from a collision: a spray from the absorber's surface, at the point facing
// the body it absorbed, moving outwards at 88–102% of the escape speed. Escape speed
// from a surface is high here (~22 for the sun, 6× orbital speed): slower debris falls
// back within ~0.3 s and faster debris leaves the screen as quickly, but near escape
// speed it arcs out to 5–50 radii over a second or two and falls back, a visible
// fountain. Most falls back; the rest drifts off and fades over its lifetime.
// Cosmetic: the merged body keeps all the mass.
// color: the debris colour (the absorbed body's drawn colour; stars are drawn by
// temperature, not body.color).
export function sprayDebris(particles, absorber, absorbed, params = SIM, seed = 1, color = absorbed.color) {
    if (absorber.isBlackHole) return; // nothing comes back out of a horizon
    const rand = rng(seed);
    let ux = absorbed.position.x - absorber.position.x;
    let uy = absorbed.position.y - absorber.position.y;
    const len = Math.hypot(ux, uy) || 1;
    ux /= len;
    uy /= len;
    const R = absorber.radius * 1.15;
    const escape = Math.sqrt((2 * params.G * absorber.mass) / absorber.radius);
    const n = Math.round(Math.min(90, 40 + 10 * Math.cbrt(absorbed.mass)));
    for (let i = 0; i < n; i++) {
        // Within ±70° of the impact direction.
        const a = Math.atan2(uy, ux) + (rand() - 0.5) * 2.4;
        const speed = escape * (0.88 + 0.14 * rand());
        const cx = Math.cos(a);
        const cy = Math.sin(a);
        particles.add(absorber.position.x + cx * R, absorber.position.y + cy * R,
            absorber.velocity.x + cx * speed, absorber.velocity.y + cy * speed,
            color, 300 + 500 * rand());
    }
}
