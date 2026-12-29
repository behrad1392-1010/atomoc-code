/* اتم کد — رفتارهای بصری طراحی جدید: لودر، تعویض صفحه، شمارنده، منوی موبایل */
(function () {
  "use strict";

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- ۱) لودر (صفحهٔ انتظار) ---------- */
  function runLoader() {
    var loader = document.getElementById("loader");
    if (!loader) return;
    var num = loader.querySelector(".loader-num b");
    var bar = loader.querySelector(".loader-bar i");
    var start = performance.now();
    var DUR = reduce ? 200 : 900;

    function tick(now) {
      var t = Math.min(1, (now - start) / DUR);
      var eased = 1 - Math.pow(1 - t, 2.4);
      var pct = Math.round(eased * 100);
      if (num) num.textContent = pct;
      if (bar) bar.style.width = pct + "%";
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        setTimeout(function () {
          loader.classList.add("done");
          document.body.classList.add("ready");
          setTimeout(function () { loader.remove(); }, 700);
        }, 120);
      }
    }
    requestAnimationFrame(tick);
  }

  /* ---------- ۲) تعویض صفحه با پوشش کشویی ---------- */
  function setupWipe() {
    var wipe = document.getElementById("wipe");
    if (!wipe) return;
    var pending = null;
    try { pending = sessionStorage.getItem("wipeTo"); } catch (e) {}

    if (pending) {
      try { sessionStorage.removeItem("wipeTo"); } catch (e) {}
      wipe.classList.add("out");
      setTimeout(function () { wipe.classList.remove("out"); }, 900);
    }

    document.addEventListener("click", function (e) {
      var a = e.target.closest("a[href]");
      if (!a) return;
      if (a.hasAttribute("download")) return;
      var href = a.getAttribute("href");
      if (!href || href.charAt(0) === "#" || a.target === "_blank") return;
      if (a.host && a.host !== window.location.host) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      try { sessionStorage.setItem("wipeTo", href); } catch (err) {}
      wipe.classList.add("in");
      setTimeout(function () { window.location.href = href; }, reduce ? 60 : 700);
    });
  }

  /* ---------- ۳) شمارندهٔ رول‌شونده (odometer) ---------- */
  function buildOdo(host) {
    host.innerHTML = "";
    var groups = [
      { key: "d", label: "روز" },
      { key: "h", label: "ساعت" },
      { key: "m", label: "دقیقه" },
      { key: "s", label: "ثانیه" }
    ];
    var refs = {};
    groups.forEach(function (g) {
      var unit = document.createElement("div");
      unit.className = "odo-unit";
      var box = document.createElement("div");
      box.className = "odo-digits";
      var cells = [];
      for (var i = 0; i < 2; i++) {
        var cell = document.createElement("span");
        cell.className = "od";
        var strip = document.createElement("span");
        strip.className = "od-strip";
        for (var d = 0; d <= 9; d++) {
          var s = document.createElement("span");
          s.textContent = d;
          strip.appendChild(s);
        }
        cell.appendChild(strip);
        box.appendChild(cell);
        cells.push(strip);
      }
      var lab = document.createElement("span");
      lab.textContent = g.label;
      unit.appendChild(box);
      unit.appendChild(lab);
      host.appendChild(unit);
      refs[g.key] = cells;
    });
    return refs;
  }

  var pad = function (n) { return n < 10 ? "0" + n : "" + n; };
  var countdownRaf = null;

  function startCountdown() {
    var host = document.querySelector("[data-countdown]");
    if (!host) return;
    var target = new Date(host.getAttribute("data-countdown")).getTime();
    if (!target || isNaN(target)) return;
    var tape = document.querySelector(".count-tape i");
    var refs = buildOdo(host);
    var last = -1;
    if (countdownRaf) cancelAnimationFrame(countdownRaf);

    function frame() {
      var now = Date.now();
      var diff = Math.max(0, target - now);
      var days = Math.floor(diff / 86400000);
      var hours = Math.floor(diff / 3600000) % 24;
      var mins = Math.floor(diff / 60000) % 60;
      var secs = Math.floor(diff / 1000) % 60;
      var vals = { d: days, h: hours, m: mins, s: secs };
      var signature = days * 100000 + hours * 1000 + mins * 10 + secs;
      if (signature !== last) {
        last = signature;
        Object.keys(refs).forEach(function (k) {
          var str = pad(vals[k]);
          var cellH = (refs[k][0].children[0] && refs[k][0].children[0].offsetHeight) || refs[k][0].parentElement.clientHeight || 46;
          refs[k][0].style.transform = "translateY(" + (-Number(str[0]) * cellH) + "px)";
          refs[k][1].style.transform = "translateY(" + (-Number(str[1]) * cellH) + "px)";
        });
        if (tape) {
          var total = host.getAttribute("data-total");
          if (total) {
            var p = Math.min(100, Math.max(2, (1 - diff / Number(total)) * 100));
            tape.style.width = p + "%";
          }
        }
      }
      countdownRaf = requestAnimationFrame(frame);
    }
    countdownRaf = requestAnimationFrame(frame);
  }

  // هوک برای app.js: مهلت واقعی مسابقه را روی کارت شمارش معکوس می‌نشاند
  window.__setCountdown = function (isoOrMs) {
    var host = document.querySelector("[data-countdown]") || document.querySelector(".odo");
    if (!host) return;
    var t = typeof isoOrMs === "number" ? isoOrMs : new Date(isoOrMs).getTime();
    if (!t || isNaN(t)) return;
    host.setAttribute("data-countdown", new Date(t).toISOString());
    startCountdown();
  };

  /* ---------- ۴) ظاهر شدن هنگام اسکرول ---------- */
  function setupReveal() {
    var items = document.querySelectorAll(".rv");
    if (!items.length) return;
    if (reduce || !("IntersectionObserver" in window)) {
      items.forEach(function (el) { el.classList.add("in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    items.forEach(function (el) { io.observe(el); });
  }

  /* ---------- ۵) منوی موبایل ---------- */
  function setupMenu() {
    var burger = document.getElementById("burger");
    var menu = document.getElementById("navDrawer");
    if (!burger || !menu) return;
    burger.addEventListener("click", function () {
      var open = menu.classList.toggle("open");
      burger.setAttribute("aria-expanded", open ? "true" : "false");
    });
    menu.addEventListener("click", function (e) {
      // دکمه‌های اکشن کشو → فعال‌سازی همان دکمهٔ واقعی هدر
      var action = e.target.closest("[data-mobile-action]");
      if (action) {
        var map = { "my-answers": "#myAnswersNavBtn", account: "#accountBtn" };
        var sel = map[action.getAttribute("data-mobile-action")];
        var target = sel ? document.querySelector(sel) : null;
        menu.classList.remove("open");
        burger.setAttribute("aria-expanded", "false");
        if (target) setTimeout(function () { target.click(); }, 150);
        return;
      }
      if (e.target.closest("a, button")) {
        menu.classList.remove("open");
        burger.setAttribute("aria-expanded", "false");
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") menu.classList.remove("open");
    });
  }

  /* ---------- ۶) فیلتر کارت‌ها ---------- */
  function setupFilters() {
    var chips = document.querySelectorAll("[data-filter]");
    if (!chips.length) return;
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        chips.forEach(function (c) { c.classList.remove("on"); });
        chip.classList.add("on");
        var f = chip.getAttribute("data-filter");
        document.querySelectorAll("[data-status]").forEach(function (card) {
          var show = f === "all" || card.getAttribute("data-status") === f;
          card.style.display = show ? "" : "none";
        });
      });
    });
  }

  /* ---------- ۷) تاستر ---------- */
  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  window.__toast = toast;

  /* ---------- ۷ب) دکمه‌های پیام‌رسان و فرم ارتباط با ما ---------- */
  function setupMessages() {
    document.querySelectorAll("[data-toast]").forEach(function (el) {
      el.addEventListener("click", function () { toast(el.getAttribute("data-toast")); });
    });
    document.querySelectorAll("form[data-fake]").forEach(function (f) {
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        toast(f.getAttribute("data-fake"));
      });
    });
  }

  /* ---------- ۷ج) فرم واقعی «ارتباط با ما» — فقط کاربر ثبت‌نام‌شده ---------- */
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function userToken() {
    try { return localStorage.getItem("atomic_user_token") || ""; } catch (e) { return ""; }
  }

  function showContactGate() {
    var gate = document.getElementById("contactGate");
    var fields = document.getElementById("contactFields");
    var identity = document.getElementById("contactIdentity");
    if (gate) gate.hidden = false;
    if (fields) fields.hidden = true;
    if (identity) identity.hidden = true;
  }

  function loadMyMessages() {
    var card = document.getElementById("myMessagesCard");
    var list = document.getElementById("myMessagesList");
    if (!card || !list) return;
    var token = userToken();
    if (!token) { card.hidden = true; return; }
    card.hidden = false;
    list.innerHTML = '<p class="muted">در حال بارگذاری…</p>';
    fetch(API_BASE + "/messages/mine", { headers: { Authorization: "Bearer " + token } })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (r) {
        if (!r.ok) { list.innerHTML = '<p class="muted">پیام‌ها بارگذاری نشد؛ صفحه را تازه‌تر کن.</p>'; return; }
        var msgs = r.data.messages || [];
        if (!msgs.length) { list.innerHTML = '<p class="muted">هنوز پیامی نفرستاده‌ای.</p>'; return; }
        list.innerHTML = msgs.map(function (m) {
          var when = m.created_at ? new Date(m.created_at).toLocaleString("fa-IR") : "";
          var reply = m.reply
            ? '<div class="my-msg-reply"><b>💬 جواب انجمن:</b><p>' + esc(m.reply) + "</p>" +
              (m.replied_at ? "<small>" + new Date(m.replied_at).toLocaleString("fa-IR") + "</small>" : "") +
              "</div>"
            : '<div class="my-msg-wait">⏳ هنوز جوابی نیامده؛ به‌زودی همین‌جا می‌بینی.</div>';
          return '<div class="my-msg">' +
            '<div class="my-msg-head"><b>' + esc(m.subject || "پیام") + "</b><span>" + when + "</span></div>" +
            "<p>" + esc(m.body || "") + "</p>" + reply + "</div>";
        }).join("");
      })
      .catch(function () { list.innerHTML = '<p class="muted">خطا در بارگذاری پیام‌ها.</p>'; });
  }

  function setupContactForm() {
    var form = document.getElementById("contactForm");
    if (!form || typeof API_BASE === "undefined") return;
    var msg = document.getElementById("contactFormMessage");
    var btn = form.querySelector('button[type="submit"]');
    var fields = document.getElementById("contactFields");
    var identity = document.getElementById("contactIdentity");
    var token = userToken();

    if (!token) {
      showContactGate();
    } else {
      // نام و مدرسهٔ حساب نمایش داده شود؛ پیام به نام همان حساب می‌رود
      fetch(API_BASE + "/users/me", { headers: { Authorization: "Bearer " + token } })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, data: data }; });
        })
        .then(function (r) {
          if (!r.ok) {
            try { localStorage.removeItem("atomic_user_token"); } catch (e) { /* ignore */ }
            showContactGate();
            return;
          }
          var u = r.data.user || {};
          if (identity) {
            identity.hidden = false;
            identity.innerHTML = "<b>👤 " + esc(u.fullName || "کاربر اتم کد") + "</b>" +
              "<span>" + esc(u.school || "") + (u.grade ? " — پایهٔ " + esc(u.grade) : "") + "</span>" +
              "<small>پیام به نام همین حساب ارسال می‌شود و جواب مدیر همین‌جا برایت می‌آید.</small>";
          }
          if (fields) fields.hidden = false;
          loadMyMessages();
        })
        .catch(function () {
          if (fields) fields.hidden = false;
          loadMyMessages();
        });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      function val(name) {
        var el = form.querySelector('[name="' + name + '"]');
        return el ? String(el.value || "").trim() : "";
      }
      var payload = { subject: val("subject"), body: val("body") };
      if (!payload.body) return;
      if (!userToken()) { showContactGate(); return; }
      if (btn) { btn.disabled = true; btn.textContent = "در حال ارسال…"; }
      if (msg) { msg.textContent = ""; msg.className = "form-message"; }
      fetch(API_BASE + "/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + userToken() },
        body: JSON.stringify(payload),
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, status: res.status, data: data }; });
        })
        .then(function (r) {
          if (r.status === 401) {
            showContactGate();
            throw new Error("برای ارسال پیام باید اول ثبت‌نام کنی");
          }
          if (!r.ok) throw new Error((r.data && r.data.error) || "ارسال پیام ناموفق بود؛ دوباره تلاش کن");
          form.reset();
          if (msg) { msg.textContent = "پیامت با موفقیت ارسال شد ✅ جواب مدیر همین‌جا در «پیام‌های شما» برایت می‌آید."; msg.classList.add("success"); }
          toast("پیام با موفقیت ارسال شد ✅");
          loadMyMessages();
        })
        .catch(function (err) {
          if (msg) { msg.textContent = err.message || "خطا در ارسال پیام؛ دوباره تلاش کن"; msg.classList.add("error"); }
        })
        .finally(function () {
          if (btn) { btn.disabled = false; btn.textContent = "ارسال پیام ←"; }
        });
    });
  }

  /* ---------- ۸) نشان دادن صفحهٔ جاری در منو ---------- */
  function markActive() {
    var path = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    document.querySelectorAll(".nav a, .mobile-menu a").forEach(function (a) {
      var href = (a.getAttribute("href") || "").toLowerCase();
      if (href === path || (path === "" && href === "index.html")) a.classList.add("active");
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    markActive();
    setupMenu();
    setupWipe();
    setupReveal();
    setupFilters();
    setupMessages();
    setupContactForm();
    startCountdown();
    runLoader();
  });
})();
