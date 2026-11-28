// Physics tests: run with `npm test` (node --test, no dependencies).
// Tolerances reflect the current semi-implicit Euler integrator; Stage 2 tightens them.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import {
    Body, Vector, radiusFor, resolveCollisions, step,
    totalAngularMomentum, totalEnergy, totalMomentum,
} from '../src/physics.js';

const relDiff = (a, b) => Math.abs((a - b) / b);

// Heavy sun at the origin, light planet on a circular orbit of radius r.
function circularOrbit(r = 200, sunMass = 5000) {
    const v = Math.sqrt(SIM.G * sunMass / r);
    const bodies = [
        new Body(sunMass, new Vector(0, 0), new Vector(0, 0)),
        new Body(1, new Vector(r, 0), new Vector(0, v)),
    ];
    return { bodies, period: Math.round((2 * Math.PI * r) / v) };
}

test('momentum and angular momentum are conserved in a three-body system without collisions', () => {
    // Sun with two planets on opposite sides; the outer one slightly eccentric.
    // Closest approach over the run is ~143 px, so no merge can hide a gravity bug.
    const vCirc = (r) => Math.sqrt(SIM.G * 5000 / r);
    let bodies = [
        new Body(5000, new Vector(0, 0), new Vector(0, 0)),
        new Body(100, new Vector(150, 0), new Vector(0, vCirc(150))),
        new Body(10, new Vector(-300, 0), new Vector(0, -vCirc(300) * 1.1)),
    ];
    const p0 = totalMomentum(bodies);
    const L0 = totalAngularMomentum(bodies);
    for (let i = 0; i < 2000; i++) bodies = step(bodies);
    assert.equal(bodies.length, 3, 'a collision happened; this test must be collision-free');
    const p = totalMomentum(bodies);
    assert.ok(Math.abs(p.x - p0.x) < 1e-6, `px drifted: ${p0.x} -> ${p.x}`);
    assert.ok(Math.abs(p.y - p0.y) < 1e-6, `py drifted: ${p0.y} -> ${p.y}`);
    assert.ok(relDiff(totalAngularMomentum(bodies), L0) < 1e-9);
});

test('circular orbit: energy and angular momentum stay bounded over 10 orbits', () => {
    let { bodies, period } = circularOrbit();
    const E0 = totalEnergy(bodies);
    const L0 = totalAngularMomentum(bodies);
    let maxEnergyDrift = 0;
    for (let i = 0; i < period * 10; i++) {
        bodies = step(bodies);
        maxEnergyDrift = Math.max(maxEnergyDrift, relDiff(totalEnergy(bodies), E0));
    }
    assert.equal(bodies.length, 2);
    assert.ok(maxEnergyDrift < 1e-3, `energy drift ${maxEnergyDrift}`);
    assert.ok(relDiff(totalAngularMomentum(bodies), L0) < 1e-9);
});

test('circular orbit closes on itself after one period', () => {
    let { bodies, period } = circularOrbit();
    const start = bodies[1].position;
    for (let i = 0; i < period; i++) bodies = step(bodies);
    const miss = bodies[1].position.subtract(start).magnitude;
    assert.ok(miss < 2, `planet missed its start point by ${miss.toFixed(2)} px`);
});

test('merge conserves mass and momentum; heavier body survives', () => {
    const heavy = new Body(100, new Vector(0, 0), new Vector(1, 0));
    const light = new Body(20, new Vector(1, 0), new Vector(-2, 3));
    const p0 = totalMomentum([heavy, light]);
    const survivors = resolveCollisions([heavy, light]);
    assert.deepEqual(survivors, [heavy]);
    assert.equal(heavy.mass, 120);
    const p = totalMomentum(survivors);
    assert.ok(Math.abs(p.x - p0.x) < 1e-12 && Math.abs(p.y - p0.y) < 1e-12);
});

// --- Known bugs, fixed in Stage 1. `todo` tests run but don't fail the suite. ---

test('merging a black hole turns the survivor into one, with a black-hole radius', { todo: 'Stage 1: merge() recomputes radius before setting isBlackHole' }, () => {
    const star = new Body(5000, new Vector(0, 0), new Vector(0, 0), 'yellow');
    const hole = new Body(100, new Vector(1, 0), new Vector(0, 0), 'black', true);
    resolveCollisions([star, hole]);
    assert.equal(star.isBlackHole, true);
    assert.equal(star.radius, radiusFor(5100, true));
});

test('total mass is conserved when three bodies overlap at once', { todo: 'Stage 1: a body can be merged twice in one step' }, () => {
    const bodies = [
        new Body(10, new Vector(0, 0), new Vector(0, 0)),
        new Body(5, new Vector(1, 0), new Vector(0, 0)),
        new Body(20, new Vector(0, 1), new Vector(0, 0)),
    ];
    const survivors = resolveCollisions(bodies);
    assert.equal(survivors.reduce((m, b) => m + b.mass, 0), 35);
});

test('a mass-1 body has a visible, collidable radius', { todo: 'Stage 1/2: radius is log(mass), so mass 1 gives 0' }, () => {
    assert.ok(radiusFor(1, false) > 0);
});
