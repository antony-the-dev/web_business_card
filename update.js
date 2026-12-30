// update.js: the "new version in progress" home page.
// The name decodes and the rest of the text types itself in, then a build log runs on its own
// timer. The figure assembles on its own and then waits for the visitor's tap (figure.js).
// The log lands in about 4 s: the ticks flash in a wave and the release row decodes to "soon".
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

    function progress(pct) { bar.style.transform = "scaleX(" + pct / 100 + ")"; }

    if (reduceMotion) {
        for (var r0 = 0; r0 < last; r0++) mark(r0, "ok");
        mark(last, "soon");
        progress(FINAL_PCT);
        return;
    }

    // ----- helpers -----
    function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

    // A hidden tab holds the log, so the visitor sees it run.
    function whenVisible() {
        if (!document.hidden) return Promise.resolve();
        return new Promise(function (res) {
            document.addEventListener("visibilitychange", function on() {
                if (!document.hidden) { document.removeEventListener("visibilitychange", on); res(); }
            });
        });
    }

    // Glyph decode: characters settle left to right. Used for the name and the final status.
    function decode(el, target, delay, dur) {
        var start = performance.now() + delay;
        function esc(c) { return c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c; }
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
            if (p < 1) requestAnimationFrame(frame); else el.textContent = target;
        }
        requestAnimationFrame(frame);
    }

    // Type-in: the text is laid out from the start, so nothing shifts. Letters stay unseen until a
    // short front of glyphs has swept over them, left to right.
    var FRONT = 4, GLYPH_MS = 45;
    function type(el, delay, dur) {
        var text = el.textContent, chars = [];
        el.textContent = "";
        text.split(/(\s+)/).forEach(function (part) {
            if (!part.trim()) return el.append(part);
            Array.from(part).forEach(function (ch) {
                var s = document.createElement("span");
                s.className = "tp";
                s.textContent = ch;
                chars.push(s);
                el.append(s);
            });
        });
        var start = performance.now() + delay, n = chars.length, shown = 0, tick = -1;
        function frame(now) {
            var p = Math.max(0, Math.min(1, (now - start) / dur));
            var head = Math.floor(p * (n + FRONT)), t = (now / GLYPH_MS) | 0;
            for (; shown < Math.min(n, head - FRONT); shown++) chars[shown].className = "";
            if (t !== tick) {
                tick = t;
                for (var i = shown; i < Math.min(n, head); i++) {
                    chars[i].className = "tp sc";
                    chars[i].dataset.g = GLYPHS[(Math.random() * GLYPHS.length) | 0];
                }
            }
            if (p < 1) requestAnimationFrame(frame); else el.textContent = text;
        }
        requestAnimationFrame(frame);
    }

    // Each block starts on its turn (--i), the same beat the CSS entrance uses
    function turn(el) {
        return 200 + 120 * (parseFloat(getComputedStyle(el).getPropertyValue("--i")) || 0);
    }

    var nameEl = document.getElementById("up-name");
    decode(nameEl, nameEl.textContent, turn(nameEl), 1000);
    Array.prototype.forEach.call(document.querySelectorAll("[data-type]"), function (el) {
        type(el, turn(el), Math.min(900, 300 + 7 * el.textContent.length));
    });

    // ----- build sequence -----
    async function run() {
        await sleep(650);   // let the entrance get going

        for (var i = 0; i < last; i++) {
            await whenVisible();
            mark(i, "run");
            progress(((i + 0.4) / stages.length) * 100);
            await sleep(750);
            mark(i, "ok");
            announce(i, "ok");
            progress(((i + 1) / stages.length) * 100);
            await sleep(75);
        }
        await sleep(175);
        await whenVisible();
        finale(true);
    }

    // full = the first time in this session: the tick wave.
    // A repeat visit (language switch) only settles the log.
    function finale(full) {
        try { sessionStorage.setItem("up-done", "1"); } catch (e) { /* private mode */ }
        mark(last, "soon");
        announce(last, "soon");
        progress(FINAL_PCT);
        bar.parentNode.classList.add("live");
        var st = rows[last].querySelector(".st");
        decode(st, st.textContent, full ? 150 : 100, 600);
        if (!full) return;

        rows.slice(0, last).forEach(function (li, i) {
            setTimeout(function () {
                li.classList.add("flash");
                setTimeout(function () { li.classList.remove("flash"); }, 500);
            }, i * 70);
        });
    }

    // A second visit in the same session (a language switch reloads the page)
    // skips the build and lands straight on the finale.
    var seen = false;
    try { seen = sessionStorage.getItem("up-done") === "1"; } catch (e) { /* private mode */ }
    if (seen) {
        for (var r = 0; r < last; r++) mark(r, "ok");
        progress((last / stages.length) * 100);
        sleep(400).then(whenVisible).then(function () { finale(false); });
    } else {
        run();
    }
})();
