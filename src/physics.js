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

// Physical radius from constant density: volume ∝ mass, so radius ∝ mass^(1/3).
// Used for collisions; render.js draws small bodies bigger so they stay visible.
export function radiusFor(mass, params = SIM) {
    return params.radiusScale * Math.cbrt(mass);
}

export class Body {
    constructor(mass, position, velocity, color = 'white', isBlackHole = false) {
        this.mass = mass;
        this.position = position;
        this.velocity = velocity;
        this.color = color;
        this.isBlackHole = isBlackHole;
        this.radius = radiusFor(mass);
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
        this.radius = radiusFor(this.mass);
    }
}

// Sets each body's acceleration from Plummer-softened gravity.
// Each pair is visited once and gets equal and opposite forces, so momentum is exact.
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
            const r2 = dx * dx + dy * dy + eps2;
            const s = params.G / (r2 * Math.sqrt(r2)); // G / (r² + ε²)^(3/2)
            ax[i] += s * bj.mass * dx;
            ay[i] += s * bj.mass * dy;
            ax[j] -= s * bi.mass * dx;
            ay[j] -= s * bi.mass * dy;
        }
    }
    for (let i = 0; i < n; i++) bodies[i].acceleration = new Vector(ax[i], ay[i]);
}

// How many substeps the next step needs. The shortest pairwise dynamical time,
// √(r³ / G(m₁+m₂)), sets the scale: wide orbits get 1, close passes get more.
export function substepCount(bodies, params = SIM) {
    let minTime = Infinity;
    const eps2 = params.softening ** 2;
    for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
            const d = bodies[i].position.subtract(bodies[j].position);
            const r2 = d.x * d.x + d.y * d.y + eps2;
            const t = Math.sqrt((r2 * Math.sqrt(r2)) / (params.G * (bodies[i].mass + bodies[j].mass)));
            if (t < minTime) minTime = t;
        }
    }
    const n = Math.ceil(params.dt / (params.substepAccuracy * minTime));
    return Math.min(Math.max(n, 1), params.maxSubsteps);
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
            if (distance < body1.radius + body2.radius) {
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

// One leapfrog (kick-drift-kick) substep of length h, then collisions.
function substep(bodies, h, params) {
    for (const b of bodies) {
        b.velocity = b.velocity.add(b.acceleration.multiply(h / 2));
        b.position = b.position.add(b.velocity.multiply(h));
    }
    computeAccelerations(bodies, params);
    for (const b of bodies) {
        b.velocity = b.velocity.add(b.acceleration.multiply(h / 2));
    }
    const survivors = resolveCollisions(bodies);
    if (survivors.length !== bodies.length) computeAccelerations(survivors, params);
    return survivors;
}

// One step of length params.dt, split into adaptive substeps. Returns the surviving
// bodies and how many substeps were used (shown in the diagnostics panel).
export function step(bodies, params = SIM) {
    // Recompute first: bodies may be new, merged or dragged since the last step.
    computeAccelerations(bodies, params);
    const n = substepCount(bodies, params);
    const h = params.dt / n;
    let survivors = bodies;
    for (let k = 0; k < n; k++) survivors = substep(survivors, h, params);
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

// Kinetic plus potential energy. The potential −G·m₁·m₂ / √(r² + ε²) is the one
// the softened force derives from, so in the absence of merges this is conserved.
export function totalEnergy(bodies, params = SIM) {
    let kinetic = 0;
    let potential = 0;
    const eps2 = params.softening ** 2;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        kinetic += 0.5 * b.mass * (b.velocity.x ** 2 + b.velocity.y ** 2);
        for (let j = i + 1; j < bodies.length; j++) {
            const d = b.position.subtract(bodies[j].position);
            potential -= (params.G * b.mass * bodies[j].mass) / Math.sqrt(d.x * d.x + d.y * d.y + eps2);
        }
    }
    return kinetic + potential;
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
