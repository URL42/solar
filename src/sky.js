// WebGL2 sky: the starfield from starfield.js, drawn on the GPU so black holes can lens
// it. Each pixel looks up the star it would see after the light is bent by every hole,
// using the thin-lens equation for point masses. Falls back (returns null) without WebGL2.
import { SHADOW } from './blackhole-render.js';
import { LAYERS, buildTile, layerPlacement } from './starfield.js';
import { worldToScreen } from './camera.js';

const MAX_HOLES = 8;
// Einstein radius as a multiple of the shadow radius. The true value depends on the
// observer–lens–source distances, which this 2D view doesn't have; 3× puts the ring
// just outside the accretion disk's glow, where it's visible.
const EINSTEIN_PER_SHADOW = 3;

const VERTEX = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform float uFlipH;      // drawing-buffer height in device px (for the y flip)
uniform float uDpr;
uniform sampler2D uTile[3];
uniform vec3 uLayer[3];    // per layer: origin x, origin y (CSS px), CSS px per tile
uniform int uHoleCount;
uniform vec3 uHole[${MAX_HOLES}]; // per hole: x, y (CSS px), Einstein radius (CSS px)
out vec4 outColor;

void main() {
    // This pixel's position in CSS px, y down like the 2D canvas.
    vec2 p = vec2(gl_FragCoord.x, uFlipH - gl_FragCoord.y) / uDpr;

    // Thin-lens equation, summed over holes: the light reaching p came from
    // β = p − Σ θE² (p − h) / |p − h|². Near a hole this stretches stars into arcs
    // and forms an Einstein ring at |p − h| = θE.
    vec2 beta = p;
    for (int i = 0; i < ${MAX_HOLES}; i++) {
        if (i >= uHoleCount) break;
        vec2 d = p - uHole[i].xy;
        float r2 = max(dot(d, d), 1.0);
        beta -= uHole[i].z * uHole[i].z * d / r2;
    }

    // Same layers, placement and blending as the 2D starfield (tiles are premultiplied).
    vec3 color = vec3(0.0);
    for (int i = 0; i < 3; i++) {
        vec2 uv = (beta - uLayer[i].xy) / uLayer[i].z;
        vec4 t = i == 0 ? texture(uTile[0], uv) : i == 1 ? texture(uTile[1], uv) : texture(uTile[2], uv);
        color = t.rgb + color * (1.0 - t.a);
    }
    outColor = vec4(color, 1.0);
}`;

function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
}

// Returns { draw, resize, usable() } for the given canvas, or null if WebGL2 isn't
// available. If the GPU context is lost later, usable() turns false and the caller
// falls back to the 2D starfield (restoring the context isn't attempted).
export function createSky(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    let lost = false;
    canvas.addEventListener('webglcontextlost', () => { lost = true; });

    let program;
    try {
        program = gl.createProgram();
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    } catch (err) {
        console.warn('Lensing unavailable:', err.message);
        return null;
    }
    gl.useProgram(program);

    // One triangle that covers the whole screen.
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const u = (name) => gl.getUniformLocation(program, name);
    const uniforms = {
        flipH: u('uFlipH'), dpr: u('uDpr'), tile: u('uTile'), layer: u('uLayer'),
        holeCount: u('uHoleCount'), hole: u('uHole'),
    };
    gl.uniform1iv(uniforms.tile, [0, 1, 2]);

    // One texture per layer, created once; a DPR change re-uploads into the same ones.
    // WebGL2 can repeat non-power-of-two textures, which the 797 and 1231 px tiles need.
    const textures = LAYERS.map((_, i) => {
        const texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return texture;
    });

    let tilesDpr = 0;
    function uploadTiles(dpr) {
        // Same tiles as the 2D starfield (≤ 2× resolution), premultiplied for blending.
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        LAYERS.forEach((layer, i) => {
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, textures[i]);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildTile(layer, dpr));
        });
        tilesDpr = dpr;
    }

    const holeData = new Float32Array(MAX_HOLES * 3);

    // Keeps a layer's origin within one tile of zero (the pattern repeats, so this
    // changes nothing visible), so shader coordinates stay small after long pans.
    const wrap = (v, span) => ((v % span) + span) % span;

    return {
        usable: () => !lost,
        // Matches the canvas backing store to the view (CSS px × DPR).
        resize(view) {
            canvas.width = Math.round(view.width * view.dpr);
            canvas.height = Math.round(view.height * view.dpr);
        },
        draw(bodies, camera, view) {
            const dpr = Math.min(view.dpr, 2);
            if (tilesDpr !== dpr) uploadTiles(dpr);
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform1f(uniforms.flipH, gl.drawingBufferHeight);
            gl.uniform1f(uniforms.dpr, view.dpr);
            gl.uniform3fv(uniforms.layer, LAYERS.flatMap((layer) => {
                const place = layerPlacement(layer, camera, view);
                return [wrap(place.x, place.span), wrap(place.y, place.span), place.span];
            }));
            let n = 0;
            for (const b of bodies) {
                if (!b.isBlackHole || n === MAX_HOLES) continue;
                const at = worldToScreen(camera, b.position.x, b.position.y);
                holeData[n * 3] = at.x;
                holeData[n * 3 + 1] = at.y;
                holeData[n * 3 + 2] = EINSTEIN_PER_SHADOW * SHADOW * b.radius * camera.zoom;
                n++;
            }
            gl.uniform1i(uniforms.holeCount, n);
            gl.uniform3fv(uniforms.hole, holeData);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        },
    };
}
