// update.js: the "new version in progress" home page.
// Blocks blur in, the name decodes, then a build log runs: each stage rebuilds
// the figure (figure.js exposes window.FIGURE), and the last one brings the cube
// back for the finale (a light beam across the page and a sheen on the heading).
(function () {
    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var dict = (window.SITE_DICT && window.SITE_DICT.update) || {};
    var stages = dict.log || ["requirements", "prototype", "evals & tests", "review", "release"];
    var state = dict.state || { ok: "done", run: "in progress", soon: "soon" };

    var log = document.getElementById("up-log");
    var bar = document.getElementById("up-bar");
    var canvas = document.getElementById("fig-canvas");

    // ----- build log markup -----
    var rows = stages.map(function (label) {
        var li = document.createElement("li");
        li.innerHTML = '<span class="mk">··</span><span class="lb"></span><span class="st"></span>';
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

    function progress(pct) { bar.style.width = pct + "%"; }

    var FINAL_PCT = 92;

    if (reduceMotion) {
        for (var r = 0; r < rows.length - 1; r++) mark(r, "ok");
        mark(rows.length - 1, "soon");
        progress(FINAL_PCT);
        Array.prototype.forEach.call(document.querySelectorAll(".up-in"), function (el) { el.classList.add("in"); });
        return;
    }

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
    function until(cond, max) {
        var t0 = performance.now();
        return new Promise(function (res) {
            (function check() {
                if (cond() || performance.now() - t0 > max) return res();
                requestAnimationFrame(check);
            })();
        });
    }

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
    Array.prototype.forEach.call(enter, function (el, i) {
        setTimeout(function () { reveal(el); }, 200 + i * 140);
    });

    // ----- name decode: glyphs settle left to right -----
    (function decode() {
        var el = document.getElementById("up-name");
        var target = el.textContent;
        var glyphs = "01<>/{}[]#*+=_";
        var start = performance.now() + 450, dur = 1100;
        el.setAttribute("aria-label", target);
        function frame(now) {
            var p = Math.max(0, Math.min(1, (now - start) / dur));
            var settled = Math.floor(p * target.length);
            var html = "";
            for (var i = 0; i < target.length; i++) {
                var ch = target[i];
                if (i < settled || ch === " ") html += ch === " " ? " " : escapeChar(ch);
                else html += '<span class="sc">' + glyphs[(Math.random() * glyphs.length) | 0] + "</span>";
            }
            el.innerHTML = html;
            if (p < 1) requestAnimationFrame(frame); else el.textContent = target;
        }
        function escapeChar(c) { return c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c; }
        requestAnimationFrame(frame);
    })();

    // A tap or drag on the figure hands it to the visitor: the log keeps running on a timer.
    var visitorDriving = false;
    canvas.addEventListener("pointerdown", function () { visitorDriving = true; });
    canvas.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") visitorDriving = true;
    });

    function figure() { return !visitorDriving && window.FIGURE; }

    // ----- build sequence -----
    async function run() {
        var last = rows.length - 1;
        await sleep(2200);  // let the entrance and the figure's own fly-in finish
        for (var i = 0; i < last; i++) {
            await whenVisible();
            mark(i, "run");
            progress(((i + 0.4) / rows.length) * 100);
            await sleep(500);
            var f = figure();
            if (f) {
                await until(function () { return !f.busy(); }, 4000);
                f.rebuild();
                // wait for the rebuild to start, then to land
                await until(function () { return f.busy(); }, 1500);
                await until(function () { return !f.busy(); }, 9000);
            } else {
                await sleep(1300);
            }
            mark(i, "ok");
            progress(((i + 1) / rows.length) * 100);
            await sleep(300);
        }
        // four rebuilds walk cube → hex prism → icosahedron → octahedron → cube
        await whenVisible();
        mark(last, "soon");
        progress(FINAL_PCT);
        finale();
    }

    function finale() {
        var beam = document.querySelector(".up-beam");
        beam.classList.add("go");
        var h = document.getElementById("up-heading");
        setTimeout(function () { h.classList.add("shine"); }, 250);
        // drop the sheen class afterwards so the heading is plain text again
        h.addEventListener("animationend", function () { h.classList.remove("shine"); }, { once: true });
    }

    run();
})();
