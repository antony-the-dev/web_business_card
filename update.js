// update.js: the "new version in progress" home page.
// Blocks blur in, the name decodes, then a build log runs: each stage rebuilds
// the figure (figure.js exposes window.FIGURE), and once the last rebuild lands
// the finale plays: the core pulses, the ticks flash in a wave, a beam of light
// crosses from the figure to the text and the release row decodes to "soon".
(function () {
    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var dict = (window.SITE_DICT && window.SITE_DICT.update) || {};
    var stages = dict.log || ["requirements", "prototype", "evals & tests", "review", "release"];
    var state = dict.state || { ok: "done", run: "in progress", soon: "soon" };

    var log = document.getElementById("up-log");
    var bar = document.getElementById("up-bar");
    var status = document.getElementById("up-status");
    var GLYPHS = "01<>/{}[]#*+=_";
    var FINAL_PCT = 92;
    var last = stages.length - 1;

    // ----- build log markup -----
    var rows = stages.map(function (label) {
        var li = document.createElement("li");
        li.innerHTML = '<span class="mk" aria-hidden="true">··</span><span class="lb"></span><span class="st"></span>';
        li.querySelector(".lb").textContent = label;
        log.appendChild(li);
        return li;
    });

    function mark(i, kind) {
        var li = rows[i];
        li.className = kind;
        li.querySelector(".mk").textContent = kind === "ok" ? "✓" : kind === "run" ? "›" : "··";
        li.querySelector(".st").textContent = state[kind] || "";
    }

    // One short announcement per finished stage, instead of every span change
    function announce(i, kind) { status.textContent = stages[i] + ": " + (state[kind] || ""); }

    function progress(pct) { bar.style.width = pct + "%"; }

    // ----- entrance -----
    // Background tabs can leave a transition parked at its start state
    // (same guard as the old home page): if opacity never moved, force the end state.
    function reveal(el) {
        el.classList.add("in");
        setTimeout(function () {
            if (parseFloat(getComputedStyle(el).opacity) < 0.5) {
                el.style.transition = "none";
                el.style.opacity = "1";
                el.style.filter = "none";
                el.style.transform = "none";
            }
        }, 1000);
    }
    var enter = document.querySelectorAll(".up-in");

    if (reduceMotion) {
        Array.prototype.forEach.call(enter, function (el) { el.classList.add("in"); });
        for (var r0 = 0; r0 < last; r0++) mark(r0, "ok");
        mark(last, "soon");
        progress(FINAL_PCT);
        return;
    }

    Array.prototype.forEach.call(enter, function (el, i) {
        setTimeout(function () { reveal(el); }, 200 + i * 120);
    });

    // ----- helpers -----
    function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

    // A hidden tab pauses rendering, so the figure would never finish a rebuild there.
    function whenVisible() {
        if (!document.hidden) return Promise.resolve();
        return new Promise(function (res) {
            document.addEventListener("visibilitychange", function on() {
                if (!document.hidden) { document.removeEventListener("visibilitychange", on); res(); }
            });
        });
    }

    // Poll a condition each frame, giving up after `max` ms so the log never stalls.
    // Only visible time counts: a hidden tab stops frames, and the wait resumes when it is back.
    function until(cond, max) {
        var spent = 0, prev = performance.now();
        return new Promise(function (res) {
            (function check() {
                var now = performance.now();
                spent += Math.min(100, now - prev); prev = now;
                if (cond() || spent > max) return res();
                requestAnimationFrame(check);
            })();
        });
    }

    // The figure is ready, or failed for real: Three.js and figure.js are deferred and can be
    // slow on a weak connection, so wait for the page load instead of a fixed timer.
    function figureReady() {
        if (window.FIGURE) return Promise.resolve(window.FIGURE);
        return new Promise(function (res) {
            function settle() { until(function () { return !!window.FIGURE; }, 1500).then(function () { res(window.FIGURE || null); }); }
            if (document.readyState === "complete") settle();
            else window.addEventListener("load", settle, { once: true });
        });
    }

    // Glyph decode: characters settle left to right. Used for the name and the final status.
    function decode(el, target, delay, dur) {
        var start = performance.now() + delay;
        function esc(c) { return c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c; }
        return new Promise(function (res) {
            function frame(now) {
                var p = Math.max(0, Math.min(1, (now - start) / dur));
                var settled = Math.floor(p * target.length);
                var html = "";
                for (var i = 0; i < target.length; i++) {
                    var ch = target[i];
                    if (i < settled || ch === " ") html += esc(ch);
                    else html += '<span class="sc">' + esc(GLYPHS[(Math.random() * GLYPHS.length) | 0]) + "</span>";
                }
                el.innerHTML = html;
                if (p < 1) requestAnimationFrame(frame); else { el.textContent = target; res(); }
            }
            requestAnimationFrame(frame);
        });
    }

    var nameEl = document.getElementById("up-name");
    decode(nameEl, nameEl.textContent, 400, 1000);

    // A visitor's tap mid-log is queued by figure.js; the log waits for it and counts it as the stage's rebuild.

    // Without WebGL (or if Three.js fails) the figure never appears: drop its band and hint.
    function noFigure() {
        var hint = document.getElementById("up-hint");
        if (hint) hint.style.display = "none";
        document.getElementById("fig-box").style.display = "none";
        document.body.classList.add("no-fig");
    }

    // ----- build sequence -----
    async function run() {
        await sleep(1300);  // let the entrance and the figure's fly-in get going
        var fig = await figureReady();
        if (!fig) noFigure();

        for (var i = 0; i < last; i++) {
            await whenVisible();
            mark(i, "run");
            progress(((i + 0.4) / stages.length) * 100);
            await sleep(250);
            if (fig) {
                await until(function () { return !fig.busy(); }, 8000);
                fig.rebuild();
                // wait for the rebuild to start, then to land
                await until(function () { return fig.busy(); }, 1500);
                await until(function () { return !fig.busy(); }, 8000);
            } else {
                await sleep(1100);
            }
            mark(i, "ok");
            announce(i, "ok");
            progress(((i + 1) / stages.length) * 100);
            await sleep(150);
        }
        // four rebuilds walk cube → hex prism → icosahedron → octahedron → cube
        if (fig) await until(function () { return !fig.busy(); }, 8000);
        await sleep(350);   // let the solid sit for a breath before the finale
        await whenVisible();
        finale(fig, true);
    }

    // full = the first time in this session: pulse, then the beam, the tick wave and the heading shine
    // in sequence. A repeat visit (language switch) only settles the log, without the light show.
    function finale(fig, full) {
        try { sessionStorage.setItem("up-done", "1"); } catch (e) { /* private mode */ }
        if (fig) fig.pulse();
        mark(last, "soon");
        announce(last, "soon");
        progress(FINAL_PCT);
        bar.parentNode.classList.add("live");
        var st = rows[last].querySelector(".st");
        decode(st, st.textContent, full ? 700 : 150, 700);
        if (!full) return;

        setTimeout(function () {
            document.querySelector(".up-beam").classList.add("go");
            // the ticks flash in a quick wave as the beam's front reaches the text column
            rows.slice(0, last).forEach(function (li, i) {
                setTimeout(function () {
                    li.classList.add("flash");
                    setTimeout(function () { li.classList.remove("flash"); }, 500);
                }, 650 + i * 70);
            });
        }, 300);
        var h = document.getElementById("up-heading");
        setTimeout(function () { h.classList.add("shine"); }, 900);
        h.addEventListener("animationend", function () { h.classList.remove("shine"); }, { once: true });
    }

    // A second visit in the same session (a language switch reloads the page)
    // skips the build and lands straight on the finale.
    var seen = false;
    try { seen = sessionStorage.getItem("up-done") === "1"; } catch (e) { /* private mode */ }
    if (seen) {
        for (var r = 0; r < last; r++) mark(r, "ok");
        progress((last / stages.length) * 100);
        sleep(1200).then(figureReady).then(function (fig) {
            if (!fig) noFigure();
            return whenVisible().then(function () { finale(fig, false); });
        });
    } else {
        run();
    }
})();
