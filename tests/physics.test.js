// Physics tests: run with `npm test` (node --test, no dependencies).
// Tolerances are set from measured values with a safety margin (noted per test).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import {
    Body, Vector, centreOfMass, radiusFor, resolveCollisions, step,
    totalAngularMomentum, totalEnergy, totalMomentum,
} from '../src/physics.js';

const relDiff = (a, b) => Math.abs((a - b) / b);

function run(bodies, steps, params = SIM) {
    let maxSubsteps = 0;
    for (let i = 0; i < steps; i++) {
        const result = step(bodies, params);
        bodies = result.bodies;
        maxSubsteps = Math.max(maxSubsteps, result.substeps);
    }
    return { bodies, maxSubsteps };
}

// Heavy sun at the origin, light planet at radius r launched at `shape` × circular speed.
function orbit({ r = 200, sunMass = 5000, shape = 1 } = {}) {
    const v = Math.sqrt(SIM.G * sunMass / r);
    const bodies = [
        new Body(sunMass, new Vector(0, 0), new Vector(0, 0)),
        new Body(1, new Vector(r, 0), new Vector(0, v * shape)),
    ];
    return { bodies, period: Math.round((2 * Math.PI * r) / v) };
}

test('momentum and angular momentum are conserved in a three-body system without collisions', () => {
    // Sun with two planets on opposite sides; the outer one slightly eccentric.
    const vCirc = (r) => Math.sqrt(SIM.G * 5000 / r);
    const bodies = [
        new Body(5000, new Vector(0, 0), new Vector(0, 0)),
        new Body(100, new Vector(150, 0), new Vector(0, vCirc(150))),
        new Body(10, new Vector(-300, 0), new Vector(0, -vCirc(300) * 1.1)),
    ];
    const p0 = totalMomentum(bodies);
    const L0 = totalAngularMomentum(bodies);
    const end = run(bodies, 2000).bodies;
    assert.equal(end.length, 3, 'a collision happened; this test must be collision-free');
    const p = totalMomentum(end);
    assert.ok(Math.abs(p.x - p0.x) < 1e-9 && Math.abs(p.y - p0.y) < 1e-9, `momentum drifted to ${p.x}, ${p.y}`);
    assert.ok(relDiff(totalAngularMomentum(end), L0) < 1e-12);
});

test('circular orbit: energy drift stays below 1e-7 over 10 orbits (measured 8.8e-9)', () => {
    let { bodies, period } = orbit();
    const E0 = totalEnergy(bodies);
    let maxDrift = 0;
    for (let i = 0; i < period * 10; i++) {
        bodies = step(bodies).bodies;
        maxDrift = Math.max(maxDrift, relDiff(totalEnergy(bodies), E0));
    }
    assert.equal(bodies.length, 2);
    assert.ok(maxDrift < 1e-7, `energy drift ${maxDrift}`);
});

test('circular orbit closes on itself after one period', () => {
    const { bodies, period } = orbit();
    const start = bodies[1].position;
    const end = run(bodies, period).bodies;
    const miss = end[1].position.subtract(start).magnitude;
    assert.ok(miss < 2, `planet missed its start point by ${miss.toFixed(2)} px`);
});

test('a close pass gets extra substeps and stays accurate; one fixed step per frame does not', () => {
    // shape 0.45: closest approach ~22.6 px, just clear of the sun.
    const measure = (params) => {
        let { bodies } = orbit({ shape: 0.45 });
        const E0 = totalEnergy(bodies, params);
        let maxDrift = 0;
        let maxSubsteps = 0;
        for (let i = 0; i < 1500; i++) {
            const result = step(bodies, params);
            bodies = result.bodies;
            maxSubsteps = Math.max(maxSubsteps, result.substeps);
            maxDrift = Math.max(maxDrift, relDiff(totalEnergy(bodies, params), E0));
        }
        assert.equal(bodies.length, 2, 'planet should miss the sun');
        return { maxDrift, maxSubsteps };
    };
    const adaptive = measure(SIM);
    const fixed = measure({ ...SIM, maxSubsteps: 1 });
    assert.ok(adaptive.maxSubsteps > 1, 'expected extra substeps near the sun');
    assert.ok(adaptive.maxDrift < 5e-3, `adaptive drift ${adaptive.maxDrift}`); // measured ~1.8e-3 over 41 orbits
    assert.ok(fixed.maxDrift > 10 * adaptive.maxDrift, `fixed ${fixed.maxDrift} vs adaptive ${adaptive.maxDrift}`);
});

test('physical radius scales with the cube root of mass (constant density)', () => {
    assert.ok(Math.abs(radiusFor(5000) - 10) < 0.01);
    assert.ok(Math.abs(radiusFor(8 * 5000) / radiusFor(5000) - 2) < 1e-12);
});

test('merge conserves mass, momentum and centre of mass; heavier body survives', () => {
    const heavy = new Body(100, new Vector(0, 0), new Vector(1, 0));
    const light = new Body(20, new Vector(1, 0), new Vector(-2, 3));
    const before = centreOfMass([heavy, light]);
    const p0 = totalMomentum([heavy, light]);
    const survivors = resolveCollisions([heavy, light]);
    assert.deepEqual(survivors, [heavy]);
    assert.equal(heavy.mass, 120);
    const p = totalMomentum(survivors);
    assert.ok(Math.abs(p.x - p0.x) < 1e-12 && Math.abs(p.y - p0.y) < 1e-12);
    assert.ok(heavy.position.subtract(before.position).magnitude < 1e-12, 'survivor should sit at the centre of mass');
});

test('merging a black hole turns the survivor into one, with a horizon radius', () => {
    // A light hole (r_s ≈ 0.028) whose horizon the heavier star's centre has crossed.
    const star = new Body(5000, new Vector(0, 0), new Vector(0, 0), 'yellow');
    const hole = new Body(100, new Vector(0.01, 0), new Vector(0, 0), 'black', true);
    assert.deepEqual(resolveCollisions([star, hole]), [star]);
    assert.equal(star.isBlackHole, true);
    assert.equal(star.radius, radiusFor(5100, true));
});

test('total mass is conserved when three bodies overlap at once', () => {
    const bodies = [
        new Body(10, new Vector(0, 0), new Vector(0, 0)),
        new Body(5, new Vector(1, 0), new Vector(0, 0)),
        new Body(20, new Vector(0, 1), new Vector(0, 0)),
    ];
    const survivors = resolveCollisions(bodies);
    assert.equal(survivors.reduce((m, b) => m + b.mass, 0), 35);
});
