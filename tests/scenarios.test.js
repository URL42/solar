// Tests for the scenarios and the camera transform.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import { Body, Vector, step, totalEnergy, totalMomentum } from '../src/physics.js';
import { Particles } from '../src/particles.js';
import { SCENARIOS, SUVAKOV_ORBITS, THREE_UNIT, buildScenario } from '../src/scenarios.js';
import { framePoint, screenToWorld, visibleBounds, worldToScreen } from '../src/camera.js';

const run = (built, steps, particles = null) => {
    let bodies = built.bodies;
    for (let i = 0; i < steps; i++) bodies = step(bodies, built.params, undefined, particles).bodies;
    return bodies;
};

test('every scenario builds, with zero total momentum', () => {
    for (const id of Object.keys(SCENARIOS)) {
        const { bodies, params } = buildScenario(id, SIM);
        assert.ok(bodies.length >= 1, id);
        assert.ok(totalMomentum(bodies).magnitude < 1e-9 * bodies.reduce((m, b) => m + b.mass, 0), id);
        assert.ok(bodies.every((b) => b.name), `${id}: every body has a name`);
        assert.equal(new Set(bodies.map((b) => b.name)).size, bodies.length, `${id}: names are unique`);
        assert.ok(Number.isFinite(totalEnergy(bodies, params)), id);
    }
});

test('Solar System periods follow Kepler\'s law to within 1%', () => {
    const built = buildScenario('solarSystem', SIM);
    const sun = built.bodies[0];
    // Measure Earth's period: steps until its angle about the Sun has turned 2π.
    const earth = built.bodies.find((b) => b.name === 'Earth');
    const angle = () => Math.atan2(earth.position.y - sun.position.y, earth.position.x - sun.position.x);
    let bodies = built.bodies;
    let total = 0;
    let last = angle();
    let steps = 0;
    while (total < 2 * Math.PI && steps < 1000) {
        bodies = step(bodies, built.params).bodies;
        const a = angle();
        let d = a - last;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        total += d;
        last = a;
        steps++;
    }
    const a = 150; // 1 AU
    const kepler = 2 * Math.PI * Math.sqrt(a ** 3 / (SIM.G * (5000 + earth.mass)));
    assert.ok(Math.abs(steps - kepler) / kepler < 0.01, `Earth year ${steps} steps, Kepler ${kepler.toFixed(1)}`);
});

test('the published three-body orbits close after one period', () => {
    // Periods in units of √(L³ / G·m) (L = 100, m = 2000), from the papers. The run
    // ends with a fractional step, as a period isn't a whole number of steps.
    const periods = { figureEight: 6.32591398, ...Object.fromEntries(SUVAKOV_ORBITS.map((o) => [o[0], o[4]])) };
    const unit = THREE_UNIT();
    for (const [id, T] of Object.entries(periods)) {
        const built = buildScenario(id, SIM);
        const start = built.bodies.map((b) => [b.position.x, b.position.y]);
        const total = T * unit;
        let bodies = run(built, Math.floor(total));
        bodies = step(bodies, { ...built.params, dt: total - Math.floor(total) }).bodies;
        const miss = Math.max(...bodies.map((b, i) => Math.hypot(b.position.x - start[i][0], b.position.y - start[i][1])));
        // Measured 0.01–0.32; 1 is 1% of the scale.
        assert.ok(miss < 1, `${id} misses its start by ${miss.toFixed(2)}`);
    }
});

test('Pythagorean: masses 4 and 5 pair up and mass 3 is ejected', () => {
    const built = buildScenario('pythagorean', SIM);
    const E0 = totalEnergy(built.bodies, built.params);
    const unit = Math.sqrt(40 ** 3 / (SIM.G * 1000));
    const bodies = run(built, Math.round(100 * unit));
    const by = (n) => bodies.find((b) => b.name === n);
    const d = (a, b) => by(a).position.subtract(by(b).position).magnitude / 40;
    assert.ok(d('Mass 4', 'Mass 5') < 2, `4–5 binary: ${d('Mass 4', 'Mass 5').toFixed(2)}`);
    assert.ok(d('Mass 3', 'Mass 4') > 20 && d('Mass 3', 'Mass 5') > 20, 'mass 3 is far away');
    const dE = Math.abs((totalEnergy(bodies, built.params) - E0) / E0);
    assert.ok(dE < 1e-3, `energy drift ${dE}`);
});

test('Trojans stay near L4 for 10 orbits', () => {
    const built = buildScenario('trojans', SIM);
    const p = new Particles();
    for (const q of built.particles) p.add(q.x, q.y, q.vx, q.vy, q.color);
    const l4 = [];
    for (let i = 0; i < 350; i++) l4.push(i); // the first 350 particles are the L4 swarm
    const jup = built.bodies[1];
    const T = 2 * Math.PI * Math.sqrt(200 ** 3 / (SIM.G * 5005));
    const bodies = run(built, Math.round(10 * T), p);
    assert.ok(bodies.includes(jup));
    // Mean angle of the L4 swarm, measured from Jupiter's direction.
    const jAngle = Math.atan2(jup.position.y, jup.position.x);
    let sx = 0;
    let sy = 0;
    for (const i of l4) {
        const a = Math.atan2(p.y[i], p.x[i]) - jAngle;
        sx += Math.cos(a);
        sy += Math.sin(a);
    }
    const mean = (Math.atan2(sy, sx) * 180) / Math.PI;
    assert.ok(Math.abs(mean - 60) < 15, `L4 swarm at ${mean.toFixed(1)}° from Jupiter`);
});

test('the camera transform round-trips, with and without rotation', () => {
    for (const angle of [0, 0.7, -2.1]) {
        const camera = { x: 310, y: 205, zoom: 1.7, angle, pivot: { x: 12, y: -40 } };
        const s = worldToScreen(camera, 123.4, -56.7);
        const w = screenToWorld(camera, s.x, s.y);
        assert.ok(Math.abs(w.x - 123.4) < 1e-9 && Math.abs(w.y + 56.7) < 1e-9, `angle ${angle}`);
    }
    const plain = worldToScreen({ x: 100, y: 50, zoom: 2, angle: 0, pivot: { x: 9, y: 9 } }, 10, 20);
    assert.deepEqual(plain, { x: 120, y: 90 }, 'no rotation: screen = camera + zoom · p');
    const box = visibleBounds({ x: 0, y: 0, zoom: 1, angle: Math.PI / 4, pivot: { x: 0, y: 0 } }, { width: 100, height: 100 });
    assert.ok(box.x1 - box.x0 > 140, 'a rotated screen covers a wider world box');
});

test('in the rotating frame, a co-rotating body\'s trail collapses to a point', () => {
    // A body on a circular orbit with angular speed Ω, recorded at earlier times, is
    // always at the same place in the frame turning at Ω.
    const omega = 0.02;
    const r = 100;
    const frame = { omega, pivot: { x: 0, y: 0 }, time: 50 };
    for (const t of [0, 13, 50]) {
        const a = omega * t;
        const p = framePoint(frame, { x: r * Math.cos(a), y: r * Math.sin(a), vx: -omega * r * Math.sin(a), vy: omega * r * Math.cos(a), t });
        const now = omega * 50;
        assert.ok(Math.abs(p.x - r * Math.cos(now)) < 1e-9 && Math.abs(p.y - r * Math.sin(now)) < 1e-9, `t = ${t}`);
        assert.ok(Math.hypot(p.vx, p.vy) < 1e-9, 'and it is at rest in that frame');
    }
});

test('point-mass scenarios never merge bodies', () => {
    const built = buildScenario('pythagorean', SIM);
    const bodies = run(built, 300);
    assert.equal(bodies.length, 3);
    void Body; void Vector;
});
