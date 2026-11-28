// Pure simulation core: vectors, bodies, forces, integration, collisions, diagnostics.
// No DOM access, so it runs in Node for the tests in tests/.
import { SIM } from './config.js';

export class Vector {
    constructor(x, y) {
        this.x = x;
        this.y = y;
    }

    add(v) {
        return new Vector(this.x + v.x, this.y + v.y);
    }

    subtract(v) {
        return new Vector(this.x - v.x, this.y - v.y);
    }

    multiply(s) {
        return new Vector(this.x * s, this.y * s);
    }

    get magnitude() {
        return Math.sqrt(this.x ** 2 + this.y ** 2);
    }
}

// Physical radius, used for collisions; render.js draws small bodies bigger so they
// stay visible. Ordinary bodies have constant density, so radius ∝ mass^(1/3).
// A black hole's radius is its event horizon, the Schwarzschild radius 2GM/c².
export function radiusFor(mass, isBlackHole = false, params = SIM) {
    if (isBlackHole) return (2 * params.G * mass) / params.c ** 2;
    return params.radiusScale * Math.cbrt(mass);
}

// Horizon radius r_s used in the Paczyński–Wiita potential for a pair, or 0 for plain
// Newtonian gravity. Applies only in relativistic mode, and only to a black hole paired
// with an ordinary body (PW models a light body near one hole; hole–hole pairs stay
// Newtonian).
function pairHorizon(a, b, params) {
    if (!params.relativistic || a.isBlackHole === b.isBlackHole) return 0;
    return a.isBlackHole ? a.radius : b.radius;
}

// The one potential everything derives from:  Φ = −G·m₁·m₂ / √((r − r_s)² + ε²)
// r_s = 0 gives Plummer-softened Newtonian gravity; r_s > 0 gives Paczyński–Wiita
// (−GMm / (r − r_s)), softened the same way. Inside the horizon the pull is cut to
// zero rather than reversing; the body is absorbed there anyway. Because of the
// softening, the PW pull peaks about ε/√2 outside the horizon and fades to zero at
// it. Force and potential stay continuous, and an infalling body carries enough
// momentum to cross.
const effectiveDistance = (r, rs) => Math.max(r - rs, 0);

export class Body {
    constructor(mass, position, velocity, color = 'white', isBlackHole = false) {
        this.mass = mass;
        this.position = position;
        this.velocity = velocity;
        this.color = color;
        this.isBlackHole = isBlackHole;
        this.radius = radiusFor(mass, isBlackHole);
        this.acceleration = new Vector(0, 0); // filled in by computeAccelerations
    }

    // Perfectly inelastic collision: mass, momentum and centre of mass are conserved.
    merge(other) {
        const newMass = this.mass + other.mass;
        const wThis = this.mass / newMass;
        const wOther = other.mass / newMass;
        this.position = this.position.multiply(wThis).add(other.position.multiply(wOther));
        this.velocity = this.velocity.multiply(wThis).add(other.velocity.multiply(wOther));
        this.mass = newMass;
        if (other.isBlackHole) {
            this.isBlackHole = true;
            this.color = 'black';
        }
        this.radius = radiusFor(this.mass, this.isBlackHole);
    }
}

// Independent copies of bodies (for predictions), keeping the display fields. The
// copy of each body is findable from the original via the returned Map.
export function cloneBodies(bodies) {
    const copies = new Map();
    for (const b of bodies) {
        const c = new Body(b.mass, b.position, b.velocity, b.color, b.isBlackHole);
        c.radius = b.radius;
        c.name = b.name;
        c.isStar = b.isStar;
        c.acceleration = b.acceleration;
        copies.set(b, c);
    }
    return copies;
}

// Sets each body's acceleration from the softened potential above (−dΦ/dr along the
// line between the pair). Each pair is visited once and gets equal and opposite
// forces, so momentum is exact.
export function computeAccelerations(bodies, params = SIM) {
    const n = bodies.length;
    const ax = new Float64Array(n);
    const ay = new Float64Array(n);
    const eps2 = params.softening ** 2;
    for (let i = 0; i < n; i++) {
        const bi = bodies[i];
        for (let j = i + 1; j < n; j++) {
            const bj = bodies[j];
            const dx = bj.position.x - bi.position.x;
            const dy = bj.position.y - bi.position.y;
            const r = Math.sqrt(dx * dx + dy * dy);
            if (r === 0) continue; // coincident: no defined direction, and they merge next
            const x = effectiveDistance(r, pairHorizon(bi, bj, params));
            const q2 = x * x + eps2;
            // |F| / (m_i·m_j) = G·x / (x² + ε²)^(3/2); divide by r to scale (dx, dy) to a unit vector.
            const s = (params.G * x) / (q2 * Math.sqrt(q2) * r);
            ax[i] += s * bj.mass * dx;
            ay[i] += s * bj.mass * dy;
            ax[j] -= s * bi.mass * dx;
            ay[j] -= s * bi.mass * dy;
        }
    }
    for (let i = 0; i < n; i++) bodies[i].acceleration = new Vector(ax[i], ay[i]);
}

// How many substeps the next step needs. The shortest pairwise dynamical time,
// √(q³ / G(m₁+m₂)) with q² = (r − r_s)² + ε², sets the scale: wide orbits get 1,
// close passes (and orbits near a horizon in relativistic mode) get more.
// r is each pair's closest approach during the step, predicted from straight-line
// motion: an encounter that peaks mid-step needs its substeps from the start, and
// the separation at the start alone can miss it entirely.
export function substepCount(bodies, params = SIM) {
    let minTime = Infinity;
    const eps2 = params.softening ** 2;
    const dt = Math.abs(params.dt);
    for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j];
            const rx = b.position.x - a.position.x;
            const ry = b.position.y - a.position.y;
            // Relative velocity in the direction time runs.
            const vx = (b.velocity.x - a.velocity.x) * Math.sign(params.dt);
            const vy = (b.velocity.y - a.velocity.y) * Math.sign(params.dt);
            const v2 = vx * vx + vy * vy;
            const t = v2 > 0 ? Math.min(Math.max(-(rx * vx + ry * vy) / v2, 0), dt) : 0;
            const r = Math.hypot(rx + vx * t, ry + vy * t);
            const x = effectiveDistance(r, pairHorizon(a, b, params));
            const q2 = x * x + eps2;
            const time = Math.sqrt((q2 * Math.sqrt(q2)) / (params.G * (a.mass + b.mass)));
            if (time < minTime) minTime = time;
        }
    }
    const n = Math.ceil(dt / (params.substepAccuracy * minTime));
    return Math.min(Math.max(n, params.minSubsteps ?? 1), params.maxSubsteps);
}

// Distance at which two bodies merge. Ordinary bodies merge when their surfaces touch;
// a body falls into a black hole when its centre crosses the horizon.
function contactDistance(a, b) {
    if (a.isBlackHole && !b.isBlackHole) return a.radius;
    if (b.isBlackHole && !a.isBlackHole) return b.radius;
    return a.radius + b.radius;
}

// Merges touching bodies (the heavier absorbs the lighter) and returns the survivors.
// A body that has been absorbed takes no further part in this step.
export function resolveCollisions(bodies) {
    const removed = new Set();
    for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
            const body1 = bodies[i];
            const body2 = bodies[j];
            if (removed.has(body1) || removed.has(body2)) continue;
            const distance = body1.position.subtract(body2.position).magnitude;
            if (distance < contactDistance(body1, body2)) {
                if (body1.mass > body2.mass) {
                    body1.merge(body2);
                    removed.add(body2);
                } else {
                    body2.merge(body1);
                    removed.add(body1);
                }
            }
        }
    }
    return bodies.filter(body => !removed.has(body));
}

// One leapfrog (kick-drift-kick) substep of length h, then collisions. Test particles
// (if any) take the same kick-drift-kick in step with the bodies, then any that hit
// a body are removed, and planets inside a Roche limit are shredded into particles.
function substep(bodies, h, params, particles) {
    for (const b of bodies) {
        b.velocity = b.velocity.add(b.acceleration.multiply(h / 2));
        b.position = b.position.add(b.velocity.multiply(h));
    }
    particles?.kick(h / 2);
    particles?.drift(h);
    computeAccelerations(bodies, params);
    particles?.accelerate(bodies, params);
    for (const b of bodies) {
        b.velocity = b.velocity.add(b.acceleration.multiply(h / 2));
    }
    particles?.kick(h / 2);
    let survivors = params.collisions === false ? bodies : resolveCollisions(bodies);
    if (particles) {
        survivors = particles.disrupt(survivors);
        particles.absorb(survivors);
    }
    if (survivors.length !== bodies.length) {
        computeAccelerations(survivors, params);
        particles?.accelerate(survivors, params);
    }
    return survivors;
}

// One step of length params.dt, split into adaptive substeps. Returns the surviving
// bodies and how many substeps were used (shown in the diagnostics panel).
//
// A negative dt runs time backwards. Leapfrog is time-symmetric, so a backwards step
// exactly undoes a forwards one (up to rounding) — but only with the same number of
// substeps. The count is chosen from the state at the start of a step, which differs
// between the two directions, so the caller passes the forwards step's count back in
// (`substeps`) to retrace a path exactly. Merges can't be undone either way.
//
// particles: an optional Particles store (particles.js), stepped alongside. Particles
// don't affect the substep count, and their removals can't be undone in reverse.
//
// With params.adaptive, each substep instead picks its own length from the current
// state (see adaptiveSubstep): accurate through the extreme close encounters of the
// exact three-body presets, at the cost of exact time reversal (`substeps` is
// ignored, and reverse playback is approximate).
export function step(bodies, params = SIM, substeps = undefined, particles = null) {
    // Recompute first: bodies may be new, merged or dragged since the last step.
    computeAccelerations(bodies, params);
    particles?.accelerate(bodies, params);
    if (params.adaptive) return adaptiveStep(bodies, params, particles);
    const n = substeps ?? substepCount(bodies, params);
    const h = params.dt / n;
    let survivors = bodies;
    for (let k = 0; k < n; k++) survivors = substep(survivors, h, params, particles);
    return { bodies: survivors, substeps: n };
}

// The shortest timescale in the system right now: per pair, the dynamical time
// √(q³ / G(m₁+m₂)) and the crossing time q / |v_rel|, with q² = (r − r_s)² + ε².
// The crossing time catches fast encounters before the pull peaks.
function shortestTime(bodies, params) {
    let minTime = Infinity;
    const eps2 = params.softening ** 2;
    for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j];
            const r = Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y);
            const x = effectiveDistance(r, pairHorizon(a, b, params));
            const q2 = x * x + eps2;
            const q = Math.sqrt(q2);
            const fall = Math.sqrt((q2 * q) / (params.G * (a.mass + b.mass)));
            const v = Math.hypot(b.velocity.x - a.velocity.x, b.velocity.y - a.velocity.y);
            minTime = Math.min(minTime, fall, v > 0 ? q / v : Infinity);
        }
    }
    return minTime;
}

const MAX_ADAPTIVE_SUBSTEPS = 100000; // a safety net; the Pythagorean preset peaks near 6000

// One step of length params.dt as a run of leapfrog substeps, each as long as
// η × the shortest timescale at its start (and no longer than what's left).
function adaptiveStep(bodies, params, particles) {
    const sign = Math.sign(params.dt);
    let left = Math.abs(params.dt);
    let survivors = bodies;
    let n = 0;
    while (left > 1e-12 && n < MAX_ADAPTIVE_SUBSTEPS) {
        const h = Math.min(left, params.substepAccuracy * shortestTime(survivors, params));
        survivors = substep(survivors, sign * h, params, particles);
        left -= h;
        n++;
    }
    if (left > 1e-12) console.warn(`Adaptive step stopped at ${n} substeps with ${left} of the step left`);
    return { bodies: survivors, substeps: n };
}

// --- Diagnostics: conserved quantities, for tests and the on-screen panel ---

export function totalMomentum(bodies) {
    let p = new Vector(0, 0);
    for (const b of bodies) p = p.add(b.velocity.multiply(b.mass));
    return p;
}

// About the origin (z-component; the simulation is 2D).
export function totalAngularMomentum(bodies) {
    let L = 0;
    for (const b of bodies) {
        L += b.mass * (b.position.x * b.velocity.y - b.position.y * b.velocity.x);
    }
    return L;
}

// Kinetic plus potential energy, using the same potential Φ the force derives from,
// so in the absence of merges this is conserved.
export function totalEnergy(bodies, params = SIM) {
    let kinetic = 0;
    let potential = 0;
    const eps2 = params.softening ** 2;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        kinetic += 0.5 * b.mass * (b.velocity.x ** 2 + b.velocity.y ** 2);
        for (let j = i + 1; j < bodies.length; j++) {
            const x = effectiveDistance(b.position.subtract(bodies[j].position).magnitude,
                pairHorizon(b, bodies[j], params));
            potential -= (params.G * b.mass * bodies[j].mass) / Math.sqrt(x * x + eps2);
        }
    }
    return kinetic + potential;
}

// Gravitational potential per unit mass at a point, as an ordinary (non-hole) test body
// would feel it: Σ −G·m / √((r − r_s)² + ε²), with r_s for black holes in relativistic
// mode. It's the same Φ as in totalEnergy, so overlays show what the bodies feel.
export function potentialAt(x, y, bodies, params = SIM) {
    const eps2 = params.softening ** 2;
    let phi = 0;
    for (const b of bodies) {
        const dx = x - b.position.x;
        const dy = y - b.position.y;
        const r = Math.sqrt(dx * dx + dy * dy); // not Math.hypot: ~3× slower, and this runs ~20k×/frame
        const rs = params.relativistic && b.isBlackHole ? b.radius : 0;
        const q = effectiveDistance(r, rs);
        phi -= (params.G * b.mass) / Math.sqrt(q * q + eps2);
    }
    return phi;
}

export function centreOfMass(bodies) {
    let m = 0;
    let p = new Vector(0, 0);
    let v = new Vector(0, 0);
    for (const b of bodies) {
        m += b.mass;
        p = p.add(b.position.multiply(b.mass));
        v = v.add(b.velocity.multiply(b.mass));
    }
    return { mass: m, position: p.multiply(1 / m), velocity: v.multiply(1 / m) };
}

// --- Orbits ---

// The body pulling hardest on `body` (largest G·m / r²), or null if it's alone.
export function primaryOf(body, bodies) {
    let primary = null;
    let best = 0;
    for (const other of bodies) {
        if (other === body) continue;
        const r2 = (other.position.x - body.position.x) ** 2 + (other.position.y - body.position.y) ** 2;
        const pull = other.mass / Math.max(r2, 1e-12);
        if (pull > best) { best = pull; primary = other; }
    }
    return primary;
}

// Two-body (Keplerian, Newtonian) orbit of `body` relative to its primary: the
// osculating orbit it would follow if every other body vanished. Ignores softening
// and Paczyński–Wiita, which matter only very close in.
// Returns null when alone, else { primary, distance, bound } plus, when bound,
// { semiMajor, eccentricity, period } (period in simulation steps).
export function orbitalElements(body, bodies, params = SIM) {
    const primary = primaryOf(body, bodies);
    if (!primary) return null;
    const rx = body.position.x - primary.position.x;
    const ry = body.position.y - primary.position.y;
    const vx = body.velocity.x - primary.velocity.x;
    const vy = body.velocity.y - primary.velocity.y;
    const r = Math.hypot(rx, ry);
    const v2 = vx * vx + vy * vy;
    const mu = params.G * (body.mass + primary.mass);
    const energy = v2 / 2 - mu / r; // specific orbital energy
    if (!(energy < 0)) return { primary, distance: r, bound: false };
    const semiMajor = -mu / (2 * energy);
    // Eccentricity vector: ((v² − μ/r)·r − (r·v)·v) / μ
    const rv = rx * vx + ry * vy;
    const ex = ((v2 - mu / r) * rx - rv * vx) / mu;
    const ey = ((v2 - mu / r) * ry - rv * vy) / mu;
    return {
        primary,
        distance: r,
        bound: true,
        semiMajor,
        eccentricity: Math.hypot(ex, ey),
        period: 2 * Math.PI * Math.sqrt(semiMajor ** 3 / mu),
    };
}
