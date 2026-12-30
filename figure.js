// figure.js: a glass strut-built solid that assembles itself on load and rebuilds into the next solid on tap.
// Needs Three.js r128, #fig-box and #fig-canvas. A page can set window.FIGURE_OPTS = { buildMs }
// before this file loads to change the rebuild time. All tuning lives in SCENE_CONFIG.
(function () {
    const OPTS = window.FIGURE_OPTS || {};
    const canvas = document.getElementById("fig-canvas");
    const box = document.getElementById("fig-box");
    if (!canvas || !box || typeof THREE === "undefined") return;
    const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

    // ===== Palette =====
    // cube tints the wireframe and glass; scan colours the pulse light
    const COLORS = {
        ink: [0.93, 0.97, 1.0],        // off-white
        cube: [0.13, 0.83, 0.93],      // cyan
        orange: [1.0, 0.34, 0.13],
        scan: [0.85, 1.0, 1.0],        // near-white cyan
        glint: [1.0, 1.0, 1.0],        // pane highlight
        // core: hot centre, cyan rim and halo
        coreHot: [1.0, 1.0, 1.0], coreGlow: [0.13, 0.83, 0.93],
        // thin-film iridescence on the core's grazing edge: two tints and a strength
        coreIrid: [[0.52, 0.45, 1.0], [0.35, 1.0, 0.8]], coreIridK: 0.7
    };

    // ===== SCENE_CONFIG =====
    const SCENE_CONFIG = {
        cube: {
            desktop: { scale: 0.9, grid: 3, lineOpacity: 0.75, rot: 0.0025 },
            mobile: { scale: 1, grid: 3, lineOpacity: 0.42, rot: 0.0025 }
        },
        // solids a tap steps through, in order
        shapes: ["cube", "hexPrism", "icosahedron", "octahedron"],
        // rebuild: each strut pops out, swings round and snaps into the next solid
        build: {
            durationMs: OPTS.buildMs || 3000,  // first strut lift-off to the last snap
            strutMs: 850,      // one strut's trip; short vs durationMs keeps few pieces in the air
            lift: { desktop: 0.22, mobile: 0.18 },   // pop-out distance before a strut travels
            jitter: 0.15       // shuffle in the bottom-up assembly order (0 = strict sweep)
        },
        // glass: one pane per lattice cell; glazeMs = bottom-up fade-in
        glass: { opacity: { desktop: 0.85, mobile: 0.8 }, glazeMs: 1400 },
        // optional rebuild effects, each with its own switch
        rebuildFx: {
            // shards: glass panes fly from the old solid and dock into the new one
            // lagMs: the glass trails the frame, so the struts read as building first
            // ms close to build.strutMs keeps glass and frame on one front, with the next panes still in place
            shards: { on: true, ms: 750, lift: { desktop: 0.28, mobile: 0.22 }, tumble: 0.9, glintMs: 450, lagMs: 130 },
            blueprint: { on: true, drawMs: 800, opacity: { desktop: 0.4, mobile: 0.35 } }, // next solid's dashed outline
            settle: { on: true, ms: 600, amp: 0.05 },            // one small bounce as the core re-forms
            verifyScan: true,                                    // one pulse once the core re-forms
            push: -0.05                                          // camera dolly mid-rebuild (< 0 pulls back: room for the pieces)
        },
        // idle breathing: faces drift out along their normals in a travelling wave
        explode: { amp: { desktop: 0.1, mobile: 0.05 }, periodMs: 4800, wave: 2.2 },
        // pulse: a shell of light expanding from the core to `reach` (scene units) over ms;
        // width = shell thickness
        scan: { ms: 1900, width: 0.26, reach: 2.4, firstDelayMs: 3500 },
        // core: metaballs raymarched in a proxy sphere that hugs the drops (pad = halo room, keeps it cheap);
        // smooth-min k forms the necks. A tap pours it to the shell over outMs, it re-forms over inMs.
        core: {
            pad: 0.26, blobs: 11, k: 0.12, flow: 0.9, halo: 10, shell: 0.95, outMs: 900, inMs: 1300, energy: 0.32,
            // energy wave: the front expands to waveReach on a pour and recedes on re-forming
            waveReach: 2.3, waveW: 0.35,
            // desktop: the core stretches toward the cursor; after holdMs the tip pinches off `gap` further out
            reach: { len: 0.36, ease: 0.05, holdMs: 1100, gap: 0.1 },
            // scroll slosh: underdamped spring (k, damp), offset capped at `max` core units,
            // saturating at `speed` px/s; the cap keeps the drop from tearing apart
            slosh: { max: 0.2, speed: 1500, k: 110, damp: 7 },
            gathered: { r0: 0.17, r: [0.075, 0.105], dist: [0.06, 0.1] },
            scattered: { r0: 0.085, r: [0.045, 0.08], dist: [0.26, 0.5] },
            // the last `spray.n` satellites are tiny droplets flung further out
            spray: { n: 3, r: [0.022, 0.036], dist: [0.5, 0.64] },
            // stagger: spread of the per-droplet tear-off windows; jiggle: wobble on each tear-off / merge
            stagger: 0.5, jiggle: 0.07,
            cycleMs: 15000, holdMs: 6000, dissolveMs: 3500, driftMs: 2000,
            flare: 0.45, glassLight: 1.05, strutLight: 0.75,
            // glow: a soft halo round the core, `r` scene units wide; white: how far the core's light on the glass leans to white
            glow: { r: 1.15, k: 0.42 }, white: 0.45, shapes: { cube: 1, hexPrism: 1, icosahedron: 1.08, octahedron: 0.85 }
        },
        // desktop cursor lean (radians at the screen edge)
        parallax: { x: 0.16, y: 0.28, ease: 0.04 },
        // glass light: softbox reflection, far-side dimming (panes / struts and beads), desktop cursor torch
        light: { spec: 0.4, depthFloor: 0.2, wireFloor: 0.15, hover: 0.5, hoverR: 0.045 },
        // drag to spin, coasting with inertia
        touch: { spin: 0.006, friction: 0.97, maxPitch: 0.5, dragPx: 6 },
        dot: { size: 0.07, opacity: 0.85 },
        cubeDiagonals: true,               // face diagonals on the cube (false = plain grid)
        // sparkMs: time constant of the lock-in spark; blinkSpeed: slow per-node shimmer
        twinkle: { sparkMs: 260, blinkSpeed: 0.025 },
        wobble: 0.5,           // camera axis precession (0 = plain orbit)
        // on load the core shows alone for leadMs, then fires a pulse and the first solid builds round it
        // like a rebuild: struts and panes fly in from a loose cloud (`from` x their slot's distance, plus
        // `spread`), small at first (`stub` of their size). speed: how much faster than a tap's rebuild
        assemble: { from: 1.3, spread: 0.25, stub: 0.3, speed: 1.5, leadMs: 600 },
        bootFadeMs: 500,       // fade-in on load
        panFrac: 0.22,         // desktop: shift the figure toward screen-right (0 = centred)
        // desktop: room the solid needs, so it stays off the text (`text`) and the right edge.
        // half = its widest half-width over the canvas height; gaps in px
        clear: { text: "main section", half: 0.37, gap: 28, edge: 16 }
    };
    const C = SCENE_CONFIG;
    const WAVE_DIR = new THREE.Vector3(0.3, 1, 0.2).normalize(); // the breathing wave rolls mostly upward

    // viewport profile, re-evaluated on resize / rotate
    const mq = window.matchMedia("(max-width: 900px)");
    let vp = mq.matches ? "mobile" : "desktop";

    const HALF = 1.1;  // cube half-size in scene units; the other solids fit the same box

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, box.clientWidth / box.clientHeight, 0.1, 1000);
    camera.position.z = 3.0;
    // MSAA only below 2x DPR: multisampling the layered glass more than doubled the frame cost
    const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: window.devicePixelRatio < 2, alpha: true });
    let boxW = box.clientWidth, boxH = box.clientHeight;   // cached: read on resize only, not every frame
    renderer.setSize(boxW, boxH);
    // capped at 2: a 3x screen would render 2.25x the pixels for no visible gain
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // desktop: size follows the height and position the width, so a narrow window needs a smaller,
    // shifted solid to fit between the text and the edge
    let fit = 1, figX = 0;   // scale factor and the solid's centre in px
    const ring = document.createElement("span");   // keyboard focus ring round the solid (style.css)
    ring.className = "fig-ring";
    canvas.after(ring);
    function applyPan() {
        fit = 1; figX = boxW / 2;
        if (vp === "desktop") {
            const el = document.querySelector(C.clear.text);
            const left = (el ? el.getBoundingClientRect().right : 0) + C.clear.gap, right = boxW - C.clear.edge;
            fit = Math.max(0.4, Math.min(1, (right - left) / (2 * C.clear.half * boxH)));
            const half = C.clear.half * boxH * fit;
            figX = Math.max(left + half, Math.min(right - half, boxW * (0.5 + C.panFrac)));
        }
        camera.aspect = boxW / boxH;
        camera.setViewOffset(boxW, boxH, boxW / 2 - figX, 0, boxW, boxH);
        const r = Math.min((vp === "desktop" ? 0.43 : 0.475) * boxH * fit, boxW - figX - 4);
        ring.style.cssText = "left:" + (figX - r) + "px;top:" + (boxH / 2 - r) + "px;width:" + 2 * r + "px;height:" + 2 * r + "px";
    }
    applyPan();

    // ===== SOLIDS =====
    // Built face by face: strut = [p, q, n, c], tile = [[p1, p2, p3], [b1, b2, b3], n, c].
    // b = edge coordinates (a quad's split diagonal is pinned to 1); shared edges are two struts.
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const lerp3 = (A, B, D, u, v) => [0, 1, 2].map((d) => A[d] + (B[d] - A[d]) * u + (D[d] - A[d]) * v);
    // outward unit normal of the plane (A, B, D), oriented away from the origin via c
    function facing(A, B, D, c) {
        let n = norm(cross(sub(B, A), sub(D, A)));
        if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] < 0) n = [-n[0], -n[1], -n[2]];
        return n;
    }

    // triangle face A,B,C cut into an F-frequency triangular lattice
    function triFace(out, A, B, C3, F) {
        const c = [0, 1, 2].map((d) => (A[d] + B[d] + C3[d]) / 3), n = facing(A, B, C3, c);
        const P = (i, j) => lerp3(A, B, C3, i / F, j / F);
        const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
        for (let i = 0; i < F; i++) for (let j = 0; i + j < F; j++) {
            out.struts.push([P(i, j), P(i + 1, j), n, c], [P(i, j), P(i, j + 1), n, c], [P(i + 1, j), P(i, j + 1), n, c]);
            out.tiles.push([[P(i, j), P(i + 1, j), P(i, j + 1)], I, n, c]);                              // upward cell
            if (i + j < F - 1) out.tiles.push([[P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], I, n, c]);  // downward cell
        }
    }
    // quad face spanned by A->B (nu cells) and A->D (nv cells)
    function quadFace(out, A, B, D, nu, nv) {
        const c = lerp3(A, B, D, 0.5, 0.5), n = facing(A, B, D, c);
        const P = (i, j) => lerp3(A, B, D, i / nu, j / nv);
        for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
            if (i < nu) out.struts.push([P(i, j), P(i + 1, j), n, c]);
            if (j < nv) out.struts.push([P(i, j), P(i, j + 1), n, c]);
            if (i < nu && j < nv) {
                // two triangles, diagonal P(i,j)-P(i+1,j+1) pinned so only the cell's rim glows
                out.tiles.push([[P(i, j), P(i + 1, j), P(i + 1, j + 1)], [[1, 1, 0], [0, 1, 0], [0, 1, 1]], n, c]);
                out.tiles.push([[P(i, j), P(i + 1, j + 1), P(i, j + 1)], [[1, 0, 1], [0, 0, 1], [0, 1, 1]], n, c]);
            }
        }
    }

    const SOLIDS = {
        // G x G grid on every face, plus corner-to-corner diagonals
        cube(G) {
            const out = { struts: [], tiles: [] }, H = HALF, faces = [];
            for (const s of [-H, H]) {
                faces.push([[s, -H, -H], [s, H, -H], [s, -H, H]]);   // x = ±H
                faces.push([[-H, s, -H], [H, s, -H], [-H, s, H]]);   // y = ±H
                faces.push([[-H, -H, s], [H, -H, s], [-H, H, s]]);   // z = ±H
            }
            for (const [A, B, D] of faces) {
                quadFace(out, A, B, D, G, G);
                if (C.cubeDiagonals) {
                    const c = lerp3(A, B, D, 0.5, 0.5), n = facing(A, B, D, c);
                    const P = (i, j) => lerp3(A, B, D, i / G, j / G);
                    for (let k = 0; k < G; k++) out.struts.push([P(k, k), P(k + 1, k + 1), n, c], [P(k, G - k), P(k + 1, G - k - 1), n, c]);
                }
            }
            return out;
        },
        octahedron() {
            const out = { struts: [], tiles: [] }, R = HALF * 1.5, F = 3;
            const X = [[R, 0, 0], [-R, 0, 0]], Y = [[0, R, 0], [0, -R, 0]], Z = [[0, 0, R], [0, 0, -R]];
            for (const x of X) for (const y of Y) for (const z of Z) triFace(out, x, y, z, F);
            return out;
        },
        // hexagonal prism, tilted (TILT) so the cap reads as a hexagon
        hexPrism() {
            const out = { struts: [], tiles: [] }, R = HALF * 1.2, H = HALF * 0.8;
            const ring = (y) => [0, 1, 2, 3, 4, 5].map((k) => {
                const a = Math.PI / 6 + k * Math.PI / 3;
                return [Math.cos(a) * R, y, Math.sin(a) * R];
            });
            const top = ring(H), bot = ring(-H);
            for (let k = 0; k < 6; k++) {
                const k1 = (k + 1) % 6;
                triFace(out, [0, H, 0], top[k], top[k1], 2);     // caps: 6-slice fan
                triFace(out, [0, -H, 0], bot[k], bot[k1], 2);
                quadFace(out, top[k], top[k1], bot[k], 1, 2);    // sides: edges + one mid ring
                // cross-bracing in every side cell, matching the cube's diagonals
                const A = top[k], B = top[k1], D = bot[k], c = lerp3(A, B, D, 0.5, 0.5), n = facing(A, B, D, c);
                const P = (i, j) => lerp3(A, B, D, i, j / 2);
                for (let j = 0; j < 2; j++) out.struts.push([P(0, j), P(1, j + 1), n, c], [P(1, j), P(0, j + 1), n, c]);
            }
            return out;
        },
        // 20 triangles, each subdivided once
        icosahedron() {
            const out = { struts: [], tiles: [] }, R = HALF * 1.45, p = (1 + Math.sqrt(5)) / 2;
            const V = [];
            for (const a of [-1, 1]) for (const b of [-p, p]) V.push([0, a, b], [a, b, 0], [b, 0, a]);
            const n = Math.hypot(1, p);
            V.forEach((v) => { v[0] *= R / n; v[1] *= R / n; v[2] *= R / n; });
            const edge = 2 * R / n, near = (a, b) => Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) - edge) < 1e-6;
            for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) {
                if (near(V[a], V[b]) && near(V[b], V[c]) && near(V[a], V[c])) triFace(out, V[a], V[b], V[c], 2);
            }
            return out;
        }
    };
    const TILT = { hexPrism: [1.2, 0, 0.18] };   // x/y/z rotation baked into a solid

    // glass: one mesh per solid; the breathing offset in glassVS must match the CPU strut formula in animate()
    const shared = {
        uTime: { value: 0 }, uAmp: { value: 0 }, uOmega: { value: 0 }, uKappa: { value: C.explode.wave },
        uDir: { value: WAVE_DIR }, uScanY: { value: 99 }, uScanW: { value: C.scan.width },
        uColor: { value: new THREE.Color() }, uScanColor: { value: new THREE.Color() },
        uGlintColor: { value: new THREE.Color() }, uLight: { value: new THREE.Vector3(-0.5, 0.75, 0.45).normalize() },
        uSpec: { value: C.light.spec }, uDepthFloor: { value: C.light.depthFloor },
        uNear: { value: 1 }, uFar: { value: 5 }, uMouse: { value: new THREE.Vector2(9, 9) }, uAspect: { value: 1 },
        uHover: { value: 0 }, uHoverR: { value: C.light.hoverR },
        uCoreLight: { value: 0 }, uCoreColor: { value: new THREE.Color() }, uEnergy: { value: 0 },
        uWaveR: { value: 0 }, uWaveW: { value: C.core.waveW }, uScanK: { value: 1 }
    };
    const glassVS = [
        "attribute vec3 aBary;",
        "attribute vec3 aNormalF;",
        "attribute vec3 aCenter;",
        "attribute float aDelay;",
        "attribute float aGlint;",
        "uniform float uTime, uAmp, uOmega, uKappa, uScanY, uScanW, uScanK, uGlaze, uNear, uFar, uAspect, uHoverR, uEnergy, uWaveR, uWaveW;",
        "uniform vec3 uDir;",
        "uniform vec2 uMouse;",
        "varying vec3 vBary, vN, vV, vP;",
        "varying float vFres, vScan, vGlaze, vGlint, vDepth, vHover, vPlane, vEnergy;",
        "void main() {",
        "    float w = 0.5 + 0.5 * sin(uOmega * uTime - uKappa * dot(aCenter, uDir));",
        "    vec3 p = position + aNormalF * uAmp * w;",
        "    vP = p; vPlane = abs(dot(aNormalF, p));   // distance from the core to the pane's plane",
        "    vGlint = aGlint;",
        "    vec4 mv = modelViewMatrix * vec4(p, 1.0);",
        "    vec3 nv = normalize(normalMatrix * aNormalF), vv = normalize(-mv.xyz);",
        "    vFres = pow(1.0 - abs(dot(nv, vv)), 3.0);",
        "    vN = nv; vV = vv;",
        "    vDepth = clamp((uFar + mv.z) / (uFar - uNear), 0.0, 1.0);   // 1 = nearest pane, 0 = far side",
        "    float rr = length(p), s = (rr - uScanY) / uScanW;",
        "    vScan = uScanK * exp(-s * s);   // the core's pulse: a sphere of light rolling outward",
        "    float fr = uWaveR - rr;",
        "    vEnergy = uEnergy * (0.8 * smoothstep(-uWaveW, 0.0, fr) + 1.4 * exp(-fr * fr / (uWaveW * uWaveW)));   // lit behind the wave front, brightest on it",
        "    vGlaze = smoothstep(aDelay, aDelay + 0.25, uGlaze);",
        "    vBary = aBary;",
        "    gl_Position = projectionMatrix * mv;",
        "    vec2 dm = (gl_Position.xy / gl_Position.w - uMouse) * vec2(uAspect, 1.0);",
        "    vHover = exp(-dot(dm, dm) / uHoverR);   // cursor torch",
        "}"
    ].join("\n");
    const glassFS = [
        "uniform vec3 uColor, uScanColor, uGlintColor, uLight;",
        "uniform vec3 uCoreColor;",
        "uniform float uOpacity, uSpec, uDepthFloor, uHover, uCoreLight;",
        "varying vec3 vBary, vN, vV, vP;",
        "varying float vFres, vScan, vGlaze, vGlint, vDepth, vHover, vPlane, vEnergy;",
        "void main() {",
        "    float e = min(min(vBary.x, vBary.y), vBary.z);   // 0 on the pane's rim",
        "    float soft = 1.0 - smoothstep(0.0, 0.2, e);        // wide inner glow: flashes and energy",
        "    float rim = 0.35 * soft + 0.65 * (1.0 - smoothstep(0.0, 0.055, e));   // polished edge: the resting glass",
        // reflection of a rectangular softbox: it slides over coplanar panes as one sheet of glass
        "    vec3 vv = normalize(vV), R = reflect(-vv, vN * sign(dot(vN, vv)));",
        "    vec3 lx = normalize(cross(vec3(0.0, 1.0, 0.0), uLight)), ly = cross(uLight, lx);",
        "    float rf = dot(R, uLight);",
        "    vec2 q = abs(vec2(dot(R, lx), dot(R, ly)) / max(rf, 0.001));",
        "    float spec = uSpec * step(0.001, rf) * (1.0 - smoothstep(0.42, 0.5, q.x)) * (1.0 - smoothstep(0.72, 0.8, q.y));",
        "    float hov = uHover * vHover;",
        "    float a = (0.02 + 0.3 * rim) * (0.16 + 0.84 * vFres) + 0.45 * vScan * (0.25 + soft) + 0.8 * vGlint * (0.25 + soft)",
        "            + spec * (0.3 + 0.8 * rim) + hov * (0.2 + soft);",
        "    vec3 col = mix(uColor, uScanColor, clamp(vScan + vGlint + 0.6 * hov, 0.0, 1.0));   // scan / docking flash / torch",
        "    col = mix(col, uGlintColor, clamp(spec, 0.0, 0.8));",
        // the core is a point light: brightest where a pane faces it, falling off with distance
        "    float d2 = dot(vP, vP), cl = uCoreLight * vPlane * vPlane / (d2 * (0.2 + d2) + 0.001);",
        "    cl = min(cl, 0.75) * mix(1.0, 0.3, smoothstep(-0.25, 0.25, dot(vN, vv)));   // mostly the inner walls: near panes stay clear over the core",
        "    col = mix(col, uCoreColor, clamp(cl * 1.6, 0.0, 0.6));",
        "    a += vEnergy * (0.1 + 0.55 * soft);   // the core's light poured into the structure",
        "    col = mix(col, uScanColor, clamp(vEnergy * 1.4, 0.0, 0.6));",
        "    col *= mix(vec3(0.5, 0.66, 0.95), vec3(1.0), vDepth);   // the far side cools off",
        "    a = a * mix(uDepthFloor, 1.0, vDepth * vDepth) + cl * (0.5 + 0.9 * rim);   // far side dimmer, except for the core's light on it",
        "    gl_FragColor = vec4(col, a * uOpacity * vGlaze);",
        "}"
    ].join("\n");
    function glassMesh(tiles) {
        const T = tiles.length, V = T * 3;
        const P = new Float32Array(V * 3), Bc = new Float32Array(V * 3), Nf = new Float32Array(V * 3), Cf = new Float32Array(V * 3), Dl = new Float32Array(V);
        let lo = Infinity, hi = -Infinity;
        tiles.forEach((tl) => { const y = (tl[0][0][1] + tl[0][1][1] + tl[0][2][1]) / 3; lo = Math.min(lo, y); hi = Math.max(hi, y); });
        tiles.forEach((tl, t) => {
            const y = (tl[0][0][1] + tl[0][1][1] + tl[0][2][1]) / 3;
            for (let k = 0; k < 3; k++) {
                const v = t * 3 + k;
                P.set(tl[0][k], v * 3); Bc.set(tl[1][k], v * 3); Nf.set(tl[2], v * 3); Cf.set(tl[3], v * 3);
                Dl[v] = (y - lo) / ((hi - lo) || 1) * 0.9;   // glazes bottom-up
            }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(P, 3));
        g.setAttribute("aBary", new THREE.BufferAttribute(Bc, 3));
        g.setAttribute("aNormalF", new THREE.BufferAttribute(Nf, 3));
        g.setAttribute("aCenter", new THREE.BufferAttribute(Cf, 3));
        g.setAttribute("aDelay", new THREE.BufferAttribute(Dl, 1));
        g.setAttribute("aGlint", new THREE.BufferAttribute(new Float32Array(V), 1));
        const m = new THREE.ShaderMaterial({
            uniforms: Object.assign({ uOpacity: { value: 0 }, uGlaze: { value: 0 } }, shared),
            vertexShader: glassVS, fragmentShader: glassFS,
            transparent: true, depthWrite: false, side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(g, m);
        mesh.visible = false;
        return mesh;
    }

    // in-flight glass: one dynamic mesh holding both solids' panes, rewritten every frame
    let flight = null;
    function allocateFlight(T) {
        if (flight) { figure.remove(flight); flight.geometry.dispose(); flight.material.dispose(); }
        const V = T * 3, g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(V * 3), 3));
        g.setAttribute("aBary", new THREE.BufferAttribute(new Float32Array(V * 3), 3));
        g.setAttribute("aNormalF", new THREE.BufferAttribute(new Float32Array(V * 3), 3));
        g.setAttribute("aCenter", new THREE.BufferAttribute(new Float32Array(V * 3), 3));
        g.setAttribute("aDelay", new THREE.BufferAttribute(new Float32Array(V), 1));
        g.setAttribute("aGlint", new THREE.BufferAttribute(new Float32Array(V), 1));
        const m = new THREE.ShaderMaterial({
            uniforms: Object.assign({ uOpacity: { value: 0 }, uGlaze: { value: 1.3 } }, shared),
            vertexShader: glassVS, fragmentShader: glassFS,
            transparent: true, depthWrite: false, side: THREE.DoubleSide
        });
        flight = new THREE.Mesh(g, m);
        flight.visible = false;
        flight.frustumCulled = false;   // rewritten every frame; a cached bounding sphere would go stale
        figure.add(flight);
    }

    // Pair old and new panes greedily by centre distance; spares merge into / split off the nearest pane.
    // Each pair keeps the vertex order that travels least, so a shard does not flip.
    const PERMS = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]];
    let plan = null;
    // fade: a shard is unseen until it sets off (the first build)
    function planShards(A, B, fade) {
        const Ta = A.T, Tb = B.T, M = Math.max(Ta, Tb);
        const d2 = (a, i, b, j) => { const x = a.tcn[i * 3] - b.tcn[j * 3], y = a.tcn[i * 3 + 1] - b.tcn[j * 3 + 1], z = a.tcn[i * 3 + 2] - b.tcn[j * 3 + 2]; return x * x + y * y + z * z; };
        const n = Ta * Tb, cost = new Float32Array(n), idx = new Uint32Array(n);
        for (let i = 0; i < Ta; i++) for (let j = 0; j < Tb; j++) { cost[i * Tb + j] = d2(A, i, B, j); idx[i * Tb + j] = i * Tb + j; }
        idx.sort((a, b) => cost[a] - cost[b]);
        const usedA = new Uint8Array(Ta), usedB = new Uint8Array(Tb), pairs = [];
        for (let k = 0; k < n && pairs.length < Math.min(Ta, Tb); k++) {
            const i = (idx[k] / Tb) | 0, j = idx[k] % Tb;
            if (usedA[i] || usedB[j]) continue;
            usedA[i] = usedB[j] = 1; pairs.push([i, j, 0]);
        }
        const nearest = (a, i, b, T) => { let best = 0, bd = Infinity; for (let j = 0; j < T; j++) { const dd = d2(a, i, b, j); if (dd < bd) { bd = dd; best = j; } } return best; };
        for (let i = 0; i < Ta; i++) if (!usedA[i]) pairs.push([i, nearest(A, i, B, Tb), 1]);   // merges into a new pane
        for (let j = 0; j < Tb; j++) if (!usedB[j]) pairs.push([nearest(B, j, A, Ta), j, 2]);   // splits off an old pane
        plan = {
            fade: !!fade,
            M: M, src: new Float32Array(M * 9), dst: new Float32Array(M * 9),
            na: new Float32Array(M * 3), nb: new Float32Array(M * 3), axis: new Float32Array(M * 3),
            spin: new Float32Array(M), delay: new Float32Array(M), locked: new Uint8Array(M), glint: new Float32Array(M)
        };
        const bary = flight.geometry.attributes.aBary.array;
        let lo = Infinity, hi = -Infinity;
        pairs.forEach(([i, j, mode], s) => {
            const fx = C.rebuildFx.shards;
            let perm = PERMS[0];
            if (mode === 0) {
                let bestC = Infinity;
                for (const pm of PERMS) {
                    let c = 0;
                    for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) { const e = A.tri[i * 9 + k * 3 + d] - B.tri[j * 9 + pm[k] * 3 + d]; c += e * e; }
                    if (c < bestC) { bestC = c; perm = pm; }
                }
            }
            for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) {
                plan.src[s * 9 + k * 3 + d] = mode === 2 ? A.tcn[i * 3 + d] : A.tri[i * 9 + k * 3 + d];
                plan.dst[s * 9 + k * 3 + d] = mode === 1 ? B.tcn[j * 3 + d] : B.tri[j * 9 + perm[k] * 3 + d];
                bary[s * 9 + k * 3 + d] = mode === 1 ? A.tb[i * 9 + k * 3 + d] : B.tb[j * 9 + perm[k] * 3 + d];
            }
            plan.na.set(A.tn.subarray(i * 3, i * 3 + 3), s * 3);
            plan.nb.set(B.tn.subarray(j * 3, j * 3 + 3), s * 3);
            const ax = norm([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]);
            plan.axis.set(ax, s * 3);
            plan.spin[s] = (Math.random() < 0.5 ? -1 : 1) * fx.tumble * (0.5 + 0.5 * Math.random());
            const h = B.tcn[j * 3 + 1];
            plan.delay[s] = h; lo = Math.min(lo, h); hi = Math.max(hi, h);
        });
        // docking order: bottom-up by landing height, lightly shuffled
        const lag = C.rebuildFx.shards.lagMs || 0, span = Math.max(0, C.build.durationMs - C.rebuildFx.shards.ms - lag);
        for (let s = 0; s < M; s++) plan.delay[s] = lag + (Math.pow((plan.delay[s] - lo) / ((hi - lo) || 1), 0.7) * (1 - C.build.jitter) + Math.random() * C.build.jitter) * span;
        flight.geometry.attributes.aBary.needsUpdate = true;
        flight.geometry.attributes.aDelay.array.fill(0);
        flight.geometry.attributes.aDelay.needsUpdate = true;
        flight.geometry.setDrawRange(0, M * 3);
    }

    // shard pose at rebuild time: breaks off, tumbles on an arc and snaps in (same path as the struts)
    const sv = new Float32Array(9), sc = [0, 0, 0], sn = [0, 0, 0];
    function shardsFrame(dt, time) {
        const fx = C.rebuildFx.shards, L = fx.lift[vp], g = flight.geometry.attributes;
        const fp = g.position.array, fn = g.aNormalF.array, fgl = g.aGlint.array, fd = g.aDelay.array;
        for (let s = 0; s < plan.M; s++) {
            const u = clamp01((time - plan.delay[s]) / fx.ms), o9 = s * 9, o3 = s * 3;
            const e = travel(u), lf = L * liftAt(u), blend = e, la = lf * (1 - e), lb = lf * e;
            const arc = Math.sin(Math.PI * e) * L * 0.6, ang = Math.sin(Math.PI * e) * plan.spin[s];
            sc[0] = sc[1] = sc[2] = 0;
            for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) {
                const v = plan.src[o9 + k * 3 + d] + (plan.dst[o9 + k * 3 + d] - plan.src[o9 + k * 3 + d]) * blend + plan.na[o3 + d] * la + plan.nb[o3 + d] * lb;
                sv[k * 3 + d] = v; sc[d] += v / 3;
            }
            // swing out round the body, not through it
            const cr = Math.hypot(sc[0], sc[1], sc[2]) || 1;
            for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) sv[k * 3 + d] += sc[d] / cr * arc;
            for (let d = 0; d < 3; d++) sc[d] += sc[d] / cr * arc;
            // tumble about the shard's own centre (Rodrigues)
            if (ang !== 0) {
                const ax = plan.axis[o3], ay = plan.axis[o3 + 1], az = plan.axis[o3 + 2], cs = Math.cos(ang), sn1 = Math.sin(ang);
                for (let k = 0; k < 3; k++) {
                    const x = sv[k * 3] - sc[0], y = sv[k * 3 + 1] - sc[1], z = sv[k * 3 + 2] - sc[2];
                    const dot = ax * x + ay * y + az * z;
                    sv[k * 3] = sc[0] + x * cs + (ay * z - az * y) * sn1 + ax * dot * (1 - cs);
                    sv[k * 3 + 1] = sc[1] + y * cs + (az * x - ax * z) * sn1 + ay * dot * (1 - cs);
                    sv[k * 3 + 2] = sc[2] + z * cs + (ax * y - ay * x) * sn1 + az * dot * (1 - cs);
                }
            }
            fp.set(sv, o9);
            // current face normal (fresnel), facing out of the body
            const ux = sv[3] - sv[0], uy = sv[4] - sv[1], uz = sv[5] - sv[2], vx = sv[6] - sv[0], vy = sv[7] - sv[1], vz = sv[8] - sv[2];
            unit(sn, uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx, [plan.nb[o3], plan.nb[o3 + 1], plan.nb[o3 + 2]]);
            if (sn[0] * sc[0] + sn[1] * sc[1] + sn[2] * sc[2] < 0) { sn[0] = -sn[0]; sn[1] = -sn[1]; sn[2] = -sn[2]; }
            for (let k = 0; k < 3; k++) fn.set(sn, o9 + k * 3);
            // docking flash
            if (u >= 0.85 && !plan.locked[s]) { plan.locked[s] = 1; plan.glint[s] = 1; }
            if (plan.glint[s] > 0) plan.glint[s] = Math.max(0, plan.glint[s] - dt / fx.glintMs);
            fgl[s * 3] = fgl[s * 3 + 1] = fgl[s * 3 + 2] = plan.glint[s];
            // the glaze ramp doubles as the fade-in: uGlaze is 1.3 on this mesh
            if (plan.fade) fd[s * 3] = fd[s * 3 + 1] = fd[s * 3 + 2] = 1.3 - 0.25 * smooth(Math.min(1, u / 0.2));
        }
        if (plan.fade) g.aDelay.needsUpdate = true;
        g.position.needsUpdate = g.aNormalF.needsUpdate = g.aGlint.needsUpdate = true;
    }

    // blueprint: the solid's outline as dashed lines, shared edges drawn once
    function blueprint(struts) {
        const seen = new Set(), pts = [];
        const key = (a) => a.map((v) => Math.round(v * 1000)).join(",");
        struts.forEach((st) => {
            const k1 = key(st[0]), k2 = key(st[1]), k = k1 < k2 ? k1 + "|" + k2 : k2 + "|" + k1;
            if (!seen.has(k)) { seen.add(k); pts.push(...st[0], ...st[1]); }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts), 3));
        const lines = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ dashSize: 0.05, gapSize: 0.04, transparent: true, opacity: 0, depthWrite: false }));
        lines.computeLineDistances();
        lines.visible = false;
        return lines;
    }

    // Every solid is padded to S struts (the largest count): spares are zero-length struts
    // on a real node, invisible at rest, and grow out / fold in during a rebuild.
    let S = 0, solids = [];
    function buildSolids(G) {
        solids.forEach((sd) => [sd.glass, sd.ghost].forEach((o) => { figure.remove(o); o.geometry.dispose(); o.material.dispose(); }));
        const v = new THREE.Vector3();
        const raw = C.shapes.map((name) => {
            const out = SOLIDS[name](G), tilt = TILT[name];
            if (tilt) {
                const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt[0], tilt[1], tilt[2]));
                const turn = (pt) => { v.set(pt[0], pt[1], pt[2]).applyMatrix4(rot); pt[0] = v.x; pt[1] = v.y; pt[2] = v.z; };
                const seen = new Set();  // normals/centres are shared arrays: rotate each one once
                const once = (pt) => { if (!seen.has(pt)) { seen.add(pt); turn(pt); } };
                out.struts.forEach((st) => st.forEach(once));
                out.tiles.forEach((tl) => { tl[0].forEach(once); once(tl[2]); once(tl[3]); });
            }
            return out;
        });
        S = Math.max(...raw.map((r) => r.struts.length));
        solids = raw.map((out) => {
            const ends = new Float32Array(S * 6), nrm = new Float32Array(S * 3), ctr = new Float32Array(S * 3);
            for (let i = 0; i < S; i++) {
                let a, b, n, c;
                if (i < out.struts.length) [a, b, n, c] = out.struts[i];
                else { a = b = c = out.struts[(Math.random() * out.struts.length) | 0][Math.random() < 0.5 ? 0 : 1]; n = norm(a); }
                ends.set(a, i * 6); ends.set(b, i * 6 + 3); nrm.set(n, i * 3); ctr.set(c, i * 3);
            }
            const T = out.tiles.length, tri = new Float32Array(T * 9), tb = new Float32Array(T * 9), tn = new Float32Array(T * 3), tcn = new Float32Array(T * 3);
            out.tiles.forEach((tl, t) => {
                for (let k = 0; k < 3; k++) { tri.set(tl[0][k], t * 9 + k * 3); tb.set(tl[1][k], t * 9 + k * 3); }
                tn.set(tl[2], t * 3);
                for (let dd = 0; dd < 3; dd++) tcn[t * 3 + dd] = (tl[0][0][dd] + tl[0][1][dd] + tl[0][2][dd]) / 3;
            });
            return { ends: ends, nrm: nrm, ctr: ctr, glass: glassMesh(out.tiles), ghost: blueprint(out.struts), T: T, tri: tri, tb: tb, tn: tn, tcn: tcn };
        });
    }

    // Pair struts with the next solid's slots, nearest midpoints first (greedy), so pieces mostly
    // move locally; endpoints are flipped so no piece turns more than 90°.
    function matchStruts(from, to) {
        const fe = from.ends, te = to.ends;
        const mid = (a, i, d) => (a[i * 6 + d] + a[i * 6 + 3 + d]) / 2;
        const n = S * S, cost = new Float32Array(n), idx = new Uint32Array(n);
        for (let i = 0; i < S; i++) {
            const fx = mid(fe, i, 0), fy = mid(fe, i, 1), fz = mid(fe, i, 2);
            for (let j = 0; j < S; j++) {
                const dx = fx - mid(te, j, 0), dy = fy - mid(te, j, 1), dz = fz - mid(te, j, 2);
                cost[i * S + j] = dx * dx + dy * dy + dz * dz;
                idx[i * S + j] = i * S + j;
            }
        }
        idx.sort((a, b) => cost[a] - cost[b]);
        const usedI = new Uint8Array(S), usedJ = new Uint8Array(S);
        const out = { ends: new Float32Array(S * 6), nrm: new Float32Array(S * 3), ctr: new Float32Array(S * 3) };
        for (let k = 0, left = S; k < n && left; k++) {
            const i = (idx[k] / S) | 0, j = idx[k] % S;
            if (usedI[i] || usedJ[j]) continue;
            usedI[i] = usedJ[j] = 1; left--;
            const a = i * 6, b = j * 6;
            const dot = (fe[a + 3] - fe[a]) * (te[b + 3] - te[b]) + (fe[a + 4] - fe[a + 1]) * (te[b + 4] - te[b + 1]) + (fe[a + 5] - fe[a + 2]) * (te[b + 5] - te[b + 2]);
            if (dot < 0) out.ends.set([te[b + 3], te[b + 4], te[b + 5], te[b], te[b + 1], te[b + 2]], a);
            else out.ends.set(te.subarray(b, b + 6), a);
            out.nrm.set(to.nrm.subarray(j * 3, j * 3 + 3), i * 3);
            out.ctr.set(to.ctr.subarray(j * 3, j * 3 + 3), i * 3);
        }
        return out;
    }

    // geometry: 2 dots per strut; the wireframe shares the dots' position buffer (vertex 2i/2i+1 = strut i)
    const figure = new THREE.Group();
    scene.add(figure);
    const mat = new THREE.ShaderMaterial({
        uniforms: {
            uHot: { value: new THREE.Color() },
            uSize: { value: C.dot.size * renderer.getPixelRatio() },
            uScale: { value: boxH * 0.5 },
            uOpacity: { value: 0 },
            uNear: shared.uNear, uFar: shared.uFar, uFloor: { value: C.light.wireFloor }
        },
        // three r128 PointsMaterial size math (size * pixelRatio, scale = height / 2) plus a per-dot aSize
        vertexShader: [
            "attribute float aSize;",
            "varying vec3 vColor;",
            "uniform float uSize;",
            "uniform float uScale, uNear, uFar, uFloor;",
            "varying float vFade;",
            "void main() {",
            "    vColor = color;",
            "    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);",
            "    vFade = mix(uFloor, 1.0, clamp((uFar + mvPosition.z) / (uFar - uNear), 0.0, 1.0));",
            "    gl_PointSize = uSize * aSize * (uScale / -mvPosition.z);",
            "    gl_Position = projectionMatrix * mvPosition;",
            "}"
        ].join("\n"),
        // bead: a hot centre inside a soft halo
        fragmentShader: [
            "uniform vec3 uHot;",
            "uniform float uOpacity;",
            "varying vec3 vColor;",
            "varying float vFade;",
            "void main() {",
            "    float r = length(gl_PointCoord - 0.5) * 2.0;",
            "    if (r > 1.0) discard;",
            "    float core = 1.0 - smoothstep(0.16, 0.4, r), halo = exp(-r * r * 4.5) * (1.0 - r);",
            "    gl_FragColor = vec4(mix(vColor, uHot, core * 0.7), uOpacity * vFade * min(1.0, core * 1.4 + 0.6 * halo));",
            "}"
        ].join("\n"),
        transparent: true, depthWrite: false, vertexColors: true
    });
    // per-vertex line colour (light on the struts) and alpha (far side fainter)
    const lineMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0, vertexColors: true });
    let geo = null, lineGeo = null, pos, col, lcol, asz;
    let pose, target, delayMs, locked, flash, pop, phase, air, vis;   // air: 0..1, strut off its slot; vis: 0..1, strut shown

    // (re)allocates every per-strut buffer; called on boot and whenever S changes
    function allocate() {
        if (geo) { geo.dispose(); lineGeo.dispose(); }
        while (figure.children.length) figure.remove(figure.children[0]);
        const V = S * 2;
        geo = new THREE.BufferGeometry();
        pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
        col = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
        lcol = new THREE.BufferAttribute(new Float32Array(V * 4), 4);
        asz = new THREE.BufferAttribute(new Float32Array(V).fill(1), 1);
        geo.setAttribute("position", pos); geo.setAttribute("color", col); geo.setAttribute("aSize", asz);
        lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute("position", pos); lineGeo.setAttribute("color", lcol);
        const wire = new THREE.LineSegments(lineGeo, lineMat), nodes = new THREE.Points(geo, mat);
        wire.renderOrder = 1; nodes.renderOrder = 2;
        figure.add(wire); figure.add(nodes);
        flash = new Float32Array(V); pop = new Float32Array(V); phase = new Float32Array(V);
        for (let i = 0; i < V; i++) phase[i] = Math.random() * Math.PI * 2;
        delayMs = new Float32Array(S); locked = new Uint8Array(S); air = new Float32Array(S); vis = new Float32Array(S);
    }

    function applyColors() {
        const cc = COLORS.cube, sc = COLORS.scan;
        shared.uColor.value.setRGB(cc[0], cc[1], cc[2]);
        shared.uScanColor.value.setRGB(sc[0], sc[1], sc[2]);
        const gc = COLORS.glint;
        shared.uGlintColor.value.setRGB(gc[0], gc[1], gc[2]);
        const ik = COLORS.ink;
        mat.uniforms.uHot.value.setRGB(ik[0], ik[1], ik[2]);   // bead centres
        const ch = COLORS.coreHot, cg = COLORS.coreGlow;
        core.uni.uHot.value.setRGB(ch[0], ch[1], ch[2]);   // only ever called after the core is built
        core.uni.uGlow.value.setRGB(cg[0], cg[1], cg[2]);
        const cw = C.core.white;
        shared.uCoreColor.value.setRGB(cg[0] + (1 - cg[0]) * cw, cg[1] + (1 - cg[1]) * cw, cg[2] + (1 - cg[2]) * cw);
        halo.material.color.setRGB(cg[0], cg[1], cg[2]);
        const ia = COLORS.coreIrid[0], ib = COLORS.coreIrid[1];
        core.uni.uIridA.value.setRGB(ia[0], ia[1], ia[2]); core.uni.uIridB.value.setRGB(ib[0], ib[1], ib[2]);
        core.uni.uIrid.value = COLORS.coreIridK;
        solids.forEach((sd) => sd.ghost.material.color.setRGB(cc[0], cc[1], cc[2]));
    }

    // core: metaballs raymarched in a proxy sphere in object space (the drops turn with the solid);
    // the CPU moves the blobs (step), the shader blends them with a smooth minimum
    const core = (function () {
        const CC = C.core, NB = CC.blobs;
        // simplex noise 3D — Ian McEwan / Ashima Arts (MIT)
        const NOISE = [
            "vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }",
            "vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }",
            "vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }",
            "vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }",
            "float snoise(vec3 v) {",
            "    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);",
            "    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);",
            "    vec3 i = floor(v + dot(v, C.yyy));",
            "    vec3 x0 = v - i + dot(i, C.xxx);",
            "    vec3 g = step(x0.yzx, x0.xyz);",
            "    vec3 l = 1.0 - g;",
            "    vec3 i1 = min(g.xyz, l.zxy);",
            "    vec3 i2 = max(g.xyz, l.zxy);",
            "    vec3 x1 = x0 - i1 + C.xxx;",
            "    vec3 x2 = x0 - i2 + C.yyy;",
            "    vec3 x3 = x0 - D.yyy;",
            "    i = mod289(i);",
            "    vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));",
            "    vec3 ns = 0.142857142857 * D.wyz - D.xzx;",
            "    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);",
            "    vec4 x_ = floor(j * ns.z);",
            "    vec4 y_ = floor(j - 7.0 * x_);",
            "    vec4 x = x_ * ns.x + ns.yyyy;",
            "    vec4 y = y_ * ns.x + ns.yyyy;",
            "    vec4 h = 1.0 - abs(x) - abs(y);",
            "    vec4 b0 = vec4(x.xy, y.xy);",
            "    vec4 b1 = vec4(x.zw, y.zw);",
            "    vec4 s0 = floor(b0) * 2.0 + 1.0;",
            "    vec4 s1 = floor(b1) * 2.0 + 1.0;",
            "    vec4 sh = -step(h, vec4(0.0));",
            "    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;",
            "    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;",
            "    vec3 p0 = vec3(a0.xy, h.x);",
            "    vec3 p1 = vec3(a0.zw, h.y);",
            "    vec3 p2 = vec3(a1.xy, h.z);",
            "    vec3 p3 = vec3(a1.zw, h.w);",
            "    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));",
            "    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;",
            "    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);",
            "    m = m * m;",
            "    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));",
            "}"
        ].join("\n");
        const blobs = [];
        for (let i = 0; i < NB; i++) blobs.push(new THREE.Vector4());
        const uni = {
            uHot: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
            uFade: { value: 0 }, uBoost: { value: 1 }, uT: { value: 0 }, uHaloK: { value: 1 },
            uBlobs: { value: blobs }, uCam: { value: new THREE.Vector3(0, 0, 5) },
            uBound: { value: 0.5 }, uK: { value: CC.k }, uHalo: { value: CC.halo },
            uPix: { value: 0.003 }, uLight: { value: new THREE.Vector3(0, 1, 0) },
            uIridA: { value: new THREE.Color() }, uIridB: { value: new THREE.Color() }, uIrid: { value: 0 }
        };
        const VS = [
            "uniform float uBound;",
            "varying vec3 vPos;",
            "void main() {",
            "    vPos = position * uBound;   // a unit sphere sized per frame to hug the drops",
            "    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);",
            "}"
        ].join("\n");
        const FS = [
            "uniform vec3 uHot, uGlow, uCam, uLight, uIridA, uIridB;",
            "uniform vec4 uBlobs[" + NB + "];",
            "uniform float uFade, uBoost, uT, uHaloK, uBound, uK, uHalo, uPix, uIrid;",
            "varying vec3 vPos;",
            NOISE,
            "float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }",
            "float map(vec3 p) {",
            "    float d = length(p - uBlobs[0].xyz) - uBlobs[0].w;",
            "    for (int i = 1; i < " + NB + "; i++) d = smin(d, length(p - uBlobs[i].xyz) - uBlobs[i].w, uK);",
            // slow surface ripple
            "    return d + 0.01 * sin(p.x * 11.0 + uT * 1.7) * sin(p.y * 9.0 - uT * 1.3) * sin(p.z * 10.0 + uT);",
            "}",
            // tetrahedral normal: 4 samples of the field instead of 6
            "vec3 nrm(vec3 p) {",
            "    const vec2 k = vec2(1.0, -1.0);",
            "    return normalize(k.xyy * map(p + k.xyy * 0.002) + k.yyx * map(p + k.yyx * 0.002) + k.yxy * map(p + k.yxy * 0.002) + k.xxx * map(p + k.xxx * 0.002));",
            "}",
            "void main() {",
            "    vec3 rd = normalize(vPos - uCam);",
            // march only the chord of the proxy sphere the ray actually crosses
            "    float tc = -dot(uCam, rd), dc = length(uCam + rd * tc);",
            "    float t = dot(vPos - uCam, rd), tEnd = tc + sqrt(max(uBound * uBound - dc * dc, 0.0));",
            "    float mind = 9.0, tMin = t, hit = -1.0, eps = max(0.5 * uPix, 0.0012);",
            "    for (int i = 0; i < 40; i++) {",
            "        float d = map(uCam + rd * t);",
            "        if (d < mind) { mind = d; tMin = t; }",
            "        if (d < eps) { hit = t; break; }",
            "        t += max(d * 0.9, 0.003);",
            "        if (t > tEnd) break;",
            "    }",
            // halo from the ray's closest approach, faded before the proxy edge so its outline never shows
            "    float edge = 1.0 - smoothstep(uBound - 0.14, uBound - 0.01, dc);",
            "    float g = exp(-max(mind, 0.0) * uHalo) * edge;",
            "    vec3 col = mix(uGlow, uHot, g * g * 0.5);",
            "    float a = uHaloK * 0.7 * g;",
            // coverage fades over ~1.5 px past the silhouette: MSAA does not reach raymarched edges
            "    float cov = hit > 0.0 ? 1.0 : 1.0 - smoothstep(0.0, 1.5 * uPix, mind);",
            "    if (cov > 0.0) {",
            "        vec3 p = uCam + rd * (hit > 0.0 ? hit : tMin), n = nrm(p);",
            "        float facing = max(dot(n, -rd), 0.0), rim = pow(1.0 - facing, 2.4);",
            // slow inner shimmer
            "        float c = 0.5 + 0.5 * snoise(p * 4.5 + vec3(0.0, -uT * 0.35, uT * 0.2));",
            "        vec3 sc = mix(uGlow, uHot, smoothstep(0.1, 0.9, facing) * (0.55 + 0.45 * c));",
            "        sc = sc * (0.8 + 0.3 * c) + uGlow * rim * 1.4;   // neon rim",
            // thin-film iridescence on the grazing edge, drifting with angle, shimmer and time
            "        vec3 ir = mix(uIridA, uIridB, 0.5 + 0.5 * sin(facing * 9.0 + c * 5.0 + uT * 0.8));",
            "        sc = mix(sc, ir * (0.95 + 0.35 * c), pow(1.0 - facing, 1.5) * uIrid);   // a wider band than the neon rim",
            // specular glint and sheen from a light fixed to the camera
            "        float rl = max(dot(reflect(rd, n), uLight), 0.0);",
            "        sc += vec3(1.0) * (1.1 * pow(rl, 60.0) + 0.14 * pow(rl, 6.0));",
            "        col = mix(col, sc, cov); a = mix(a, 1.0, cov);",
            "    }",
            // dither against 8-bit banding in the glow
            "    float dith = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;",
            "    gl_FragColor = vec4(col * uBoost + dith, uFade * a + dith);",
            "}"
        ].join("\n");
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20),
            new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        mesh.renderOrder = -1;   // before the glass: the panes tint it
        mesh.frustumCulled = false;   // resized in the shader every frame
        mesh.visible = false;

        // each satellite orbits its own axis; spread (0..1) blends gathered -> scattered
        const G = CC.gathered, Sc = CC.scattered, rnd = (a) => a[0] + Math.random() * (a[1] - a[0]);
        const sat = [];
        for (let i = 1; i < NB; i++) {
            const y = 1 - 2 * (i - 0.5) / (NB - 1), rr = Math.sqrt(1 - y * y), ph = i * 2.399963;   // fibonacci sphere
            const ax = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
            const spray = i > NB - 1 - CC.spray.n;   // the last few are small spray droplets
            sat.push({
                dir: new THREE.Vector3(Math.cos(ph) * rr, y, Math.sin(ph) * rr), ax: ax,
                w: (0.25 + Math.random() * 0.3) * (Math.random() < 0.5 ? -1 : 1),
                rg: rnd(G.r), rs: spray ? rnd(CC.spray.r) : rnd(Sc.r), dg: rnd(G.dist), ds: spray ? rnd(CC.spray.dist) : rnd(Sc.dist),
                ph: Math.random() * 6.28, del: Math.random() * CC.stagger, was: 0
            });
        }
        const sstep = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };
        let hold = 0, jig = 0, pinched = false;
        // spread 0..1 gathered..scattered, e 0..1 poured out, rk/rdir reach toward the cursor, sl/sax scroll slosh.
        // Returns the proxy radius enclosing every drop plus its halo.
        function step(dt, spread, e, T, rk, rdir, sl, sax) {
            const s = spread, kk = rk * (1 - s) * (1 - e);
            // cursor held near: after holdMs the tongue's tip pinches off
            hold = kk > 0.8 ? hold + dt : Math.max(0, hold - dt * 2);
            const pinch = sstep(CC.reach.holdMs, CC.reach.holdMs + 500, hold);
            if (pinched !== pinch > 0.5) { pinched = pinch > 0.5; jig = Math.min(1.5, jig + 0.5); }
            jig *= Math.exp(-dt / 450);
            const wig = 1 + CC.jiggle * jig * Math.sin(T * 26);   // the drop jiggles after a tear-off / merge
            let ext = 0;
            const r0 = (G.r0 + (Sc.r0 - G.r0) * s) * (1 - sstep(0.05, 0.6, e)) * wig;
            const so = sl * (1 - e), h0 = so * 0.35;   // no slosh while it pours into the frame
            blobs[0].set(0.02 * Math.sin(T * 0.7) + rdir.x * 0.03 * kk + sax.x * h0, 0.02 * Math.sin(T * 0.9 + 1) + rdir.y * 0.03 * kk + sax.y * h0, 0.02 * Math.sin(T * 0.8 + 2) + rdir.z * 0.03 * kk + sax.z * h0, r0);
            if (r0 > 0.001) ext = 0.035 + r0;
            sat.forEach((b, i) => {
                // this droplet's own window of the dissolve: they tear off one by one
                const si = sstep(b.del, b.del + 1 - CC.stagger, s);
                if ((b.was > 0.25) !== (si > 0.25)) jig = Math.min(1.5, jig + 0.35);   // tore off / merged back
                b.was = si;
                b.dir.applyAxisAngle(b.ax, b.w * dt / 1000);
                const wob = 1 + 0.25 * Math.sin(T * 1.3 + b.ph);   // lumps breathe in and out of the drop
                // staggered pour
                const ei = sstep(b.del * 0.5, b.del * 0.5 + 0.75, e);
                let dist = (b.dg * wob) + (b.ds - b.dg * wob) * si;
                dist += (CC.shell - dist) * ei;
                let r = (b.rg + (b.rs - b.rg) * si) * (1 + 0.35 * Math.sin(Math.PI * ei)) * (1 - sstep(0.6, 1, ei));
                let x = b.dir.x * dist, y = b.dir.y * dist, z = b.dir.z * dist;
                if (i < 2 && kk > 0.001) {
                    // tongue: thick root, thin tip that detaches when pinched
                    const L = i === 0 ? 0.2 - 0.03 * pinch : CC.reach.len + CC.reach.gap * pinch;
                    const rt = i === 0 ? 0.095 : 0.07 - 0.02 * pinch;
                    x += (rdir.x * L - x) * kk; y += (rdir.y * L - y) * kk; z += (rdir.z * L - z) * kk;
                    r += (rt - r) * kk;
                    dist = Math.sqrt(x * x + y * y + z * z);
                }
                if (so !== 0) {
                    x += sax.x * so; y += sax.y * so; z += sax.z * so;
                    dist = Math.sqrt(x * x + y * y + z * z);
                }
                blobs[i + 1].set(x, y, z, r);
                if (r > 0.001) ext = Math.max(ext, dist + r);
            });
            return ext + CC.pad;
        }
        return { mesh: mesh, uni: uni, step: step, k: 0, flare: 0, scale: 1, t: 0, clock: 0, out: 0, energy: 0, waveR: 0, sp: 0, frozen: false,
            reachK: 0, reachDir: new THREE.Vector3(1, 0, 0),
            sl: 0, slv: 0, slAxis: new THREE.Vector3(0, 1, 0), prevScroll: 0, scrollOk: false };
    })();

    // soft halo round the core, so its light reaches past the drop
    const halo = (function () {
        const cv = document.createElement("canvas"), n = 128;
        cv.width = cv.height = n;
        const g = cv.getContext("2d"), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
        for (let i = 0; i <= 8; i++) { const r = i / 8; gr.addColorStop(r, "rgba(255,255,255," + (Math.exp(-r * r * 5) * (1 - r)).toFixed(3) + ")"); }
        g.fillStyle = gr; g.fillRect(0, 0, n, n);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
            map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, opacity: 0
        }));
        sp.scale.setScalar(C.core.glow.r * 2);
        return sp;
    })();

    let cur = 0, next = 0, building = false, pending = false, bt = 0;
    let queued = false;    // a tap that came mid-rebuild: it runs once this one lands
    let glazeT = -1;       // ms into the current solid's glazing (-1 = not started)
    let fxT = 0;           // ms since the tap: drives the blueprint drawing
    let landT = 0;         // ms left of the docking flashes after a rebuild (shards stay on screen)
    let settleT = -1;      // ms into the post-build settle bounce (-1 = idle)
    let assembling = false; // the first build, from loose struts and panes
    let leadT = 0;         // ms the core still shows alone before the first build
    let pace = 1;          // time scale: above 1 from the first build until its core has formed
    function boot() {
        const prevS = S;
        buildSolids(C.cube[vp].grid);
        if (S !== prevS || !geo) allocate();
        solids.forEach((sd) => { figure.add(sd.glass); figure.add(sd.ghost); });
        figure.add(halo); figure.add(core.mesh);
        allocateFlight(Math.max(...solids.map((sd) => sd.T)));
        if (assembling) glazeT = 1e9;   // a viewport switch mid-assembly lands on the finished solid
        cur %= solids.length; next = cur; building = pending = assembling = queued = false; landT = leadT = 0;
        vis.fill(1); pace = 1;
        const sd = solids[cur];
        pose = { ends: sd.ends.slice(), nrm: sd.nrm.slice(), ctr: sd.ctr.slice() };
        pos.array.set(pose.ends); pos.needsUpdate = true;
        applyColors();
        if (glazeT >= 0) glazeT = 1e9; // a viewport switch keeps the glass on
    }
    boot();

    // first build: every strut waits unseen as a stub in a loose cloud round its slot, and so do the
    // panes; the core shows first, then the usual rebuild flies them home
    let cloud = null;
    function scatter() {
        const A = C.assemble, e = pose.ends;
        for (let i = 0; i < S; i++) {
            const a = i * 6, dx = e[a + 3] - e[a], dy = e[a + 4] - e[a + 1], dz = e[a + 5] - e[a + 2];
            const len = Math.hypot(dx, dy, dz);
            if (len < 1e-6) continue;   // a piece folded into a node stays there
            const h = len * A.stub / 2, r = () => (Math.random() * 2 - 1) * A.spread;
            const mx = (e[a] + e[a + 3]) / 2 * A.from + r(), my = (e[a + 1] + e[a + 4]) / 2 * A.from + r(), mz = (e[a + 2] + e[a + 5]) / 2 * A.from + r();
            let ux = dx / len + r() * 2, uy = dy / len + r() * 2, uz = dz / len + r() * 2;
            const ul = Math.hypot(ux, uy, uz) || 1;
            ux *= h / ul; uy *= h / ul; uz *= h / ul;
            e.set([mx - ux, my - uy, mz - uz, mx + ux, my + uy, mz + uz], a);
        }
        vis.fill(0);
        const sd = solids[cur], tri = sd.tri.slice(), tcn = sd.tcn.slice();
        for (let t = 0; t < sd.T; t++) for (let d = 0; d < 3; d++) {
            const c = sd.tcn[t * 3 + d], c2 = c * A.from + (Math.random() * 2 - 1) * A.spread;
            tcn[t * 3 + d] = c2;
            for (let k = 0; k < 3; k++) tri[t * 9 + k * 3 + d] = c2 + (sd.tri[t * 9 + k * 3 + d] - c) * A.stub;
        }
        cloud = { T: sd.T, tri: tri, tb: sd.tb, tn: sd.tn, tcn: tcn };
        core.k = 1;   // the core comes up with the page's fade-in
        assembling = true; leadT = A.leadMs;
        pace = A.speed;
    }

    function startBuild() {
        const sd = solids[next];
        target = assembling ? { ends: sd.ends.slice(), nrm: sd.nrm.slice(), ctr: sd.ctr.slice() } : matchStruts(pose, sd);
        if (C.rebuildFx.shards.on) planShards(assembling ? cloud : solids[cur], sd, assembling);
        if (assembling) firePulse();   // light rolls out from the core to meet the pieces
        // assembly order: bottom-up by landing height (normalized), lightly shuffled
        let lo = Infinity, hi = -Infinity;
        const h = new Float32Array(S), te = target.ends;
        for (let i = 0; i < S; i++) { h[i] = (te[i * 6 + 1] + te[i * 6 + 4]) / 2; lo = Math.min(lo, h[i]); hi = Math.max(hi, h[i]); }
        const span = Math.max(0, C.build.durationMs - C.build.strutMs);
        for (let i = 0; i < S; i++) {
            // the front speeds up as it climbs
            const r = Math.pow((h[i] - lo) / ((hi - lo) || 1), 0.7) * (1 - C.build.jitter) + Math.random() * C.build.jitter;
            delayMs[i] = r * span;
        }
        locked.fill(0);
        building = true; bt = 0;
    }
    // pointer: drag to spin (mouse also pitches), a fling coasts;
    // touch-action: pan-y keeps vertical swipes scrolling the page on touch
    let spinY = 0, spinX = 0, velY = 0, velX = 0, dragging = false, dragMoved = false, pX = 0, pY = 0, dX = 0, dY = 0, pT = 0;
    // the grab cursor marks the solid itself, not the whole canvas
    const overSolid = (e) => {
        const b = canvas.getBoundingClientRect();
        return Math.hypot(e.clientX - b.left - figX, e.clientY - b.top - boxH / 2) < C.clear.half * boxH * fit * 1.1;
    };
    canvas.style.touchAction = "pan-y";
    canvas.addEventListener("pointerdown", (e) => {
        dragging = true; dragMoved = false; dX = pX = e.clientX; dY = pY = e.clientY; pT = performance.now(); velY = 0;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ }
        canvas.style.cursor = "grabbing";
    });
    canvas.addEventListener("pointermove", (e) => {
        if (!dragging) { canvas.style.cursor = overSolid(e) ? "grab" : ""; return; }
        const mx = e.clientX - pX, my = e.clientY - pY, nowE = performance.now(), dtE = Math.max(4, nowE - pT);
        pX = e.clientX; pY = e.clientY; pT = nowE;
        if (!dragMoved && Math.hypot(e.clientX - dX, e.clientY - dY) > C.touch.dragPx) dragMoved = true;
        if (!dragMoved) return;
        spinY += mx * C.touch.spin;
        // fling speed in radians per 60 fps frame, smoothed over uneven pointer event spacing
        velY = velY * 0.6 + (mx * C.touch.spin / dtE * 16.67) * 0.4;
        velX = e.pointerType === "touch" ? 0 : my * C.touch.spin;
        spinX = Math.max(-C.touch.maxPitch, Math.min(C.touch.maxPitch, spinX + velX));
    });
    const endDrag = () => {
        if (dragging && performance.now() - pT > 80) velY = 0;   // the finger stopped before lifting: no fling
        dragging = false; canvas.style.cursor = "";
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    // tap / Enter / Space: rebuild into the next solid once the breathing settles (pending)
    function requestRebuild() {
        if (assembling || pending) return;
        if (building || landT > 0) { queued = true; return; }
        next = (cur + 1) % solids.length;
        pending = true; fxT = 0;
    }
    canvas.addEventListener("click", () => {
        if (dragMoved) { dragMoved = false; return; } // that was a spin, not a tap
        requestRebuild();
    });
    window.FIGURE = true;   // read by update.js: the figure is up

    const onMq = () => { vp = mq.matches ? "mobile" : "desktop"; boot(); applyPan(); mat.uniforms.uScale.value = boxH * 0.5; };
    if (mq.addEventListener) mq.addEventListener("change", onMq); else mq.addListener(onMq);

    // desktop: aim the lean at the cursor (smoothed in the loop)
    let aimX = 0, aimY = 0, tiltX = 0, tiltY = 0;
    // cursor torch position, in the canvas' clip space
    let mouseOn = false;
    const mouseNdc = shared.uMouse.value;
    window.addEventListener("pointermove", (e) => {
        if (vp !== "desktop" || e.pointerType === "touch") return;
        aimY = (e.clientX / window.innerWidth - 0.5) * 2 * C.parallax.y;
        aimX = (e.clientY / window.innerHeight - 0.5) * 2 * C.parallax.x;
        const r = canvas.getBoundingClientRect();
        mouseNdc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1));
        mouseOn = true;
    }, { passive: true });
    window.addEventListener("mouseout", (e) => { if (!e.relatedTarget) mouseOn = false; }); // pointer left the window

    // keyboard: focusable button, Enter / Space rebuild; focus shows a ring round the solid and lights
    // the torch on it, instead of an outline round the full-bleed canvas (WCAG 2.4.7)
    let kbFocus = false;
    canvas.tabIndex = 0;
    canvas.removeAttribute("aria-hidden");
    canvas.setAttribute("role", "button");
    canvas.setAttribute("aria-label", document.documentElement.lang === "uk" ? "Перебудувати 3D-фігуру" : "Rebuild the 3D figure");
    canvas.style.outline = "none";
    canvas.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();   // Space would otherwise scroll the page
        requestRebuild();
    });
    canvas.addEventListener("focus", () => {
        if (!canvas.matches(":focus-visible")) return;   // mouse/touch focus: no torch jump
        kbFocus = true;
        mouseNdc.set(2 * figX / boxW - 1, 0);   // the solid's centre on screen
    });
    canvas.addEventListener("blur", () => { kbFocus = false; });

    // skip all work while the figure is off screen
    let onScreen = true;
    if ("IntersectionObserver" in window) {
        new IntersectionObserver((en) => { onScreen = en[0].isIntersecting; }).observe(box);
    }
    // reduced motion: a still view, no orbit, breathing, pulse, lean or coasting; a tap still rebuilds
    const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let bootAt = 0;        // set when the first frame is due

    const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
    // One continuous flight per piece (strut or shard), u = 0..1 of its own trip.
    // travel: blend from the old slot to the new one, done at DOCK.
    // liftAt: radial offset in units of the lift. It eases out from rest, peaks mid-trip and comes in
    // still moving; past DOCK a damped dip carries that speed into the slot and back (the snap),
    // so position and speed stay continuous with no stop between phases.
    const DOCK = 0.85, SNAP = 4 * (1 - DOCK) / (DOCK * Math.PI);   // SNAP matches the arrival speed
    const smooth = (x) => x * x * (3 - 2 * x);
    const travel = (u) => easeInOut(Math.pow(u < DOCK ? u / DOCK : 1, 1.3));   // late peak: the slot pulls the piece in
    function liftAt(u) {
        if (u >= DOCK) { const y = (u - DOCK) / (1 - DOCK); return -SNAP * Math.sin(Math.PI * y) * Math.exp(-4 * y); }
        const x = u / DOCK;
        return 4 * x * (1 - x) * (x < 0.15 ? smooth(x / 0.15) : 1);
    }
    // frame-rate independent smoothing: `r` is the per-frame rate at 60 fps
    let fr = 1;   // this frame's length in 60 fps frames (set in animate)
    const ease = (r) => 1 - Math.pow(1 - r, fr);

    // strut i at its own progress u: lifts out, swings round the body and snaps into the slot
    const ma = [0, 0, 0], mb = [0, 0, 0], ua = [0, 0, 0], ub = [0, 0, 0], ra = [0, 0, 0], rb = [0, 0, 0], m = [0, 0, 0], d = [0, 0, 0];
    function unit(outv, x, y, z, fb) {
        const l = Math.hypot(x, y, z);
        if (l < 1e-6) { outv[0] = fb[0]; outv[1] = fb[1]; outv[2] = fb[2]; return 0; }
        outv[0] = x / l; outv[1] = y / l; outv[2] = z / l; return l;
    }
    const UP = [0, 1, 0];
    function strutAt(i, u, out) {
        const a = i * 6, L = C.build.lift[vp], fe = pose.ends, te = target.ends;
        for (let k = 0; k < 3; k++) { ma[k] = (fe[a + k] + fe[a + 3 + k]) / 2; mb[k] = (te[a + k] + te[a + 3 + k]) / 2; }
        const lb = unit(ub, te[a + 3] - te[a], te[a + 4] - te[a + 1], te[a + 5] - te[a + 2], UP);
        const la = unit(ua, fe[a + 3] - fe[a], fe[a + 4] - fe[a + 1], fe[a + 5] - fe[a + 2], ub);
        if (lb === 0) { ub[0] = ua[0]; ub[1] = ua[1]; ub[2] = ua[2]; } // a piece folding into a node keeps its heading
        unit(ra, ma[0], ma[1], ma[2], UP);
        unit(rb, mb[0], mb[1], mb[2], UP);
        const e = travel(u), lf = L * liftAt(u), arc = Math.sin(Math.PI * e) * L * 0.6;
        for (let k = 0; k < 3; k++) {
            m[k] = ma[k] + (mb[k] - ma[k]) * e + (ra[k] + (rb[k] - ra[k]) * e) * lf;
            d[k] = ua[k] + (ub[k] - ua[k]) * e;
        }
        const mr = Math.hypot(m[0], m[1], m[2]) || 1;
        for (let k = 0; k < 3; k++) m[k] += (m[k] / mr) * arc;   // swing out round the body, not through it
        unit(d, d[0], d[1], d[2], ub);
        const len = la + (lb - la) * e;
        for (let k = 0; k < 3; k++) { out[a + k] = m[k] - d[k] * len / 2; out[a + 3 + k] = m[k] + d[k] * len / 2; }
    }

    let t = REDUCED ? 2.2 : 0, angle = REDUCED ? 0.5 : 0, last = performance.now(), pushK = 0;
    let clock = 0;         // seconds, drives the breathing wave (CPU + shader share it)
    let breath = 1;        // 0..1: exploded-view breathing strength (settles to 0 for a rebuild)
    // pulse: ms into the current one (-1 = idle); the first fires firstDelayMs after the entrance
    let pulseT = -1, pulseWait = C.scan.firstDelayMs;
    const firePulse = () => { if (!REDUCED) pulseT = 0; };

    const perf = { ema: 16, n: 0 };
    const coreTmp = { s: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Quaternion(), light: new THREE.Vector3(-0.45, 0.65, 0.6).normalize(),
        mv: new THREE.Matrix4(), ray: new THREE.Vector3(), f: new THREE.Vector3(), hit: new THREE.Vector3() };
    function animate() {
        requestAnimationFrame(animate);
        const now = performance.now();
        if (!onScreen || document.hidden) { last = now; perf.n = 0; core.scrollOk = false; return; }
        const cube = C.cube[vp];
        // clamped frame time: a backgrounded tab resumes where it left off
        const dt = Math.min(50, now - last); last = now;
        fr = dt / 16.67;
        clock += dt / 1000;
        // adaptive quality: under ~25 fps for ~2 s, step the pixel ratio down
        // (threshold sits below 30 fps power-saving caps)
        // (rebuild frames are left out: they spike on purpose and would trip it)
        if (!building) perf.ema += (dt - perf.ema) * 0.05;
        if (++perf.n > 60 && perf.ema > 40 && renderer.getPixelRatio() > 1) {
            const pr = Math.max(1, renderer.getPixelRatio() - 0.5);
            renderer.setPixelRatio(pr);
            renderer.setSize(boxW, boxH);
            mat.uniforms.uSize.value = C.dot.size * pr;
            perf.n = 0; perf.ema = 16;
        }

        const bootFade = Math.min(1, (now - bootAt) / C.bootFadeMs);

        const base = cube.scale * fit;

        // ----- breathing settles before a rebuild and drifts back after it -----
        const bTarget = (pending || building || landT > 0) ? 0 : 1;
        breath += (bTarget - breath) * ease(bTarget ? 0.02 : 0.14);
        const fx = C.rebuildFx;
        if (leadT > 0 && (leadT -= dt) <= 0) { pending = true; fxT = 0; breath = 0.3; }   // a short run-up for the outline
        if (pending || building) fxT += dt * pace;
        if (pending && breath < 0.02) { breath = 0; pending = false; startBuild(); }

        // ----- rebuild in progress -----
        const P = pos.array;
        if (building) {
            bt += dt * pace;
            for (let i = 0; i < S; i++) {
                const u = clamp01((bt - delayMs[i]) / C.build.strutMs);
                strutAt(i, u, P);
                air[i] = locked[i] || u >= 0.85 ? 0 : smooth(Math.min(1, u / 0.15));
                if (assembling) vis[i] = smooth(Math.min(1, u / 0.2));   // a stub shows as it sets off
                if (u >= 0.85 && !locked[i]) {
                    locked[i] = 1;   // locked in: spark on both ends
                    flash[i * 2] = flash[i * 2 + 1] = 1;
                    pop[i * 2] = pop[i * 2 + 1] = 1;
                }
            }
            if (fx.shards.on) shardsFrame(dt, bt);
            if (bt >= C.build.durationMs) {
                building = false; cur = next;
                pose = target;
                // shards already sit in place; otherwise glaze bottom-up
                glazeT = fx.shards.on ? 1e9 : 0;
                landT = fx.shards.on ? fx.shards.glintMs : 0; // let the last docking flashes finish
                if (assembling) { firePulse(); settleT = 0; }   // the first build lands on a pulse and a bounce
                assembling = false; vis.fill(1); cloud = null;
            }
        } else if (landT > 0) {
            landT -= dt;
            if (landT <= 0 && queued) { queued = false; requestRebuild(); }
            shardsFrame(dt, 1e9);
        }
        if (!building) {
            // rest: every strut rides out with its face on the breathing wave
            const amp = REDUCED ? 0 : C.explode.amp[vp] * breath, om = 2 * Math.PI / (C.explode.periodMs / 1000), kp = C.explode.wave;
            const pe = pose.ends, pn = pose.nrm, pc = pose.ctr;
            for (let i = 0; i < S; i++) {
                const j = i * 3, a = i * 6;
                const w = 0.5 + 0.5 * Math.sin(om * clock - kp * (pc[j] * WAVE_DIR.x + pc[j + 1] * WAVE_DIR.y + pc[j + 2] * WAVE_DIR.z));
                const o = amp * w;
                for (let k = 0; k < 3; k++) { P[a + k] = pe[a + k] + pn[j + k] * o; P[a + 3 + k] = pe[a + 3 + k] + pn[j + k] * o; }
            }
            shared.uAmp.value = amp; shared.uOmega.value = om;
        }
        pos.needsUpdate = true;
        shared.uTime.value = clock;

        // ----- glass: current solid at rest; flying shards and the next blueprint during a rebuild -----
        if (glazeT >= 0 && !building && !pending) glazeT += dt * pace;
        const gBase = C.glass.opacity[vp] * bootFade;
        const flying = fx.shards.on && (building || landT > 0);
        flight.visible = flying;
        flight.material.uniforms.uOpacity.value = gBase;
        solids.forEach((sd, s) => {
            let op = 0;
            if (s === cur && glazeT >= 0 && !flying) op = building ? 0 : (pending && !fx.shards.on) ? gBase * breath : gBase;
            sd.glass.visible = op > 0.001;
            if (sd.glass.visible) {
                const u = sd.glass.material.uniforms;
                u.uOpacity.value = op;
                u.uGlaze.value = Math.min(1.3, glazeT / C.glass.glazeMs * 1.3);
            }
            let gop = 0;
            if (fx.blueprint.on && (pending || building) && s === next) {
                // fades in fast, draws in face by face, fades as the struts fill it
                const fadeOut = building ? 1 - clamp01((bt - C.build.durationMs * 0.6) / (C.build.durationMs * 0.4)) : 1;
                gop = fx.blueprint.opacity[vp] * bootFade * Math.min(1, fxT / 250) * fadeOut;
                const segs = sd.ghost.geometry.attributes.position.count / 2;
                sd.ghost.geometry.setDrawRange(0, 2 * Math.ceil(segs * Math.min(1, fxT / fx.blueprint.drawMs)));
            }
            sd.ghost.visible = gop > 0.001;
            sd.ghost.material.opacity = gop;
        });

        // ----- pulse: a sphere of light rolls out from the core; it starts at rest and always finishes -----
        if (pulseWait > 0 && !assembling && !building && !pending && (pulseWait -= dt) <= 0) firePulse();
        let scanY = 99, scanK = 0;
        if (pulseT >= 0) {
            pulseT += dt;
            const u = pulseT / C.scan.ms;
            if (u >= 1) pulseT = -1;
            else { scanY = C.scan.reach * (1 - (1 - u) * (1 - u)); scanK = 1 - u * u; }   // eases out, fades as it travels
        }
        shared.uScanY.value = scanY;
        shared.uScanK.value = scanK;

        // core: dissolve / gather cycle at rest; a tap pours it into the frame, then it re-forms
        const CR = C.core;
        const rebuilding = building || pending, pouring = rebuilding && !assembling;   // the first build keeps its core
        core.k += (1 - core.k) * ease(0.03);
        core.flare += ((rebuilding ? 1 : 0) - core.flare) * ease(rebuilding ? 0.05 : 0.02);
        const wasOut = core.out;
        // the cycle freezes during a pour so droplets leave from where they are; it resets once poured out
        if (pouring) { core.out = Math.min(1, core.out + dt * pace / CR.outMs); core.frozen = true; }
        else {
            if (core.frozen) { core.clock = 0; core.sp = 0; core.frozen = false; }   // poured out: next it condenses whole
            core.out = Math.max(0, core.out - dt * pace / CR.inMs);
            if (core.out === 0 && !assembling) pace = 1;
        }
        if (wasOut > 0 && core.out === 0) { settleT = 0; if (C.rebuildFx.verifyScan) firePulse(); }   // core re-formed: one pulse, one bounce
        const pour = easeInOut(core.out);
        // energy wave: the front expands on a pour and recedes as the core re-forms
        core.energy = clamp01(pour / 0.1);
        core.waveR = CR.waveReach * clamp01((pour - 0.25) / 0.75);
        shared.uEnergy.value = CR.energy * core.energy * bootFade;
        shared.uWaveR.value = core.waveR;
        const coreTarget = CR.shapes[C.shapes[building ? next : cur]] || 1;
        core.scale += (coreTarget - core.scale) * ease(0.04);
        core.mesh.scale.setScalar(core.scale);
        let spread = 0;
        if (!REDUCED) {
            core.t += dt / 1000 * CR.flow;
            const prevClock = core.clock;
            if (!core.frozen) core.clock = (core.clock + dt) % CR.cycleMs;
            if (core.clock < prevClock && !rebuilding && core.out === 0) firePulse();   // cycle wrapped: regathered
            const c0 = CR.holdMs, c1 = c0 + CR.dissolveMs, c2 = c1 + CR.driftMs;
            spread = core.clock < c0 ? 0 : core.clock < c1 ? easeInOut((core.clock - c0) / CR.dissolveMs)
                : core.clock < c2 ? 1 : 1 - easeInOut(Math.min(1, (core.clock - c2) / (CR.cycleMs - c2)));
        }
        // low-passed so a jump of the cycle still flows
        core.sp += (spread - core.sp) * Math.min(1, dt / 220);
        // slosh: the liquid lags against the scroll; the spring overshoots when scrolling stops
        let slTarget = 0;
        if (!REDUCED) {
            const sy = window.scrollY;
            if (core.scrollOk && dt > 0) slTarget = -CR.slosh.max * Math.tanh((sy - core.prevScroll) / dt * 1000 / CR.slosh.speed);
            core.prevScroll = sy; core.scrollOk = true;
        }
        const hs = Math.min(dt, 32) / 1000;
        core.slv += (CR.slosh.k * (slTarget - core.sl) - CR.slosh.damp * core.slv) * hs;
        core.sl += core.slv * hs;
        core.uni.uBound.value = core.step(REDUCED ? 0 : dt, core.sp, pour, core.t, core.reachK, core.reachDir, core.sl, core.slAxis);
        core.uni.uHaloK.value = 1 - 0.45 * core.sp;   // thinner halo while scattered
        const scanHit = scanK * Math.exp(-(scanY / 0.4) * (scanY / 0.4));   // the drop flares as it fires a pulse
        core.uni.uT.value = core.t;
        core.uni.uFade.value = core.k * bootFade;
        core.uni.uBoost.value = 1 + CR.flare * core.flare + 0.35 * scanHit + 0.25 * Math.min(1, Math.abs(core.sl) / CR.slosh.max);   // brightens with the motion
        // fully poured out = nothing left to draw: skip the raymarch entirely
        core.mesh.visible = core.k * bootFade > 0.01 && pour < 0.985;
        halo.material.opacity = CR.glow.k * core.k * bootFade * (1 + 0.5 * scanHit) * (1 - 0.3 * core.sp) * (1 - pour);
        shared.uCoreLight.value = CR.glassLight * core.k * bootFade * (1 + 0.4 * scanHit) * (1 - 0.35 * core.sp) * (1 - pour);

        if (!REDUCED) { t += 0.01 * fr; angle += cube.rot * fr; }

        // post-build settle: one small bounce, dying out fast
        let settleK = 0;
        if (settleT >= 0) {
            settleT += dt;
            const sp = settleT / fx.settle.ms;
            if (sp >= 1) settleT = -1;
            else if (fx.settle.on && !REDUCED) settleK = fx.settle.amp * Math.sin(sp * Math.PI * 2) * Math.exp(-4 * sp);
        }
        figure.scale.setScalar(base * (1 + settleK));
        // lean toward the cursor (desktop), eased so it floats rather than snaps
        const lean = vp === "desktop" && !REDUCED;
        tiltX += ((lean ? aimX : 0) - tiltX) * ease(C.parallax.ease);
        tiltY += ((lean ? aimY : 0) - tiltY) * ease(C.parallax.ease);
        // spin: coast on the fling, pitch drifts back to level
        if (!dragging) {
            spinY += velY * fr; velY *= Math.pow(C.touch.friction, fr); velX = 0;
            if (REDUCED || Math.abs(velY) < 1e-5) velY = 0;
            spinX *= Math.pow(0.97, fr);
        }
        figure.rotation.set(tiltX + spinX, tiltY + spinY, 0);

        lineMat.opacity = cube.lineOpacity * bootFade;
        mat.uniforms.uSize.value = C.dot.size * renderer.getPixelRatio();
        mat.uniforms.uOpacity.value = C.dot.opacity * bootFade;

        const INK = COLORS.ink, CUB = COLORS.cube, ORANGE = COLORS.orange, SC = COLORS.scan;
        const V = S * 2, sw = C.scan.width;
        // cursor torch strength (eases in/out as the pointer enters/leaves)
        shared.uHover.value += ((((mouseOn && vp === "desktop") || kbFocus) ? C.light.hover : 0) - shared.uHover.value) * ease(0.08);
        const torch = shared.uHover.value > 0.01, aspect = boxW / boxH, hr = C.light.hoverR;
        const blink = C.twinkle.blinkSpeed * fr, spark = Math.exp(-dt / C.twinkle.sparkMs), pDecay = 0.05 * fr;
        shared.uAspect.value = aspect;
        const mv = coreTmp.mv.multiplyMatrices(camera.matrixWorldInverse, figure.matrixWorld).elements;
        const near = shared.uNear.value, far = shared.uFar.value, floor = C.light.wireFloor;
        const glow = shared.uCoreLight.value * CR.strutLight;
        for (let i = 0; i < V; i++) {
            const j = i * 3;
            // pulse and energy-wave light on this vertex
            const rr = Math.sqrt(P[j] * P[j] + P[j + 1] * P[j + 1] + P[j + 2] * P[j + 2]);
            const sy = (rr - scanY) / sw;
            let lit = scanK * Math.exp(-sy * sy);
            if (core.energy > 0) {
                const fr = (core.waveR - rr) / C.core.waveW, u = clamp01(fr + 1);
                lit = Math.max(lit, Math.min(1, 0.55 * core.energy * (0.8 * u * u * (3 - 2 * u) + 1.4 * Math.exp(-fr * fr))));
            }
            if (torch) {
                tv.set(P[j], P[j + 1], P[j + 2]).applyMatrix4(figure.matrixWorld).project(camera);
                const dx = (tv.x - mouseNdc.x) * aspect, dy = tv.y - mouseNdc.y;
                lit = Math.max(lit, shared.uHover.value * 1.4 * Math.exp(-(dx * dx + dy * dy) / hr));
            }
            // colour: hotter toward the core, plus a slow per-node shimmer
            phase[i] += blink;
            const inner = Math.exp(-(P[j] * P[j] + P[j + 1] * P[j + 1] + P[j + 2] * P[j + 2]) * 0.45) * 0.6 + 0.12 * Math.sin(phase[i]);
            let r = CUB[0] + (INK[0] - CUB[0]) * inner, g = CUB[1] + (INK[1] - CUB[1]) * inner, bl = CUB[2] + (INK[2] - CUB[2]) * inner;
            r += (SC[0] - r) * lit; g += (SC[1] - g) * lit; bl += (SC[2] - bl) * lit;
            // orange spark on top + a quick size pop when a strut locks
            if (flash[i] > 0) { flash[i] *= spark; if (flash[i] < 0.01) flash[i] = 0; }
            if (pop[i] > 0) { pop[i] -= pDecay; if (pop[i] < 0) pop[i] = 0; }
            const f = flash[i];
            col.array[j] = r + (ORANGE[0] - r) * f;
            col.array[j + 1] = g + (ORANGE[1] - g) * f;
            col.array[j + 2] = bl + (ORANGE[2] - bl) * f;
            // beads shrink while their strut is in the air: full size means joined
            asz.array[i] = (1 + 1.2 * pop[i] + 0.6 * lit) * (1 - 0.55 * air[i >> 1]) * vis[i >> 1];
            // struts: lit by the core and by the pulse crossing them, fading toward the far side
            const sl = Math.max(lit, Math.min(0.8, glow / (0.3 + rr * rr))), q = i * 4;
            const dp = clamp01((far + mv[2] * P[j] + mv[6] * P[j + 1] + mv[10] * P[j + 2] + mv[14]) / (far - near));
            lcol.array[q] = CUB[0] + (SC[0] - CUB[0]) * sl;
            lcol.array[q + 1] = CUB[1] + (SC[1] - CUB[1]) * sl;
            lcol.array[q + 2] = CUB[2] + (SC[2] - CUB[2]) * sl;
            lcol.array[q + 3] = (floor + (1 - floor) * dp * dp) * vis[i >> 1];
        }
        col.needsUpdate = true;
        lcol.needsUpdate = true;
        asz.needsUpdate = true;

        // camera: orbit + slow axis precession
        // dolly in through the build, ease back out over the landing
        pushK += ((building ? 1 : 0) - pushK) * ease(building ? 0.03 : 0.025);
        const push = smooth(clamp01(pushK)) * (REDUCED ? 0 : C.rebuildFx.push);
        const camR = Math.max(3.0, HALF * cube.scale * 2.4) * (1 - push);
        camera.position.x = Math.sin(angle) * camR + Math.sin(t * 0.23) * C.wobble;
        camera.position.y = Math.sin(angle * 0.5) * 0.5 + Math.sin(t * 0.31) * C.wobble;
        camera.position.z = Math.cos(angle) * camR;
        camera.lookAt(scene.position);
        // the glass depth fade spans the solid's extent as seen from here
        const camD = camera.position.length(), rad = 1.95 * figure.scale.x;
        shared.uNear.value = camD - rad; shared.uFar.value = camD + rad;
        if (core.mesh.visible) {
            core.mesh.updateWorldMatrix(true, false);
            core.mesh.worldToLocal(core.uni.uCam.value.copy(camera.position));
            // one screen pixel in the core's object units (edge smoothing + hit epsilon)
            const ws = core.mesh.getWorldScale(coreTmp.s).x, dist = camera.position.distanceTo(core.mesh.getWorldPosition(coreTmp.p));
            core.uni.uPix.value = 2 * dist / (camera.projectionMatrix.elements[5] * renderer.domElement.height) / ws;
            // the glint's light rides with the camera (upper left, in front), in object space
            core.uni.uLight.value.copy(coreTmp.light).applyQuaternion(camera.quaternion)
                .applyQuaternion(core.mesh.getWorldQuaternion(coreTmp.q).invert());
            // screen-up in object space: the axis the liquid sloshes along when scrolling
            core.slAxis.set(0, 1, 0).applyQuaternion(camera.quaternion).applyQuaternion(coreTmp.q);
            // desktop: pointer ray vs the plane through the core, in core units; the drop reaches toward it
            let rkT = 0;
            if (mouseOn && vp === "desktop" && !dragging && !REDUCED) {
                const ray = coreTmp.ray.set(mouseNdc.x, mouseNdc.y, 0.5).unproject(camera).sub(camera.position).normalize();
                const fwd = camera.getWorldDirection(coreTmp.f), cen = core.mesh.getWorldPosition(coreTmp.p);
                const tt = coreTmp.hit.copy(cen).sub(camera.position).dot(fwd) / Math.max(1e-4, ray.dot(fwd));
                const loc = core.mesh.worldToLocal(coreTmp.hit.copy(camera.position).addScaledVector(ray, tt));
                const d = loc.length();
                rkT = clamp01((d - 0.12) / 0.28) * (1 - clamp01((d - 1.1) / 1.1));
                if (d > 1e-3) core.reachDir.lerp(loc.divideScalar(d), 0.15).normalize();
            }
            core.reachK += (rkT - core.reachK) * ease(C.core.reach.ease);
        }
        renderer.render(scene, camera);
    }
    const tv = new THREE.Vector3();
    // GPU reset: the page's still stands in until the browser hands the context back (three.js re-uploads)
    const lost = (on) => { canvas.style.opacity = on ? 0 : ""; box.classList.toggle("still", on); };
    canvas.addEventListener("webglcontextlost", () => lost(true));
    canvas.addEventListener("webglcontextrestored", () => lost(false));
    function start() {
        bootAt = last = performance.now();
        if (REDUCED) glazeT = 0; else scatter();
        animate();
    }
    // one shader per task, so no single compile holds the page up and none is left for a rebuild
    const shaders = [solids[0].glass, core.mesh, figure];
    (function warmUp() {
        const o = shaders.shift();
        if (!o) return start();
        try { renderer.compile(o, camera); } catch (err) { /* optional */ }
        setTimeout(warmUp, 0);
    })();

    // one resize per frame at most; also follows devicePixelRatio (zoom, moving between screens)
    let resizeQ = false, lastDpr = window.devicePixelRatio;
    window.addEventListener("resize", () => {
        if (resizeQ) return;
        resizeQ = true;
        requestAnimationFrame(() => {
            resizeQ = false;
            const w = box.clientWidth, h = box.clientHeight;
            if (w === boxW && h === boxH && window.devicePixelRatio === lastDpr) return;
            if (window.devicePixelRatio !== lastDpr) { lastDpr = window.devicePixelRatio; renderer.setPixelRatio(Math.min(lastDpr, 2)); }
            boxW = w; boxH = h;
            renderer.setSize(w, h);
            applyPan();                                       // sets camera.aspect + view offset
            mat.uniforms.uScale.value = boxH * 0.5;       // keep dot attenuation frozen to base band
        });
    });
})();
