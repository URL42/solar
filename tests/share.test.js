// Tests for share links: exact round trips, and rejecting anything malformed.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SIM } from '../src/config.js';
import { createBodies } from '../src/presets.js';
import { SCENARIOS, buildScenario } from '../src/scenarios.js';
import { decodeShare, encodeShare, packBodies } from '../src/share.js';

const display = {
    starfield: true, lensing: false, trailLength: 230, trailColor: 'speed',
    overlays: [true, false, true, false], frame: 'rotating', ghost: true, tidal: false, timeSpeed: 0.37,
};
const settings = {
    numSuns: 2, blackHole: true, relativistic: true,
    planets: [{ color: '#ff8800', mass: 37, proximity: 250, shape: 0.85 }, { color: '#ffffff', mass: 10, proximity: 120, shape: 1 }],
};

test('a custom setup round-trips exactly, to the last bit of every number', () => {
    const bodies = createBodies(settings, SIM);
    bodies[2].position.x += 1 / 3; // an awkward double
    const snap = { s: 'custom', c: settings, b: packBodies(bodies), t: 1234.5, d: display, cam: [-12.25, 40.125, 0.731], f: 'Planet 1', p: true };
    const back = decodeShare(encodeShare(snap));
    assert.deepEqual(back.c, settings);
    assert.deepEqual(back.d, display);
    assert.deepEqual(back.cam, snap.cam);
    assert.equal(back.t, 1234.5);
    assert.equal(back.f, 'Planet 1');
    assert.equal(back.p, true);
    back.b.forEach((e, i) => {
        const b = bodies[i];
        assert.equal(e.name, b.name);
        assert.equal(e.mass, b.mass);
        assert.equal(e.x, b.position.x);
        assert.equal(e.y, b.position.y);
        assert.equal(e.vx, b.velocity.x);
        assert.equal(e.vy, b.velocity.y);
        assert.equal(e.color, b.color);
        assert.equal(e.isBlackHole, b.isBlackHole);
        assert.equal(e.isStar, Boolean(b.isStar));
        assert.equal(e.planetIndex, b.planetIndex);
    });
});

test('every scenario\'s bodies survive a round trip', () => {
    for (const id of Object.keys(SCENARIOS)) {
        const { bodies } = buildScenario(id, SIM);
        const snap = { s: id, b: packBodies(bodies), t: 0, d: display, cam: [0, 0, 1], f: null };
        const back = decodeShare(encodeShare(snap));
        assert.equal(back.b.length, bodies.length, id);
        back.b.forEach((e, i) => assert.equal(e.x, bodies[i].position.x, `${id} body ${i}`));
    }
});

test('malformed or hostile links are rejected with an Error, never a crash', () => {
    const good = { s: 'custom', c: settings, b: [], t: 0, d: display, cam: [0, 0, 1], f: null };
    const bad = [
        '', 'not base64 at all!!', encodeShare({ ...good, s: 'nope' }),
        // markup in a name or colour must never reach the page
        encodeShare({ ...good, b: [['<img src=x onerror=alert(1)>', 1, 0, 0, 0, 0, '#fff', 0]] }),
        encodeShare({ ...good, b: [['Planet', 1, 0, 0, 0, 0, 'red;background:url(x)', 0]] }),
        encodeShare({ ...good, b: [['A', 1, 0, 0, 0, 0, '#fff', 0], ['A', 1, 0, 0, 0, 0, '#fff', 0]] }),
        encodeShare({ ...good, t: 'soon' }),
        encodeShare({ ...good, d: { ...display, trailColor: 'rainbow' } }),
        encodeShare({ ...good, cam: [0, 0, 0] }),
        // values far beyond anything the app makes could freeze the page
        encodeShare({ ...good, b: [['A', 1e9, 0, 0, 0, 0, '#fff', 0]] }),
        encodeShare({ ...good, b: [['A', 1, 0, 0, 1e6, 0, '#fff', 0]] }),
        encodeShare({ ...good, b: [['A', 1, 0, 0, 0, 0, '#fff', 4, 1.5]] }),
        encodeShare({ ...good, cam: [0, 0, 1e4] }),
        encodeShare({ ...good, r: 1.5 }),
        encodeShare({ ...good, r: -1 }),
        encodeShare({ ...good, r: 2 ** 31 + 1 }),
        encodeShare({ ...good, r: 'seed' }),
        // custom settings must be values the controls can hold
        encodeShare({ ...good, c: { ...settings, planets: [{ ...settings.planets[0], color: 'red' }] } }),
        encodeShare({ ...good, c: { ...settings, planets: [{ ...settings.planets[0], mass: 37.5 }] } }),
        encodeShare({ ...good, c: { ...settings, planets: [] } }),
        btoa(JSON.stringify({ ...good, v: 2 })),
        'x'.repeat(30000),
    ];
    for (const link of bad) {
        assert.throws(() => decodeShare(link), Error, link.slice(0, 40));
    }
});

test('a random triple\'s seed round-trips; links without one still open', () => {
    const built = buildScenario('randomTriple', SIM, 12345);
    const snap = { s: 'randomTriple', r: 12345, t: 3, d: display, cam: [0, 0, 1], f: null, p: true, b: packBodies(built.bodies) };
    const back = decodeShare(encodeShare(snap));
    assert.equal(back.r, 12345);
    assert.equal(back.b.length, 3);
    const { r, ...old } = snap;
    assert.equal(decodeShare(encodeShare(old)).r, undefined);
});
