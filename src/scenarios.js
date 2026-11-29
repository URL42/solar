// Ready-made scenarios (the "Scenario" menu). Each builds its bodies (and any test
// particles) in its centre-of-mass frame, and can override simulation parameters:
// the exact three-body ones use point masses (no merging), tiny softening and
// adaptive substeps, so published orbits close and the Pythagorean problem ends
// as in the literature. Pure: no DOM, so the tests can build every one.
import { SIM } from './config.js';
import { Body, Vector, centreOfMass } from './physics.js';
import { rng } from './particles.js';
import { randomTriple } from './triple.js';

// Settings for the exact three-body scenarios (see docs/plans, 4d notes): with these,
// the figure-eight, butterfly, moth and yin-yang close to < 1% of their size after
// one period, and the Pythagorean problem conserves energy to ~2e-4.
const EXACT = { softening: 0.01, substepAccuracy: 0.003, adaptive: true, collisions: false };

const circular = (G, M, r) => Math.sqrt((G * M) / r);

function body(mass, x, y, vx, vy, name, extra = {}) {
    const b = new Body(mass, new Vector(x, y), new Vector(vx, vy), extra.color ?? 'white', Boolean(extra.isBlackHole));
    b.name = name;
    b.isStar = Boolean(extra.isStar);
    return b;
}

// Shifts bodies (and particle specs) into the centre-of-mass frame of the bodies.
function toComFrame(bodies, particles = []) {
    const com = centreOfMass(bodies);
    for (const b of bodies) {
        b.position = b.position.subtract(com.position);
        b.velocity = b.velocity.subtract(com.velocity);
    }
    for (const p of particles) {
        p.x -= com.position.x;
        p.y -= com.position.y;
        p.vx -= com.velocity.x;
        p.vy -= com.velocity.y;
    }
}

// --- Three bodies ---

// Equal masses m on a length scale L: initial conditions published for G = m = 1 and
// unit length scale by √(G·m/L) for velocities.
const THREE_MASS = 2000;
const THREE_SCALE = 100;
const STAR_NAMES = ['Star A', 'Star B', 'Star C'];

function equalThree(G, pos, vel) {
    const vs = Math.sqrt((G * THREE_MASS) / THREE_SCALE);
    return pos.map(([x, y], i) => body(THREE_MASS, x * THREE_SCALE, y * THREE_SCALE,
        vel[i][0] * vs, vel[i][1] * vs, STAR_NAMES[i], { isStar: true }));
}

// Šuvakov & Dmitrašinović (2013): bodies at (−1, 0), (1, 0), (0, 0), velocities
// (p₁, p₂), (p₁, p₂), (−2p₁, −2p₂).
const suvakov = (p1, p2) => (G) => equalThree(G, [[-1, 0], [1, 0], [0, 0]], [[p1, p2], [p1, p2], [-2 * p1, -2 * p2]]);

// The Šuvakov & Dmitrašinović (2013) periodic orbits, from Table 1 of the paper
// (arXiv:1303.0181): [id, name, p₁, p₂, period T (in units of √(L³/G·m)), extent].
// Ids of the first three predate the others (kept so share links still work).
// Every one is checked to close after one period (tests/scenarios.test.js). Left out:
// Butterfly IV, Yarn and Yin-yang II (a, b). Their 5-digit initial conditions aren't
// precise enough for such unstable orbits: they miss their start by 4–1700 (4%–17×
// the scale) whatever the integrator accuracy.
export const SUVAKOV_ORBITS = [
    ['butterfly', 'Butterfly I', 0.30689, 0.12551, 6.2356, 130],
    ['butterfly2', 'Butterfly II', 0.39295, 0.09758, 7.0039, 130],
    ['bumblebee', 'Bumblebee', 0.18428, 0.58719, 63.5345, 140],
    ['moth', 'Moth I', 0.46444, 0.39606, 14.8939, 150],
    ['moth2', 'Moth II', 0.43917, 0.45297, 28.6703, 150],
    ['butterfly3', 'Butterfly III', 0.40592, 0.23016, 13.8658, 130],
    ['moth3', 'Moth III', 0.38344, 0.37736, 25.8406, 130],
    ['goggles', 'Goggles', 0.08330, 0.12789, 10.4668, 140],
    ['dragonfly', 'Dragonfly', 0.08058, 0.58884, 21.2710, 130],
    ['yinYang', 'Yin-yang I', 0.51394, 0.30474, 17.3284, 170],
    ['yinYang1b', 'Yin-yang I (b)', 0.28270, 0.32721, 10.9626, 130],
];

function lagrangeTriangle(G) {
    // Equilateral triangle of side s rotating rigidly: each body is s/√3 from the
    // centre, and the net pull (√3·G·m/s²) keeps it on a circle at ω = √(3Gm/s³).
    const s = 1.6 * THREE_SCALE;
    const R = s / Math.sqrt(3);
    const v = R * Math.sqrt((3 * G * THREE_MASS) / s ** 3);
    return [0, 1, 2].map((i) => {
        const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
        return body(THREE_MASS, R * Math.cos(a), R * Math.sin(a), -v * Math.sin(a), v * Math.cos(a), STAR_NAMES[i], { isStar: true });
    });
}

function eulerLine(G) {
    // Collinear: the middle body sits still; each outer one is pulled by
    // G·m²/d² + G·m²/(2d)² = (5/4)·G·m²/d², so v = √(5Gm / 4d).
    const d = THREE_SCALE;
    const v = Math.sqrt((5 * G * THREE_MASS) / (4 * d));
    return [
        body(THREE_MASS, -d, 0, 0, -v, STAR_NAMES[0], { isStar: true }),
        body(THREE_MASS, 0, 0, 0, 0, STAR_NAMES[1], { isStar: true }),
        body(THREE_MASS, d, 0, 0, v, STAR_NAMES[2], { isStar: true }),
    ];
}

function pythagorean() {
    // Burrau's problem: masses 3, 4, 5 at rest on a 3-4-5 triangle (its centre of mass
    // is already at the origin).
    const mu = 1000;
    const L = 40;
    return [[3, 1, 3, 'Mass 3'], [4, -2, -1, 'Mass 4'], [5, 1, -1, 'Mass 5']].map(([m, x, y, name]) =>
        body(m * mu, x * L, -y * L, 0, 0, name, { isStar: true })); // y flipped: screen y points down
}

// The restricted three-body problem: a sun, a planet of 1/500 of its mass, and two
// light bodies on circular orbits (in the inertial frame) that the planet perturbs. One
// starts 30° beyond L4 and librates round it on a tadpole orbit (39°–90° ahead of the
// planet); the other starts opposite the planet, 2% inside its orbit, and drifts ahead
// until the planet turns it back outward, then drifts back round to turn again behind
// it: a horseshoe orbit, never passing the planet (turns ~15°–21° from it). Values found
// by simulation (see docs/plans, 5a notes).
const LAGRANGE_PLANET = 10;
const LAGRANGE_A = 200;

function lagrangeSystem(G) {
    const m = LAGRANGE_PLANET;
    const mu = m / (SUN + m);
    const vRel = circular(G, SUN + m, LAGRANGE_A);
    const light = (r, deg, name, color) => {
        const th = (deg * Math.PI) / 180;
        const v = circular(G, SUN + m, r);
        return body(0.01, r * Math.cos(th), r * Math.sin(th), -v * Math.sin(th), v * Math.cos(th), name, { color });
    };
    return [
        body(SUN, -LAGRANGE_A * mu, 0, 0, -vRel * mu, 'Sun', { isStar: true }),
        body(m, LAGRANGE_A * (1 - mu), 0, 0, vRel * (1 - mu), 'Planet', { color: '#7fb0e0' }),
        light(LAGRANGE_A, 90, 'Tadpole', '#8fe3a0'),
        light(LAGRANGE_A * 0.98, 180, 'Horseshoe', '#f2c97d'),
    ];
}

// --- Systems ---

const SUN = 5000;
const AU = 150;

function innerSolarSystem(G) {
    // True semi-major axes (AU), eccentricities, longitudes of perihelion (°) and mass
    // ratios to the Sun. Each planet starts at perihelion; periods follow Kepler's law,
    // so they're to scale in time (a year is ~231 steps, ~3.9 s at 1×).
    const planets = [
        ['Mercury', 0.387, 0.2056, 77, 1.66e-7, '#b8b2a8'],
        ['Venus', 0.723, 0.0068, 131, 2.45e-6, '#e8cda0'],
        ['Earth', 1.0, 0.0167, 103, 3.0e-6, '#5b9cf0'],
        ['Mars', 1.524, 0.0934, 336, 3.23e-7, '#d8673f'],
    ];
    const bodies = [body(SUN, 0, 0, 0, 0, 'Sun', { isStar: true })];
    for (const [name, a, e, peri, ratio, color] of planets) {
        const r = a * AU * (1 - e);
        const v = Math.sqrt((G * SUN * (1 + e)) / (a * AU * (1 - e)));
        // Same sense of rotation as every other preset: angle increasing, velocity
        // (−v·sin θ, v·cos θ). Perihelion directions are the true longitudes.
        const th = (peri * Math.PI) / 180;
        bodies.push(body(SUN * ratio, r * Math.cos(th), r * Math.sin(th), -v * Math.sin(th), v * Math.cos(th), name, { color }));
    }
    return bodies;
}

function earthMoon(G) {
    // Earth is 81× the Moon, as in reality. Earth is made far heavier relative to the Sun
    // than in reality, so the Moon's orbit is big enough to see.
    const aE = 300;
    const earthMass = 60;
    const moonMass = earthMass / 81;
    const d = 15;
    const vE = circular(G, SUN, aE);
    const vM = circular(G, earthMass + moonMass, d);
    // Earth and Moon orbit their own barycentre, which orbits the Sun.
    const fE = moonMass / (earthMass + moonMass);
    const fM = earthMass / (earthMass + moonMass);
    return [
        body(SUN, 0, 0, 0, 0, 'Sun', { isStar: true }),
        body(earthMass, aE - d * fE, 0, 0, vE - vM * fE, 'Earth', { color: '#5b9cf0' }),
        body(moonMass, aE + d * fM, 0, 0, vE + vM * fM, 'Moon', { color: '#c9c9c9' }),
    ];
}

function tatooine(G) {
    // A tight binary (like Kepler-16) with a planet at four binary separations, outside
    // the zone where circumbinary orbits are unstable (~2–3 separations).
    const m1 = 3000;
    const m2 = 2200;
    const a = 70;
    const vRel = circular(G, m1 + m2, a);
    const planetR = 4 * a;
    const vP = circular(G, m1 + m2, planetR);
    return [
        body(m1, -a * (m2 / (m1 + m2)), 0, 0, -vRel * (m2 / (m1 + m2)), 'Sun A', { isStar: true }),
        body(m2, a * (m1 / (m1 + m2)), 0, 0, vRel * (m1 / (m1 + m2)), 'Sun B', { isStar: true }),
        body(10, 0, -planetR, vP, 0, 'Tatooine', { color: '#e0b878' }),
    ];
}

const JUPITER_A = 200;
const JUPITER_RATIO = 1 / 1000;

function trojans(G) {
    const mJ = SUN * JUPITER_RATIO;
    const vRel = circular(G, SUN + mJ, JUPITER_A);
    return [
        body(SUN, -JUPITER_A * JUPITER_RATIO, 0, 0, -vRel * JUPITER_RATIO, 'Sun', { isStar: true }),
        body(mJ, JUPITER_A, 0, 0, vRel, 'Jupiter', { color: '#d9b38c' }),
    ];
}

// Trojan swarms at L4 and L5 (60° ahead of and behind Jupiter), plus a sprinkle near
// L3 that drifts onto horseshoe orbits. Each particle co-rotates with the pair.
function trojanParticles(G) {
    const rand = rng(4);
    const omega = Math.sqrt((G * SUN * (1 + JUPITER_RATIO)) / JUPITER_A ** 3);
    const out = [];
    const swarm = (centreDeg, count, spreadDeg, color) => {
        for (let i = 0; i < count; i++) {
            // Angles in the sense Jupiter moves (it starts at 0°), so L4 is at +60°.
            const a = ((centreDeg + (rand() - 0.5) * 2 * spreadDeg) * Math.PI) / 180;
            // ±1% in radius: tadpole orbits are only ~√μ ≈ 3% of the orbit wide, so a
            // wider spread puts many particles on horseshoes.
            const r = JUPITER_A * (1 + (rand() - 0.5) * 0.02);
            out.push({ x: r * Math.cos(a), y: r * Math.sin(a), vx: -omega * r * Math.sin(a), vy: omega * r * Math.cos(a), color });
        }
    };
    swarm(60, 350, 6, '#8fe3a0');   // L4, ahead
    swarm(-60, 350, 6, '#8fc3ff');  // L5, behind
    swarm(180, 120, 20, '#f2c97d'); // near L3
    return out;
}

// --- Black holes ---

const HOLE = 50000;

function feedingHole() {
    return [body(HOLE, 0, 0, 0, 0, 'Black hole', { isBlackHole: true, color: 'black' })];
}

// Three lumpy gas clouds on sub-circular orbits: they fall in, shear into streams and
// wrap around the hole; whatever crosses the horizon is swallowed.
function feedingParticles(G) {
    const rand = rng(9);
    const out = [];
    const clumps = [[260, 20, 0.55], [330, 150, 0.45], [220, 250, 0.6]];
    for (const [r0, deg, shape] of clumps) {
        const a0 = (deg * Math.PI) / 180;
        const cx = r0 * Math.cos(a0);
        const cy = r0 * Math.sin(a0);
        const v = shape * circular(G, HOLE, r0);
        const vx = -v * Math.sin(a0);
        const vy = v * Math.cos(a0);
        for (let i = 0; i < 900; i++) {
            const rr = 30 * Math.sqrt(rand());
            const t = rand() * Math.PI * 2;
            out.push({ x: cx + rr * Math.cos(t), y: cy + rr * Math.sin(t), vx, vy, color: '#ffb36b' });
        }
    }
    return out;
}

function tidalDisruption(G) {
    // A planet on an eccentric orbit whose pericentre (30) is well inside its Roche
    // limit around the hole (~53), but outside the horizon (~14). It starts at
    // apocentre (370) and plunges in after ~56 steps. A parabolic orbit (as in most
    // real disruptions) flung the debris off screen within a second at pericentre
    // speeds of ~40 per step; on a bound orbit most of it wraps round the hole.
    const peri = 30;
    const apo = 370;
    const a = (peri + apo) / 2;
    const v = Math.sqrt(G * HOLE * (2 / apo - 1 / a)); // vis-viva at apocentre
    return [
        body(HOLE, 0, 0, 0, 0, 'Black hole', { isBlackHole: true, color: 'black' }),
        body(20, apo, 0, 0, v, 'Planet', { color: '#9fd0ff' }),
    ];
}

// --- Galaxies ---

const CORE_A = 20000;
const CORE_B = 14000;
const DISK = [40, 150]; // particle disk inner and outer radius

function galaxyCores(G) {
    // A bound, eccentric orbit, as for most real encounters: the cores start at
    // apocentre (640 apart) and swing in to 120, inside each other's disks, then
    // come back for more passes (~6 s per orbit at 1×). On a parabolic pass the
    // galaxies left the screen for good within a couple of seconds.
    const apo = 640;
    const peri = 120;
    const M = CORE_A + CORE_B;
    const a = (apo + peri) / 2;
    const v = Math.sqrt(G * M * (2 / apo - 1 / a)); // vis-viva, purely sideways at apocentre
    const fA = CORE_B / M;
    const fB = CORE_A / M;
    return [
        body(CORE_A, -apo * fA, 0, 0, -v * fA, 'Galaxy A', { isBlackHole: true, color: 'black' }),
        body(CORE_B, apo * fB, 0, 0, v * fB, 'Galaxy B', { isBlackHole: true, color: 'black' }),
    ];
}

// Each core gets a disk of 4,000 particles on circular orbits (softened speed), both
// turning the same way as the encounter (prograde), which makes the longest tails.
function galaxyParticles(G, bodies, params) {
    const rand = rng(21);
    const out = [];
    const eps2 = params.softening ** 2;
    // sense +1: angle increasing, the same way the cores swing round each other.
    for (const [core, color, sense] of [[bodies[0], '#9ec5ff', 1], [bodies[1], '#ffc89e', 1]]) {
        for (let i = 0; i < 4000; i++) {
            const r = DISK[0] + (DISK[1] - DISK[0]) * Math.sqrt(rand());
            const a = rand() * Math.PI * 2;
            const v = Math.sqrt((G * core.mass * r * r) / (r * r + eps2) ** 1.5);
            out.push({
                x: core.position.x + r * Math.cos(a),
                y: core.position.y + r * Math.sin(a),
                vx: core.velocity.x - sense * v * Math.sin(a),
                vy: core.velocity.y + sense * v * Math.cos(a),
                color,
            });
        }
    }
    return out;
}

// Time unit of the equal-mass scenarios, in steps: √(L³ / G·m).
export const THREE_UNIT = (G = SIM.G) => Math.sqrt(THREE_SCALE ** 3 / (G * THREE_MASS));

const PERIODIC = Object.fromEntries(SUVAKOV_ORBITS.map(([id, label, p1, p2, T, extent]) => [id, {
    label, group: 'Periodic orbits', extent, params: EXACT, period: T,
    caption: `${label}: a periodic orbit found by Šuvakov & Dmitrašinović (2013). It repeats every `
        + `${((T * THREE_UNIT()) / SIM.stepsPerSecond).toFixed(1)} s at 1×, but it's unstable: `
        + 'after a few periods it drifts and breaks up.',
    bodies: suvakov(p1, p2),
}]));

// id → { label, group, caption, extent (world radius to fit on screen), params,
//        bodies(G, params), particles?(G, bodies, params), frame?, follow?, tidal?,
//        timeSpeed? (opening time speed; 1 if absent), potential? (turns the Potential
//        overlay on), select? (name of the body to select), random? (bodies depend on a
//        seed: the "New random triple" button re-rolls it) }
export const SCENARIOS = {
    figureEight: {
        label: 'Figure-eight', group: 'Three bodies', extent: 140, params: EXACT,
        caption: 'Three equal stars chasing each other round one figure-eight (Chenciner & Montgomery, 2000). Stable: small nudges stay small.',
        bodies: (G) => equalThree(G,
            [[-0.97000436, 0.24308753], [0.97000436, -0.24308753], [0, 0]],
            [[0.4662036850, 0.4323657300], [0.4662036850, 0.4323657300], [-0.93240737, -0.86473146]]),
    },
    lagrange: {
        label: 'Lagrange triangle', group: 'Three bodies', extent: 140, params: EXACT,
        caption: 'Lagrange\'s 1772 solution: an equilateral triangle turning rigidly. For equal masses it\'s unstable, so rounding errors grow until it breaks up.',
        bodies: lagrangeTriangle,
    },
    euler: {
        label: 'Euler line', group: 'Three bodies', extent: 160, params: EXACT,
        caption: 'Euler\'s 1767 collinear solution: the middle star sits still while the other two circle it. Also unstable: watch it fall apart.',
        bodies: eulerLine,
    },
    lagrangePoints: {
        label: 'Lagrange points', group: 'Three bodies', extent: 240, frame: 'rotating', potential: true,
        select: 'Tadpole', timeSpeed: 4,
        caption: 'The restricted three-body problem, seen turning with the planet: the hills of the effective potential, its five balance points, and two light bodies. Tadpole circles L4; Horseshoe swings from one side of the planet to the other. The hatching is where the selected body can never go: select Horseshoe to compare.',
        bodies: lagrangeSystem,
    },
    randomTriple: {
        label: 'Random triple', group: 'Three bodies', extent: 300, params: EXACT, random: true,
        caption: 'Three stars of random mass dropped at rest. With no spin to hold them apart, they usually tangle for a while until one is flung out for good and the other two pair up (about 1 in 6 end in a single close pass within a second or two). Which one goes is down to chance, but not evenly: re-roll a few times and keep count.',
        bodies: (G, params, seed) => randomTriple(seed),
    },
    pythagorean: {
        label: 'Pythagorean', group: 'Three bodies', extent: 260, params: EXACT,
        caption: 'Burrau\'s problem: masses 3, 4 and 5 at rest on a 3-4-5 triangle. After ~13 s of chaos, 4 and 5 pair up and 3 is flung away. The ending is on a knife-edge: turn on the ghost to see.',
        bodies: pythagorean,
    },
    ...PERIODIC,
    solarSystem: {
        label: 'Inner Solar System', group: 'Systems', extent: 250,
        caption: 'Mercury to Mars at their true relative distances and eccentricities. Periods are to scale: a year takes about 4 s at 1×.',
        bodies: innerSolarSystem,
    },
    earthMoon: {
        label: 'Earth–Moon', group: 'Systems', extent: 60, follow: 'Earth', params: { softening: 0.3 },
        caption: 'Following Earth. Earth is 81× the Moon, as in reality, but heavier relative to the Sun, so the Moon\'s orbit is big enough to see.',
        bodies: earthMoon,
    },
    tatooine: {
        label: 'Tatooine', group: 'Systems', extent: 330,
        caption: 'A planet orbiting both stars of a tight binary, like Kepler-16b. It\'s 4 binary separations out; much closer in, such orbits go unstable.',
        bodies: tatooine,
    },
    trojans: {
        label: 'Trojans', group: 'Systems', extent: 260, frame: 'rotating',
        caption: 'Jupiter (1/1000 of the Sun) with asteroid swarms at L4 (green) and L5 (blue), seen in the rotating frame. The orange ones near L3 drift onto horseshoe orbits.',
        bodies: trojans, particles: trojanParticles,
    },
    feeding: {
        label: 'Black hole feeding', group: 'Black holes', extent: 380, params: { minSubsteps: 4 },
        caption: 'Three gas clouds of test particles fall towards a black hole, shear into streams and wrap around it; what crosses the horizon is gone.',
        bodies: feedingHole, particles: feedingParticles,
    },
    tde: {
        label: 'Tidal disruption', group: 'Black holes', extent: 400, tidal: true, timeSpeed: 0.3, params: { minSubsteps: 4 },
        caption: 'A planet on an eccentric orbit dives inside its Roche limit and is torn into a stream that wraps round the hole. (Real disruptions are usually on parabolic orbits, which fling half the debris away.)',
        bodies: tidalDisruption,
    },
    galaxies: {
        label: 'Galaxy collision', group: 'Galaxies', extent: 520, params: { softening: 6, minSubsteps: 4 },
        caption: 'Two galaxies (black-hole cores with 4,000-star disks) on a bound, eccentric orbit. Each close pass pulls out long tidal tails and a bridge, as Toomre & Toomre (1972) showed.',
        bodies: galaxyCores, particles: galaxyParticles,
    },
};

// Builds a scenario: { bodies, particles: [{ x, y, vx, vy, color }], params }.
// seed: for random scenarios (an integer); others ignore it.
export function buildScenario(id, baseParams = SIM, seed = 1) {
    const s = SCENARIOS[id];
    const params = { ...baseParams, ...(s.params ?? {}) };
    const bodies = s.bodies(params.G, params, seed);
    toComFrame(bodies);
    const particles = s.particles ? s.particles(params.G, bodies, params) : [];
    return { bodies, particles, params };
}
