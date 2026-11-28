// Tests for massless test particles, merge debris and tidal disruption.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import { Body, Vector, step } from '../src/physics.js';
import { Particles, disruptor, rocheLimit, sprayDebris } from '../src/particles.js';

const sun = () => new Body(5000, new Vector(0, 0), new Vector(0, 0));

test('a particle on a circular orbit stays on it', () => {
    const bodies = [sun()];
    const p = new Particles();
    const r = 200;
    const v = Math.sqrt(SIM.G * 5000 / r);
    p.add(r, 0, 0, v, 'white');
    let system = bodies;
    const period = Math.round((2 * Math.PI * r) / v);
    let maxDev = 0;
    for (let i = 0; i < period * 3; i++) {
        system = step(system, SIM, undefined, p).bodies;
        maxDev = Math.max(maxDev, Math.abs(Math.hypot(p.x[0], p.y[0]) - r));
    }
    // Measured: ~0.02 (softening ε = 2 slightly weakens the pull). 0.5 is a margin.
    assert.ok(maxDev < 0.5, `radius drifted by ${maxDev}`);
    assert.equal(p.count, 1);
});

test('particles exert no force on bodies', () => {
    const make = () => {
        const v = Math.sqrt(SIM.G * 5000 / 200);
        return [sun(), new Body(10, new Vector(200, 0), new Vector(0, v))];
    };
    let a = make();
    let b = make();
    const p = new Particles();
    for (let i = 0; i < 500; i++) p.add(150 + i * 0.1, 30, 0, 1.5, 'white');
    for (let i = 0; i < 200; i++) {
        a = step(a, SIM).bodies;
        b = step(b, SIM, undefined, p).bodies;
    }
    assert.equal(a[1].position.x, b[1].position.x);
    assert.equal(a[1].position.y, b[1].position.y);
});

test('particles that hit a body are removed; debris expires', () => {
    const p = new Particles();
    p.add(-100, 0, 0, 0, 'white');          // falls straight into the sun
    p.add(300, 0, 0, 2, 'white', 50);       // lives 50 steps
    let system = [sun()];
    for (let i = 0; i < 49; i++) system = step(system, SIM, undefined, p).bodies;
    assert.equal(p.count, 1, 'the faller is gone, the debris still lives');
    for (let i = 0; i < 2; i++) system = step(system, SIM, undefined, p).bodies;
    assert.equal(p.count, 0, 'the debris has expired');
});

test('a planet is shredded inside the Roche limit, and not outside it', () => {
    const s = sun();
    const planet = new Body(10, new Vector(0, 0), new Vector(0, 0));
    const limit = rocheLimit(planet, s);
    // Density is uniform, so the limit depends on the sun alone: 2.44 · 0.585 · M^(1/3).
    assert.ok(Math.abs(limit - 2.44 * 0.585 * Math.cbrt(5000)) < 1e-9);
    planet.position = new Vector(limit * 1.05, 0);
    assert.equal(disruptor(planet, [s, planet]), null);
    planet.position = new Vector(limit * 0.95, 0);
    assert.equal(disruptor(planet, [s, planet]), s);

    const p = new Particles();
    const survivors = p.disrupt([s, planet]);
    assert.deepEqual(survivors, [s]);
    assert.ok(p.count >= 120, `${p.count} particles`);
    assert.equal(p.takeDisrupted()[0].body, planet);
    p.tidal = false;
    p.clear();
    assert.equal(p.disrupt([s, planet]).length, 2, 'off when the switch is off');
});

test('only a much heavier body disrupts, and never a star or black hole', () => {
    const a = new Body(100, new Vector(0, 0), new Vector(0, 0));
    const b = new Body(50, new Vector(3, 0), new Vector(0, 0)); // well inside, but only 2× lighter
    assert.equal(disruptor(b, [a, b]), null);
    const star = new Body(400, new Vector(10, 0), new Vector(0, 0));
    star.isStar = true;
    const p = new Particles();
    assert.equal(p.disrupt([sun(), star]).length, 2);
});

test('collision debris sprays outwards from the surface, mostly below escape speed', () => {
    const s = sun();
    const planet = new Body(10, new Vector(s.radius, 0), new Vector(0, 0));
    const p = new Particles();
    sprayDebris(p, s, planet, SIM, 7);
    assert.ok(p.count >= 40 && p.count <= 90);
    const escape = Math.sqrt(2 * SIM.G * s.mass / s.radius);
    for (let i = 0; i < p.count; i++) {
        assert.ok(Math.hypot(p.x[i], p.y[i]) > s.radius, 'starts outside the surface');
        assert.ok(p.x[i] > 0, 'on the impact side');
        assert.ok(Math.hypot(p.vx[i], p.vy[i]) <= 1.02 * escape);
        assert.ok(p.life[i] < Infinity);
    }
    let bound = 0;
    for (let i = 0; i < p.count; i++) if (Math.hypot(p.vx[i], p.vy[i]) < escape) bound++;
    assert.ok(bound / p.count > 0.75, `${bound} of ${p.count} fall back`);
    const hole = new Body(50000, new Vector(0, 0), new Vector(0, 0), 'black', true);
    const q = new Particles();
    sprayDebris(q, hole, planet);
    assert.equal(q.count, 0, 'no debris from a black hole');
});
