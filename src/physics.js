// Pure simulation core: vectors, bodies, forces, collisions, diagnostics.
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

    get direction() {
        return Math.atan2(this.y, this.x);
    }
}

// log(mass) radius with a floor, so light bodies stay visible and can collide.
export function radiusFor(mass, isBlackHole) {
    const r = Math.max(Math.log(mass), SIM.minRadius);
    return isBlackHole ? r * 2 : r;
}

export class Body {
    constructor(mass, position, velocity, color = 'white', isBlackHole = false) {
        this.mass = mass;
        this.position = position;
        this.velocity = velocity;
        this.color = color;
        this.isBlackHole = isBlackHole;
        this.radius = radiusFor(mass, isBlackHole);
    }

    applyForce(force, dt = SIM.dt) {
        const acceleration = force.multiply(1 / this.mass);
        this.velocity = this.velocity.add(acceleration.multiply(dt));
    }

    // A simple inelastic collision: mass and momentum are conserved,
    // the absorbing body keeps its position.
    merge(other) {
        const newMass = this.mass + other.mass;
        this.velocity = this.velocity.multiply(this.mass)
            .add(other.velocity.multiply(other.mass))
            .multiply(1 / newMass);
        this.mass = newMass;
        if (other.isBlackHole) {
            this.isBlackHole = true;
            this.color = 'black';
        }
        this.radius = radiusFor(this.mass, this.isBlackHole);
    }
}

// Force on body1 due to body2.
export function gravitationalForce(body1, body2, params = SIM) {
    const r = body2.position.subtract(body1.position);
    let distance = r.magnitude;
    if (distance < params.minDistance) distance = params.minDistance;
    const forceMagnitude = (params.G * body1.mass * body2.mass) / (distance * distance);
    const forceDirection = r.multiply(1 / distance);
    return forceDirection.multiply(forceMagnitude);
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

export function applyGravity(bodies, params = SIM) {
    for (let i = 0; i < bodies.length; i++) {
        for (let j = 0; j < bodies.length; j++) {
            if (i !== j) {
                bodies[i].applyForce(gravitationalForce(bodies[i], bodies[j], params), params.dt);
            }
        }
    }
}

export function drift(bodies, dt = SIM.dt) {
    for (const body of bodies) {
        body.position = body.position.add(body.velocity.multiply(dt));
    }
}

// One simulation step: collisions, then velocity update from gravity, then position
// update (semi-implicit Euler). Returns the surviving bodies.
export function step(bodies, params = SIM) {
    const survivors = resolveCollisions(bodies);
    applyGravity(survivors, params);
    drift(survivors, params.dt);
    return survivors;
}

// --- Diagnostics: conserved quantities, for tests now and an on-screen panel later ---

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

// Kinetic plus potential energy, using the same distance clamp as the force.
export function totalEnergy(bodies, params = SIM) {
    let kinetic = 0;
    let potential = 0;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        kinetic += 0.5 * b.mass * (b.velocity.x ** 2 + b.velocity.y ** 2);
        for (let j = i + 1; j < bodies.length; j++) {
            const d = Math.max(b.position.subtract(bodies[j].position).magnitude, params.minDistance);
            potential -= (params.G * b.mass * bodies[j].mass) / d;
        }
    }
    return kinetic + potential;
}
