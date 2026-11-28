// Black-hole physics: event horizon and the optional Paczyński–Wiita (PW) mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import { Body, Vector, potentialAt, radiusFor, resolveCollisions, step, totalEnergy } from '../src/physics.js';
import { createBodies } from '../src/presets.js';

const M = 50000; // the single-black-hole preset
const RS = radiusFor(M, true);
const NEWTON = { ...SIM, relativistic: false };
const PW = { ...SIM, relativistic: true };

// A light body at k horizon radii, launched at `shape` × the circular speed
// of whichever gravity `params` uses.
function orbitAround(k, shape, params) {
    const r = k * RS;
    const x = params.relativistic ? r - RS : r;
    const v = (shape * Math.sqrt(SIM.G * M * r)) / x;
    return [
        new Body(M, new Vector(0, 0), new Vector(0, 0), 'black', true),
        new Body(1, new Vector(r, 0), new Vector(0, v)),
    ];
}

// Runs up to `steps`; reports whether the body fell in, and its radius range (in r_s).
function fate(bodies, params, steps = 4000) {
    let min = Infinity;
    let max = 0;
    for (let i = 0; i < steps; i++) {
        bodies = step(bodies, params).bodies;
        if (bodies.length < 2) return { absorbed: true };
        const d = bodies[1].position.subtract(bodies[0].position).magnitude / RS;
        min = Math.min(min, d);
        max = Math.max(max, d);
    }
    return { absorbed: false, min, max };
}

test('a black hole\'s radius is its Schwarzschild radius 2GM/c²', () => {
    assert.ok(Math.abs(RS - (2 * SIM.G * M) / SIM.c ** 2) < 1e-12);
    assert.ok(Math.abs(RS - 13.89) < 0.01); // c = 60 keeps preset horizons visible
});

test('a body is absorbed when its centre crosses the horizon, not when it merely overlaps', () => {
    const planetRadius = radiusFor(10);
    const hole = () => new Body(M, new Vector(0, 0), new Vector(0, 0), 'black', true);
    // Centre outside the horizon but its surface overlapping it: survives.
    const grazing = new Body(10, new Vector(RS + planetRadius / 2, 0), new Vector(0, 0));
    assert.equal(resolveCollisions([hole(), grazing]).length, 2);
    // Centre just inside: absorbed.
    const inside = new Body(10, new Vector(RS * 0.99, 0), new Vector(0, 0));
    assert.equal(resolveCollisions([hole(), inside]).length, 1);
});

test('a circular orbit at 4 r_s is stable in both modes (outside PW\'s innermost stable orbit at 3 r_s)', () => {
    for (const params of [PW, NEWTON]) {
        const result = fate(orbitAround(4, 1, params), params);
        assert.equal(result.absorbed, false);
        assert.ok(result.min > 3.9 && result.max < 4.2, `r ranged ${result.min}–${result.max} r_s`); // measured 4.00–4.08
    }
});

test('PW: a slightly perturbed orbit at 2.5 r_s (inside 3 r_s) plunges; Newtonian gravity keeps it', () => {
    assert.equal(fate(orbitAround(2.5, 0.99, PW), PW).absorbed, true);
    assert.equal(fate(orbitAround(2.5, 0.99, NEWTON), NEWTON).absorbed, false);
});

test('PW: below the minimum angular momentum there is no orbit at all, even at 4 r_s', () => {
    // Circular orbits need L² ≥ 6.75·G·M·r_s (the value at 3 r_s). 3% slower than circular
    // at 4 r_s gives L² ≈ 6.69, so the body plunges; Newtonian gravity just makes an ellipse.
    assert.equal(fate(orbitAround(4, 0.97, PW), PW).absorbed, true);
    assert.equal(fate(orbitAround(4, 0.97, NEWTON), NEWTON).absorbed, false);
});

test('PW: energy is conserved on a bound orbit (force and potential match)', () => {
    let bodies = orbitAround(8, 0.95, PW);
    const E0 = totalEnergy(bodies, PW);
    let maxDrift = 0;
    for (let i = 0; i < 3000; i++) {
        bodies = step(bodies, PW).bodies;
        maxDrift = Math.max(maxDrift, Math.abs((totalEnergy(bodies, PW) - E0) / E0));
    }
    assert.equal(bodies.length, 2);
    assert.ok(maxDrift < 1e-4, `energy drift ${maxDrift}`);
});

test('relativistic mode leaves pairs without a black hole Newtonian', () => {
    const pair = () => [
        new Body(5000, new Vector(0, 0), new Vector(0, 0)),
        new Body(1, new Vector(200, 0), new Vector(0, 3)),
    ];
    let a = pair();
    let b = pair();
    for (let i = 0; i < 500; i++) {
        a = step(a, NEWTON).bodies;
        b = step(b, PW).bodies;
    }
    assert.deepEqual(a[1].position, b[1].position);
});

test('relativistic mode leaves pairs of black holes Newtonian', () => {
    const pair = () => [
        new Body(40000, new Vector(-100, 0), new Vector(0, -2), 'black', true),
        new Body(40000, new Vector(100, 0), new Vector(0, 2), 'black', true),
    ];
    let a = pair();
    let b = pair();
    for (let i = 0; i < 500; i++) {
        a = step(a, NEWTON).bodies;
        b = step(b, PW).bodies;
    }
    assert.deepEqual(a[0].position, b[0].position);
});

test('PW multi-hole presets launch planets using a single hole\'s horizon', () => {
    // Far out, the pull of n holes of mass m is Σ G·m / (r − r_s(m))², so the circular
    // speed uses r_s(m), not the horizon of the combined mass (which over-speeds planets).
    for (const numSuns of [2, 3]) {
        const bodies = createBodies({
            numSuns,
            blackHole: true,
            planets: [{ color: '#ffffff', mass: 1, proximity: 400, shape: 1 }],
        }, PW);
        const m = bodies[0].mass;
        const planet = bodies[numSuns];
        const expected = Math.sqrt(SIM.G * m * numSuns * 400) / (400 - radiusFor(m, true));
        // The centre-of-mass shift changes the speed by ~m_planet / M_total; allow for it.
        assert.ok(Math.abs(planet.velocity.magnitude - expected) / expected < 1e-4,
            `suns=${numSuns}: ${planet.velocity.magnitude} vs ${expected}`);
    }
});

test('PW preset: a planet at shape 1.0 around the black hole stays on a circle', () => {
    let bodies = createBodies({
        numSuns: 1,
        blackHole: true,
        planets: [{ color: '#ffffff', mass: 10, proximity: 200, shape: 1 }],
    }, PW);
    let maxDeviation = 0;
    for (let i = 0; i < 2000; i++) {
        bodies = step(bodies, PW).bodies;
        const r = bodies[1].position.subtract(bodies[0].position).magnitude;
        maxDeviation = Math.max(maxDeviation, Math.abs(r - 200) / 200);
    }
    assert.ok(maxDeviation < 0.01, `radius deviated by ${(maxDeviation * 100).toFixed(2)}%`);
});

test('potentialAt matches the pair potential in totalEnergy (both modes)', () => {
    for (const params of [NEWTON, PW]) {
        // Bodies at rest, so totalEnergy is pure potential: m_planet · Φ(planet).
        const hole = new Body(M, new Vector(0, 0), new Vector(0, 0), 'black', true);
        const planet = new Body(7, new Vector(4.2 * RS, 0.5 * RS), new Vector(0, 0));
        const viaEnergy = totalEnergy([hole, planet], params);
        const viaField = planet.mass * potentialAt(planet.position.x, planet.position.y, [hole], params);
        assert.ok(Math.abs(viaEnergy - viaField) < 1e-9 * Math.abs(viaEnergy), `${viaEnergy} vs ${viaField}`);
    }
});
