// Random triples: reproducible from their seed, and the break-up detector finds the
// escaper (and only when one has really escaped).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import { Body, Vector, step } from '../src/physics.js';
import { buildScenario } from '../src/scenarios.js';
import { TRIPLE_RADIUS, randomTriple, tripleOutcome } from '../src/triple.js';

const runUntil = (built, maxSteps, every = 10) => {
    let bodies = built.bodies;
    for (let t = 1; t <= maxSteps; t++) {
        bodies = step(bodies, built.params).bodies;
        if (t % every === 0) {
            const o = tripleOutcome(bodies, built.params.G);
            if (o) return { o, t, bodies };
        }
    }
    return { o: null, t: maxSteps, bodies };
};

test('a seed always gives the same triple, at rest on a roughly even triangle', () => {
    const pos = (bodies) => bodies.map((b) => [b.mass, b.position.x, b.position.y]);
    assert.deepEqual(pos(randomTriple(42)), pos(randomTriple(42)));
    assert.notDeepEqual(pos(randomTriple(42)), pos(randomTriple(43)));
    for (let seed = 0; seed < 50; seed++) {
        const bodies = randomTriple(seed);
        const d = [[0, 1], [0, 2], [1, 2]].map(([i, j]) => bodies[i].position.subtract(bodies[j].position).magnitude);
        assert.ok(Math.min(...d) >= 0.5 * Math.max(...d), `seed ${seed}`);
        for (const b of bodies) {
            assert.ok(b.mass >= 1000 && b.mass <= 5000 && b.mass % 100 === 0);
            assert.ok(b.position.magnitude <= TRIPLE_RADIUS && b.velocity.magnitude === 0);
        }
    }
});

test('the Pythagorean problem: Mass 3 escapes, leaving 4 and 5 bound', () => {
    const { o } = runUntil(buildScenario('pythagorean', SIM), 6000);
    assert.ok(o, 'an escape is detected');
    assert.equal(o.escaper.name, 'Mass 3');
    assert.deepEqual(o.pair.map((b) => b.name).sort(), ['Mass 4', 'Mass 5']);
    assert.ok(o.eccentricity >= 0 && o.eccentricity < 1 && o.semiMajor > 0);
});

test('no false escapes: a figure-eight over two periods, and a fly-by still approaching', () => {
    assert.equal(runUntil(buildScenario('figureEight', SIM), 400).o, null);

    // A tight binary (circular, separation 10) and a fast star 400 away.
    const G = SIM.G;
    const v = Math.sqrt((G * 2000) / 10) / 2;
    const flyby = (vx) => [
        Object.assign(new Body(1000, new Vector(-5, 0), new Vector(0, -v)), { name: 'A' }),
        Object.assign(new Body(1000, new Vector(5, 0), new Vector(0, v)), { name: 'B' }),
        Object.assign(new Body(1000, new Vector(400, 30), new Vector(vx, 0)), { name: 'C' }),
    ];
    assert.equal(tripleOutcome(flyby(-20), G), null, 'unbound but still coming in');
    const leaving = tripleOutcome(flyby(20), G);
    assert.equal(leaving?.escaper.name, 'C', 'unbound and moving away');

    // All three flying apart: no bound pair, so no "binary left behind".
    const scatter = [[0, 0, -30, 0], [300, 0, 30, 0], [0, 300, 0, 30]].map(([x, y, vx, vy], i) =>
        Object.assign(new Body(1000, new Vector(x, y), new Vector(vx, vy)), { name: 'XYZ'[i] }));
    assert.equal(tripleOutcome(scatter, G), null, 'no bound pair');
});

test('random triples break up, and the lightest star leaves most often', () => {
    let ended = 0;
    let lightest = 0;
    for (let seed = 1; seed <= 20; seed++) {
        const { o } = runUntil(buildScenario('randomTriple', SIM, seed), 120 * SIM.stepsPerSecond);
        if (!o) continue;
        ended++;
        if (o.pair.every((b) => o.escaper.mass < b.mass)) lightest++;
    }
    // Measured: all 20 ended within 120 s; the lightest escaped in 17.
    assert.ok(ended >= 17, `${ended} of 20 ended`);
    assert.ok(lightest > ended / 2, `lightest escaped in ${lightest} of ${ended}`);
});
