/* Dr. Sandesh video-consultation booking.
   Availability (days, hours, slot length, fee, leave dates, pause, notice) is read from public.site_settings
   (keys booking_*) and edited in /admin/booking.html. The request is saved to Supabase FIRST, then WhatsApp opens. */
(function () {
  "use strict";
  /* Lets :active press feedback fire instantly on iOS Safari. */
  document.addEventListener("touchstart", function () {}, { passive: true });
  var root = document.getElementById("bookingApp");
  if (!root) return;
  var C = window.SITE_CONFIG || {};
  var WA = String(C.whatsappNumber || "917406886226").replace(/\D/g, "");
  var DAYN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var TOPICS = ["General OBGYN / Consultation", "Pregnancy & antenatal care", "Irregular periods / PCOS", "Fertility & reproductive medicine (FRM)", "Fibroids, cysts or second opinion (FMAS)", "Menopause & women's wellness"];
  var cfg = { paused: false, fee: 500, days: [1, 2, 3, 4, 5, 6], start: "17:00", end: "20:00", slot: 15, maxDays: 60, notice: 2, closed: [], message: "" };
  var S = { step: 1, date: "", slot: -1, topic: TOPICS[0], name: "", phone: "", email: "", err: "", waUrl: "", busy: false };
  var loaded = false, lastStep = 0;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function iso(d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function parseISO(s) { return new Date(s + "T00:00:00"); }
  function mins(t) { var a = String(t || "").split(":"); return (+a[0] || 0) * 60 + (+a[1] || 0); }
  function fmtT(m) { var h = Math.floor(m / 60), mm = m % 60; return (h % 12 || 12) + ":" + p2(mm) + " " + (h >= 12 ? "PM" : "AM"); }
  function fmtD(s) { return parseISO(s).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); }

  function slotsFor(dateISO) {
    var d = parseISO(dateISO), out = [];
    if (cfg.days.indexOf(d.getDay()) < 0 || cfg.closed.indexOf(dateISO) > -1) return out;
    var s = mins(cfg.start), e = mins(cfg.end), step = Math.max(5, cfg.slot);
    var cutoff = Date.now() + cfg.notice * 3600000;
    for (var t = s; t + step <= e; t += step) {
      var w = new Date(d.getTime()); w.setHours(Math.floor(t / 60), t % 60, 0, 0);
      if (w.getTime() >= cutoff) out.push(t);
    }
    return out;
  }
  function openDates() {
    var out = [], base = new Date(); base.setHours(0, 0, 0, 0);
    for (var i = 0; i <= cfg.maxDays && out.length < 30; i++) {
      var x = new Date(base.getTime()); x.setDate(base.getDate() + i);
      var k = iso(x); if (slotsFor(k).length) out.push(k);
    }
    return out;
  }
  function dayText() {
    var ds = cfg.days.slice().sort(function (a, b) { return a - b; });
    if (!ds.length) return "By arrangement";
    var run = ds.every(function (v, i) { return i === 0 || v === ds[i - 1] + 1; });
    return run && ds.length > 1 ? DAYN[ds[0]] + " \u2013 " + DAYN[ds[ds.length - 1]] : ds.map(function (v) { return DAYN[v]; }).join(", ");
  }
  function labels() {
    var map = { fee: "\u20B9" + cfg.fee, hours: fmtT(mins(cfg.start)) + " \u2013 " + fmtT(mins(cfg.end)), days: dayText(), slot: cfg.slot + " min" };
    Object.keys(map).forEach(function (k) {
      document.querySelectorAll('[data-bk="' + k + '"]').forEach(function (n) { n.textContent = map[k]; });
    });
  }
  function waLink(text) { return "https://wa.me/" + WA + (text ? "?text=" + encodeURIComponent(text) : ""); }

  function head(step) {
    var names = ["Day & time", "Your details", "Confirm"];
    return '<div class="bk2-top"><div><b>Dr. Sandesh Mahesh</b><span>Private video consultation &middot; ' + cfg.slot + ' min</span></div><div class="bk2-price"><small>Fee</small>\u20B9' + esc(cfg.fee) + '</div></div>' +
      '<ol class="bk2-steps" aria-label="Booking steps">' + names.map(function (n, i) { return '<li class="' + (i + 1 < step ? "done" : (i + 1 === step ? "on" : "")) + '"><i>' + (i + 1 < step ? "&#10003;" : (i + 1)) + '</i><span>' + n + '</span></li>'; }).join("") + '</ol>' +
      (cfg.message ? '<div class="bk2-notice" role="note">' + esc(cfg.message) + '</div>' : "");
  }

  function render() {
    var keepX = 0, strip = root.querySelector(".bk2-dates"); if (strip) keepX = strip.scrollLeft;
    var h = "";
    if (!loaded) {
      root.innerHTML = '<div class="bk2-load">Loading available times\u2026</div>'; return;
    }
    var dates = openDates();
    if (S.step < 4 && (cfg.paused || !dates.length)) {
      root.innerHTML = head(1) + '<div class="bk2-empty"><h3>' + (cfg.paused ? "Bookings are paused for now" : "No open slots right now") + '</h3><p>Please message the clinic on WhatsApp and the team will help you find a time.</p><a class="btn wa" href="' + esc(waLink("Hello Dr. Sandesh's team, I would like to book a video consultation.")) + '" target="_blank" rel="noopener">Message on WhatsApp</a></div>';
      return;
    }
    if (S.step === 1) {
      if (!S.date || dates.indexOf(S.date) < 0) { S.date = dates[0]; S.slot = -1; }
      var slots = slotsFor(S.date);
      if (slots.indexOf(S.slot) < 0) S.slot = -1;
      h = head(1) + '<p class="bk2-lbl">Choose a day</p><div class="bk2-dates" role="listbox">' + dates.map(function (k) {
        var d = parseISO(k);
        return '<button type="button" class="bk2-date' + (k === S.date ? " on" : "") + '" data-d="' + k + '" role="option" aria-selected="' + (k === S.date) + '"><small>' + DAYN[d.getDay()] + '</small><b>' + d.getDate() + '</b><em>' + d.toLocaleDateString("en-IN", { month: "short" }) + '</em></button>';
      }).join("") + '</div>' +
        '<p class="bk2-lbl">Choose a time <span>' + esc(fmtD(S.date)) + '</span></p><div class="bk2-slots">' + slots.map(function (t) {
          return '<button type="button" class="bk2-slot' + (t === S.slot ? " on" : "") + '" data-t="' + t + '">' + fmtT(t) + '</button>';
        }).join("") + '</div>' +
        '<label class="bk2-f">What would you like to discuss? <span>(optional)</span><select id="bkTopic">' + TOPICS.map(function (t) { return '<option value="' + esc(t) + '"' + (S.topic === t ? " selected" : "") + '>' + esc(t) + '</option>'; }).join("") + '</select></label>' +
        (S.err ? '<p class="bk2-err" role="alert">' + esc(S.err) + '</p>' : "") +
        '<button type="button" class="btn bk2-cta" id="bkNext1"' + (S.slot < 0 ? " disabled" : "") + '>' + (S.slot < 0 ? "Select a time to continue" : "Continue with " + fmtT(S.slot) + " &rarr;") + '</button>';
    } else if (S.step === 2) {
      h = head(2) + '<div class="bk2-pill">' + esc(fmtD(S.date)) + ' &middot; ' + esc(fmtT(S.slot)) + '</div>' +
        '<label class="bk2-f">Full name<input id="bkName" type="text" maxlength="80" value="' + esc(S.name) + '" placeholder="Your name" autocomplete="name"></label>' +
        '<label class="bk2-f">WhatsApp / mobile number<input id="bkPhone" type="tel" inputmode="numeric" maxlength="12" value="' + esc(S.phone) + '" placeholder="10-digit mobile number" autocomplete="tel"></label>' +
        '<label class="bk2-f">Email <span>(optional)</span><input id="bkEmail" type="email" maxlength="90" value="' + esc(S.email) + '" placeholder="you@example.com" autocomplete="email"></label>' +
        (S.err ? '<p class="bk2-err" role="alert">' + esc(S.err) + '</p>' : "") +
        '<div class="bk2-acts"><button type="button" class="btn alt" id="bkBack2">&larr; Back</button><button type="button" class="btn bk2-cta" id="bkNext2">Review &rarr;</button></div>';
    } else if (S.step === 3) {
      h = head(3) + '<div class="bk2-review"><div><span>Doctor</span><strong>Dr. Sandesh Mahesh</strong></div><div><span>Date</span><strong>' + esc(fmtD(S.date)) + '</strong></div><div><span>Time</span><strong>' + esc(fmtT(S.slot)) + ' (' + cfg.slot + ' min)</strong></div><div><span>Topic</span><strong>' + esc(S.topic) + '</strong></div><div><span>Contact</span><strong>' + esc(S.name) + ' &middot; ' + esc(S.phone) + '</strong></div><div><span>Fee</span><strong>\u20B9' + esc(cfg.fee) + ', paid only after the clinic confirms</strong></div></div>' +
        '<p class="bk2-fine">No payment is taken here. By confirming, you agree the clinic may contact you on this number. Your request is saved first, then WhatsApp opens so the clinic can confirm your slot.</p>' +
        '<div class="bk2-acts"><button type="button" class="btn alt" id="bkBack3">&larr; Edit</button><button type="button" class="btn wa bk2-cta" id="bkSubmit">Confirm on WhatsApp &rarr;</button></div>';
    } else {
      h = '<div class="bk2-done"><div class="bk2-check">&#10003;</div><h3>Request received</h3><p>' + esc(fmtD(S.date)) + ' at ' + esc(fmtT(S.slot)) + '</p><p class="bk2-fine">If WhatsApp did not open, tap below to send your request. The clinic will confirm your slot there.</p><p><a class="btn wa" href="' + esc(S.waUrl) + '" target="_blank" rel="noopener">Open WhatsApp</a></p><p><button type="button" class="btn alt" id="bkReset">Book another slot</button></p></div>';
    }
    root.innerHTML = h;
    /* Gentle enter animation only when the step changes (not on every slot tap). */
    if (S.step !== lastStep) { root.classList.remove("bk2-enter"); void root.offsetWidth; root.classList.add("bk2-enter"); lastStep = S.step; }
    var st = root.querySelector(".bk2-dates"); if (st) { st.scrollLeft = keepX; var on = st.querySelector(".on"); if (on && !keepX) st.scrollLeft = Math.max(0, on.offsetLeft - 8); }
    bind();
  }

  function bind() {
    var q = function (id) { return document.getElementById(id); };
    root.querySelectorAll(".bk2-date").forEach(function (b) { b.onclick = function () { S.date = b.getAttribute("data-d"); S.slot = -1; S.err = ""; render(); }; });
    root.querySelectorAll(".bk2-slot").forEach(function (b) { b.onclick = function () { S.slot = +b.getAttribute("data-t"); S.err = ""; render(); }; });
    if (q("bkTopic")) q("bkTopic").onchange = function () { S.topic = this.value; };
    if (q("bkNext1")) q("bkNext1").onclick = function () { if (S.slot < 0) return; S.step = 2; S.err = ""; render(); root.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
    if (q("bkBack2")) q("bkBack2").onclick = function () { S.name = q("bkName").value; S.phone = q("bkPhone").value; S.email = q("bkEmail").value; S.step = 1; S.err = ""; render(); };
    if (q("bkNext2")) q("bkNext2").onclick = function () {
      S.name = q("bkName").value.trim(); S.phone = q("bkPhone").value.replace(/\D/g, "").slice(-10); S.email = q("bkEmail").value.trim();
      if (S.name.length < 2) { S.err = "Please enter your name."; render(); return; }
      if (S.phone.length !== 10) { S.err = "Please enter a valid 10-digit mobile number."; render(); return; }
      S.err = ""; S.step = 3; render();
    };
    if (q("bkBack3")) q("bkBack3").onclick = function () { S.step = 2; render(); };
    if (q("bkSubmit")) q("bkSubmit").onclick = async function () {
      if (S.busy) return; S.busy = true; this.disabled = true; this.textContent = "Saving your request\u2026";
      var when = fmtD(S.date) + ", " + fmtT(S.slot);
      var text = "Hello Dr. Sandesh Mahesh's team, I would like to request a " + cfg.slot + "-minute video consultation.\n\nDate: " + fmtD(S.date) + "\nTime: " + fmtT(S.slot) + "\nTopic: " + S.topic + "\nName: " + S.name + "\nPhone: " + S.phone + (S.email ? "\nEmail: " + S.email : "");
      S.waUrl = waLink(text);
      if (window.trackEvent) window.trackEvent("booking_click");
      if (window.submitCallback) {
        try {
          await Promise.race([
            window.submitCallback({ name: S.name, phone: S.phone, preferred_time: when + " | " + S.topic, enquiry_category: "Consultation enquiry", contact_consent: true }),
            new Promise(function (res) { setTimeout(res, 3000); })
          ]);
        } catch (e) {}
      }
      S.busy = false; S.step = 4; render();
      try { window.location.href = S.waUrl; } catch (e) { window.open(S.waUrl, "_blank", "noopener"); }
    };
    if (q("bkReset")) q("bkReset").onclick = function () { S = { step: 1, date: "", slot: -1, topic: TOPICS[0], name: "", phone: "", email: "", err: "", waUrl: "", busy: false }; render(); };
  }

  async function load() {
    var sb = window.getSupabase && window.getSupabase();
    if (sb) {
      try {
        var r = await sb.from("site_settings").select("key,value").eq("doctor_id", window.SUPABASE_CONFIG.doctorId).like("key", "booking_%");
        if (!r.error && r.data) {
          var m = {}; r.data.forEach(function (x) { m[x.key] = x.value == null ? "" : String(x.value); });
          if (m.booking_paused !== undefined) cfg.paused = m.booking_paused === "1";
          if (m.booking_fee !== undefined && /^\d+$/.test(m.booking_fee)) cfg.fee = +m.booking_fee;
          if (m.booking_days !== undefined) cfg.days = m.booking_days.split(",").map(Number).filter(function (n) { return n >= 0 && n <= 6 && !isNaN(n); });
          if (/^\d{1,2}:\d{2}$/.test(m.booking_start || "")) cfg.start = m.booking_start;
          if (/^\d{1,2}:\d{2}$/.test(m.booking_end || "")) cfg.end = m.booking_end;
          if (/^\d+$/.test(m.booking_slot_minutes || "") && +m.booking_slot_minutes >= 5 && +m.booking_slot_minutes <= 120) cfg.slot = +m.booking_slot_minutes;
          if (/^\d+$/.test(m.booking_max_days || "") && +m.booking_max_days >= 1) cfg.maxDays = Math.min(180, +m.booking_max_days);
          if (/^\d+$/.test(m.booking_notice_hours || "")) cfg.notice = Math.min(72, +m.booking_notice_hours);
          if (m.booking_closed_dates !== undefined) cfg.closed = m.booking_closed_dates.split(",").filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); });
          if (m.booking_message !== undefined) cfg.message = m.booking_message.slice(0, 160);
        }
      } catch (e) {}
    }
    loaded = true; labels(); render();
  }

  render();
  load();
})();
