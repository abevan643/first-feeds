/*
  Feeding log prototype, version 0.2.

  Everything is stored on the phone in localStorage. Nothing is sent to a server.

  This app is a record-keeping tool. It must never calculate or recommend feed
  volumes, interpret weights or give clinical alerts. Birth weight is recorded and
  shown to staff, but is not used in any calculation. The feeding guide is typed in
  by staff and only displayed.
*/
(function () {
  "use strict";

  var CONFIG = window.APP_CONFIG || {};
  var STORAGE_KEY = "feedingLog.v2";
  var LANGS = ["en", "cy"];
  var DAY_MS = 24 * 3600 * 1000;

  var strings = {};
  var state = load();
  var timerTick = null;
  var formState = {};
  var staffUnlocked = false;

  // ---------- Storage ----------

  function emptyState() {
    return {
      version: 2,
      lang: CONFIG.defaultLanguage || "en",
      theme: "auto",
      textSize: "standard",
      welcomed: false,   // has seen the information page
      baby: null,        // { birthWeight, born, feeding: "breast" | "mixed" | "bottle" }
      guide: null,       // { mode: "bottle" | "topup", ml, hours, notes, updatedAt }
      entries: [],
      timer: null,
      // Twins: each baby's details, guide, entries and timer are kept in babies[].
      // The baby being shown is copied into baby, guide, entries and timer above, so the
      // rest of the app works the same for one baby or two. null means one baby.
      babies: null,
      active: 0
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      var parsed = JSON.parse(raw);
      var base = emptyState();
      for (var k in base) if (!(k in parsed)) parsed[k] = base[k];
      return parsed;
    } catch (e) {
      return emptyState();
    }
  }

  function save() {
    if (state.babies) {
      state.babies[state.active] = { baby: state.baby, guide: state.guide, entries: state.entries, timer: state.timer };
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      toast(t("saveFailed"));
    }
  }

  // ---------- Language ----------

  function t(key, vars) {
    var s = strings[state.lang] && strings[state.lang][key];
    if (s === undefined || s === "") s = strings.en && strings.en[key];
    if (s === undefined) s = key;
    if (vars && typeof s === "string") {
      Object.keys(vars).forEach(function (v) { s = s.split("{" + v + "}").join(vars[v]); });
    }
    return s;
  }

  function loadLanguages() {
    return Promise.all(LANGS.map(function (code) {
      return fetch("lang/" + code + ".json")
        .then(function (r) { return r.json(); })
        .then(function (json) { strings[code] = json; });
    }));
  }

  function applyStaticText() {
    document.documentElement.lang = state.lang;
    document.title = t("appName");
    document.getElementById("app-title").textContent = t("appName");
    var toggle = document.getElementById("lang-toggle");
    toggle.textContent = t("switchLang");
    toggle.setAttribute("aria-label", t("switchLangLabel"));
    toggle.setAttribute("lang", state.lang === "en" ? "cy" : "en");
    document.querySelectorAll("[data-t]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-t"));
    });
  }

  function setLang(code) {
    if (LANGS.indexOf(code) === -1) return;
    state.lang = code;
    save();
    applyStaticText();
    render();
  }

  // ---------- Theme ----------

  function applyTheme() {
    var dark;
    if (state.theme === "dark") dark = true;
    else if (state.theme === "light") dark = false;
    else { var h = new Date().getHours(); dark = h >= 20 || h < 8; }
    document.documentElement.classList.toggle("dark", dark);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#15191e" : "#ffffff");
  }

  function applyTextSize() {
    var root = document.documentElement;
    root.classList.toggle("text-large", state.textSize === "large");
    root.classList.toggle("text-xl", state.textSize === "xl");
  }

  // ---------- Helpers ----------

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function hhmm(d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function toLocalInput(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
      "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function fromLocalInput(s) { var d = new Date(s); return isNaN(d.getTime()) ? null : d; }
  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function dayLabel(d) {
    var now = new Date(), y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (sameDay(d, now)) return t("today");
    if (sameDay(d, y)) return t("yesterday");
    return t("days")[d.getDay()] + " " + d.getDate() + " " + t("months")[d.getMonth()];
  }
  function whenText(d) { return dayLabel(d) + " " + hhmm(d); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function num(v) { var n = parseFloat(String(v).replace(",", ".")); return isNaN(n) ? null : n; }
  function sortedEntries() {
    return state.entries.slice().sort(function (a, b) { return new Date(b.time) - new Date(a.time); });
  }
  // ---------- Twins ----------
  function isTwins() { return !!(state.babies && state.babies.length > 1); }
  function twinName(i) { return t("twinLabel", { n: i + 1 }); }
  function twinTag() {
    return isTwins() ? '<span class="twin-tag t' + (state.active + 1) + '">' + esc(twinName(state.active)) + "</span>" : "";
  }
  function switchBaby(i) {
    if (!isTwins() || i === state.active || !state.babies[i]) return;
    save();
    var r = state.babies[i];
    state.active = i;
    state.baby = r.baby;
    state.guide = r.guide;
    state.entries = r.entries || [];
    state.timer = r.timer || null;
    save();
  }
  function twinSwitcher() {
    if (!isTwins()) return "";
    return '<div class="twin-switch" role="group" aria-label="' + esc(t("twinSwitchLabel")) + '">' +
      state.babies.map(function (r, i) {
        var on = i === state.active;
        var timer = (on ? state.timer : r.timer) ? ' <span class="twin-timer">(' + esc(t("twinTimerOn")) + ")</span>" : "";
        return '<button type="button" class="twin-btn t' + (i + 1) + '" data-twin="' + i + '" aria-pressed="' + on + '">' +
          esc(twinName(i)) + timer + "</button>";
      }).join("") + "</div>";
  }
  function wireTwinSwitcher() {
    document.querySelectorAll("[data-twin]").forEach(function (b) {
      b.onclick = function () { switchBaby(parseInt(b.getAttribute("data-twin"), 10)); render(); };
    });
  }

  function inLast24(e, now) { var age = now - new Date(e.time).getTime(); return age >= 0 && age <= DAY_MS; }

  function milkText(m) { return m === "ebm" ? t("milkEbmShort") : t("milkFormulaShort"); }
  function sideText(s) {
    return { left: t("sideLeft"), right: t("sideRight"), both: t("sideBoth") }[s] || "";
  }
  function sizeText(s) {
    return { small: t("weeSmall"), medium: t("weeMedium"), large: t("weeLarge") }[s] || "";
  }
  function pooText(c) {
    return { meconium: t("pooMeconium"), changing: t("pooChanging"), yellow: t("pooYellow"), unsure: t("pooUnsure") }[c] || "";
  }
  function feedingText(f) {
    return { breast: t("feedingBreast"), mixed: t("feedingMixed"), bottle: t("feedingBottle") }[f] || "";
  }
  var METHODS = ["cup", "syringe", "bottle", "finger", "ng"];
  function methodText(m) {
    return { cup: t("methodCup"), syringe: t("methodSyringe"), bottle: t("methodBottle"),
      finger: t("methodFinger"), ng: t("methodNg") }[m] || "";
  }
  function methodOptions() { return METHODS.map(function (m) { return { value: m, label: methodText(m) }; }); }
  function guideMilkText(m) {
    return { ebmThenFormula: t("milkEbmThenFormula"), formula: t("milkFormulaShort"), ebm: t("milkEbmShort") }[m] || "";
  }

  // Dates without a time, stored as "YYYY-MM-DD"
  function dateKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function fromDateKey(s) { var p = String(s).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function dateLabel(d) { return t("days")[d.getDay()] + " " + d.getDate() + " " + t("months")[d.getMonth()]; }

  // Day of life, counting the day of birth as day 0
  function dayOfLife(d) {
    if (!state.baby) return null;
    var born = new Date(state.baby.born);
    var b0 = new Date(born.getFullYear(), born.getMonth(), born.getDate());
    var d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.round((d0 - b0) / DAY_MS);
  }

  // Suggests the next routine weigh day (day 3, 5 or 7) that is today or later. Staff can change it.
  function nextWeighDate() {
    if (!state.baby) return "";
    var born = new Date(state.baby.born);
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var days = [3, 5, 7];
    for (var i = 0; i < days.length; i++) {
      var d = new Date(born.getFullYear(), born.getMonth(), born.getDate() + days[i]);
      if (d >= today) return dateKey(d);
    }
    return "";
  }

  function entryText(e) {
    if (e.type === "breast") {
      return e.side ? t("entryBreastSide", { minutes: e.minutes, side: sideText(e.side) })
                    : t("entryBreast", { minutes: e.minutes });
    }
    if (e.type === "bottle") {
      var base = t(e.topup ? "entryTopup" : "entryBottle", { milk: milkText(e.milk), ml: e.ml });
      return e.method ? base + ", " + methodText(e.method) : base;
    }
    if (e.type === "expressed") return t("entryExpressed", { ml: e.ml });
    if (e.type === "wee") return t("entryWee", { size: sizeText(e.size) });
    if (e.type === "poo") return e.colour ? t("entryPooColour", { colour: pooText(e.colour) }) : t("entryPoo");
    if (e.type === "vomit") return t("entryVomit", { size: e.size === "large" ? t("vomitLarge") : t("vomitSmall") });
    return "";
  }

  // ---------- Toast and modal ----------

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  // Pop-up boxes. Focus moves into the box, stays there while it is open (Tab and Shift+Tab cycle),
  // Escape closes it, and focus returns to the button that opened it. The page behind is hidden
  // from screen readers while the box is open.
  var modalOpener = null;

  function focusables(el) {
    return Array.prototype.filter.call(
      el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (n) { return !n.disabled && n.offsetParent !== null; });
  }

  function modal(html, onReady) {
    var el = document.getElementById("modal");
    modalOpener = document.activeElement;
    el.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="modal-title">' + html + "</div>";
    var h = el.querySelector("h2");
    if (h) h.id = "modal-title";
    el.hidden = false;
    ["view", "topbar", "tabbar"].forEach(function (id) {
      var n = id === "view" ? document.getElementById("view") : document.querySelector("." + id);
      if (n) n.setAttribute("aria-hidden", "true");
    });
    el.onclick = function (ev) { if (ev.target === el) closeModal(); };
    el.onkeydown = function (ev) {
      if (ev.key === "Escape") { ev.preventDefault(); closeModal(); return; }
      if (ev.key !== "Tab") return;
      var f = focusables(el);
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    };
    if (onReady) onReady(el);
    if (!el.contains(document.activeElement)) {
      // Put focus on the first choice rather than the time box, so the keyboard does not pop up
      var target = el.querySelector(".size, .choice, input[type=password], .btn") || focusables(el)[0];
      if (target) target.focus();
    }
  }
  function closeModal() {
    var el = document.getElementById("modal");
    el.hidden = true;
    el.innerHTML = "";
    el.onkeydown = null;
    ["view", "topbar", "tabbar"].forEach(function (id) {
      var n = id === "view" ? document.getElementById("view") : document.querySelector("." + id);
      if (n) n.removeAttribute("aria-hidden");
    });
    if (modalOpener && document.body.contains(modalOpener)) modalOpener.focus();
    modalOpener = null;
  }
  function confirmBox(title, text, yesLabel, onYes) {
    modal("<h2>" + esc(title) + "</h2><p>" + esc(text) + "</p>" +
      '<div class="row"><button class="btn secondary" data-act="no">' + esc(t("cancel")) + "</button>" +
      '<button class="btn danger" data-act="yes">' + esc(yesLabel) + "</button></div>",
      function (el) {
        el.querySelector('[data-act="no"]').onclick = closeModal;
        el.querySelector('[data-act="yes"]').onclick = function () { closeModal(); onYes(); };
      });
  }

  // ---------- Form pieces ----------

  function choiceGroup(name, options, selected, optional) {
    formState[name] = selected;
    return '<div class="choices" data-group="' + name + '"' + (optional ? " data-optional" : "") + ">" +
      options.map(function (o) {
        return '<button type="button" class="choice" data-value="' + esc(o.value) + '" aria-pressed="' +
          (o.value === selected ? "true" : "false") + '">' + esc(o.label) + "</button>";
      }).join("") + "</div>";
  }

  function wireChoices(root, onChange) {
    root.querySelectorAll("[data-group]").forEach(function (group) {
      var name = group.getAttribute("data-group");
      group.querySelectorAll(".choice").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var val = btn.getAttribute("data-value");
          var already = btn.getAttribute("aria-pressed") === "true";
          group.querySelectorAll(".choice").forEach(function (b) { b.setAttribute("aria-pressed", "false"); });
          if (already && group.hasAttribute("data-optional")) {
            formState[name] = null;
          } else {
            btn.setAttribute("aria-pressed", "true");
            formState[name] = val;
          }
          if (onChange) onChange(name, formState[name]);
        });
      });
    });
  }

  function stepper(id, value, step) {
    return '<div class="stepper">' +
      '<button type="button" data-step="-' + step + '" data-for="' + id + '" aria-label="-' + step + '">−' + step + "</button>" +
      '<input type="number" id="' + id + '" inputmode="decimal" min="0" step="1" value="' + esc(value == null ? "" : value) + '">' +
      '<button type="button" data-step="' + step + '" data-for="' + id + '" aria-label="+' + step + '">+' + step + "</button></div>";
  }

  function wireSteppers(root) {
    root.querySelectorAll("[data-step]").forEach(function (btn) {
      btn.onclick = function () {
        var input = document.getElementById(btn.getAttribute("data-for"));
        input.value = Math.max(0, (num(input.value) || 0) + parseInt(btn.getAttribute("data-step"), 10));
      };
    });
  }

  function timeField(id, value) {
    return '<label for="' + id + '">' + esc(t("fieldTime")) + "</label>" +
      '<input type="datetime-local" id="' + id + '" value="' + esc(value) + '">';
  }

  function showError(id, msg) {
    var err = document.getElementById(id);
    err.textContent = msg;
    err.hidden = false;
  }

  // ---------- Welcome page ----------

  // Simple line icons for the welcome page. Decorative only, so hidden from screen readers.
  var WELCOME_ICONS = {
    bottle: '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M27 6h10v6H27z"/><path d="M25 12h14l3 8v32a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6V20z"/>' +
      '<path d="M22 30h8M22 38h8M22 46h8"/><path d="M41 38c3-4 9-3 9 2 0 4-5 7-9 10-4-3-9-6-9-10 0-5 6-6 9-2z" fill="currentColor" stroke="none" opacity="0.85"/></svg>',
    phone: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>',
    qr: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>' +
      '<path d="M14 14h3v3M21 14v.01M14 21h.01M17 21h4v-4"/></svg>',
    clipboard: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5v.01"/></svg>'
  };

  function viewWelcome() {
    return '<div class="welcome">' +
      '<section class="hero">' +
      '<div class="hero-art">' + WELCOME_ICONS.bottle + "</div>" +
      "<h2>" + esc(t("welcomeTitle")) + "</h2>" +
      '<p class="hero-text">' + esc(t("welcomeWhat")) + "</p>" +
      "</section>" +
      '<div class="choices lang-choice">' +
      '<button type="button" class="choice" data-lang="en" aria-pressed="' + (state.lang === "en") + '">English</button>' +
      '<button type="button" class="choice" data-lang="cy" aria-pressed="' + (state.lang === "cy") + '">Cymraeg</button></div>' +
      '<ul class="info-list">' +
      '<li><span class="info-ico">' + WELCOME_ICONS.phone + "</span><span>" + esc(t("welcomeData")) + "</span></li>" +
      '<li><span class="info-ico">' + WELCOME_ICONS.qr + "</span><span>" + esc(t("welcomeHomeScreen")) + "</span></li>" +
      "</ul>" +
      '<div class="note"><span class="info-ico">' + WELCOME_ICONS.info + "</span><div><strong>" + esc(t("disclaimerTitle")) + "</strong>" +
      "<p>" + esc(t("disclaimerText")) + "</p></div></div>" +
      (state.lang === "cy" && t("cyDraftNote") ? '<p class="muted">' + esc(t("cyDraftNote")) + "</p>" : "") +
      '<button type="button" class="btn start-btn" id="welcome-start">' + esc(state.welcomed ? t("back") : t("welcomeStart")) + "</button>" +
      "</div>";
  }

  function wireWelcome() {
    document.querySelectorAll("[data-lang]").forEach(function (b) {
      b.onclick = function () { setLang(b.getAttribute("data-lang")); };
    });
    document.getElementById("welcome-start").onclick = function () {
      var first = !state.welcomed;
      state.welcomed = true;
      save();
      location.hash = first ? "#baby" : "#settings";
      if (first) render();
    };
  }

  // ---------- Baby details ----------

  function viewBaby() {
    var b = state.baby || {};
    var title = isTwins() ? t("babyTitleTwin", { twin: twinName(state.active) }) : t("babyTitle");
    // Number of babies is asked when setting up, and when changing the first baby's details
    var askCount = !isTwins() || state.active === 0;
    return "<h2>" + twinTag() + esc(title) + "</h2>" +
      '<form id="baby-form" class="card">' +
      (askCount ? '<span class="label" style="margin-top:0">' + esc(t("babyCount")) + "</span>" +
        choiceGroup("count", [{ value: "one", label: t("babyOne") }, { value: "twins", label: t("babyTwins") }],
          isTwins() ? "twins" : "one") : "") +
      '<label for="b-weight">' + esc(t("fieldBirthWeight")) + "</label>" +
      '<input type="number" id="b-weight" inputmode="numeric" min="0" step="1" placeholder="3400" value="' + esc(b.birthWeight || "") + '">' +
      '<label for="b-born">' + esc(t("fieldBorn")) + "</label>" +
      '<input type="datetime-local" id="b-born" value="' + esc(b.born ? toLocalInput(new Date(b.born)) : "") + '">' +
      '<span class="label">' + esc(t("fieldFeeding")) + "</span>" +
      choiceGroup("feeding", [
        { value: "breast", label: t("feedingBreast") },
        { value: "mixed", label: t("feedingMixed") },
        { value: "bottle", label: t("feedingBottle") }
      ], b.feeding || null) +
      '<p class="error" id="b-error" hidden></p>' +
      '<button type="submit" class="btn">' + esc(t("save")) + "</button>" +
      (state.baby ? '<a class="btn secondary" href="#settings">' + esc(t("cancel")) + "</a>" : "") +
      "</form>";
  }

  function wireBaby() {
    var form = document.getElementById("baby-form");
    wireChoices(form);
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var w = num(document.getElementById("b-weight").value);
      var born = fromLocalInput(document.getElementById("b-born").value);
      if (!w || w < 300 || w > 7000) return showError("b-error", t("needWeight"));
      if (!born || born.getTime() > Date.now() + 5 * 60000) return showError("b-error", t("needBorn"));
      if (!formState.feeding) return showError("b-error", t("needFeeding"));
      var details = { birthWeight: Math.round(w), born: born.toISOString(), feeding: formState.feeding };
      var count = formState.count || (isTwins() ? "twins" : "one");

      if (count === "one" && isTwins()) {
        // Going back to one baby removes the other twin's record, after asking
        var other = state.active === 0 ? 1 : 0;
        confirmBox(t("twinRemoveTitle"), t("twinRemoveText", { twin: twinName(other) }), t("twinRemoveYes"), function () {
          state.baby = details;
          state.babies = null;
          state.active = 0;
          save();
          toast(t("saved"));
          location.hash = "#home";
          render();
        });
        return;
      }

      state.baby = details;
      if (count === "twins" && !isTwins()) {
        state.babies = [null, { baby: null, guide: null, entries: [], timer: null }];
        state.active = 0;
      }
      save();
      toast(t("saved"));
      // Set up the second twin straight after the first
      if (isTwins() && state.active === 0 && !state.babies[1].baby) {
        switchBaby(1);
        location.hash = "#baby";
        render();
        return;
      }
      location.hash = "#home";
    };
  }

  // ---------- Feeding guide (set by staff, only displayed) ----------

  function guideText(g) {
    if (!g) return "";
    return g.mode === "topup"
      ? t("guideTopupText", { ml: g.ml, hours: g.hours })
      : t("guideBottleText", { ml: g.ml, hours: g.hours });
  }

  function weighText(key) {
    var d = fromDateKey(key);
    var day = dayOfLife(d);
    return day == null ? dateLabel(d) : t("weighValue", { date: dateLabel(d), day: day });
  }

  function guideDetails(g) {
    var html = '<dl class="kv" style="margin-bottom:12px">';
    if (g.milk) html += "<dt>" + esc(t("fieldGuideMilk")) + "</dt><dd>" + esc(guideMilkText(g.milk)) + "</dd>";
    if (g.method) html += "<dt>" + esc(t("fieldGuideMethod")) + "</dt><dd>" + esc(methodText(g.method)) + "</dd>";
    if (g.weighDate) html += "<dt>" + esc(t("nextWeigh")) + "</dt><dd>" + esc(weighText(g.weighDate)) + "</dd>";
    return html + "</dl>";
  }

  function guideHead() {
    return '<div class="guide-head"><span class="info-ico">' + WELCOME_ICONS.clipboard + "</span><h3>" + esc(t("guideTitle")) + "</h3></div>";
  }

  function guideCard() {
    var g = state.guide;
    if (!g) {
      return '<div class="card guide">' + guideHead() + '<p class="muted">' + esc(t("guideNone")) +
        '</p><button type="button" class="link-btn" id="guide-edit">' + esc(t("guideEdit")) + "</button></div>";
    }
    return '<div class="card guide">' + guideHead() + '<p class="guide-main">' + esc(guideText(g)) + "</p>" +
      guideDetails(g) +
      (g.notes ? "<p>" + esc(g.notes) + "</p>" : "") +
      '<p class="muted">' + esc(t("guideResponsive")) + "</p>" +
      '<p class="muted" style="margin:0">' + esc(t("guideSetBy", { time: whenText(new Date(g.updatedAt)) })) + "</p>" +
      '<button type="button" class="link-btn" id="guide-edit">' + esc(t("guideEdit")) + "</button></div>";
  }

  function askWardCode(then) {
    if (staffUnlocked) { then(); return; }
    modal("<h2>" + esc(t("codeTitle")) + "</h2><p>" + esc(t("codePrompt")) + "</p>" +
      '<form id="code-form"><input type="password" id="code-input" inputmode="numeric" autocomplete="off">' +
      '<p class="error" id="code-error" hidden>' + esc(t("codeWrong")) + "</p>" +
      '<div class="row"><button type="button" class="btn secondary" id="code-cancel">' + esc(t("cancel")) +
      '</button><button type="submit" class="btn">OK</button></div></form>',
      function (el) {
        var input = el.querySelector("#code-input");
        input.focus();
        el.querySelector("#code-cancel").onclick = closeModal;
        el.querySelector("#code-form").onsubmit = function (ev) {
          ev.preventDefault();
          if (input.value === String(CONFIG.wardCode)) {
            staffUnlocked = true;
            closeModal();
            then();
          } else {
            el.querySelector("#code-error").hidden = false;
            input.value = "";
          }
        };
      });
  }

  function viewGuideEdit() {
    if (!staffUnlocked) { location.hash = "#home"; return ""; }
    var g = state.guide || {};
    var defaultMode = g.mode || (state.baby && state.baby.feeding === "bottle" ? "bottle" : "topup");
    return "<h2>" + esc(t("guideEditTitle")) + '</h2><p class="muted">' + esc(t("staffOnly")) + "</p>" +
      '<div class="warn">' + esc(t("guideDisclaimer")) + "</div>" +
      '<form id="guide-form" class="card">' +
      '<span class="label" style="margin-top:0">' + esc(t("fieldGuideMode")) + "</span>" +
      choiceGroup("mode", [
        { value: "bottle", label: t("guideModeBottle") },
        { value: "topup", label: t("guideModeTopup") }
      ], defaultMode) +
      '<label for="g-ml">' + esc(t("fieldGuideMl")) + "</label>" + stepper("g-ml", g.ml, 5) +
      '<span class="label">' + esc(t("fieldGuideHours")) + "</span>" +
      choiceGroup("hours", [
        { value: "2", label: t("everyHours", { hours: 2 }) },
        { value: "3", label: t("everyHours", { hours: 3 }) },
        { value: "4", label: t("everyHours", { hours: 4 }) }
      ], g.hours ? String(g.hours) : "3") +
      '<span class="label">' + esc(t("fieldGuideMilk")) + "</span>" +
      choiceGroup("milk", [
        { value: "ebmThenFormula", label: t("milkEbmThenFormula") },
        { value: "formula", label: t("milkFormulaShort") },
        { value: "ebm", label: t("milkEbmShort") }
      ], g.milk || "ebmThenFormula") +
      '<span class="label">' + esc(t("fieldGuideMethod")) + "</span>" +
      choiceGroup("method", methodOptions(), g.method || (defaultMode === "bottle" ? "bottle" : "cup")) +
      '<label for="g-weigh">' + esc(t("nextWeigh")) + "</label>" +
      '<input type="date" id="g-weigh" value="' + esc(g.weighDate || nextWeighDate()) + '">' +
      '<p class="muted" style="margin-top:6px">' + esc(t("weighHelp")) + "</p>" +
      '<label for="g-notes">' + esc(t("fieldGuideNotes")) + "</label>" +
      '<textarea id="g-notes" maxlength="300">' + esc(g.notes || "") + "</textarea>" +
      '<p class="error" id="g-error" hidden></p>' +
      '<div class="row"><a class="btn secondary" href="#home">' + esc(t("cancel")) + "</a>" +
      '<button type="submit" class="btn">' + esc(t("save")) + "</button></div>" +
      (state.guide ? '<button type="button" class="btn danger" id="g-remove">' + esc(t("guideRemove")) + "</button>" : "") +
      "</form>";
  }

  function wireGuideEdit() {
    var form = document.getElementById("guide-form");
    if (!form) return;
    wireChoices(form);
    wireSteppers(form);
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var ml = num(document.getElementById("g-ml").value);
      if (!ml) return showError("g-error", t("needAmount"));
      state.guide = {
        mode: formState.mode,
        ml: Math.round(ml),
        hours: parseInt(formState.hours, 10),
        milk: formState.milk,
        method: formState.method,
        weighDate: document.getElementById("g-weigh").value || null,
        notes: document.getElementById("g-notes").value.trim(),
        updatedAt: new Date().toISOString()
      };
      save();
      staffUnlocked = false;
      toast(t("saved"));
      location.hash = "#home";
    };
    var rm = document.getElementById("g-remove");
    if (rm) rm.onclick = function () {
      confirmBox(t("guideRemove"), t("guideRemoveConfirm"), t("guideRemove"), function () {
        state.guide = null;
        save();
        staffUnlocked = false;
        location.hash = "#home";
      });
    };
  }

  // ---------- Home: guide, buttons, log, review ----------

  function viewHome() {
    var feeding = state.baby ? state.baby.feeding : "breast";
    var html = twinSwitcher() + guideCard();

    if (state.timer) {
      html += '<div class="card"><p>' + esc(t("timerRunning", { time: hhmm(new Date(state.timer.start)) })) +
        '</p><a class="btn" href="#add/breast">' + esc(t("timerOpen")) + "</a></div>";
    }

    html += '<h3 class="section">' + esc(t("homeFeeds")) + "</h3>" + lastFeedLine() + '<div class="big-grid">';
    if (feeding !== "bottle") {
      html += '<a class="big breast" href="#add/breast"><span class="ico" aria-hidden="true">♡</span>' + esc(t("btnBreast")) + "</a>";
    }
    if (feeding === "bottle") {
      html += '<a class="big bottle" href="#add/bottle"><span class="ico" aria-hidden="true">+</span>' + esc(t("btnBottle")) + "</a>";
    } else {
      html += '<a class="big bottle" href="#add/bottle"><span class="ico" aria-hidden="true">+</span>' + esc(t("btnTopup")) + "</a>";
    }
    html += "</div>";

    html += '<h3 class="section">' + esc(t("homeOutput")) + '</h3><div class="big-grid three">' +
      '<button type="button" class="big wee" id="btn-wee"><span class="ico"><svg class="wee-drop" viewBox="0 0 24 24" width="36" height="36" aria-hidden="true"><path d="M12 2C12 2 5 10.5 5 15a7 7 0 0 0 14 0c0-4.5-7-13-7-13z" fill="#ffe14d" stroke="#5c4a00" stroke-width="1.5"/></svg></span>' + esc(t("btnWee")) + "</button>" +
      '<button type="button" class="big poo" id="btn-poo"><span class="ico" aria-hidden="true">💩</span>' + esc(t("btnPoo")) + "</button>" +
      '<button type="button" class="big vomit" id="btn-vomit"><span class="ico" aria-hidden="true">🤮</span>' + esc(t("btnVomit")) + "</button></div>";

    if (feeding !== "bottle") {
      html += '<a class="btn secondary" style="margin-top:0" href="#add/expressed">' + esc(t("btnExpressed")) + "</a>";
    }

    html += '<h3 class="section">' + esc(t("logTitle")) + "</h3>" + logList(sortedEntries());
    html += '<a class="btn" href="#review">' + esc(t("btnReview")) + "</a>";
    return html;
  }

  // Time since the last feed (breastfeed, top-up or bottle). Shown as a plain fact, never as a warning.
  function lastFeedLine() {
    var last = sortedEntries().filter(function (e) { return e.type === "breast" || e.type === "bottle"; })[0];
    if (!last) return "";
    var d = new Date(last.time);
    var mins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
    var ago = mins < 60 ? t("agoMin", { m: mins }) : t("agoHourMin", { h: Math.floor(mins / 60), m: mins % 60 });
    return '<p class="last-feed" id="last-feed">' + WELCOME_ICONS.clock + "<span>" + esc(t("lastFeed", { ago: ago, time: hhmm(d) })) + "</span></p>";
  }

  function byText(b) { return { mum: t("byMum"), partner: t("byPartner"), staff: t("byStaff") }[b] || ""; }

  function logList(entries) {
    if (!entries.length) return '<p class="muted">' + esc(t("logEmpty")) + "</p>";
    var html = "", currentDay = "";
    entries.forEach(function (e, i) {
      var d = new Date(e.time), label = dayLabel(d);
      if (label !== currentDay) {
        if (i > 0) html += "</ul>";
        html += '<div class="day-head">' + esc(label) + '</div><ul class="entries">';
        currentDay = label;
      }
      html += '<li class="' + e.type + '"><span class="entry-time">' + hhmm(d) + "</span>" +
        '<span class="entry-text">' + esc(entryText(e)) +
        (e.note ? '<span class="entry-note">' + esc(e.note) + "</span>" : "") +
        (e.by ? '<span class="entry-note">' + esc(t("loggedBy", { who: byText(e.by) })) + "</span>" : "") + "</span>" +
        '<button type="button" class="entry-edit" data-edit="' + esc(e.id) + '">' + esc(t("edit")) + "</button></li>";
    });
    return html + "</ul>";
  }

  function wireHome() {
    clearInterval(timerTick);
    timerTick = setInterval(function () {
      var el = document.getElementById("last-feed");
      if (!el) { clearInterval(timerTick); return; }
      var fresh = document.createElement("div");
      fresh.innerHTML = lastFeedLine();
      if (fresh.firstChild) el.innerHTML = fresh.firstChild.innerHTML;
    }, 60000);
    var ge = document.getElementById("guide-edit");
    if (ge) ge.onclick = function () { askWardCode(function () { location.hash = "#guide"; }); };
    document.getElementById("btn-wee").onclick = function () { quickLog("wee"); };
    document.getElementById("btn-poo").onclick = function () { quickLog("poo"); };
    document.getElementById("btn-vomit").onclick = function () { quickLog("vomit"); };
    document.querySelectorAll("[data-edit]").forEach(function (b) {
      b.onclick = function () { location.hash = "#edit/" + b.getAttribute("data-edit"); };
    });
  }

  // ---------- Quick logging: wee, poo and vomit ----------
  // One tap on an option saves the entry, with the time set to now unless changed.

  var QUICK = {
    wee: { title: "addWeeTitle", label: "fieldWeeSize", field: "size",
      options: [["small", "weeSmall", "dot s"], ["medium", "weeMedium", "dot m"], ["large", "weeLarge", "dot l"]] },
    poo: { title: "addPooTitle", label: "fieldPooColour", field: "colour",
      options: [["meconium", "pooMeconium", "swatch meconium"], ["changing", "pooChanging", "swatch changing"],
        ["yellow", "pooYellow", "swatch yellow"], ["unsure", "pooUnsure", "swatch unsure"]] },
    vomit: { title: "addVomitTitle", label: "fieldVomitSize", field: "size",
      options: [["small", "vomitSmall", "dot s vomit"], ["large", "vomitLarge", "dot l vomit"]] }
  };

  function byChoices(selected) {
    return '<span class="label">' + esc(t("fieldBy")) + "</span>" +
      choiceGroup("by", [
        { value: "mum", label: t("byMum") },
        { value: "partner", label: t("byPartner") },
        { value: "staff", label: t("byStaff") }
      ], selected || state.lastBy || "mum");
  }

  function quickLog(type) {
    var q = QUICK[type];
    formState = {};
    modal("<h2>" + twinTag() + esc(t(q.title)) + "</h2>" + timeField("q-time", toLocalInput(new Date())) +
      byChoices() +
      '<span class="label">' + esc(t(q.label)) + '</span><div class="size-grid n' + q.options.length + '">' +
      q.options.map(function (o) {
        return '<button type="button" class="size" data-val="' + o[0] + '"><span class="' + o[2] + '"></span>' + esc(t(o[1])) + "</button>";
      }).join("") + "</div>" +
      '<button type="button" class="btn secondary" id="q-cancel">' + esc(t("cancel")) + "</button>",
      function (el) {
        wireChoices(el);
        el.querySelector("#q-cancel").onclick = closeModal;
        el.querySelectorAll("[data-val]").forEach(function (b) {
          b.onclick = function () {
            var when = fromLocalInput(el.querySelector("#q-time").value) || new Date();
            var entry = { id: uid(), type: type, time: when.toISOString(), by: formState.by };
            entry[q.field] = b.getAttribute("data-val");
            state.entries.push(entry);
            state.lastBy = formState.by;
            save();
            closeModal();
            render();
            savedWithUndo([entry.id]);
          };
        });
      });
  }

  // "Saved" message with an Undo button that removes the entries just added
  function savedWithUndo(ids) {
    var el = document.getElementById("toast");
    el.innerHTML = esc(t("saved")) + ' <button type="button" class="undo-btn" id="undo-btn">' + esc(t("undo")) + "</button>";
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 6000);
    document.getElementById("undo-btn").onclick = function () {
      state.entries = state.entries.filter(function (x) { return ids.indexOf(x.id) === -1; });
      save();
      el.hidden = true;
      render();
      toast(t("undone"));
    };
  }

  // ---------- Entry forms (add and edit) ----------

  function viewEntryForm(type, existing) {
    var e = existing || {};
    var time = e.time ? toLocalInput(new Date(e.time)) : toLocalInput(new Date());
    var feeding = state.baby ? state.baby.feeding : "breast";
    var titleKey = existing ? "editTitle" : {
      breast: "addBreastTitle",
      bottle: feeding === "bottle" ? "addBottleTitle" : "addTopupTitle",
      expressed: "addExpressedTitle"
    }[type];
    var html = "<h2>" + twinTag() + esc(t(titleKey)) + '</h2><form id="entry-form" class="card">';

    if (type === "breast") {
      if (!existing) {
        html += '<div id="timer-box">' + timerBoxHtml() + "</div>" +
          '<p class="muted" style="margin-top:12px">' + esc(t("timerOr")) + "</p>";
      }
      html += timeField("f-time", time) +
        '<label for="f-minutes">' + esc(t("fieldMinutes")) + "</label>" + stepper("f-minutes", e.minutes, 5) +
        '<span class="label">' + esc(t("fieldSide")) + "</span>" +
        choiceGroup("side", [
          { value: "left", label: t("sideLeft") },
          { value: "right", label: t("sideRight") },
          { value: "both", label: t("sideBoth") }
        ], e.side || null, true);
      if (!existing) {
        html += '<span class="label">' + esc(t("fieldTopupGiven")) + "</span>" +
          choiceGroup("topupGiven", [{ value: "no", label: t("no") }, { value: "yes", label: t("yes") }], "no") +
          '<div id="topup-extra" hidden>' + repeatButton() +
          '<span class="label">' + esc(t("fieldMilk")) + "</span>" +
          choiceGroup("milk", [{ value: "formula", label: t("milkFormulaShort") }, { value: "ebm", label: t("milkEbmShort") }], "formula") +
          '<label for="f-ml">' + esc(t("fieldMl")) + "</label>" + stepper("f-ml", "", 5) +
          '<span class="label">' + esc(t("fieldMethod")) + "</span>" +
          choiceGroup("method", methodOptions(), defaultMethod()) + "</div>";
      }
    }

    if (type === "bottle") {
      // The amount is never pre-filled from the guide, so parents log what was actually taken.
      // Parents can choose to repeat their own last entry.
      html += (existing ? "" : repeatButton()) + '<span class="label" style="margin-top:0">' + esc(t("fieldMilk")) + "</span>" +
        choiceGroup("milk", [{ value: "formula", label: t("milkFormulaShort") }, { value: "ebm", label: t("milkEbmShort") }], e.milk || "formula") +
        '<label for="f-ml">' + esc(t("fieldMlTaken")) + "</label>" + stepper("f-ml", e.ml, 5) +
        '<span class="label">' + esc(t("fieldMethod")) + "</span>" +
        choiceGroup("method", methodOptions(), e.method || defaultMethod()) +
        timeField("f-time", time);
    }

    if (type === "expressed") {
      html += '<label for="f-ml" style="margin-top:0">' + esc(t("fieldExpressedMl")) + "</label>" + stepper("f-ml", e.ml, 5) +
        timeField("f-time", time);
    }

    if (type === "wee") {
      html += '<span class="label" style="margin-top:0">' + esc(t("fieldWeeSize")) + "</span>" +
        choiceGroup("size", [
          { value: "small", label: t("weeSmall") },
          { value: "medium", label: t("weeMedium") },
          { value: "large", label: t("weeLarge") }
        ], e.size || "medium") + timeField("f-time", time);
    }

    if (type === "poo") {
      html += '<span class="label" style="margin-top:0">' + esc(t("fieldPooColour")) + "</span>" +
        choiceGroup("colour", [
          { value: "meconium", label: t("pooMeconium") },
          { value: "changing", label: t("pooChanging") },
          { value: "yellow", label: t("pooYellow") },
          { value: "unsure", label: t("pooUnsure") }
        ], e.colour || "unsure") + timeField("f-time", time);
    }
    if (type === "vomit") {
      html += '<span class="label" style="margin-top:0">' + esc(t("fieldVomitSize")) + "</span>" +
        choiceGroup("vsize", [{ value: "small", label: t("vomitSmall") }, { value: "large", label: t("vomitLarge") }],
          e.size || "small") + timeField("f-time", time);
    }
    html += byChoices(e.by);

    html += '<label for="f-note">' + esc(t("fieldNote")) + "</label>" +
      '<input type="text" id="f-note" maxlength="140" value="' + esc(e.note || "") + '">' +
      '<p class="error" id="f-error" hidden></p>' +
      '<div class="row"><a class="btn secondary" href="#home">' + esc(t("cancel")) + "</a>" +
      '<button type="submit" class="btn">' + esc(t("save")) + "</button></div>" +
      (existing ? '<button type="button" class="btn danger" id="f-delete">' + esc(t("delete")) + "</button>" : "") +
      "</form>";
    return html;
  }

  // "Same as last time": fills the form with the last top-up or bottle feed this parent logged.
  // It repeats what was entered before. It never uses the guide or works anything out.
  function lastBottle() {
    return sortedEntries().filter(function (e) { return e.type === "bottle" && e.ml; })[0] || null;
  }

  function repeatButton() {
    var last = lastBottle();
    if (!last) return "";
    var text = milkText(last.milk) + ", " + last.ml + " ml" + (last.method ? ", " + methodText(last.method) : "");
    return '<button type="button" class="repeat-btn" id="f-repeat">' +
      '<span class="repeat-ico" aria-hidden="true">↻</span><span>' + esc(t("sameAsLast", { text: text })) + "</span></button>";
  }

  function wireRepeat(form) {
    var btn = document.getElementById("f-repeat");
    if (!btn) return;
    btn.onclick = function () {
      var last = lastBottle();
      if (!last) return;
      [["milk", last.milk], ["method", last.method]].forEach(function (pair) {
        var group = form.querySelector('[data-group="' + pair[0] + '"]');
        if (!group || !pair[1]) return;
        group.querySelectorAll(".choice").forEach(function (b) {
          b.setAttribute("aria-pressed", b.getAttribute("data-value") === pair[1] ? "true" : "false");
        });
        formState[pair[0]] = pair[1];
      });
      document.getElementById("f-ml").value = last.ml;
      toast(t("sameAsLastDone"));
    };
  }

  // How a feed was given: taken from the guide if staff set one, otherwise a sensible default
  function defaultMethod() {
    if (state.guide && state.guide.method) return state.guide.method;
    return state.baby && state.baby.feeding === "bottle" ? "bottle" : "cup";
  }

  function timerBoxHtml() {
    if (state.timer) {
      return '<div class="timer" id="timer-display">' + elapsedText() + "</div>" +
        '<button type="button" class="btn" id="timer-stop">' + esc(t("timerStop")) + "</button>";
    }
    return '<button type="button" class="btn" id="timer-start">' + esc(t("timerStart")) + "</button>";
  }

  function elapsedText() {
    var secs = Math.max(0, Math.floor((Date.now() - new Date(state.timer.start).getTime()) / 1000));
    return pad(Math.floor(secs / 60)) + ":" + pad(secs % 60);
  }

  function wireTimer() {
    var box = document.getElementById("timer-box");
    if (!box) return;
    var start = document.getElementById("timer-start");
    var stop = document.getElementById("timer-stop");
    if (start) start.onclick = function () {
      state.timer = { start: new Date().toISOString() };
      save();
      box.innerHTML = timerBoxHtml();
      wireTimer();
    };
    if (stop) stop.onclick = function () {
      var startTime = new Date(state.timer.start);
      document.getElementById("f-minutes").value = Math.max(1, Math.round((Date.now() - startTime.getTime()) / 60000));
      document.getElementById("f-time").value = toLocalInput(startTime);
      state.timer = null;
      save();
      box.innerHTML = timerBoxHtml();
      wireTimer();
    };
    clearInterval(timerTick);
    if (state.timer) {
      timerTick = setInterval(function () {
        var d = document.getElementById("timer-display");
        if (d) d.textContent = elapsedText(); else clearInterval(timerTick);
      }, 1000);
    }
  }

  function wireEntryForm(type, existing) {
    var form = document.getElementById("entry-form");
    if (!form) return;
    wireChoices(form, function (name, val) {
      if (name === "topupGiven") document.getElementById("topup-extra").hidden = val !== "yes";
    });
    wireSteppers(form);
    wireTimer();
    wireRepeat(form);

    form.onsubmit = function (ev) {
      ev.preventDefault();
      var when = fromLocalInput(document.getElementById("f-time").value) || new Date();
      var entry = existing ? existing : { id: uid(), type: type };
      var extra = null;
      entry.time = when.toISOString();
      entry.note = document.getElementById("f-note").value.trim();

      if (type === "breast") {
        var mins = num(document.getElementById("f-minutes").value);
        if (!mins) return showError("f-error", t("needMinutes"));
        entry.minutes = Math.round(mins);
        entry.side = formState.side || null;
        if (!existing && formState.topupGiven === "yes") {
          var tml = num(document.getElementById("f-ml").value);
          if (!tml) return showError("f-error", t("needTopupAmount"));
          // Top-up is logged as its own entry, timed at the end of the breastfeed (never in the future)
          var end = Math.min(when.getTime() + entry.minutes * 60000, Date.now());
          extra = { id: uid(), type: "bottle", topup: true, milk: formState.milk, method: formState.method, ml: Math.round(tml),
            time: new Date(end).toISOString(), note: "" };
        }
      }
      if (type === "bottle" || type === "expressed") {
        var ml = num(document.getElementById("f-ml").value);
        if (!ml) return showError("f-error", t("needAmount"));
        entry.ml = Math.round(ml);
        if (type === "bottle") {
          entry.milk = formState.milk;
          entry.method = formState.method;
          if (!existing) entry.topup = !(state.baby && state.baby.feeding === "bottle");
        }
      }
      if (type === "wee") entry.size = formState.size;
      if (type === "poo") entry.colour = formState.colour;
      if (type === "vomit") entry.size = formState.vsize;
      entry.by = formState.by;
      state.lastBy = formState.by;
      if (extra) extra.by = formState.by;

      if (!existing) state.entries.push(entry);
      if (extra) state.entries.push(extra);
      save();
      location.hash = "#home";
      if (existing) toast(t("saved"));
      else setTimeout(function () { savedWithUndo(extra ? [entry.id, extra.id] : [entry.id]); }, 50);
    };

    var del = document.getElementById("f-delete");
    if (del) del.onclick = function () {
      confirmBox(t("deleteConfirmTitle"), t("deleteConfirm"), t("delete"), function () {
        state.entries = state.entries.filter(function (x) { return x.id !== existing.id; });
        save();
        toast(t("deleted"));
        location.hash = "#home";
      });
    };
  }

  // ---------- Review: totals of what was logged in the last 24 hours ----------
  // Large print so staff can read it at the bedside. Adds up logged entries only.
  // Nothing is compared with the guide or worked out per kg.

  function tile(label, value, sub, wide) {
    return '<div class="tile' + (wide ? " wide" : "") + '"><div class="tile-label">' + esc(label) + "</div>" +
      '<div class="tile-value">' + esc(value) + "</div>" +
      (sub ? '<div class="tile-sub">' + esc(sub) + "</div>" : "") + "</div>";
  }

  // 24-hour timeline: shows when entries were logged. Display only, with no judgement on gaps.
  function timelineHtml(all, now) {
    var start = now - DAY_MS;
    function pct(ms) { return ((ms - start) / DAY_MS * 100).toFixed(2) + "%"; }
    var html = '<div class="timeline" role="img" aria-label="' + esc(t("timelineLabel")) + '"><div class="tl-inner">';

    // Night shading, 20:00 to 08:00
    var d = new Date(start - DAY_MS); d.setHours(20, 0, 0, 0);
    for (; d.getTime() < now; d = new Date(d.getTime() + DAY_MS)) {
      var a = Math.max(d.getTime(), start), b = Math.min(d.getTime() + 12 * 3600000, now);
      if (b > a) html += '<div class="tl-night" style="left:' + pct(a) + ";width:" + ((b - a) / DAY_MS * 100).toFixed(2) + '%"></div>';
    }

    // Clock ticks every 6 hours
    var tick = new Date(start); tick.setMinutes(0, 0, 0);
    while (tick.getHours() % 6 !== 0 || tick.getTime() < start) tick = new Date(tick.getTime() + 3600000);
    var ticks = "";
    for (; tick.getTime() <= now; tick = new Date(tick.getTime() + 6 * 3600000)) {
      html += '<div class="tl-grid" style="left:' + pct(tick.getTime()) + '"></div>';
      ticks += '<span class="tl-tick" style="left:' + pct(tick.getTime()) + '">' + hhmm(tick) + "</span>";
    }

    function lane(cls, label, marks) {
      return '<div class="tl-lane ' + cls + '"><span class="tl-name">' + esc(label) + "</span>" + marks + "</div>";
    }
    var feeds = "", nappies = "";
    all.forEach(function (e) {
      var ms = new Date(e.time).getTime();
      if (ms < start || ms > now) return;
      if (e.type === "breast") {
        var w = Math.max((e.minutes || 0) * 60000 / DAY_MS * 100, 1.2);
        feeds += '<span class="tl-bar breast" style="left:' + pct(ms) + ";width:" + w.toFixed(2) + '%"></span>';
      } else if (e.type === "bottle") {
        feeds += '<span class="tl-dot bottle' + (e.method === "ng" ? " ng" : "") + '" style="left:' + pct(ms) + '"></span>';
      } else if (e.type === "wee" || e.type === "poo" || e.type === "vomit") {
        nappies += '<span class="tl-dot ' + e.type + '" style="left:' + pct(ms) + '"></span>';
      }
    });
    html += lane("feeds", t("timelineFeeds"), feeds) + lane("nappies", t("timelineNappies"), nappies) +
      '<div class="tl-ticks">' + ticks + "</div></div></div>";

    var feeding = state.baby ? state.baby.feeding : "breast";
    var key = function (cls, label) { return '<span class="tl-key"><span class="tl-dot ' + cls + '"></span>' + esc(label) + "</span>"; };
    html += '<div class="tl-legend">' +
      (feeding !== "bottle" ? '<span class="tl-key"><span class="tl-bar breast"></span>' + esc(t("btnBreast")) + "</span>" : "") +
      key("bottle", feeding === "bottle" ? t("btnBottle") : t("btnTopup")) +
      key("wee", t("btnWee")) + key("poo", t("btnPoo")) + key("vomit", t("btnVomit")) +
      '<span class="tl-key"><span class="tl-night-key"></span>' + esc(t("timelineNight")) + "</span></div>";
    return html;
  }

  function viewReview() {
    var now = Date.now();
    var all = sortedEntries();
    var recent = all.filter(function (e) { return inLast24(e, now); });
    var r = { bCount: 0, bMin: 0, fMl: 0, eMl: 0, xMl: 0, wee: 0, small: 0, medium: 0, large: 0, poo: 0,
      lastWee: null, lastPoo: null, lastPooColour: null, vomit: 0, vomitLarge: 0, ngCount: 0, ngMl: 0, lastNg: null, anyNg: false };
    recent.forEach(function (e) {
      if (e.type === "breast") { r.bCount++; r.bMin += e.minutes || 0; }
      if (e.type === "bottle" && e.milk === "formula") r.fMl += e.ml || 0;
      if (e.type === "bottle" && e.milk === "ebm") r.eMl += e.ml || 0;
      if (e.type === "bottle" && e.method === "ng") { r.ngCount++; r.ngMl += e.ml || 0; }
      if (e.type === "expressed") r.xMl += e.ml || 0;
      if (e.type === "wee") { r.wee++; r[e.size]++; }
      if (e.type === "poo") r.poo++;
      if (e.type === "vomit") { r.vomit++; if (e.size === "large") r.vomitLarge++; }
    });
    all.forEach(function (e) {
      if (e.type === "wee" && !r.lastWee) r.lastWee = new Date(e.time);
      if (e.type === "poo" && !r.lastPoo) { r.lastPoo = new Date(e.time); r.lastPooColour = e.colour || null; }
      if (e.type === "bottle" && e.method === "ng") { r.anyNg = true; if (!r.lastNg) r.lastNg = new Date(e.time); }
    });

    var b = state.baby;
    var feeding = b ? b.feeding : "breast";
    var html = twinSwitcher() + '<div class="review"><h2>' + twinTag() + esc(t("reviewTitle")) + '</h2><p class="muted">' +
      esc(t("reviewPeriod", { from: whenText(new Date(now - DAY_MS)), to: whenText(new Date(now)) })) + "</p>";

    var oldest = all.length ? new Date(all[all.length - 1].time) : null;
    if (!oldest) html += '<div class="warn">' + esc(t("reviewNoEntries")) + "</div>";
    else if (now - oldest.getTime() < DAY_MS) html += '<div class="warn">' + esc(t("reviewPartial", { time: whenText(oldest) })) + "</div>";

    if (b) {
      var hours = Math.floor((now - new Date(b.born).getTime()) / 3600000);
      html += '<p class="baby-line">' + esc(b.birthWeight + " g") + " · " + esc(t("hoursOld", { hours: hours })) +
        " · " + esc(feedingText(feeding)) + '<br><span class="muted">' + esc(t("reviewBorn") + " " + whenText(new Date(b.born))) + "</span></p>";
    }

    html += '<h3 class="section">' + esc(t("timelineTitle")) + "</h3>" + timelineHtml(all, now);

    html += '<h3 class="section">' + esc(t("reviewIntake")) + '</h3><div class="tiles">';
    if (feeding !== "bottle" || r.bCount) {
      html += tile(t("reviewBreast"), String(r.bCount), t("minutesValue", { minutes: r.bMin }));
    }
    html += tile(t("reviewTotalMl"), (r.fMl + r.eMl) + " ml",
      t("milkFormulaShort") + " " + r.fMl + " · " + t("reviewEbmShort") + " " + r.eMl, feeding === "bottle" && !r.bCount);
    html += "</div>";

    if (r.anyNg || (state.guide && state.guide.method === "ng")) {
      html += '<div class="tiles">' +
        tile(t("reviewNg"), String(r.ngCount), r.ngMl + " ml") +
        tile(t("reviewLastNg"), r.lastNg ? hhmm(r.lastNg) : "–", r.lastNg ? dayLabel(r.lastNg) : t("none")) + "</div>";
    }

    html += '<h3 class="section">' + esc(t("reviewOutput")) + '</h3><div class="tiles">' +
      tile(t("reviewWees"), String(r.wee), t("weeSmallShort") + " " + r.small + " · " + t("weeMediumShort") + " " + r.medium + " · " + t("weeLargeShort") + " " + r.large) +
      tile(t("reviewPoos"), String(r.poo), "") +
      tile(t("reviewLastWee"), r.lastWee ? hhmm(r.lastWee) : "–", r.lastWee ? dayLabel(r.lastWee) : t("none")) +
      tile(t("reviewLastPoo"), r.lastPoo ? hhmm(r.lastPoo) : "–",
        r.lastPoo ? dayLabel(r.lastPoo) + (r.lastPooColour ? ", " + pooText(r.lastPooColour) : "") : t("none"), true) +
      tile(t("reviewVomits"), String(r.vomit), t("vomitLargeCount", { n: r.vomitLarge }), true) +
      "</div>";

    if (feeding !== "bottle" && r.xMl) html += '<p class="muted">' + esc(t("reviewExpressed")) + ": " + r.xMl + " ml</p>";

    if (state.guide) {
      html += '<div class="card" style="margin-top:14px"><h3>' + esc(t("guideTitle")) + "</h3><p>" + esc(guideText(state.guide)) + "</p>" +
        guideDetails(state.guide) + "</div>";
    }

    html += "</div>";
    return html;
  }

  // ---------- Help and settings ----------

  function viewSettings() {
    var b = state.baby;
    return "<h2>" + esc(t("settingsTitle")) + '</h2><div class="card">' +
      '<span class="label" style="margin-top:0">' + esc(t("settingsLanguage")) + "</span>" +
      choiceGroup("lang", [{ value: "en", label: "English" }, { value: "cy", label: "Cymraeg" }], state.lang) +
      '<span class="label">' + esc(t("settingsTheme")) + "</span>" +
      choiceGroup("theme", [
        { value: "auto", label: t("themeAuto") },
        { value: "dark", label: t("themeDark") },
        { value: "light", label: t("themeLight") }
      ], state.theme) +
      '<span class="label">' + esc(t("settingsTextSize")) + "</span>" +
      choiceGroup("textSize", [
        { value: "standard", label: t("textStandard") },
        { value: "large", label: t("textLarge") },
        { value: "xl", label: t("textXl") }
      ], state.textSize || "standard") + "</div>" +
      babySettingsCard() +
      '<div class="card"><h3>' + esc(t("aboutTitle")) + '</h3><a class="btn secondary" href="#welcome">' + esc(t("aboutOpen")) + "</a>" +
      '<p class="muted" style="margin:12px 0 0">' + esc(t("aboutVersion", { version: CONFIG.version || "" })) + "</p></div>" +
      '<div class="card"><h3>' + esc(t("settingsClear")) + '</h3><p class="muted">' + esc(t("settingsClearHelp")) +
      '</p><button type="button" class="btn danger" id="clear-all">' + esc(t("settingsClear")) + "</button></div>";
  }

  function babyLine(b) {
    return b ? '<p class="muted">' + esc(b.birthWeight + " g, " + whenText(new Date(b.born)) + ", " + feedingText(b.feeding)) + "</p>" : "";
  }

  function babySettingsCard() {
    if (!isTwins()) {
      return '<div class="card"><h3>' + esc(t("babyTitle")) + "</h3>" + babyLine(state.baby) +
        '<a class="btn secondary" href="#baby">' + esc(t("babyChange")) + "</a></div>";
    }
    return '<div class="card"><h3>' + esc(t("babiesTitle")) + "</h3>" +
      state.babies.map(function (r, i) {
        var b = i === state.active ? state.baby : r.baby;
        return '<h4 class="twin-head"><span class="twin-tag t' + (i + 1) + '">' + esc(twinName(i)) + "</span></h4>" + babyLine(b) +
          '<button type="button" class="btn secondary" data-twin-edit="' + i + '">' + esc(t("babyChange")) + "</button>";
      }).join("") + "</div>";
  }

  function wireSettings() {
    document.querySelectorAll("[data-twin-edit]").forEach(function (btn) {
      btn.onclick = function () { switchBaby(parseInt(btn.getAttribute("data-twin-edit"), 10)); location.hash = "#baby"; };
    });
    var main = document.getElementById("view");
    wireChoices(main, function (name, val) {
      if (name === "lang") setLang(val);
      if (name === "theme") { state.theme = val; save(); applyTheme(); }
      if (name === "textSize") { state.textSize = val; save(); applyTextSize(); }
    });
    document.getElementById("clear-all").onclick = function () {
      confirmBox(t("clearConfirmTitle"), t("clearConfirm"), t("clearYes"), function () {
        var lang = state.lang, theme = state.theme, size = state.textSize;
        state = emptyState();
        state.lang = lang;
        state.theme = theme;
        state.textSize = size;
        save();
        toast(t("cleared"));
        location.hash = "#welcome";
        render();
      });
    };
  }

  // ---------- Router ----------

  function render() {
    clearInterval(timerTick);
    formState = {};
    var hash = (location.hash || "#home").slice(1);
    var parts = hash.split("/");
    var route = parts[0];

    // First use: information page, then baby details
    if (!state.welcomed) route = "welcome";
    else if (!state.baby && route !== "welcome") route = "baby";

    var main = document.getElementById("view");
    var html = "", after = null, nav = route;
    var setup = route === "welcome" || (route === "baby" && !state.baby);

    if (route === "welcome") { html = viewWelcome(); after = wireWelcome; nav = "settings"; }
    else if (route === "baby") { html = viewBaby(); after = wireBaby; nav = "settings"; }
    else if (route === "add" && ["breast", "bottle", "expressed"].indexOf(parts[1]) !== -1) {
      html = viewEntryForm(parts[1], null);
      after = function () { wireEntryForm(parts[1], null); };
      nav = "home";
    } else if (route === "edit") {
      var entry = state.entries.filter(function (e) { return e.id === parts[1]; })[0];
      if (!entry) { location.hash = "#home"; return; }
      html = viewEntryForm(entry.type, entry);
      after = function () { wireEntryForm(entry.type, entry); };
      nav = "home";
    } else if (route === "guide") { html = viewGuideEdit(); after = wireGuideEdit; nav = "home"; }
    else if (route === "review") { html = viewReview(); }
    else if (route === "settings") { html = viewSettings(); after = wireSettings; }
    else { html = viewHome(); after = wireHome; nav = "home"; }

    main.innerHTML = storageBanner() + html;
    if (after) after();
    wireTwinSwitcher();
    var badge = document.getElementById("twin-badge");
    if (badge) {
      badge.hidden = !isTwins();
      badge.className = "twin-tag t" + (state.active + 1);
      badge.textContent = isTwins() ? twinName(state.active) : "";
    }
    document.querySelector(".tabbar").hidden = setup;
    document.querySelectorAll(".tabbar a").forEach(function (a) {
      var active = a.getAttribute("data-nav") === nav;
      a.classList.toggle("active", active);
      if (active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    window.scrollTo(0, 0);
  }

  // ---------- Start ----------

  // ---------- Protecting the record ----------

  var storageOk = true;
  var inAppBrowser = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|TikTok|Messenger|GSA\//i.test(navigator.userAgent || "");

  function checkStorage() {
    try {
      var k = "feedingLog.test";
      localStorage.setItem(k, "1");
      localStorage.removeItem(k);
    } catch (e) { storageOk = false; }
    // Ask the browser not to clear this app's data when the phone is short of space
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }

  function storageBanner() {
    if (!storageOk) return '<div class="warn danger-warn">' + esc(t("warnNoStorage")) + "</div>";
    if (inAppBrowser) return '<div class="warn danger-warn">' + esc(t("warnInApp")) + "</div>";
    return "";
  }

  function start() {
    checkStorage();
    applyTextSize();
    applyTheme();
    setInterval(applyTheme, 60 * 1000);
    document.getElementById("lang-toggle").onclick = function () { setLang(state.lang === "en" ? "cy" : "en"); };
    loadLanguages().then(function () {
      applyStaticText();
      render();
      window.addEventListener("hashchange", render);
    }).catch(function () {
      document.getElementById("view").innerHTML = "<p>Could not load the app text. Please reload the page.</p>";
    });
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
  }

  start();
})();
