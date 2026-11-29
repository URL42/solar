// Share links: the whole setup encoded in the URL hash (#s=…), so a link reproduces
// it exactly. No server is involved, so it works on GitHub Pages.
//
// Format, version 1 (JSON, then base64url):
//   { v: 1,
//     s: scenario id ('custom' or a key of SCENARIOS),
//     c: custom settings (custom only): { numSuns, blackHole, relativistic,
//        planets: [{ color, mass, proximity, shape }] },
//     b: bodies, [name, mass, x, y, vx, vy, color, flags] each (flags: 1 black hole,
//        2 star, 4 planetIndex present → 9th entry); omitted for particle scenarios,
//        which restart from their beginning (their particles aren't stored),
//     t: simulation time,
//     d: display { starfield, lensing, trailLength, trailColor, overlays: [velocity,
//        acceleration, potential, grid], frame, ghost, tidal, timeSpeed },
//     cam: [x, y, zoom] (x, y relative to the view centre),
//     f: name of the followed body, or null,
//     p: whether it was paused (a paused moment opens paused),
//     r: the seed of a random scenario (optional; older links have none) }
// Numbers are written at full precision (JSON round-trips doubles exactly).
//
// A link comes from outside, so decoding validates everything: names and colours end
// up in the page, and must not carry markup. Pure (no DOM), for the tests.
import { SCENARIOS } from './scenarios.js';

export const SHARE_VERSION = 1;
export const MAX_SHARED_BODIES = 200;
const MAX_LENGTH = 20000; // characters of hash we're willing to parse

const NAME = /^[\p{L}\p{N} .'()\-–]{1,40}$/u;
const COLOR = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{1,20})$/;
const PLANET_COLOR = /^#[0-9a-fA-F]{6}$/; // what the colour picker can hold

// Ranges a little beyond anything the app produces (the heaviest merged black holes
// are ~1e5; speeds stay under ~100). A crafted link with far larger values could
// make one step take seconds, so they're refused.
const MAX_MASS = 1e6;
const MAX_POSITION = 1e6;
const MAX_SPEED = 1e3;
const TRAIL_COLORS = ['body', 'white', 'speed'];
const FRAMES = ['inertial', 'rotating'];

function toBase64Url(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export function encodeShare(snapshot) {
    return toBase64Url(JSON.stringify({ v: SHARE_VERSION, ...snapshot }));
}

// Throws an Error with a short reason if the link is malformed, from a newer version,
// or carries anything outside the expected shapes.
export function decodeShare(text) {
    if (typeof text !== 'string' || !text || text.length > MAX_LENGTH) throw new Error('missing or too long');
    let data;
    try {
        data = JSON.parse(fromBase64Url(text));
    } catch {
        throw new Error('not a valid link');
    }
    const fail = (why) => { throw new Error(why); };
    const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
    const num = (x, min = -1e12, max = 1e12) => (typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max ? x : fail('bad number'));
    const bool = (x) => (typeof x === 'boolean' ? x : fail('bad switch'));
    const oneOf = (x, list) => (list.includes(x) ? x : fail('bad option'));
    const name = (x) => (typeof x === 'string' && NAME.test(x) ? x : fail('bad name'));
    const int = (x, min, max) => (Number.isInteger(x) && x >= min && x <= max ? x : fail('bad whole number'));
    // A slider value: in range and on the slider's step, so the control can hold it.
    const onStep = (x, min, max, step) => {
        num(x, min, max);
        const k = (x - min) / step;
        return Math.abs(k - Math.round(k)) < 1e-9 ? x : fail('bad setting');
    };
    const color = (x) => (typeof x === 'string' && COLOR.test(x) ? x : fail('bad colour'));

    if (!isObj(data)) fail('not a valid link');
    if (data.v !== SHARE_VERSION) fail(data.v > SHARE_VERSION ? 'made by a newer version' : 'unknown version');
    const s = data.s === 'custom' || Object.hasOwn(SCENARIOS, data.s) ? data.s : fail('unknown scenario');

    const out = { s, t: num(data.t ?? 0), f: data.f == null ? null : name(data.f), p: data.p === undefined ? false : bool(data.p) };
    if (data.r !== undefined) out.r = int(data.r, 0, 2 ** 31);

    if (s === 'custom') {
        const c = isObj(data.c) ? data.c : fail('missing settings');
        if (!Array.isArray(c.planets) || c.planets.length < 1 || c.planets.length > 4) fail('bad planets');
        out.c = {
            numSuns: oneOf(c.numSuns, [1, 2, 3]),
            blackHole: bool(c.blackHole),
            relativistic: bool(c.relativistic),
            planets: c.planets.map((p) => {
                if (!isObj(p)) fail('bad planet');
                return {
                    color: typeof p.color === 'string' && PLANET_COLOR.test(p.color) ? p.color : fail('bad colour'),
                    mass: onStep(p.mass, 1, 100, 1),
                    proximity: onStep(p.proximity, 50, 400, 10),
                    shape: onStep(p.shape, 0.5, 1.5, 0.05),
                };
            }),
        };
    }

    if (data.b !== undefined) {
        if (!Array.isArray(data.b) || data.b.length > MAX_SHARED_BODIES) fail('bad bodies');
        out.b = data.b.map((e) => {
            if (!Array.isArray(e) || e.length < 8 || e.length > 9) fail('bad body');
            const flags = int(e[7], 0, 7);
            return {
                name: name(e[0]),
                mass: num(e[1], 1e-9, MAX_MASS),
                x: num(e[2], -MAX_POSITION, MAX_POSITION),
                y: num(e[3], -MAX_POSITION, MAX_POSITION),
                vx: num(e[4], -MAX_SPEED, MAX_SPEED),
                vy: num(e[5], -MAX_SPEED, MAX_SPEED),
                color: color(e[6]),
                isBlackHole: Boolean(flags & 1),
                isStar: Boolean(flags & 2),
                planetIndex: flags & 4 ? int(e[8], 0, 3) : undefined,
            };
        });
        if (new Set(out.b.map((b) => b.name)).size !== out.b.length) fail('duplicate names');
    }

    const d = isObj(data.d) ? data.d : fail('missing display');
    const ov = Array.isArray(d.overlays) && d.overlays.length === 4 ? d.overlays.map(bool) : fail('bad overlays');
    out.d = {
        starfield: bool(d.starfield),
        lensing: bool(d.lensing),
        trailLength: num(d.trailLength, 0, 400),
        trailColor: oneOf(d.trailColor, TRAIL_COLORS),
        overlays: ov,
        frame: oneOf(d.frame, FRAMES),
        ghost: bool(d.ghost),
        tidal: bool(d.tidal),
        timeSpeed: num(d.timeSpeed, 0.1, 10),
    };

    const cam = Array.isArray(data.cam) && data.cam.length === 3 ? data.cam : fail('bad camera');
    out.cam = [num(cam[0], -1e8, 1e8), num(cam[1], -1e8, 1e8), num(cam[2], 0.01, 100)]; // zoom as the UI allows
    return out;
}

// The body entries for a snapshot (see the format above).
export function packBodies(bodies) {
    return bodies.map((b) => {
        const flags = (b.isBlackHole ? 1 : 0) | (b.isStar ? 2 : 0) | (b.planetIndex !== undefined ? 4 : 0);
        const entry = [b.name, b.mass, b.position.x, b.position.y, b.velocity.x, b.velocity.y, b.color, flags];
        if (b.planetIndex !== undefined) entry.push(b.planetIndex);
        return entry;
    });
}
