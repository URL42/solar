// Random triples and how they end.
//
// Three stars dropped at rest have zero angular momentum, and such a triple almost
// always breaks up: after a stretch of chaotic close encounters, one star is flung out
// for good and the other two are left as a binary. Which one goes is a matter of chance,
// but not evenly: the lightest leaves most often (78 of the 96 of seeds 1–100 that broke
// up within 2 minutes; see docs/plans, 5d notes). Pure (no DOM), for the tests.
import { Body, Vector } from './physics.js';
import { rng } from './particles.js';

export const TRIPLE_RADIUS = 150; // the stars start within this distance of the centre
export const TRIPLE_NAMES = ['Star A', 'Star B', 'Star C'];
const ESCAPE_DISTANCE = 10; // in binary semi-major axes

// The three stars for a seed (any integer): masses 1000–5000 (in hundreds), at rest at
// random points of a disc, on a roughly even triangle (shortest side at least half the
// longest, longest at least 0.8 of the radius) so they don't start with a tight pair.
// Not yet in the centre-of-mass frame.
export function randomTriple(seed) {
    const rand = rng(seed);
    let pts;
    for (;;) {
        pts = [0, 1, 2].map(() => {
            const r = TRIPLE_RADIUS * Math.sqrt(rand());
            const a = rand() * 2 * Math.PI;
            return [r * Math.cos(a), r * Math.sin(a)];
        });
        const d = [[0, 1], [0, 2], [1, 2]].map(([i, j]) => Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]));
        if (Math.min(...d) >= 0.5 * Math.max(...d) && Math.max(...d) > 0.8 * TRIPLE_RADIUS) break;
    }
    return pts.map(([x, y], i) => {
        const b = new Body(Math.round(10 + 40 * rand()) * 100, new Vector(x, y), new Vector(0, 0), 'white');
        b.name = TRIPLE_NAMES[i];
        b.isStar = true;
        return b;
    });
}

// Whether a three-body system has broken up: one star unbound from the other two (its
// energy relative to their centre of mass positive, moving away, and more than
// ESCAPE_DISTANCE of their orbit's sizes away), and those two bound. Returns null, or
// { escaper, pair: [a, b], speed (the escaper's speed at infinity), semiMajor,
// eccentricity (the binary's) }.
export function tripleOutcome(bodies, G) {
    if (bodies.length !== 3) return null;
    for (let k = 0; k < 3; k++) {
        const e = bodies[k];
        const [a, b] = bodies.filter((x) => x !== e);
        const m = a.mass + b.mass;
        // The binary: relative position and velocity, specific orbital energy.
        const rx = b.position.x - a.position.x;
        const ry = b.position.y - a.position.y;
        const vx = b.velocity.x - a.velocity.x;
        const vy = b.velocity.y - a.velocity.y;
        const sep = Math.hypot(rx, ry);
        const binding = 0.5 * (vx * vx + vy * vy) - (G * m) / sep;
        if (!(binding < 0)) continue;
        const semiMajor = -(G * m) / (2 * binding);
        // The escaper relative to the binary's centre of mass.
        const cx = (a.mass * a.position.x + b.mass * b.position.x) / m;
        const cy = (a.mass * a.position.y + b.mass * b.position.y) / m;
        const cvx = (a.mass * a.velocity.x + b.mass * b.velocity.x) / m;
        const cvy = (a.mass * a.velocity.y + b.mass * b.velocity.y) / m;
        const px = e.position.x - cx;
        const py = e.position.y - cy;
        const ux = e.velocity.x - cvx;
        const uy = e.velocity.y - cvy;
        const dist = Math.hypot(px, py);
        const energy = 0.5 * (ux * ux + uy * uy) - (G * (m + e.mass)) / dist;
        if (energy > 0 && px * ux + py * uy > 0 && dist > ESCAPE_DISTANCE * semiMajor) {
            const h = rx * vy - ry * vx; // the binary's specific angular momentum
            const eccentricity = Math.sqrt(Math.max(0, 1 + (2 * binding * h * h) / (G * m) ** 2));
            return { escaper: e, pair: [a, b], speed: Math.sqrt(2 * energy), semiMajor, eccentricity };
        }
    }
    return null;
}
