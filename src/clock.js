// Turns real elapsed time into a whole number of fixed-length simulation steps.
// Because every step has the same length, the simulation's result depends only on
// how many steps ran, not on the display's frame rate.
import { SIM } from './config.js';

// Absorbs floating-point error, so 60 frames of 1/60 s count as exactly 60 steps.
const EPSILON = 1e-9;

export class Clock {
    constructor(params = SIM) {
        this.params = params;
        this.speed = 1;       // simulation steps per real step-time (1 = 60 steps/s)
        this.accumulator = 0; // fractional steps carried over to the next frame
        this.time = 0;        // simulation time elapsed, in step units
        this.direction = 1;   // 1 forwards, −1 backwards (reverse playback)
    }

    // Reset also returns to forward time.
    reset() {
        this.accumulator = 0;
        this.time = 0;
        this.direction = 1;
    }

    // One extra step on request (the step button), in the current direction.
    single() {
        this.time += this.params.dt * this.direction;
        return 1;
    }

    // Returns how many steps to run for a frame that took `elapsedSeconds`.
    advance(elapsedSeconds) {
        this.accumulator += elapsedSeconds * this.params.stepsPerSecond * this.speed;
        let steps = Math.floor(this.accumulator + EPSILON);
        this.accumulator = Math.max(this.accumulator - steps, 0);
        if (steps > this.params.maxStepsPerFrame) {
            // Too far behind (e.g. the tab was hidden): drop the backlog instead of
            // freezing the page while catching up.
            steps = this.params.maxStepsPerFrame;
            this.accumulator = 0;
        }
        this.time += steps * this.params.dt * this.direction;
        return steps;
    }
}
