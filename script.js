// Typewriter
// Phrases come from lang.js (window.TYPED_PHRASES); the inline array is a fallback.
const phrases = (window.TYPED_PHRASES && window.TYPED_PHRASES.length)
    ? window.TYPED_PHRASES
    : ["LLM systems & AI agents", "Private on-prem AI & RAG", "Evals & quality checks", "Specs that pass acceptance", "Products from idea to release"];
const targets = document.querySelectorAll("#typed, .id-typed");
// Start on the full first phrase so the first paint never shows a half-typed word.
let phraseIndex = 0; let charIndex = phrases[0].length; let deleting = true;
targets.forEach((t) => t.textContent = phrases[0]);

function tick() {
    const current = phrases[phraseIndex];
    if (!deleting) {
        const text = current.slice(0, charIndex + 1);
        targets.forEach((t) => t.textContent = text);
        charIndex++;
        if (charIndex === current.length) { deleting = true; setTimeout(tick, 1500); return; }
    } else {
        const text = current.slice(0, charIndex - 1);
        targets.forEach((t) => t.textContent = text);
        charIndex--;
        if (charIndex === 0) { deleting = false; phraseIndex = (phraseIndex + 1) % phrases.length; }
    }
    setTimeout(tick, deleting ? 50 : 100);
}
setTimeout(tick, 2200);


// Shared helper
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);


// Entrance: hero blocks appear one by one; lower blocks reveal on scroll
(function () {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Background tabs can leave a transition parked at its
    // start state; if opacity never moved, force the end state inline.
    function reveal(el) {
        el.classList.add("shown");
        setTimeout(() => {
            if (parseFloat(getComputedStyle(el).opacity) < 0.5) {
                el.style.transition = "none";
                el.style.opacity = "1";
                el.style.filter = "none";
                el.style.transform = "none";
            }
        }, 900);
    }

    // Hero blocks: staggered blur-in
    const enterEls = Array.from(document.querySelectorAll("[data-enter]"))
        .sort((a, b) => (+a.dataset.enter) - (+b.dataset.enter));

    if (reduceMotion) {
        enterEls.forEach((el) => el.classList.add("shown"));
    } else {
        const base = 300;
        enterEls.forEach((el, i) => setTimeout(() => reveal(el), base + i * 240));
    }

    // Lower blocks: blur-in when scrolled into view
    const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) { reveal(entry.target); io.unobserve(entry.target); }
            // A low threshold starts the reveal while the hero is still fading out.
        });
    }, { threshold: 0.05, rootMargin: "0px 0px -5% 0px" });
    document.querySelectorAll("[data-scroll]").forEach((el) => {
        if (reduceMotion) el.classList.add("shown"); else io.observe(el);
    });
})();


// Scroll arrow: hide after scrolling
(function () {
    const arrow = document.querySelector(".scroll-arrow");
    if (!arrow) return;
    window.addEventListener("scroll", () => { arrow.style.opacity = window.scrollY > 10 ? "0" : "0.7"; });
})();


// Hero shrink and fade on scroll (the full-bleed canvas moves with it)
(function () {
    const grid = document.querySelector(".hero-grid");
    const cv = document.getElementById("hero-canvas-container");
    if (!grid) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const HERO_MIN_SCALE = 0.5;
    const HERO_DRIFT = 200;

    let ticking = false;
    const easeOut = (p) => 1 - Math.pow(1 - p, 2);

    function update() {
        ticking = false;
        const vh = window.innerHeight || 1;
        const e = easeOut(clamp01(window.scrollY / (vh * 1.72)));

        // Mobile: plain scroll. Clear inline styles left by the desktop branch, or
        // crossing 900px (e.g. a rotation) can leave the hero stuck faded.
        if (window.matchMedia("(max-width: 900px)").matches) {
            if (grid.style.opacity !== "" || grid.style.transform !== "") {
                grid.style.transform = "";
                grid.style.opacity = "";
                if (cv) { cv.style.transform = ""; cv.style.opacity = ""; }
            }
            return;
        }

        // Desktop: shrink, fade and drift
        const scale = 1 - (1 - HERO_MIN_SCALE) * e;
        const tf = "translateY(" + (HERO_DRIFT * e) + "px) scale(" + scale + ")";
        const op = (1 - e).toFixed(3);

        grid.style.transform = tf;
        grid.style.opacity = op;

        if (cv) {
            cv.style.transform = tf;
            cv.style.opacity = op;
        }
    }

    window.addEventListener("scroll", () => {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener("resize", update);
    update();
})();


// Identity bar: scroll-driven opacity
(function () {
    const bar = document.getElementById("id-bar");
    const lower = document.getElementById("lower");
    if (!bar || !lower) return;

    bar.style.transition = "none";

    const APPEAR_AT = 0.7;
    const APPEAR_OVER = 0.2;
    const FADE_DIST = 25;
    const BAR_H = 110;

    let ticking = false;

    function update() {
        ticking = false;
        const vh = window.innerHeight || 1;
        const sy = window.scrollY;
        const appear = clamp01((sy - vh * APPEAR_AT) / (vh * APPEAR_OVER));
        const lowerTop = lower.getBoundingClientRect().top;
        const disappear = clamp01((lowerTop - BAR_H) / FADE_DIST);
        bar.style.opacity = (appear * disappear).toFixed(3);
    }

    window.addEventListener("scroll", () => {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener("resize", update);
    update();
    // iOS Safari can swallow the scroll event that hides the bar (URL-bar resize,
    // scroll restoration); a light poll keeps it from getting stuck visible.
    setInterval(update, 250);
})();


// Contact rail: per-link vertical caption on the right edge
(function () {
    const navs = Array.from(document.querySelectorAll(".hero-contact"));
    const rail = document.querySelector(".contact-rail");
    if (!navs.length || !rail) return;
    const railText = rail.querySelector(".rail-text");
    // data-rail is set by lang.js, which runs before this script
    const links = [];
    navs.forEach((nav) => {
        links.push(...Array.from(nav.querySelectorAll("a[data-rail]")));
        nav.addEventListener("mouseleave", hide);
        nav.addEventListener("focusout", hide);
    });

    function show(a) { railText.textContent = a.dataset.rail; rail.classList.add("show"); }
    function hide() { rail.classList.remove("show"); }

    links.forEach((a) => {
        a.addEventListener("mouseenter", () => show(a));
        a.addEventListener("focus", () => show(a));
    });

    // The CV button drives the same rail caption
    const cv = document.querySelector(".cv-btn[data-rail]");
    if (cv) {
        cv.addEventListener("mouseenter", () => show(cv));
        cv.addEventListener("focus", () => show(cv));
        cv.addEventListener("mouseleave", hide);
        cv.addEventListener("blur", hide);
    }
})();


// Lower section: switches to the light palette once it enters the focus band (one-way)
(function () {
    const lower = document.getElementById("lower");
    if (!lower) return;
    const io = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
            lower.classList.add("light");
            io.disconnect();
        }
    }, { rootMargin: "-12% 0px -12% 0px", threshold: 0 });
    io.observe(lower);
})();


// Mobile: pin the figure band right under the CTA's measured bottom edge.
// offsetTop/offsetHeight ignore the reveal transform, so this holds mid-animation.
(function () {
    const canvasBox = document.getElementById("hero-canvas-container");
    const cta = document.querySelector(".hero-cta");
    if (!canvasBox || !cta) return;
    const GAP = 22; // px between the text stack and the figure

    function bottomOf(el) { return el ? el.offsetTop + el.offsetHeight : 0; }

    function pin() {
        if (window.matchMedia("(max-width: 900px)").matches) {
            const stackBottom = bottomOf(cta);
            const up = parseFloat(getComputedStyle(document.documentElement)
                .getPropertyValue("--band-up")) || 0;
            const natural = stackBottom + GAP - up;
            // Floor at ~27% of the viewport so the figure stays roughly centred.
            const minTop = window.innerHeight * 0.27;
            canvasBox.style.top = Math.max(natural, minTop) + "px";
        } else {
            canvasBox.style.top = ""; // desktop: fall back to the full-bleed CSS
        }
    }

    pin();
    window.addEventListener("resize", pin);
    // Re-measure after the webfont swap (text height can shift slightly)
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(pin);
    setTimeout(pin, 800);
    setTimeout(pin, 2600);
})();
