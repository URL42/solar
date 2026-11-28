// Predicted path for a body about to be thrown: runs the real integrator on copies of
// the system, so the preview is exactly what will happen if nothing else changes
// (no drags, edits or time-direction changes) before the throw is released.
import { cloneBodies, step } from './physics.js';
import { Particles } from './particles.js';

// Reused every frame (allocating one per call made ~58 KB of garbage a frame).
const SCRATCH = new Particles();

// bodies: the current system; thrown: the would-be new body (not yet in `bodies`).
// Stops after maxSteps, when the time budget runs out (heavy scenes get a shorter
// preview instead of dropped frames), or when the thrown body merges into another.
// With tidal on, it also stops where the thrown body would be shredded.
// Returns { points: [{ x, y }], end: 'steps' | 'budget' | 'merged' }; points[0] is
// the start. (A shredding counts as 'merged': the body ends there either way.)
// Existing particles are left out: they don't affect the bodies.
export function predictPath(bodies, thrown, params, { maxSteps = 600, budgetMs = 4, now = () => performance.now(), tidal = false } = {}) {
    const copies = cloneBodies([...bodies, thrown]);
    let system = [...copies.values()];
    const scratch = tidal ? SCRATCH : null; // only to detect disruption
    const me = copies.get(thrown);
    // Each point carries its simulation time offset t (steps from now, signed by the
    // direction of time), for the rotating frame; the caller adds the current time.
    const points = [{ x: me.position.x, y: me.position.y, t: 0 }];
    const deadline = now() + budgetMs;
    for (let i = 0; i < maxSteps; i++) {
        system = step(system, params, undefined, scratch).bodies;
        if (scratch) scratch.count = 0; // only needed to see disruptions; keep the palette
        if (!system.includes(me)) {
            // Absorbed this step: its last position is where it hit.
            points.push({ x: me.position.x, y: me.position.y, t: (i + 1) * params.dt });
            return { points, end: 'merged' };
        }
        points.push({ x: me.position.x, y: me.position.y, t: (i + 1) * params.dt });
        if (i % 4 === 3 && now() > deadline) return { points, end: 'budget' };
    }
    return { points, end: 'steps' };
}
