// Predicted path for a body about to be thrown: runs the real integrator on copies of
// the system, so the preview is exactly what will happen if nothing else changes
// (no drags, edits or time-direction changes) before the throw is released.
import { cloneBodies, step } from './physics.js';

// bodies: the current system; thrown: the would-be new body (not yet in `bodies`).
// Stops after maxSteps, when the time budget runs out (heavy scenes get a shorter
// preview instead of dropped frames), or when the thrown body merges into another.
// Returns { points: [{ x, y }], end: 'steps' | 'budget' | 'merged' }; points[0] is
// the start.
export function predictPath(bodies, thrown, params, { maxSteps = 600, budgetMs = 4, now = () => performance.now() } = {}) {
    const copies = cloneBodies([...bodies, thrown]);
    let system = [...copies.values()];
    const me = copies.get(thrown);
    const points = [{ x: me.position.x, y: me.position.y }];
    const deadline = now() + budgetMs;
    for (let i = 0; i < maxSteps; i++) {
        system = step(system, params).bodies;
        if (!system.includes(me)) {
            // Absorbed this step: its last position is where it hit.
            points.push({ x: me.position.x, y: me.position.y });
            return { points, end: 'merged' };
        }
        points.push({ x: me.position.x, y: me.position.y });
        if (i % 4 === 3 && now() > deadline) return { points, end: 'budget' };
    }
    return { points, end: 'steps' };
}
