// i18n: all translatable strings.
// Switching language reloads the page, so the live WebGL scene never needs hot-patching.
(function () {
    var I18N = {
        en: {
            meta: { title: "Anton Lisachenko | Applied AI Specialist" },
            // Home page while the site is rebuilt (index.html + update.js)
            update: {
                heading: "New version in progress.",
                text: "I’m rebuilding this site around what I do now: multi-agent LLM systems, private AI and specifications that pass acceptance.",
                log: ["requirements", "prototype", "evals & tests", "review", "release"],
                state: { ok: "done", run: "in progress", soon: "soon" },
                email: "Email",
                linkedin: "LinkedIn"
            },
            footer: { rights: "All rights reserved.", privacy: "Privacy Policy" },
            privacy: {
                title: "Privacy Policy | Anton Lisachenko",
                back: "Back to home",
                heading: "Privacy Policy",
                updated: "Last updated: November 2026",
                overview: { h: "Overview", p: "This is a static personal site. It does not collect, store, sell or share personal data: there are no accounts, no forms, no cookies and no tracking scripts." },
                storage: { h: "Stored in your browser", p: "Your language (EN or UA) is remembered in your browser’s local storage, so the site opens in the language you chose. It never leaves your device, and you can clear it at any time in your browser settings." },
                hosting: { h: "Hosting & technical logs", p: "The site is hosted on GitHub Pages. GitHub may keep standard server access logs (such as IP address, browser type and referring page) as part of running its infrastructure, under", link: "GitHub’s Privacy Statement" },
                resources: { h: "Third-party resources", p: "None. The fonts and the Three.js library that draws the 3D figure are served from this site itself, so your browser makes no requests to Google, Cloudflare or any other third party while you browse." },
                cookies: { h: "Cookies", p: "The site sets no cookies. DNS for the domain is managed by Cloudflare in DNS-only mode: site traffic is not proxied, cached or tracked by Cloudflare." },
                links: { h: "Third-party links", p: "The Email and LinkedIn links take you to third-party services with their own privacy policies. Following them is up to you." },
                analytics: { h: "Analytics", p: "No analytics or usage-tracking tools are in use. If that ever changes, this page will say what is collected and why before it starts." },
                changes: { h: "Changes to this policy", p: "This policy may be updated as the site changes; the date at the top shows the current version." },
                contact: { h: "Contact", p: "Questions about this policy? Write to" }
            },
            notFound: {
                title: "Page not found | Anton Lisachenko",
                back: "Back to home",
                heading: "Nothing here yet.",
                text: "The page you’re looking for doesn’t exist or has moved.",
                hint: "tap the figure to rebuild it · drag to spin"
            },
        },
        uk: {
            meta: { title: "Антон Лісаченко | Applied AI Specialist" },
            update: {
                heading: "Нова версія в роботі.",
                text: "Перебудовую сайт під те, чим займаюся зараз: мультиагентні LLM-системи, приватний ШІ та специфікації, які проходять приймання.",
                log: ["вимоги", "прототип", "евали й тести", "рев'ю", "реліз"],
                state: { ok: "готово", run: "триває", soon: "скоро" },
                email: "Пошта",
                linkedin: "LinkedIn"
            },
            footer: { rights: "Всі права захищені.", privacy: "Політика приватності" },
            privacy: {
                title: "Політика приватності | Антон Лісаченко",
                back: "На головну",
                heading: "Політика приватності",
                updated: "Оновлено: листопад 2026",
                overview: { h: "Загалом", p: "Це статичний персональний сайт. Він не збирає, не зберігає, не продає і не передає персональні дані: тут немає акаунтів, форм, кукі та скриптів відстеження." },
                storage: { h: "Що зберігається у вашому браузері", p: "Мова (EN чи UA) запам'ятовується в локальному сховищі браузера, щоб сайт відкривався обраною мовою. Ці дані не залишають ваш пристрій, і їх можна будь-коли очистити в налаштуваннях браузера." },
                hosting: { h: "Хостинг і технічні журнали", p: "Сайт розміщено на GitHub Pages. GitHub може зберігати стандартні журнали доступу до сервера (як-от IP-адресу, тип браузера та сторінку, з якої перейшли) в межах роботи своєї інфраструктури відповідно до", link: "Політики конфіденційності GitHub" },
                resources: { h: "Сторонні ресурси", p: "Немає. Шрифти і бібліотека Three.js, яка малює 3D-фігуру, завантажуються з цього ж сайту, тож під час перегляду браузер не надсилає запитів ні до Google, ні до Cloudflare, ні до інших сторонніх сервісів." },
                cookies: { h: "Кукі", p: "Сайт не встановлює кукі. DNS домену обслуговує Cloudflare у режимі «лише DNS»: трафік сайту не проходить через Cloudflare, не кешується і не відстежується." },
                links: { h: "Посилання на сторонні сервіси", p: "Посилання на Email і LinkedIn ведуть на сторонні сервіси з власними політиками приватності. Переходити чи ні — вирішуєте ви." },
                analytics: { h: "Аналітика", p: "Жодних інструментів аналітики чи відстеження не використовується. Якщо це колись зміниться, ця сторінка заздалегідь розповість, що збирається і навіщо." },
                changes: { h: "Зміни політики", p: "Політика може оновлюватися разом із сайтом; дата вгорі показує актуальну версію." },
                contact: { h: "Контакти", p: "Питання щодо цієї політики? Пишіть на" }
            },
            notFound: {
                title: "Сторінку не знайдено | Антон Лісаченко",
                back: "На головну",
                heading: "Тут поки нічого немає.",
                text: "Такої сторінки не існує або її перенесли.",
                hint: "торкніться фігури, щоб перебудувати · потягніть, щоб покрутити"
            },
        }
    };

    function get(path, obj) {
        return path.split(".").reduce(function (acc, key) {
            return (acc == null) ? acc : acc[key];
        }, obj);
    }

    // Only the language is kept in storage.
    try { localStorage.removeItem("theme"); } catch (e) { /* private mode */ }
    // storage can be blocked (some in-app browsers): fall back to English instead of failing the page
    var lang = "en";
    try { lang = (localStorage.getItem("site-lang") === "uk") ? "uk" : "en"; } catch (e) { /* storage blocked */ }
    var dict = I18N[lang];

    // Read by update.js, which loads after this file.
    window.SITE_DICT = dict;

    // Loaded at the end of <body>, so the DOM is already parsed.
    document.documentElement.lang = lang;
    // A page can set <body data-title-key="privacy.title"> to use its own title key.
    var titleKey = document.body.getAttribute("data-title-key");
    var pageTitle = titleKey ? get(titleKey, dict) : (dict.meta && dict.meta.title);
    if (typeof pageTitle === "string") document.title = pageTitle;

    Array.prototype.forEach.call(document.querySelectorAll("[data-i18n]"), function (el) {
        var val = get(el.getAttribute("data-i18n"), dict);
        if (typeof val === "string") el.textContent = val;
    });

    // Localized images: src is the English default (crawlers, no JS); data-src-uk is used for UA.
    if (lang === "uk") {
        Array.prototype.forEach.call(document.querySelectorAll("img[data-src-uk]"), function (img) {
            img.src = img.getAttribute("data-src-uk");
        });
    }

    // Language switch: the active option is a no-op; the other stores the choice and reloads.
    Array.prototype.forEach.call(document.querySelectorAll(".lang-opt"), function (b) {
        var isActive = b.dataset.lang === lang;
        b.classList.toggle("is-active", isActive);
        b.setAttribute("aria-pressed", isActive ? "true" : "false");
        b.addEventListener("click", function () {
            if (b.dataset.lang === lang) return;
            try { localStorage.setItem("site-lang", b.dataset.lang); } catch (e) { return; }
            location.reload();
        });
    });
})();
