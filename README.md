# Gravity Simulation

A small browser-based N-body gravity sandbox: suns, planets and optional black holes on an HTML canvas. Plain HTML, CSS and JavaScript, with no build step and no dependencies.

## Run

Open `index.html` in a browser.

## Controls

- **Number of Suns:** 1 (fixed centre), 2 (binary pair) or 3 (figure-eight attempt)
- **Planets:** 1–4, each with its own colour, mass, starting distance and starting speed
- **Enable Black Hole:** makes each sun 10× heavier and draws it as a black hole
- **Tracers:** longer white trails, or horizontal lines that plot each body's x-position
- **Pause/Resume:** while paused, drag a body to move it
- **Camera:** drag to pan, scroll to zoom

Bodies that touch merge into one, keeping their combined mass and momentum.

## Files

- `index.html`: page layout and controls
- `style.css`: styling
- `app.js`: physics, drawing and input handling
