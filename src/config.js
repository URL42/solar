// Simulation units live here so physics, presets and tests agree on them.
// Units are "pixels", "mass units" and "steps"; one step is one frame for now.
export const SIM = Object.freeze({
    G: 0.5,           // gravitational constant
    dt: 1,            // timestep per step
    minDistance: 10,  // distances below this are clamped when computing force
    minRadius: 2,     // smallest body radius (interim until Stage 2's density-based radius)
});
