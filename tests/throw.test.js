// Tests for the slingshot: the preview predicts the real run, and thrown bodies.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import { Body, Vector, step } from '../src/physics.js';
import { predictPath } from '../src/predict.js';
import { THROW_KINDS, makeThrownBody } from '../src/presets.js';

const system = () => {
    const v = Math.sqrt(SIM.G * 5000 / 200);
    const sun = new Body(5000, new Vector(0, 0), new Vector(0, 0));
    sun.name = 'Sun';
    const planet = new Body(10, new Vector(200, 0), new Vector(0, v));
    planet.name = 'Planet 1';
    return [sun, planet];
};
const forever = { now: () => 0 }; // no time budget in tests

test('the predicted path matches the real run step for step', () => {
    const bodies = system();
    const thrown = makeThrownBody('moon', new Vector(-150, 40), new Vector(0.5, -2.8), bodies);
    const { points, end } = predictPath(bodies, thrown, SIM, { maxSteps: 300, ...forever });
    assert.equal(end, 'steps');
    assert.equal(points.length, 301);
    // The prediction ran on copies: the originals haven't moved.
    assert.equal(thrown.position.x, -150);
    assert.equal(bodies[1].position.x, 200);

    let real = [...bodies, thrown];
    for (let i = 1; i <= 300; i++) {
        real = step(real, SIM).bodies;
        assert.equal(thrown.position.x, points[i].x, `x at step ${i}`);
        assert.equal(thrown.position.y, points[i].y, `y at step ${i}`);
    }
});

test('the prediction stops where the thrown body would be absorbed', () => {
    const bodies = system();
    // Dropped from rest towards the sun: it falls straight in.
    const thrown = makeThrownBody('planet', new Vector(-100, 0), new Vector(0, 0), bodies);
    const { points, end } = predictPath(bodies, thrown, SIM, { maxSteps: 600, ...forever });
    assert.equal(end, 'merged');
    assert.ok(points.length < 600);
    const last = points[points.length - 1];
    assert.ok(Math.hypot(last.x, last.y) < 20, `ends near the sun: ${last.x}, ${last.y}`);
});

test('the time budget cuts the preview short instead of running long', () => {
    let t = 0;
    const clock = () => (t += 1); // every call: 1 ms later
    const bodies = system();
    const thrown = makeThrownBody('moon', new Vector(-150, 40), new Vector(0.5, -2.8), bodies);
    const { points, end } = predictPath(bodies, thrown, SIM, { maxSteps: 600, budgetMs: 4, now: clock });
    assert.equal(end, 'budget');
    assert.ok(points.length < 600);
});

test('thrown bodies get the kind\'s mass and a name not already taken', () => {
    const bodies = system();
    const a = makeThrownBody('planet', new Vector(0, 0), new Vector(0, 0), bodies);
    const b = makeThrownBody('planet', new Vector(0, 0), new Vector(0, 0), [...bodies, a]);
    // Not "Planet n": a later reset with more planets would create that name too.
    assert.equal(a.name, 'New planet 1');
    assert.equal(b.name, 'New planet 2');
    const hole = makeThrownBody('hole', new Vector(0, 0), new Vector(0, 0), bodies);
    assert.ok(hole.isBlackHole);
    assert.equal(hole.mass, THROW_KINDS.hole.mass);
    assert.ok(makeThrownBody('star', new Vector(0, 0), new Vector(0, 0)).isStar);
});
