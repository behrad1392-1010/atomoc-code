// tutorials.js — صفحهٔ آموزش‌ها: لیست دوره‌ها، درس‌ها و قفل ثبت‌نام
"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/* ------------------------------ ابزارها ------------------------------ */
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function faNumber(value) {
  return Number(value || 0).toLocaleString("fa-IR");
}

function showToast(message, type = "success") {
  const toast = $("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.className = `toast show ${type}`;
  toast.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.className = "toast";
    toast.hidden = true;
  }, 3200);
}

async function api(path, { method = "GET", body, userAuth = false } = {}) {
  const headers = {};
  const userToken = localStorage.getItem("atomic_user_token") || "";
  if (userAuth && userToken) headers.Authorization = `Bearer ${userToken}`;
  let payload = body;
  if (body) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${API_BASE}${path}`, { method, headers, body: payload });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "مشکلی پیش آمد، دوباره تلاش کنید");
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

/** متن درس را به پاراگراف‌های امن تبدیل می‌کند */
function contentHtml(text) {
  const source = String(text || "").trim();
  if (!source) return "<p>محتوایی برای این درس ثبت نشده است.</p>";
  return source
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/* ------------------------------ تم و بک‌گراند ------------------------------ */
(function applyTheme() {
  const saved = localStorage.getItem("theme");
  const isLight = saved ? saved === "light" : true; // پیش‌فرض سایت: روشن
  document.body.classList.toggle("light", isLight);
  document.documentElement.style.colorScheme = isLight ? "light" : "dark";
})();

(function setupThemeToggle() {
  const themeBtn = $("#themeToggle");
  if (!themeBtn) return;
  const sync = () => { themeBtn.textContent = document.body.classList.contains("light") ? "☀️" : "🌙"; };
  sync();
  themeBtn.addEventListener("click", () => {
    const isLight = document.body.classList.toggle("light");
    localStorage.setItem("theme", isLight ? "light" : "dark");
    document.documentElement.style.colorScheme = isLight ? "light" : "dark";
    sync();
  });
})();

function setupCodeBackground() {
  if (document.querySelector(".code-bg")) return;
  const wrap = document.createElement("div");
  wrap.className = "code-bg";
  wrap.setAttribute("aria-hidden", "true");

  const grid = document.createElement("div");
  grid.className = "code-bg-grid";
  wrap.appendChild(grid);

  const scan = document.createElement("div");
  scan.className = "code-bg-scan";
  wrap.appendChild(scan);

  const tokens = [
    { t: "</>", x: 6, y: 12, r: -8, dur: 16, delay: 0, c: "t-glow" },
    { t: "const", x: 82, y: 16, r: 6, dur: 20, delay: -4, c: "" },
    { t: "{ }", x: 14, y: 34, r: 10, dur: 18, delay: -7, c: "t-teal" },
    { t: "=>", x: 74, y: 38, r: -12, dur: 15, delay: -2, c: "t-glow" },
    { t: "0101", x: 90, y: 52, r: 0, dur: 22, delay: -9, c: "t-dim" },
    { t: "function()", x: 5, y: 58, r: -4, dur: 21, delay: -5, c: "" },
    { t: "npm run dev", x: 72, y: 66, r: 4, dur: 24, delay: -11, c: "t-dim" },
    { t: "<div/>", x: 22, y: 76, r: 8, dur: 19, delay: -3, c: "t-teal" },
    { t: "git push", x: 84, y: 82, r: -6, dur: 23, delay: -8, c: "t-dim" },
    { t: "while(true)", x: 10, y: 88, r: -3, dur: 20, delay: -13, c: "" },
    { t: "[]", x: 52, y: 10, r: 12, dur: 17, delay: -6, c: "t-teal" },
    { t: "0xFF", x: 46, y: 84, r: -10, dur: 19, delay: -1, c: "t-glow" },
  ];

  tokens.forEach((item) => {
    const el = document.createElement("span");
    el.className = `code-token ${item.c || ""}`.trim();
    el.textContent = item.t;
    el.style.left = item.x + "%";
    el.style.top = item.y + "%";
    el.style.setProperty("--rot", item.r + "deg");
    el.style.setProperty("--dur", item.dur + "s");
    el.style.setProperty("--delay", item.delay + "s");
    wrap.appendChild(el);
  });

  document.body.prepend(wrap);
}

/* ------------------------------ منوی موبایل ------------------------------ */
(function setupMobileMenu() {
  const burger = $("#navBurger");
  const menu = $("#mobileMenu");
  const header = document.querySelector(".site-header");
  if (!burger || !menu) return;
  let closeTimer = null;

  /* قفل اسکرول سراسری (html + body) هنگام باز بودن منو */
  const setScrollLock = (on) => {
    document.body.classList.toggle("menu-open", on);
    document.documentElement.classList.toggle("menu-open", on);
  };
  /* تنظیم اندازهٔ منو تا بدون هیچ اسکرولی کامل جا شود */
  const resetMenuFit = () => {
    const nav = menu.querySelector("nav");
    if (!nav) return;
    nav.style.zoom = "";
    nav.style.transform = "";
    nav.style.width = "";
  };
  const fitMenu = () => {
    const nav = menu.querySelector("nav");
    if (!nav) return;
    resetMenuFit();
    if (menu.hidden || !menu.classList.contains("is-open")) return;
    const avail = menu.clientHeight;
    if (!avail) return;
    const need = nav.scrollHeight;
    if (need <= avail + 1) return;
    const canZoom = typeof CSS !== "undefined" && CSS.supports && CSS.supports("zoom", "1.1");
    if (canZoom) {
      let k = Math.max(0.45, Math.floor((avail / need) * 100) / 100);
      nav.style.zoom = k;
      let guard = 8;
      while (menu.scrollHeight > menu.clientHeight + 1 && k > 0.46 && guard-- > 0) {
        k = Math.max(0.45, Math.round((k - 0.05) * 100) / 100);
        nav.style.zoom = k;
      }
    } else {
      const k = Math.max(0.45, avail / need);
      nav.style.transform = `scale(${k})`;
      nav.style.transformOrigin = "top center";
      nav.style.width = `${100 / k}%`;
    }
  };

  const finishClose = () => {
    menu.hidden = true;
    menu.classList.remove("is-open", "is-closing");
    burger.classList.remove("is-open");
    resetMenuFit();
    setScrollLock(false);
  };

  const close = (immediate = false) => {
    if (menu.hidden && !menu.classList.contains("is-open")) return;
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    burger.setAttribute("aria-expanded", "false");
    burger.classList.remove("is-open");
    setScrollLock(false);
    if (immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishClose();
      return;
    }
    menu.classList.remove("is-open");
    menu.classList.add("is-closing");
    const onEnd = (event) => {
      if (event.target !== menu || event.propertyName !== "opacity") return;
      menu.removeEventListener("transitionend", onEnd);
      finishClose();
    };
    menu.addEventListener("transitionend", onEnd);
    closeTimer = setTimeout(finishClose, 320);
  };

  const open = () => {
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    if (header) menu.style.top = `${Math.max(0, header.getBoundingClientRect().bottom)}px`;
    menu.hidden = false;
    menu.classList.remove("is-closing");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        menu.classList.add("is-open");
        fitMenu();
        setTimeout(fitMenu, 140);
      });
    });
    burger.classList.add("is-open");
    burger.setAttribute("aria-expanded", "true");
    burger.setAttribute("aria-label", "بستن منو");
    setScrollLock(true);
  };

  burger.addEventListener("click", (event) => {
    event.stopPropagation();
    if (menu.classList.contains("is-open")) close();
    else open();
  });
  window.addEventListener("resize", fitMenu);
  window.addEventListener("orientationchange", fitMenu);

  menu.addEventListener("click", (event) => {
    const action = event.target.closest("[data-mobile-action]");
    if (action) {
      const kind = action.dataset.mobileAction;
      close();
      setTimeout(() => {
        if (kind === "theme") $("#themeToggle")?.click();
        else if (kind === "account") handleAccount();
        else if (kind === "admin") location.href = "./index.html";
      }, 140);
      return;
    }
    if (event.target.closest("a")) close();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.classList.contains("is-open")) close();
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 760 && (menu.classList.contains("is-open") || !menu.hidden)) close(true);
  });
})();

/* ------------------------------ منوهای کشویی هدر (مثل صفحهٔ اصلی) ------------------------------ */
function handleAccount() {
  if (isRegistered()) {
    showToast("شما ثبت‌نام کرده‌اید ✓ همهٔ درس‌ها برایتان باز است");
    return;
  }
  state.pendingLesson = null;
  $("#tRegisterError").textContent = "";
  $("#registerModal").hidden = false;
  document.body.style.overflow = "hidden";
  $("#tRegFullName")?.focus();
}

function closeHeaderMenu(menu, trigger, immediate = false) {
  if (!menu) return;
  if (trigger) trigger.setAttribute("aria-expanded", "false");
  if (menu.hidden && !menu.classList.contains("is-open")) return;
  menu.classList.remove("is-open");
  const hide = () => { if (!menu.classList.contains("is-open")) menu.hidden = true; };
  if (immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    menu.hidden = true;
    return;
  }
  const onEnd = (event) => {
    if (event.target !== menu || event.propertyName !== "opacity") return;
    menu.removeEventListener("transitionend", onEnd);
    hide();
  };
  menu.addEventListener("transitionend", onEnd);
  setTimeout(hide, 260);
}

function openHeaderMenu(menu, trigger) {
  if (!menu) return;
  menu.hidden = false;
  // یک فریم برای اعمال حالت شروع ترنزیشن، سپس کلاس باز
  requestAnimationFrame(() => {
    menu.classList.add("is-open");
  });
  if (trigger) trigger.setAttribute("aria-expanded", "true");
}

function closeHeaderMenus(exceptMenu, immediate = false) {
  $$(".nav-trigger[data-dropdown]").forEach((trigger) => {
    const menu = document.getElementById(`menu-${trigger.dataset.dropdown}`);
    if (!menu || menu === exceptMenu) return;
    closeHeaderMenu(menu, trigger, immediate);
  });
}

$$(".nav-trigger[data-dropdown]").forEach((trigger) => {
  const menu = document.getElementById(`menu-${trigger.dataset.dropdown}`);
  if (!menu) return;
  trigger.addEventListener("click", (event) => {
    event.stopPropagation();
    const willOpen = !menu.classList.contains("is-open");
    closeHeaderMenus(menu);
    if (willOpen) openHeaderMenu(menu, trigger);
    else closeHeaderMenu(menu, trigger);
  });
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".nav-dropdown")) closeHeaderMenus();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeHeaderMenus();
});
$$(".nav-menu a, .nav-menu button").forEach((item) => {
  item.addEventListener("click", () => closeHeaderMenus());
});

const accountBtn = $("#accountBtn");
if (accountBtn) accountBtn.addEventListener("click", handleAccount);

/* ------------------------------ ظاهر شدن هنگام اسکرول ------------------------------ */
let revealObserver = null;
function revealStagger(container, stepMs = 110) {
  if (!container) return;
  if (!("IntersectionObserver" in window)) {
    container.classList.add("is-visible");
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -5% 0px" }
    );
  }
  Array.from(container.children).forEach((child, index) => {
    if (child.dataset.revealReady) return;
    child.dataset.revealReady = "1";
    child.classList.add("reveal");
    child.style.setProperty("--reveal-delay", `${Math.min(index, 8) * stepMs}ms`);
    revealObserver.observe(child);
  });
}

/* ------------------------------ وضعیت ------------------------------ */
const state = {
  courses: [],
  currentCourse: null,
  pendingLesson: null, // درسی که بعد از ثبت‌نام باز می‌شود
};

const isRegistered = () => Boolean(localStorage.getItem("atomic_user_token"));

const CATEGORY_LABELS = {
  frontend: "طراحی سایت فرانت‌اند",
  python: "برنامه‌نویسی پایتون",
  general: "دورهٔ عمومی",
};

/* ------------------------------ لیست دوره‌ها ------------------------------ */
function courseCoverHtml(course, index) {
  const palette = ["k1", "k2", "k3", "k4", "k5", "k6"][index % 6];
  const coverInner = course.image
    ? `<img src="${escapeHtml(course.image)}" alt="" class="course-cover-img" loading="lazy" />`
    : `<span class="course-emoji" aria-hidden="true">${escapeHtml(course.emoji || "📚")}</span>
       <span class="course-orb orb-a" aria-hidden="true"></span>
       <span class="course-orb orb-b" aria-hidden="true"></span>`;
  return `
    <div class="course-cover ${palette}">
      ${coverInner}
      <span class="course-free-chip">🎬 قسمت اول رایگان</span>
    </div>`;
}

function renderCourses() {
  const grid = $("#coursesGrid");
  const count = $("#coursesCount");
  if (!state.courses.length) {
    grid.innerHTML = `
      <div class="empty-state course-empty">
        <h3>هنوز دوره‌ای منتشر نشده است</h3>
        <p>به‌زودی اولین دورهٔ آموزشی اینجا قرار می‌گیرد؛ سر بزن!</p>
      </div>`;
    count.textContent = "فعلاً دوره فعالی نداریم";
    return;
  }
  count.textContent = `${faNumber(state.courses.length)} دورهٔ آموزشی`;
  grid.innerHTML = state.courses.map((course, index) => `
    <article class="course-card" data-id="${course.id}" tabindex="0" role="button" aria-label="مشاهدهٔ دورهٔ ${escapeHtml(course.title)}">
      ${courseCoverHtml(course, index)}
      <div class="course-body">
        <span class="course-cat">${escapeHtml(CATEGORY_LABELS[course.category] || "دورهٔ آموزشی")}</span>
        <h3>${escapeHtml(course.title)}</h3>
        <p>${escapeHtml(course.description || "جزئیات این دوره را باز کن و درس اول رایگان را ببین.")}</p>
        <div class="course-foot">
          <span class="course-lessons">📖 ${faNumber(course.lessonCount)} درس</span>
          <span class="course-open">مشاهدهٔ دوره ←</span>
        </div>
      </div>
    </article>`).join("");
  revealStagger(grid, 110);
}

async function loadCourses() {
  const grid = $("#coursesGrid");
  try {
    const data = await api("/courses");
    state.courses = data.courses || [];
    renderCourses();
  } catch (err) {
    grid.innerHTML = `<div class="empty-state course-empty"><h3>اتصال برقرار نشد</h3><p>${escapeHtml(err.message)}</p></div>`;
    $("#coursesCount").textContent = "خطا در دریافت دوره‌ها";
  }
}

/* ------------------------------ جزئیات دوره ------------------------------ */
function lessonRowHtml(lesson, course) {
  const isFree = Number(lesson.id) === Number(course.freeLessonId);
  const locked = lesson.locked && !isRegistered();
  const badge = isFree
    ? `<span class="lesson-badge free">رایگان</span>`
    : locked
      ? `<span class="lesson-badge locked">🔒 نیاز به ثبت‌نام</span>`
      : `<span class="lesson-badge open">✓ باز</span>`;
  return `
    <li class="lesson-item ${locked ? "is-locked" : ""}" data-lesson="${lesson.id}" tabindex="0" role="button">
      <span class="lesson-num" aria-hidden="true">${faNumber(lesson.sortOrder || 0)}</span>
      <div class="lesson-info">
        <h4>${escapeHtml(lesson.title)}</h4>
        ${lesson.poster ? `<span class="lesson-poster-chip">🖼️ دارای پوستر</span>` : ""}
      </div>
      ${badge}
      <span class="lesson-arrow" aria-hidden="true">‹</span>
    </li>`;
}

function renderCourseDetail() {
  const course = state.currentCourse;
  const host = $("#courseDetail");
  if (!course) return;

  const palette = ["k1", "k2", "k3", "k4", "k5", "k6"][Math.max(0, state.courses.findIndex((c) => c.id === course.id)) % 6];
  const coverInner = course.image
    ? `<img src="${escapeHtml(course.image)}" alt="" class="course-cover-img" />`
    : `<span class="course-emoji" aria-hidden="true">${escapeHtml(course.emoji || "📚")}</span>
       <span class="course-orb orb-a" aria-hidden="true"></span>
       <span class="course-orb orb-b" aria-hidden="true"></span>`;

  const lessons = course.lessons || [];
  host.innerHTML = `
    <div class="course-hero ${palette}">
      <div class="course-hero-cover">${coverInner}</div>
      <div class="course-hero-body">
        <span class="course-cat">${escapeHtml(CATEGORY_LABELS[course.category] || "دورهٔ آموزشی")}</span>
        <h2>${escapeHtml(course.title)}</h2>
        <p>${escapeHtml(course.description || "")}</p>
        <div class="course-hero-meta">
          <span>📖 ${faNumber(lessons.length)} درس</span>
          <span>🎬 قسمت اول رایگان</span>
          <span>${isRegistered() ? "✅ حساب شما فعال است" : "🔒 ادامهٔ درس‌ها با ثبت‌نام"}</span>
        </div>
      </div>
    </div>

    <div class="section-heading course-lessons-heading">
      <h2>درس‌های این دوره</h2>
      <p>${isRegistered() ? "همهٔ درس‌ها برای شما باز است" : "روی هر درس بزن؛ قسمت اول رایگان است"}</p>
    </div>

    <ol class="lessons-list">
      ${lessons.map((lesson) => lessonRowHtml(lesson, course)).join("") ||
        `<li class="lesson-item no-lessons"><div class="lesson-info"><h4>هنوز درسی برای این دوره ثبت نشده است</h4></div></li>`}
    </ol>`;

  revealStagger($(".lessons-list"), 90);
}

async function openCourse(courseId) {
  try {
    const data = await api(`/courses/${courseId}`);
    state.currentCourse = data.course;
    $("#coursesSection").hidden = true;
    $("#courseSection").hidden = false;
    renderCourseDetail();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    showToast(err.message, "error");
  }
}

function backToCourses() {
  state.currentCourse = null;
  $("#courseSection").hidden = true;
  $("#coursesSection").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ------------------------------ باز کردن درس ------------------------------ */
async function openLesson(courseId, lessonId) {
  try {
    const data = await api(`/courses/${courseId}/lessons/${lessonId}`, { userAuth: true });
    const lesson = data.lesson;
    $("#lessonModalTitle").textContent = lesson.title;
    $("#lessonModalMeta").textContent = `${data.course.title} • درس ${faNumber(lesson.sortOrder)}`;
    const poster = $("#lessonPoster");
    if (lesson.poster) {
      poster.hidden = false;
      poster.innerHTML = `<img src="${escapeHtml(lesson.poster)}" alt="پوستر درس" />`;
    } else {
      poster.hidden = true;
      poster.innerHTML = "";
    }
    $("#lessonModalBody").innerHTML = contentHtml(lesson.content);
    $("#lessonModal").hidden = false;
    document.body.style.overflow = "hidden";
  } catch (err) {
    if (err.status === 401) {
      state.pendingLesson = { courseId, lessonId };
      $("#tRegisterError").textContent = "";
      $("#registerModal").hidden = false;
      document.body.style.overflow = "hidden";
      $("#tRegFullName")?.focus();
      return;
    }
    showToast(err.message, "error");
  }
}

function closeModal(modal) {
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  if (!$$(".modal").some((m) => !m.hidden)) document.body.style.overflow = "";
}

/* ------------------------------ ثبت‌نام ------------------------------ */
async function handleRegister(event) {
  event.preventDefault();
  const error = $("#tRegisterError");
  const button = $("#tRegisterSubmitBtn");
  error.textContent = "";
  button.disabled = true;
  button.textContent = "در حال ثبت‌نام...";
  try {
    const data = await api("/users/register", {
      method: "POST",
      body: {
        fullName: $("#tRegFullName").value.trim(),
        school: $("#tRegSchool").value.trim(),
        grade: $("#tRegGrade").value,
        mobile: $("#tRegMobile").value.trim(),
        password: $("#tRegPassword").value,
      },
    });
    localStorage.setItem("atomic_user_token", data.token);
    $("#tRegPassword").value = "";
    closeModal($("#registerModal"));
    showToast("ثبت‌نام انجام شد؛ حالا همهٔ درس‌ها باز است 🎉");
    if (state.currentCourse) {
      // تازه‌سازی وضعیت قفل درس‌ها
      await openCourse(state.currentCourse.id);
    }
    if (state.pendingLesson) {
      const pending = state.pendingLesson;
      state.pendingLesson = null;
      openLesson(pending.courseId, pending.lessonId);
    }
  } catch (err) {
    error.textContent = err.message;
  } finally {
    button.disabled = false;
    button.textContent = "ثبت‌نام و باز کردن درس‌ها";
  }
}

/* ------------------------------ رویدادها ------------------------------ */
function bindEvents() {
  $("#coursesGrid").addEventListener("click", (event) => {
    const card = event.target.closest(".course-card");
    if (card) openCourse(Number(card.dataset.id));
  });
  $("#coursesGrid").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const card = event.target.closest(".course-card");
    if (card) { event.preventDefault(); openCourse(Number(card.dataset.id)); }
  });

  $("#courseDetail").addEventListener("click", (event) => {
    const item = event.target.closest(".lesson-item[data-lesson]");
    if (!item || !state.currentCourse) return;
    if (item.classList.contains("is-locked")) {
      item.classList.remove("shake");
      void item.offsetWidth; // ری‌استارت انیمیشن لرزش
      item.classList.add("shake");
      state.pendingLesson = { courseId: state.currentCourse.id, lessonId: Number(item.dataset.lesson) };
      $("#tRegisterError").textContent = "";
      $("#registerModal").hidden = false;
      document.body.style.overflow = "hidden";
      $("#tRegFullName")?.focus();
      return;
    }
    openLesson(state.currentCourse.id, Number(item.dataset.lesson));
  });
  $("#courseDetail").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const item = event.target.closest(".lesson-item[data-lesson]");
    if (item) { event.preventDefault(); item.click(); }
  });

  $("#backToCoursesBtn").addEventListener("click", backToCourses);
  $("#lessonCloseBtn").addEventListener("click", () => closeModal($("#lessonModal")));
  $("#lessonModal").addEventListener("click", (event) => {
    if (event.target.id === "lessonModal") closeModal($("#lessonModal"));
  });

  $("#registerCloseBtn").addEventListener("click", () => {
    state.pendingLesson = null;
    closeModal($("#registerModal"));
  });
  $("#registerCloseBtn").addEventListener("click", () => {
    state.pendingLesson = null;
    closeModal($("#registerModal"));
  });
  $("#registerModal").addEventListener("click", (event) => {
    if (event.target.id === "registerModal") {
      state.pendingLesson = null;
      closeModal($("#registerModal"));
    }
  });
  $("#tRegisterForm").addEventListener("submit", handleRegister);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    closeModal($("#lessonModal"));
    if (!$("#registerModal").hidden) {
      state.pendingLesson = null;
      closeModal($("#registerModal"));
    }
  });
}

/* ------------------------------ شروع ------------------------------ */
function init() {
  setupCodeBackground();
  bindEvents();
  loadCourses();
}

init();
