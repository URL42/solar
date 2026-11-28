// Builds the initial bodies from the current settings.
import { SIM } from './config.js';
import { Body, Vector, centreOfMass, radiusFor } from './physics.js';

const SUN_MASS = { 1: 5000, 2: 4000, 3: 3000 };
const BLACK_HOLE_FACTOR = 10; // black holes are 10x more massive than the sun they replace
const BINARY_HALF_SEPARATION = 100;
const FIGURE_EIGHT_SCALE = 150;
const SUN_COLORS = ['yellow', 'orange', 'red'];

// settings: { numSuns, planets: [{ color, mass, proximity, shape }], blackHole }
//   shape: launch speed as a multiple of the circular-orbit speed (1 = circular).
// The system is built around the origin, then shifted into its centre-of-mass frame
// so it doesn't drift. Each body gets a display `name`; planets also get `planetIndex`
// (0-based) so UI changes such as colour can find them later, even after merges.
export function createBodies(settings, params = SIM) {
    const { numSuns, planets, blackHole } = settings;
    const { G } = params;
    // Final mass first: every speed below depends on it.
    const m = SUN_MASS[numSuns] * (blackHole ? BLACK_HOLE_FACTOR : 1);

    const suns = [];
    const sun = (position, velocity, i) => {
        const body = new Body(m, position, velocity, blackHole ? 'black' : SUN_COLORS[i], blackHole);
        const kind = blackHole ? 'Black hole' : 'Sun';
        body.name = numSuns === 1 ? kind : `${kind} ${i + 1}`;
        body.isStar = !blackHole; // drawn as a star, coloured by its temperature
        suns.push(body);
    };

    switch (numSuns) {
        case 1:
            sun(new Vector(0, 0), new Vector(0, 0), 0);
            break;
        case 2: {
            // Equal-mass circular binary: each sun orbits the centre at distance d,
            // pulled by G·m² / (2d)², so v = √(G·m / 4d).
            const d = BINARY_HALF_SEPARATION;
            const v = Math.sqrt((G * m) / (4 * d));
            sun(new Vector(-d, 0), new Vector(0, -v), 0);
            sun(new Vector(d, 0), new Vector(0, v), 1);
            break;
        }
        case 3: {
            // Figure-eight (Chenciner–Montgomery), published for G = m = 1 and unit length.
            // Scaling lengths by L requires scaling velocities by √(G·m / L).
            const L = FIGURE_EIGHT_SCALE;
            const vs = Math.sqrt((G * m) / L);
            const x1 = new Vector(-0.97000436, 0.24308753);
            const v3 = new Vector(-0.93240737, -0.86473146);
            const v1 = v3.multiply(-0.5);
            sun(x1.multiply(L), v1.multiply(vs), 0);
            sun(x1.multiply(-L), v1.multiply(vs), 1);
            sun(new Vector(0, 0), v3.multiply(vs), 2);
            break;
        }
    }

    // Planets orbit the suns' combined mass, treated as a point at the origin.
    // For one sun that's exact; for binaries it's an approximation.
    // Circular speed for Φ = −GMm/(r − r_s) is √(G·M·r) / (r − r_s); with r_s = 0
    // (Newtonian) that's the familiar √(G·M / r). r_s is each hole's OWN horizon,
    // because that's what the force uses per pair: far out, the total pull is
    // Σ G·m / (r − r_s)² = G·M / (r − r_s)², with r_s for a single hole of mass m.
    const sunMass = m * numSuns;
    const rs = params.relativistic && blackHole ? radiusFor(m, true, params) : 0;
    const bodies = [...suns];
    planets.forEach((p, idx) => {
        const angle = idx * (2 * Math.PI / planets.length);
        const speed = (p.shape * Math.sqrt(G * sunMass * p.proximity)) / (p.proximity - rs);
        const position = new Vector(p.proximity * Math.cos(angle), p.proximity * Math.sin(angle));
        const velocity = new Vector(-speed * Math.sin(angle), speed * Math.cos(angle));
        const planet = new Body(p.mass, position, velocity, p.color);
        planet.name = `Planet ${idx + 1}`;
        planet.planetIndex = idx;
        bodies.push(planet);
    });

    const com = centreOfMass(bodies);
    for (const b of bodies) {
        b.position = b.position.subtract(com.position);
        b.velocity = b.velocity.subtract(com.velocity);
    }
    return bodies;
}

// --- Thrown bodies (slingshot) ---

// Labels differ from the preset names ("Sun", "Planet n", "Black hole n"), so a thrown
// body never shares a name with one a later reset creates.
export const THROW_KINDS = {
    moon: { label: 'Moon', mass: 1 },
    planet: { label: 'New planet', mass: 10 },
    star: { label: 'New star', mass: 3000, isStar: true },
    hole: { label: 'New hole', mass: 20000, isBlackHole: true },
};
const THROW_COLORS = ['#8fd3ff', '#ffb36b', '#b4f28f', '#f59ad8', '#ffe07a', '#c3a6ff'];
// A new body of the given kind, named "<Kind> n" with the first n not already taken
// (names identify bodies across resets, so they must be unique). colorIndex picks
// from the palette (the caller counts throws, so cancelled aims don't skip colours).
export function makeThrownBody(kind, position, velocity, existing = [], colorIndex = 0) {
    const spec = THROW_KINDS[kind];
    const color = spec.isBlackHole ? 'black' : THROW_COLORS[colorIndex % THROW_COLORS.length];
    const body = new Body(spec.mass, position, velocity, color, Boolean(spec.isBlackHole));
    body.isStar = Boolean(spec.isStar);
    const taken = new Set(existing.map((b) => b.name));
    let n = 1;
    while (taken.has(`${spec.label} ${n}`)) n++;
    body.name = `${spec.label} ${n}`;
    return body;
}
