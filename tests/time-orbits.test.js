// Tests for reverse playback (time symmetry), the clock's direction, and the
// inspector's orbital elements.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Clock } from '../src/clock.js';
import { SIM } from '../src/config.js';
import { Body, Vector, orbitalElements, primaryOf, step, substepCount } from '../src/physics.js';

function orbit({ r = 200, sunMass = 5000, shape = 1 } = {}) {
    const v = Math.sqrt(SIM.G * sunMass / r);
    const sun = new Body(sunMass, new Vector(0, 0), new Vector(0, 0));
    sun.name = 'Sun';
    const planet = new Body(1, new Vector(r, 0), new Vector(0, v * shape));
    return { bodies: [sun, planet], v };
}

test('running backwards with the same substep counts retraces an orbit to its start', () => {
    // Eccentric enough to need up to 33 substeps near the sun. Without replaying the
    // forward counts, this drifts by ~0.1 in 500 steps (and ~11 in 5000).
    const { bodies } = orbit({ shape: 0.5 });
    const start = bodies.map((b) => ({ x: b.position.x, y: b.position.y, vx: b.velocity.x, vy: b.velocity.y }));
    let after = bodies;
    const counts = [];
    for (let i = 0; i < 500; i++) {
        const result = step(after, SIM);
        after = result.bodies;
        counts.push(result.substeps);
    }
    assert.ok(Math.max(...counts) > 10);
    const back = { ...SIM, dt: -SIM.dt };
    while (counts.length) after = step(after, back, counts.pop()).bodies;
    after.forEach((b, i) => {
        // Measured: ~1e-11 (rounding only). 1e-6 of a 200-unit orbit is a wide margin.
        assert.ok(Math.abs(b.position.x - start[i].x) < 1e-6, `x of body ${i}`);
        assert.ok(Math.abs(b.position.y - start[i].y) < 1e-6, `y of body ${i}`);
        assert.ok(Math.abs(b.velocity.x - start[i].vx) < 1e-6, `vx of body ${i}`);
        assert.ok(Math.abs(b.velocity.y - start[i].vy) < 1e-6, `vy of body ${i}`);
    });
});

test('the substep count is time-symmetric: reversed velocities with −dt count the same', () => {
    // Closest approach is predicted along the direction time runs, so running a state
    // backwards sees the same encounter as running its time-reverse forwards.
    for (const shape of [1, 0.4]) { // circular, and an eccentric plunge (approaching)
        const { bodies } = orbit({ r: 30, shape });
        bodies[1].velocity = bodies[1].velocity.add(new Vector(-1.5, 0)); // moving inwards
        const backwards = substepCount(bodies, { ...SIM, dt: -SIM.dt });
        const flipped = bodies.map((b) => new Body(b.mass, b.position, b.velocity.multiply(-1)));
        assert.ok(substepCount(flipped, SIM) > 1);
        assert.equal(backwards, substepCount(flipped, SIM), `shape ${shape}`);
    }
});

test('the clock counts time down when reversed, and reset returns to forwards', () => {
    const clock = new Clock(SIM);
    clock.advance(1);                // 60 steps forwards
    clock.direction = -1;
    clock.advance(0.5);              // 30 steps back
    assert.equal(clock.time, 30);
    assert.equal(clock.single(), 1); // one more step back
    assert.equal(clock.time, 29);
    clock.reset();
    assert.equal(clock.direction, 1);
    assert.equal(clock.time, 0);
});

test('a circular orbit has eccentricity ~0 and Kepler\'s period', () => {
    const { bodies } = orbit();
    const el = orbitalElements(bodies[1], bodies, SIM);
    assert.equal(el.primary, bodies[0]);
    assert.ok(el.bound);
    assert.ok(el.eccentricity < 1e-3, `e = ${el.eccentricity}`);
    // T = 2π √(a³ / G(M+m)), with a = r for a circle.
    const expected = 2 * Math.PI * Math.sqrt(200 ** 3 / (SIM.G * 5001));
    assert.ok(Math.abs(el.period - expected) / expected < 1e-3);
});

test('launching at k × circular speed gives e = |k² − 1| (point mass)', () => {
    // Started at an apsis, so r = a(1 ± e) and e = |v²r/μ − 1|. With m ≪ M, μ ≈ GM.
    for (const k of [0.7, 1.2]) {
        const { bodies } = orbit({ shape: k });
        const mu = SIM.G * 5001;
        const expected = Math.abs((k * Math.sqrt(SIM.G * 5000 / 200)) ** 2 * 200 / mu - 1);
        const el = orbitalElements(bodies[1], bodies, SIM);
        assert.ok(Math.abs(el.eccentricity - expected) < 1e-9, `k = ${k}: e = ${el.eccentricity}, expected ${expected}`);
    }
});

test('an escaping body is reported unbound, and a lone body has no orbit', () => {
    const { bodies } = orbit({ shape: 1.5 }); // above √2 × circular: escape
    assert.equal(orbitalElements(bodies[1], bodies, SIM).bound, false);
    assert.equal(orbitalElements(bodies[0], [bodies[0]], SIM), null);
});

test('the primary is the body pulling hardest, not the heaviest', () => {
    // A moon next to a light planet, far from a heavy sun: the planet wins.
    const sun = new Body(5000, new Vector(0, 0), new Vector(0, 0));
    const planet = new Body(50, new Vector(300, 0), new Vector(0, 0));
    const moon = new Body(1, new Vector(310, 0), new Vector(0, 0));
    assert.equal(primaryOf(moon, [sun, planet, moon]), planet);
});
