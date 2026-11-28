// Simulation units live here so physics, presets and tests agree on them.
// Units are "pixels", "mass units" and "steps"; at 1x speed, 60 steps run per real second.
export const SIM = Object.freeze({
    G: 0.5,                 // gravitational constant
    dt: 1,                  // length of one step
    stepsPerSecond: 60,     // steps per real second at 1x speed
    maxStepsPerFrame: 240,  // cap so a stalled tab doesn't trigger a huge catch-up
    softening: 2,           // Plummer softening length (px): force uses r² + ε²
    radiusScale: 0.585,     // physical radius = radiusScale · mass^(1/3); a 5000-mass sun is 10 px
    substepAccuracy: 0.01,  // η: substep ≤ η × the shortest pairwise dynamical time (error ∝ η²)
    minSubsteps: 1,         // presets with tightly bound particles raise this
    maxSubsteps: 64,
    adaptive: false,        // true: re-choose the substep length every substep (exact three-body presets)
    collisions: true,       // false: point masses that pass through each other (exact three-body presets)
    c: 60,                  // speed of light: sets black-hole horizons r_s = 2GM/c² (8–14 px for the presets)
    relativistic: false,    // Paczyński–Wiita gravity near black holes (toggled in the UI)
});
