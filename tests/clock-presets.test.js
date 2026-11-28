// Tests for the fixed-timestep clock and the preset starting conditions.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Clock } from '../src/clock.js';
import { SIM } from '../src/config.js';
import { centreOfMass, step, totalMomentum } from '../src/physics.js';
import { createBodies } from '../src/presets.js';

// Total steps the clock produces for a sequence of frame durations (seconds).
const stepsFor = (frameTimes, speed = 1) => {
    const clock = new Clock(SIM);
    clock.speed = speed;
    return frameTimes.reduce((n, t) => n + clock.advance(t), 0);
};

test('the same real time gives the same number of steps at any frame rate', () => {
    const seconds = 10;
    const at = (hz) => Array(seconds * hz).fill(1 / hz);
    const irregular = [];
    for (let t = 0; t < seconds - 1e-9;) {
        const dt = Math.min([0.007, 0.016, 0.033, 0.011][irregular.length % 4], seconds - t);
        irregular.push(dt);
        t += dt;
    }
    const expected = seconds * SIM.stepsPerSecond;
    assert.equal(stepsFor(at(60)), expected);
    assert.equal(stepsFor(at(144)), expected);
    assert.equal(stepsFor(at(30)), expected);
    assert.equal(stepsFor(irregular), expected);
});

test('time speed scales the step rate', () => {
    assert.equal(stepsFor(Array(60).fill(1 / 60), 2), 120);
    assert.equal(stepsFor(Array(60).fill(1 / 60), 0.5), 30);
});

test('a long stall is capped instead of caught up', () => {
    const clock = new Clock(SIM);
    assert.equal(clock.advance(30), SIM.maxStepsPerFrame);
    assert.equal(clock.advance(1 / 60), 1, 'the backlog is dropped, not carried over');
});

const planets = (n, shape = 1) =>
    Array.from({ length: n }, () => ({ color: '#ffffff', mass: 10, proximity: 200, shape }));

test('every preset starts in the centre-of-mass frame (zero momentum, centre at the origin)', () => {
    // One planet, so its momentum and offset aren't cancelled by symmetric partners:
    // without the centre-of-mass shift, this system would drift.
    for (const numSuns of [1, 2, 3]) {
        for (const blackHole of [false, true]) {
            const bodies = createBodies({ numSuns, planets: planets(1), blackHole });
            const p = totalMomentum(bodies);
            const com = centreOfMass(bodies);
            assert.ok(p.magnitude < 1e-9, `suns=${numSuns} bh=${blackHole}: |p| = ${p.magnitude}`);
            assert.ok(com.position.magnitude < 1e-9, `suns=${numSuns} bh=${blackHole}: centre at ${com.position.magnitude}`);
        }
    }
});

test('the figure-eight closes after one period (with and without black holes)', () => {
    for (const blackHole of [false, true]) {
        let bodies = createBodies({ numSuns: 3, planets: [], blackHole });
        const start = bodies.map((b) => b.position);
        // Published period 6.3259 in G = m = 1 units, scaled by L / √(G·m / L).
        const period = Math.round((6.32591398 * 150) / Math.sqrt((SIM.G * bodies[0].mass) / 150));
        for (let i = 0; i < period; i++) bodies = step(bodies).bodies;
        assert.equal(bodies.length, 3);
        const miss = Math.max(...bodies.map((b, i) => b.position.subtract(start[i]).magnitude));
        assert.ok(miss < 2, `bh=${blackHole}: missed start by ${miss.toFixed(2)} px`); // measured 0.7–1.0
    }
});

test('a planet at orbit shape 1.0 stays on a circle for 10 orbits', () => {
    let bodies = createBodies({ numSuns: 1, planets: planets(1), blackHole: false });
    let maxDeviation = 0;
    for (let i = 0; i < 3550; i++) {
        bodies = step(bodies).bodies;
        const r = bodies[1].position.subtract(bodies[0].position).magnitude;
        maxDeviation = Math.max(maxDeviation, Math.abs(r - 200) / 200);
    }
    assert.ok(maxDeviation < 0.01, `radius deviated by ${(maxDeviation * 100).toFixed(2)}%`); // measured 0.36%
});

test('black-hole presets set speeds from the final mass', () => {
    // A binary of black holes should stay a circular binary, not fall together.
    let bodies = createBodies({ numSuns: 2, planets: [], blackHole: true });
    const d0 = bodies[0].position.subtract(bodies[1].position).magnitude;
    let maxDeviation = 0;
    for (let i = 0; i < 1000; i++) {
        bodies = step(bodies).bodies;
        const d = bodies[0].position.subtract(bodies[1].position).magnitude;
        maxDeviation = Math.max(maxDeviation, Math.abs(d - d0) / d0);
    }
    assert.equal(bodies.length, 2);
    assert.ok(maxDeviation < 0.01, `separation deviated by ${(maxDeviation * 100).toFixed(2)}%`);
});
