// The restricted three-body problem: Lagrange points, the Jacobi constant, and the
// "Lagrange points" scenario's tadpole and horseshoe orbits.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import { Body, Vector, step } from '../src/physics.js';
import { buildScenario } from '../src/scenarios.js';
import { effectiveGradient, jacobiConstant, lagrangePoints, pairSystem } from '../src/lagrange.js';

// A sun and planet on a circular orbit (anticlockwise), centre of mass at the origin.
function pair(M, m, d, params = SIM) {
    const vRel = Math.sqrt((params.G * (M + m)) / d);
    const mu = m / (M + m);
    const sun = new Body(M, new Vector(-d * mu, 0), new Vector(0, -vRel * mu));
    const planet = new Body(m, new Vector(d * (1 - mu), 0), new Vector(0, vRel * (1 - mu)));
    return { sun, planet, omega: vRel / d };
}

const byName = (points) => Object.fromEntries(points.map((p) => [p.name, p]));

test('the effective potential is flat at all five Lagrange points', () => {
    const params = { ...SIM, softening: 0.01 };
    const { sun, planet, omega } = pair(5000, 50, 200, params);
    const s = pairSystem(sun, planet, omega, params);
    const points = lagrangePoints(s);
    assert.deepEqual(points.map((p) => p.name), ['L1', 'L2', 'L3', 'L4', 'L5']);
    // Scale: the gravity of the sun at the planet's distance.
    const scale = (params.G * 5000) / 200 ** 2;
    for (const p of points) {
        const g = effectiveGradient(p.x, p.y, s);
        assert.ok(Math.hypot(g.x, g.y) < 1e-6 * scale, `${p.name}: |∇Φ_eff| ${Math.hypot(g.x, g.y)}`);
    }
});

test('L1 and L2 lie about a Hill radius from a light planet; L4 and L5 make equilateral triangles', () => {
    const { sun, planet, omega } = pair(5000, 5, 200);
    const L = byName(lagrangePoints(pairSystem(sun, planet, omega, SIM)));
    const hill = 200 * Math.cbrt(5 / 5005 / 3);
    for (const name of ['L1', 'L2']) {
        const r = Math.hypot(L[name].x - planet.position.x, L[name].y - planet.position.y);
        assert.ok(Math.abs(r / hill - 1) < 0.05, `${name} at ${r.toFixed(2)}, Hill radius ${hill.toFixed(2)}`);
    }
    for (const name of ['L4', 'L5']) {
        const toSun = Math.hypot(L[name].x - sun.position.x, L[name].y - sun.position.y);
        const toPlanet = Math.hypot(L[name].x - planet.position.x, L[name].y - planet.position.y);
        assert.ok(Math.abs(toSun - 200) < 1e-9 && Math.abs(toPlanet - 200) < 1e-9, name);
    }
    // L4 leads the planet (which moves anticlockwise, towards +y): it's on the +y side.
    assert.ok(L.L4.y > 0 && L.L5.y < 0);
    // L3 is on the far side of the sun; L1 between the bodies, L2 beyond the planet.
    assert.ok(L.L3.x < sun.position.x && L.L1.x < planet.position.x && L.L2.x > planet.position.x);
});

test('a Trojan\'s Jacobi constant holds over 20 orbits, to 1% of the landscape\'s relief', () => {
    const { sun, planet, omega } = pair(5000, 10, 200);
    const L = byName(lagrangePoints(pairSystem(sun, planet, omega, SIM)));
    // The relief from L1 to the hilltops: C is ~−19 but the landscape spans only ~0.4,
    // so drift is measured against the relief (which sets the forbidden region).
    const relief = L.L4.phi - L.L1.phi;
    const r = Math.hypot(L.L4.x, L.L4.y);
    const th = Math.atan2(L.L4.y, L.L4.x) + 0.1; // a little ahead of L4
    const v = Math.sqrt((SIM.G * 5010) / r);
    const trojan = new Body(0.01, new Vector(r * Math.cos(th), r * Math.sin(th)), new Vector(-v * Math.sin(th), v * Math.cos(th)));
    let bodies = [sun, planet, trojan];
    const C0 = jacobiConstant(trojan, pairSystem(sun, planet, omega, SIM));
    const steps = Math.round((20 * 2 * Math.PI) / omega);
    let worst = 0;
    for (let i = 0; i < steps; i++) {
        bodies = step(bodies, SIM).bodies;
        if (i % 100 === 0) {
            const C = jacobiConstant(bodies[2], pairSystem(bodies[0], bodies[1], omega, SIM));
            worst = Math.max(worst, Math.abs(C - C0));
        }
    }
    assert.equal(bodies.length, 3);
    assert.ok(worst < 0.01 * relief, `Jacobi constant drifted by ${((100 * worst) / relief).toFixed(3)}% of the relief`);
});

test('Lagrange points scenario: Tadpole librates round L4, Horseshoe never passes the planet', () => {
    const built = buildScenario('lagrangePoints', SIM);
    let bodies = built.bodies;
    const named = (n) => bodies.find((b) => b.name === n);
    // Angle of a body ahead of the planet, in degrees, unwrapped from its start.
    const ahead = (b) => {
        const p = named('Planet');
        const a = (Math.atan2(b.position.y, b.position.x) - Math.atan2(p.position.y, p.position.x)) * 180 / Math.PI;
        return ((a % 360) + 360) % 360;
    };
    let tadLo = 360, tadHi = 0, shoeLo = 360, shoeHi = 0, shoePrev = ahead(named('Horseshoe')), shoeUnwrapped = shoePrev;
    for (let i = 0; i < 7000; i++) {
        bodies = step(bodies, built.params).bodies;
        const t = ahead(named('Tadpole'));
        tadLo = Math.min(tadLo, t);
        tadHi = Math.max(tadHi, t);
        const s = ahead(named('Horseshoe'));
        let d = s - shoePrev;
        if (d > 180) d -= 360;
        if (d < -180) d += 360;
        shoePrev = s;
        shoeUnwrapped += d;
        shoeLo = Math.min(shoeLo, shoeUnwrapped);
        shoeHi = Math.max(shoeHi, shoeUnwrapped);
    }
    assert.equal(bodies.length, 4);
    // Measured: Tadpole 39°–90°, Horseshoe 15°–339° (both turns within one cycle).
    assert.ok(tadLo > 30 && tadHi < 100, `Tadpole ${tadLo.toFixed(0)}°–${tadHi.toFixed(0)}°`);
    assert.ok(shoeLo > 5 && shoeHi < 355, `Horseshoe ${shoeLo.toFixed(0)}°–${shoeHi.toFixed(0)}°`);
    assert.ok(shoeLo < 40 && shoeHi > 320, 'Horseshoe turns back near the planet on both sides');
});
