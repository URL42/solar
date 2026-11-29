// The chaos meter: the fit tells exponential (chaotic) growth of the ghost's gap from
// power-law (regular) growth, and measures the Lyapunov time.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import { Vector, centreOfMass, cloneBodies, computeAccelerations, step } from '../src/physics.js';
import { buildScenario } from '../src/scenarios.js';
import { ChaosLog, lyapunovFit } from '../src/chaos.js';
import { rng } from '../src/particles.js';

function synthetic(gap, steps) {
    const log = new ChaosLog();
    for (let t = 1; t <= steps; t++) log.add(t, gap(t));
    return log;
}

test('recovers the exponent of an exponential gap, despite noise', () => {
    const rand = rng(7);
    const lambda = 0.02;
    const log = synthetic((t) => 1e-6 * Math.exp(lambda * t) * (1 + 0.3 * (rand() - 0.5)), 800);
    const fit = lyapunovFit(log);
    assert.equal(fit.kind, 'chaotic');
    assert.ok(Math.abs(fit.lambda - lambda) / lambda < 0.05, `λ ${fit.lambda}`);
});

test('a gap growing linearly is regular, with power ≈ 1', () => {
    const fit = lyapunovFit(synthetic((t) => 1e-6 + 2e-7 * t, 2000));
    assert.equal(fit.kind, 'regular');
    assert.ok(Math.abs(fit.power - 1) < 0.1, `power ${fit.power}`);
});

test('a gap that saturates by power-law growth is "saturated", not stuck measuring', () => {
    // r = 1e-6 · t^1.5 reaches 1e-2 at t ≈ 460: fully parted, but not exponentially.
    const fit = lyapunovFit(synthetic((t) => 1e-6 * t ** 1.5, 800));
    assert.equal(fit.kind, 'saturated');
});

test('early exponential growth isn\'t called regular before it crosses the window', () => {
    // Grows ×e every 300 steps from 2e-6: after 900 steps it's only reached ~4e-5.
    const fit = lyapunovFit(synthetic((t) => 2e-6 * Math.exp(t / 300), 900));
    assert.equal(fit.kind, 'measuring');
});

test('a closed chaotic verdict is kept, and dropped when reversed past it', () => {
    const log = synthetic((t) => 1e-6 * Math.exp(0.02 * t), 500);
    const fit = lyapunovFit(log);
    assert.equal(fit.kind, 'chaotic');
    assert.equal(log.final, fit);
    log.trim(300);
    assert.equal(log.final, null);
});

test('too early to tell: measuring', () => {
    assert.equal(lyapunovFit(synthetic((t) => 1e-6 * (1 + t / 100), 200)).kind, 'measuring');
    assert.equal(lyapunovFit(new ChaosLog()).kind, 'measuring');
});

test('the log keeps time in order, trims when reversed, and stays bounded', () => {
    const log = new ChaosLog();
    log.add(1, 1e-6);
    log.add(1, 2e-6); // same time: ignored
    log.add(0.5, 2e-6); // earlier: ignored
    log.add(2, 0); // not a gap: ignored
    log.add(2, 3e-6);
    assert.deepEqual(log.t, [1, 2]);
    log.trim(1.5);
    assert.deepEqual(log.t, [1]);
    for (let t = 2; t < 10000; t++) log.add(t, 1e-6);
    assert.ok(log.length <= 4000);
    assert.ok(log.t.every((t, i) => i === 0 || t > log.t[i - 1]));
});

// Runs a scenario beside a ghost nudged by a millionth of its size, as main.js does.
// stride: steps per sample, as per frame at higher time speeds.
function ghostRun(id, steps, stride = 1) {
    const built = buildScenario(id, SIM);
    let real = built.bodies;
    let ghost = [...cloneBodies(real).values()];
    const com = centreOfMass(ghost).position;
    const size = Math.max(...ghost.map((b) => b.position.subtract(com).magnitude));
    ghost[0].position = ghost[0].position.add(new Vector(size * 1e-6, 0));
    computeAccelerations(ghost, built.params);
    const log = new ChaosLog();
    for (let t = 1; t <= steps; t++) {
        real = step(real, built.params).bodies;
        ghost = step(ghost, built.params).bodies;
        const gap = Math.max(...ghost.map((g, i) => g.position.subtract(real[i].position).magnitude));
        if (t % stride === 0) log.add(t, gap / size);
    }
    return lyapunovFit(log);
}

test('the Pythagorean problem is chaotic, the figure-eight regular', () => {
    const pyth = ghostRun('pythagorean', 15 * SIM.stepsPerSecond);
    assert.equal(pyth.kind, 'chaotic');
    const seconds = pyth.lyapunovTime / SIM.stepsPerSecond;
    // Measured 0.54 s at 1×.
    assert.ok(seconds > 0.2 && seconds < 2, `Lyapunov time ${seconds.toFixed(2)} s`);
    // Sampled every 10 steps (10× speed at 60 Hz), the reading barely changes.
    const coarse = ghostRun('pythagorean', 15 * SIM.stepsPerSecond, 10);
    assert.ok(Math.abs(coarse.lyapunovTime / pyth.lyapunovTime - 1) < 0.2,
        `1 vs 10 steps per sample: ${pyth.lyapunovTime.toFixed(1)} vs ${coarse.lyapunovTime.toFixed(1)} steps`);

    const eight = ghostRun('figureEight', 30 * SIM.stepsPerSecond);
    assert.equal(eight.kind, 'regular');
    assert.ok(eight.power < 1.5, `power ${eight.power}`);
});
