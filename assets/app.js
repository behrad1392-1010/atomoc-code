// app.js — نمای عمومی مسابقات + پنل مدیریت (همه در همین index.html)
const state = {
  token: localStorage.getItem("atomic_admin_token") || "",
  userToken: localStorage.getItem("atomic_user_token") || "",
  currentUser: null,
  contests: [],
  contestStats: { participants: 0 },
  registeredUsers: 0,
  ranking: null,
  adminContests: [],
  submissions: [],
  announcements: [],
  adminCourses: [],
  toastTimer: null,
};

// نسخهٔ امن: اگر عنصری در این صفحه وجود نداشته باشد، یک شیء بی‌اثر (Stub) برمی‌گردد
// تا همین اسکریپت بتواند در صفحه‌های چندگانهٔ طراحی جدید بدون خطا اجرا شود
function makeMissingElement() {
  const noop = () => makeMissingElement();
  const classList = { add: noop, remove: noop, toggle: () => false, contains: () => false, replace: noop };
  const base = function () { return makeMissingElement(); };
  const props = {
    __missing: true,
    classList,
    style: { setProperty: noop, removeProperty: noop, getPropertyValue: () => "" },
    dataset: {},
    hidden: true, disabled: false, checked: false, open: false,
    value: "", textContent: "", innerHTML: "", className: "", id: "", title: "", type: "", href: "", src: "",
    files: null, length: 0, children: [], childNodes: [], parentNode: null, firstChild: null,
    addEventListener: noop, removeEventListener: noop, dispatchEvent: () => true,
    appendChild: (child) => child, removeChild: (child) => child, remove: noop, replaceChildren: noop,
    insertBefore: (child) => child, insertAdjacentHTML: noop, cloneNode: () => makeMissingElement(),
    setAttribute: noop, removeAttribute: noop, getAttribute: () => null, hasAttribute: () => false,
    querySelector: () => makeMissingElement(), querySelectorAll: () => [],
    closest: () => makeMissingElement(), matches: () => false, isSameNode: () => false,
    focus: noop, blur: noop, click: noop, scrollIntoView: noop, scrollTo: noop,
    getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }),
    animate: () => ({ finished: Promise.resolve(), cancel: noop, play: noop }),
    contains: () => false, getElementsByClassName: () => [], getElementsByTagName: () => [],
    toString: () => "", valueOf: () => "",
  };
  for (const [key, val] of Object.entries(props)) {
    try { Object.defineProperty(base, key, { value: val, writable: true, configurable: true, enumerable: true }); }
    catch (_) { /* برخی خواص تابع فقط‌خواندنی‌اند؛ بی‌اثر می‌ماند */ }
  }
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === "symbol") return target[prop];
      const nested = makeMissingElement();
      target[prop] = nested;
      return nested;
    },
    set(target, prop, value) { target[prop] = value; return true; },
    apply() { return makeMissingElement(); },
  });
}
const $ = (selector, root = document) => {
  const el = root.querySelector(selector);
  return el || makeMissingElement();
};
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
/** آیا واقعاً عنصری با این شناسه در صفحه هست؟ (برای اجرای فقط بخش‌های همین صفحه) */
function isReal(selector) { return Boolean(document.querySelector(selector)); }
const VIEWER_KEY = "atomic_viewer_token";

// تم واحد: همیشه تیره (نیمه‌شب/فیروزه‌ای) — اثر تم روشن ذخیره‌شدهٔ قبلی پاک می‌شود
(function enforceDarkTheme() {
  try { localStorage.removeItem("theme"); } catch (err) {}
  document.body.classList.remove("light");
  document.documentElement.style.colorScheme = "dark";
})();

/** شناسه خصوصی این مرورگر برای اینکه شرکتکننده پاسخهای خودش را ببیند */
function getViewerToken() {
  let token = localStorage.getItem(VIEWER_KEY) || "";
  if (!/^[a-f0-9]{32}$/i.test(token)) {
    if (window.crypto && window.crypto.getRandomValues) {
      token = Array.from(window.crypto.getRandomValues(new Uint8Array(16)))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    } else {
      token = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    }
    localStorage.setItem(VIEWER_KEY, token);
  }
  return token;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// متن توضیحات را به پاراگراف‌های خوانا تبدیل می‌کند؛ خط خالی = پاراگراف جدید.
function descriptionParagraphs(value) {
  const text = String(value || "").replace(/\r\n?/g, "\n").trim();
  if (!text) return "";
  return text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function contestDescriptionBlock(contest) {
  const text = String(contest.description || "").trim();
  if (!text) {
    // اگر فقط کد مسابقه ثبت شده باشد، پیام «بدون توضیحات» نمایش داده نمی‌شود
    if (String(contest.code_block || "").trim()) return "";
    return '<p class="contest-description empty">برای این مسابقه توضیحات متنی ثبت نشده است، فایل‌های ضمیمه را بررسی کنید.</p>';
  }
  const long = text.length > 240 || (text.match(/\n/g) || []).length >= 3;
  return ` 
    <div class="contest-description">${descriptionParagraphs(text)}</div>
    ${long ? `<button type="button" class="description-more" data-action="open-description" data-id="${contest.id}">📖 مطالعهٔ کامل توضیحات</button>` : ""}`;
}

/** بلوک کد مسابقه: فاصله‌ها و خطوط دقیقاً حفظ می‌شوند و LTR نمایش داده می‌شود */
function contestCodeBlock(contest) {
  const code = String(contest.code_block || "");
  if (!code.trim()) return "";
  return `
    <div class="contest-code">
      <div class="contest-code-head"><span>💻 کد مسابقه</span></div>
      <pre dir="ltr"><code>${escapeHtml(code)}</code></pre>
    </div>`;
}

function formatDate(value) {
  if (!value) return "—."
  const date = new Date(value);
  return isNaN(date) ? "—." : date.toLocaleDateString("fa-IR", { year: "numeric", month: "short", day: "numeric" });
}

function deadlineLabel(value) {
  value = storedDeadlineToGregorian(value);
  if (!value) return { text: "بدون مهلت مشخص", expired: false };
  let end = new Date(`${value}T23:59:59`);
  if (isNaN(end)) end = new Date(value); // مهلت با ساعت (ISO کامل) قبلاً ذخیره شده باشد
  if (isNaN(end)) return { text: "بدون مهلت مشخص", expired: false };
  const days = Math.ceil((end - new Date()) / 86400000);
  if (days < 0) return { text: "مهلت ارسال تمام شد", expired: true };
  if (days === 0) return { text: "امروز آخرین مهلت است", expired: false };
  return { text: `${days} روز تا پایان مهلت`, expired: false };
}

const DEADLINE_PRESETS = [
  { value: "", label: "بدون مهلت" },
  { value: "1", label: "۱ روز دیگر" },
  { value: "3", label: "۳ روز دیگر" },
  { value: "7", label: "۱ هفته دیگر" },
  { value: "14", label: "۲ هفته دیگر" },
  { value: "30", label: "۱ ماه دیگر" },
  { value: "60", label: "۲ ماه دیگر" },
  { value: "90", label: "۳ ماه دیگر" },
  { value: "custom", label: "انتخاب تاریخ دلخواه…" },
];

function deadlinePresetOptions(selected) {
  const value = String(selected || "");
  return DEADLINE_PRESETS.map((preset) => {
    const isSelected = preset.value === value ? " selected" : "";
    return `<option value="${preset.value}"${isSelected}>${preset.label}</option>`;
  }).join("");
}

/** تبدیل گزینهٔ آمادهٔ مهلت به تاریخ میلادی YYYY-MM-DD */
function deadlineFromPreset(preset) {
  if (!preset || preset === "custom") return "";
  const days = Number(preset);
  if (!Number.isFinite(days) || days <= 0) return "";
  const date = new Date();
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

/* -------------------- تبدیل تاریخ شمسی و میلادی -------------------- */

const JALALI_MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];

const JALALI_FORMATTER = (() => {
  try {
    return new Intl.DateTimeFormat("en-US-u-ca-persian", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return null;
  }
})();

/** میلادی → شمسی (با استفاده از تقویم فارسی مرورگر) */
function gregorianToJalali(gy, gm, gd) {
  const date = new Date(Date.UTC(gy, gm - 1, gd, 12));
  const fallback = { jy: gy - 621, jm: 1, jd: 1 };
  if (!JALALI_FORMATTER) return fallback;
  const parts = JALALI_FORMATTER.formatToParts(date);
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  const jy = get("year");
  const jm = get("month");
  const jd = get("day");
  if (!jy || !jm || !jd) return fallback;
  return { jy, jm, jd };
}

/** شمسی → میلادی (جست‌وجوی دودویی روی تقویم فارسی مرورگر) */
function jalaliToGregorian(jy, jm, jd) {
  // سال شمسی حدوداً از اسفند/فروردین شروع می‌شود؛ بازه را کمی بازتر می‌گیریم
  const startDay = Math.floor(Date.UTC(jy + 621, 1, 1, 12) / 86400000);
  const endDay = Math.floor(Date.UTC(jy + 622, 3, 1, 12) / 86400000);
  let lo = startDay;
  let hi = endDay;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const date = new Date(mid * 86400000 + 12 * 3600000);
    const current = gregorianToJalali(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    const cmp = (current.jy - jy) || (current.jm - jm) || (current.jd - jd);
    if (cmp === 0) {
      return { gy: date.getUTCFullYear(), gm: date.getUTCMonth() + 1, gd: date.getUTCDate() };
    }
    if (cmp < 0) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

function jalaliMonthLength(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  const start = jalaliToGregorian(jy, 12, 1);
  const next = jalaliToGregorian(jy + 1, 1, 1);
  if (!start || !next) return 29;
  const a = Date.UTC(start.gy, start.gm - 1, start.gd);
  const b = Date.UTC(next.gy, next.gm - 1, next.gd);
  return Math.round((b - a) / 86400000);
}

function todayJalali() {
  const now = new Date();
  return gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function isoToJalali(iso) {
  const [year, month, day] = String(iso || "").split("-").map(Number);
  if (!year || !month || !day || month > 12 || day > 31) return null;
  // اگر تاریخ ذخیره‌شده قبلاً شمسی وارد شده باشد (مثل ۱۴۰۵-۰۹-۱۱)، همان را نگه می‌داریم
  if (year >= 1200 && year <= 1600) return { jy: year, jm: month, jd: day };
  return gregorianToJalali(year, month, day);
}

/** تاریخ ذخیره‌شده ممکن است میلادی یا (از فرم قدیمی) شمسی باشد */
function storedDeadlineToGregorian(value) {
  const text = String(value || "").trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return text;
  const year = Number(match[1]);
  if (year < 1200 || year > 1600) return text;
  return jalaliToIso(year, Number(match[2]), Number(match[3])) || text;
}

function jalaliToIso(jy, jm, jd) {
  const g = jalaliToGregorian(jy, jm, jd);
  if (!g) return "";
  return isoDate(new Date(g.gy, g.gm - 1, g.gd));
}

function jalaliYearOptions(selected) {
  const base = todayJalali().jy;
  const target = Number(selected) || base;
  const min = Math.min(base - 2, target);
  const max = Math.max(base + 8, target);
  const options = [];
  for (let year = max; year >= min; year -= 1) {
    options.push(`<option value="${year}"${year === target ? " selected" : ""}>${year}</option>`);
  }
  return options.join("");
}

function jalaliMonthOptions(selected) {
  const target = Number(selected) || 1;
  return JALALI_MONTHS.map((name, index) => {
    const value = index + 1;
    return `<option value="${value}"${value === target ? " selected" : ""}>${name}</option>`;
  }).join("");
}

function jalaliDayOptions(jy, jm, selected) {
  const length = jalaliMonthLength(jy, jm);
  const target = Math.min(Math.max(Number(selected) || 1, 1), length);
  const options = [];
  for (let day = 1; day <= length; day += 1) {
    options.push(`<option value="${day}"${day === target ? " selected" : ""}>${day}</option>`);
  }
  return options.join("");
}

function jalaliGroupHtml(selectedIso) {
  const j = isoToJalali(selectedIso) || todayJalali();
  return `
    <div class="jalali-date" data-jalali data-iso="${escapeHtml(selectedIso || "")}">
      <div class="jalali-cell">
        <label>روز</label>
        <select data-jalali-day>${jalaliDayOptions(j.jy, j.jm, j.jd)}</select>
      </div>
      <div class="jalali-cell">
        <label>ماه</label>
        <select data-jalali-month>${jalaliMonthOptions(j.jm)}</select>
      </div>
      <div class="jalali-cell">
        <label>سال</label>
        <select data-jalali-year>${jalaliYearOptions(j.jy)}</select>
      </div>
    </div>`;
}

function initJalaliGroup(group, force = false) {
  if (!group) return;
  if (group.dataset.ready === "1" && !force) return;
  const j = isoToJalali(group.dataset.iso) || todayJalali();
  const year = $("[data-jalali-year]", group);
  const month = $("[data-jalali-month]", group);
  const day = $("[data-jalali-day]", group);
  if (!year || !month || !day) return;
  year.innerHTML = jalaliYearOptions(j.jy);
  month.innerHTML = jalaliMonthOptions(j.jm);
  day.innerHTML = jalaliDayOptions(j.jy, j.jm, j.jd);
  group.dataset.ready = "1";
}

function initAllJalaliGroups(root = document) {
  $$("[data-jalali]", root).forEach((group) => initJalaliGroup(group));
}

function refreshJalaliDays(group) {
  if (!group) return;
  const year = Number($("[data-jalali-year]", group)?.value);
  const month = Number($("[data-jalali-month]", group)?.value);
  const daySelect = $("[data-jalali-day]", group);
  if (!year || !month || !daySelect) return;
  const current = Number(daySelect.value);
  daySelect.innerHTML = jalaliDayOptions(year, month, current);
}

function readJalaliDate(scope) {
  const group = $("[data-jalali]", scope);
  if (!group) return "";
  const day = Number($("[data-jalali-day]", group)?.value);
  const month = Number($("[data-jalali-month]", group)?.value);
  const year = Number($("[data-jalali-year]", group)?.value);
  if (!day || !month || !year) return "";
  return jalaliToIso(year, month, day);
}

function resolveDeadline(scope, presetValue) {
  if (presetValue === "custom") return readJalaliDate(scope);
  return deadlineFromPreset(presetValue);
}

function difficultyClass(value) {
  if (value === "آسان") return "easy";
  if (value === "سخت") return "hard";
  return "medium";
}

function fileHref(file) {
  const name = file.url?.split("/").pop() || "";
  return `${FILES_BASE}/${name}`;
}

function showToast(message, type = "success") {
  const toast = $("#toast");
  toast.textContent = message;
  toast.className = `toast show ${type}`;
  toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { toast.className = `toast ${type}`; toast.hidden = true; }, 3500);
}

async function api(path, { method = "GET", body, auth = false, userAuth = false } = {}) {
  const headers = {};
  if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;
  if (userAuth && state.userToken) headers.Authorization = `Bearer ${state.userToken}`;
  let payload = body;
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${API_BASE}${path}`, { method, headers, body: payload });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "مشکلی پیش آمد، دوباره تلاش کنید");
    error.status = response.status;
    throw error;
  }
  return data;
}

/* ------------------------- انیمیشن ظاهر شدن بخش‌ها هنگام اسکرول ------------------------- */
// بخش‌ها و کارت‌ها به‌صورت نرم و یکی‌یکی از پایین به بالا ظاهر می‌شوند
const REVEAL_SINGLE = [
  ".floating-board",
  ".overall-section",
  "#publicSection",
  "#rankingSection",
  "#aboutSection",
  "#guideSection",
  ".guide-note",
];
const REVEAL_GROUPS = [
  ".board-stats",
  "#announcementsList",
  "#contestsGrid",
  "#rankingBoard",
  ".about-main",
  ".about-side",
  ".guide-grid",
];
const REVEAL_STEP_MS = 110;
let revealObserver = null;

function setupScrollReveal() {
  if (!("IntersectionObserver" in window)) return;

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

  const mark = (el, delayMs) => {
    if (!el || el.dataset.revealReady) return;
    el.dataset.revealReady = "1";
    el.classList.add("reveal");
    if (delayMs > 0) el.style.setProperty("--reveal-delay", `${delayMs}ms`);
    revealObserver.observe(el);
  };

  REVEAL_SINGLE.forEach((selector) => {
    document.querySelectorAll(selector).forEach((el) => mark(el, 0));
  });

  REVEAL_GROUPS.forEach((selector) => {
    document.querySelectorAll(selector).forEach((group) => {
      Array.from(group.children).forEach((child, index) => {
        mark(child, Math.min(index, 7) * REVEAL_STEP_MS);
      });
    });
  });
}

/* ------------------------- بک‌گراند برنامه‌نویسی ------------------------- */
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

  // پشت همه‌چیز ولی جلوی پس‌زمینه body
  document.body.prepend(wrap);
}

/* ------------------------- آماده‌سازی اتصال ------------------------- */

let bootTimer = null;
let keepAliveTimer = null;
let bootRun = 0;
let bootDataDone = false; // داده‌ها جایگزین وضعیت بارگذاری شد
const KEEP_ALIVE_MS = 3 * 60 * 1000;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pingBackend(timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE}/health`, { cache: "no-store", signal: controller.signal });
    if (!response.ok) return false;
    const data = await response.json().catch(() => ({}));
    return Boolean(data.ok);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function stopBootTimer() {
  if (bootTimer) {
    clearInterval(bootTimer);
    bootTimer = null;
  }
}

function stopKeepAlive() {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

// بعد از آماده شدن سایت، هر ۳ دقیقه بک‌اند و دیتابیس را بیدار نگه می‌دارد
// تا ارسال پاسخ و «پاسخ‌های من» برای کاربر عادی سریع بماند.
function startKeepAlive() {
  if (window.__atomicWarmStarted) return;
  stopKeepAlive();
  keepAliveTimer = setInterval(() => {
    pingBackend(20000);
  }, KEEP_ALIVE_MS);
}

/* ---------------- صفحه انتظار با انیمیشن ترمینال برنامه‌نویس ---------------- */
let bootTypeTimer = null;
const BOOT_TERMINAL_LINES = [
  "> atomoc serve --watch",
  "> connecting to backend…",
  "> fetching contests from database…",
  "> compiling rankings & answers…",
  "> rendering dashboard…",
  "> almost there…",
];

function stopBootTyping() {
  if (bootTypeTimer) {
    clearTimeout(bootTypeTimer);
    bootTypeTimer = null;
  }
}

function startBootTyping() {
  stopBootTyping();
  let lineIndex = 0;
  let charIndex = 0;
  let typing = true;
  const tick = () => {
    const el = document.getElementById("bootType");
    if (!el || !document.body.contains(el)) {
      stopBootTyping();
      return;
    }
    const line = BOOT_TERMINAL_LINES[lineIndex];
    if (typing) {
      charIndex += 1;
      el.textContent = line.slice(0, charIndex);
      if (charIndex >= line.length) {
        typing = false;
        bootTypeTimer = setTimeout(tick, 1000);
        return;
      }
      bootTypeTimer = setTimeout(tick, 40 + Math.random() * 50);
    } else {
      lineIndex = (lineIndex + 1) % BOOT_TERMINAL_LINES.length;
      charIndex = 0;
      typing = true;
      el.textContent = "";
      bootTypeTimer = setTimeout(tick, 250);
    }
  };
  bootTypeTimer = setTimeout(tick, 350);
}

function renderBooting(seconds, note = "") {
  if (bootDataDone) return; // محتوای واقعی جایگزین شده؛ دوباره نساز
  const total = 60;
  const progress = Math.max(0, Math.min(100, Math.round((seconds / total) * 100)));
  const faSeconds = Number(seconds).toLocaleString("fa-IR");
  const expired = note === "expired";
  const countEl = $("#contestCount");
  if (countEl) countEl.textContent = expired ? "هنوز آماده نشده…" : "لطفاً چند لحظه صبر کنید…";

  const grid = $("#contestsGrid");
  if (!grid) return;
  // ساختار فقط یک بار ساخته می‌شود تا تایپ ترمینال هر ثانیه از نو شروع نشود
  if (!grid.querySelector(".boot-state")) {
    grid.innerHTML = `
    <div class="boot-state">
      <div class="boot-counter"><span>۰</span><small>ثانیه</small></div>
      <div class="boot-bar"><i style="width:0%"></i></div>
      <div class="boot-terminal" aria-hidden="true">
        <div class="boot-terminal-bar"><i></i><i></i><i></i></div>
        <code class="boot-terminal-code"><span id="bootType"></span><b class="boot-cursor">▊</b></code>
      </div>
      <h3>در حال آماده‌سازی سایت…</h3>
      <p>سرور در حال بیدار شدن است؛ لطفاً صفحه را نبندید.</p>
      <button type="button" class="btn btn-primary" data-action="retry-load" hidden>🔄 بارگذاری دوباره</button>
    </div>`;
    startBootTyping();
  }

  const state = grid.querySelector(".boot-state");
  if (!state) return;
  const apply = (selector, fn) => {
    const el = state.querySelector(selector);
    if (el) fn(el);
  };
  apply(".boot-counter span", (el) => { el.textContent = faSeconds; });
  apply(".boot-bar i", (el) => { el.style.width = `${progress}%`; });
  apply("h3", (el) => { el.textContent = expired ? "اطلاعات هنوز آماده نیست" : "در حال آماده‌سازی سایت…"; });
  apply("p", (el) => {
    el.textContent = expired
      ? "اگر می‌خواهی از اول امتحان کنی، دوباره بارگذاری کن. اگر باز هم نیامد، ثانیه‌شمار خودش از نو شروع می‌شود."
      : "سرور در حال بیدار شدن است؛ لطفاً صفحه را نبندید.";
  });
  const retry = state.querySelector('[data-action="retry-load"]');
  if (retry) retry.hidden = !expired;
}

function renderOffline() {
  $("#contestCount").textContent = "در انتظار اتصال…";
  $("#contestsGrid").innerHTML = `
    <div class="empty-state">
      <h3>سایت هنوز آماده نشده است</h3>
      <p>اتصال به سرور مسابقات برقرار نشد. اینترنت خود را بررسی کنید و دوباره تلاش کنید.</p>
      <button type="button" class="btn btn-primary" data-action="retry-load">🔄 تلاش دوباره</button>
    </div>`;
}

async function boot() {
  const run = ++bootRun;
  stopBootTimer();
  stopKeepAlive();
  let seconds = 0;
  let note = "";
  let ready = false;
  let loaded = false;
  renderBooting(seconds, note);

  // درخواست‌های داده از لحظهٔ اول هم‌زمان با بررسی سلامت انجام می‌شوند (کاهش زمان انتظار)
  const dataLoads = Promise.all([
    loadContests(false),
    loadRankingPublic(),
    loadOverallRanking(),
    loadAnnouncementsPublic(),
    loadRegisteredUsersCount(),
  ]).then(() => { bootDataDone = true; });

  const poll = (async () => {
    let attempts = 0;
    while (!ready && run === bootRun && attempts < 60) {
      attempts += 1;
      ready = await pingBackend();
      if (!ready && run === bootRun) await delay(2500);
    }
    if (!ready || run !== bootRun) return;
    // ثانیه‌شمار تا وقتی لیست مسابقات و رتبهبندی واقعاً بارگذاری شوند ادامه دارد
    loaded = true;
    await dataLoads;
  })();

  bootTimer = setInterval(() => {
    if (run !== bootRun || loaded) return;
    seconds += 1;
    if (seconds === 60) note = "expired";
    if (seconds >= 68) {
      seconds = 0;
      note = "";
    }
    renderBooting(seconds, note);
  }, 1000);

  await poll;
  if (run !== bootRun) return false;
  stopBootTimer();

  if (!ready || !loaded) {
    renderOffline();
    return false;
  }
  startKeepAlive();
  return true;
}

/* ------------------------- نمای عمومی ------------------------- */

function renderSkeletons() {
  $("#contestsGrid").innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  $("#contestCount").textContent = "لطفاً چند لحظه صبر کنید…";
}

function renderEmpty(title, text) {
  $("#contestsGrid").innerHTML = `
    <div class="empty-state">
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(text)}</p>
    </div>`;
}

function fileListHtml(files, label = "فایلهای مسابقه") {
  if (!files || !files.length) return "";
  return `
    <div class="file-list">
      <p class="file-list-label">📎 ${escapeHtml(label)}</p>
      ${files.map((file) => `
        <a class="file-link" href="${escapeHtml(fileHref(file))}" download>
          <span dir="auto">📄 ${escapeHtml(file.original_name)}</span>
          <span dir="ltr">${escapeHtml(formatSize(file.size))}</span>
        </a>`).join("")}
    </div>`;
}

/* ------------------------- رتبهبندی هفتگی ------------------------- */

function isoDate(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseIsoDate(value) {
  const [year, month, day] = String(value).split("-").map(Number);
  return new Date(year || 1970, (month || 1) - 1, day || 1);
}

// در ایران هفته از شنبه شروع می‌شود.
function startOfWeek(date = new Date()) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (result.getDay() + 1) % 7;
  result.setDate(result.getDate() - offset);
  return result;
}

function currentWeekStart() {
  return isoDate(startOfWeek());
}

function shiftWeek(weekStart, weeks) {
  const date = parseIsoDate(weekStart);
  date.setDate(date.getDate() + weeks * 7);
  return isoDate(date);
}

function weekLabel(weekStart) {
  if (!weekStart) return "—";
  const start = parseIsoDate(weekStart);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return `${formatDate(start)} تا ${formatDate(end)}`;
}

function setRankingWeek(weekStart) {
  const value = weekStart || currentWeekStart();
  $("#rankingWeek").value = value;
  $("#rankingWeekLabelAdmin").textContent = weekLabel(value);
}

async function fillRankingContestOptions(selectedId) {
  let contests = state.adminContests || [];
  if (!contests.length) {
    try {
      const data = await api("/contests", { auth: true });
      contests = data.contests || [];
      state.adminContests = contests;
    } catch {
      contests = [];
    }
  }
  const select = $("#rankingContest");
  const selected = String(selectedId || "");
  select.innerHTML = '<option value="">— بدون مسابقه —</option>' + contests
    .map((contest) => `<option value="${contest.id}">${escapeHtml(contest.title)}</option>`)
    .join("");
  select.value = contests.some((contest) => String(contest.id) === selected) ? selected : "";
}

function rankingBoardHtml(data) {
  const entries = data?.entries || [];
  if (!entries.length) return "";
  const medals = { 1: "🥇", 2: "🥈", 3: "🥉" };
  const labels = { 1: "مقام اول", 2: "مقام دوم", 3: "مقام سوم" };
  return entries.map((entry) => {
    const rank = Number(entry.rank);
    return `
      <div class="rank-card rank-${rank}">
        <span class="rank-medal">${medals[rank] || "🏅"}</span>
        <span class="rank-place">${labels[rank] || `مقام ${rank}`}</span>
        <span class="rank-name" dir="auto">${escapeHtml(entry.name)}</span>
        ${entry.note ? `<span class="rank-note">${escapeHtml(entry.note)}</span>` : ""}
      </div>`;
  }).join("");
}

/* ------------------------- بخش‌های زندهٔ طراحی جدید (خانه) ------------------------- */

/** کارت شمارش معکوس هیرو: نزدیک‌ترین مسابقهٔ دارای مهلت */
function renderHeroContest() {
  const card = document.getElementById("heroCountCard");
  if (!card) return;
  const now = Date.now();
  const list = Array.isArray(state.contests) ? state.contests : [];
  const dated = list.filter((c) => c.deadline);
  const future = dated
    .filter((c) => new Date(c.deadline).getTime() > now)
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());
  const contest = future[0] || dated[0] || list[0] || null;
  const titleEl = document.getElementById("heroContestTitle");
  const metaEl = document.getElementById("heroContestMeta");
  const footEl = document.getElementById("heroCountFoot");
  const odo = card.querySelector(".odo");
  const btn = card.querySelector("a.btn");
  if (!contest) {
    if (titleEl) titleEl.textContent = "فعلاً مسابقهٔ فعالی نیست";
    if (metaEl) metaEl.textContent = "به‌زودی مسابقهٔ بعدی اعلام می‌شود";
    if (footEl) footEl.textContent = "—";
    if (odo) { odo.innerHTML = ""; odo.removeAttribute("data-countdown"); }
    if (btn) btn.hidden = true;
    return;
  }
  const tags = String(contest.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean);
  if (titleEl) titleEl.textContent = contest.title || "مسابقهٔ جدید";
  if (metaEl) metaEl.textContent = [contest.difficulty || "", ...tags].filter(Boolean).join(" • ");
  const dl = deadlineLabel(contest.deadline);
  if (footEl) footEl.textContent = dl.text;
  if (btn) btn.hidden = false;
  if (odo) odo.setAttribute("data-total", String(14 * 86400000));
  if (odo && contest.deadline && !dl.expired && typeof window.__setCountdown === "function") {
    window.__setCountdown(new Date(contest.deadline).getTime());
  } else if (odo) {
    odo.innerHTML = "";
    odo.removeAttribute("data-countdown");
  }
}

/** جدول کلی صفحهٔ خانه: سکوهای برندگان + جدول طراحی جدید */
function renderHomeRanking(entries) {
  const podium = document.getElementById("homePodium");
  const body = document.getElementById("homeBoardBody");
  const rows = Array.isArray(entries) ? entries : [];
  if (podium) {
    if (!rows.length) {
      podium.innerHTML = '<p class="muted" style="grid-column:1/-1;text-align:center;padding:26px 0">هنوز امتیازی ثبت نشده است.</p>';
    } else {
      const top = rows.slice(0, 3);
      const order = [top[1], top[0], top[2]].filter(Boolean);
      podium.innerHTML = order.map((entry) => {
        const rank = Number(entry.rank) || 0;
        const fr = rank.toLocaleString("fa-IR");
        return `
        <div class="pod${rank === 1 ? " first" : ""}">
          <div class="pod-rank">${rank < 10 ? "۰" : ""}${fr}</div>
          <div class="pod-name">${escapeHtml(entry.name || "—")}</div>
          <div class="pod-school">${escapeHtml(entry.school || "—")}</div>
          <div class="pod-score">${Number(entry.total_score || 0).toLocaleString("fa-IR")} امتیاز</div>
        </div>`;
      }).join("");
    }
  }
  if (body) {
    body.innerHTML = rows.length ? rows.map((entry) => {
      const rank = Number(entry.rank) || 0;
      const cls = rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : "";
      return `
        <tr>
          <td><span class="rank-cell ${cls}">${rank.toLocaleString("fa-IR")}</span></td>
          <td><b>${escapeHtml(entry.name || "—")}</b><span class="row-sub">${escapeHtml(entry.school || "—")}</span></td>
          <td class="col-hide">${escapeHtml(entry.school || "—")}</td>
          <td class="col-hide">${Number(entry.graded_count || 0).toLocaleString("fa-IR")} پاسخ</td>
          <td><span class="score-pill">${Number(entry.total_score || 0).toLocaleString("fa-IR")}</span></td>
        </tr>`;
    }).join("") : '<tr><td colspan="5" style="text-align:center;padding:26px">هنوز امتیازی ثبت نشده است.</td></tr>';
  }
}

/* ------------------------- اعلامیه‌ها ------------------------- */

function renderAnnouncementsPublic() {
  const section = $("#announcementsSection");
  const list = $("#announcementsList");
  const items = (state.announcements || []).filter((item) => item.active);
  if (!items.length) {
    section.hidden = true;
    list.innerHTML = "";
    return;
  }
  section.hidden = false;
  $("#announcementsCount").textContent = items.length + " اعلامیه";
  list.innerHTML = items.map((item) => `
    <article class="announcement-card">
      <div class="announcement-head">
        <div class="announcement-title-row">
          <span class="announcement-icon">📢</span>
          <h3>${escapeHtml(item.title || "اعلامیه")}</h3>
        </div>
        <span class="announcement-date">${escapeHtml(formatDate(item.created_at))}</span>
      </div>
      <div class="announcement-body">${escapeHtml(item.body || "")}</div>
    </article>`).join("");
  setupScrollReveal();
}

async function loadAnnouncementsPublic() {
  if (!isReal("#announcementsList")) return;
  try {
    const data = await api("/announcements");
    state.announcements = data.announcements || [];
    renderAnnouncementsPublic();
  } catch {
    // اگر اعلامیه‌ها لود نشوند، بقیهٔ سایت نباید خراب شود
    $("#announcementsSection").hidden = true;
  }
}

async function loadRegisteredUsersCount() {
  if (!isReal("#statRegisteredUsers") && !isReal("#userCountBadge")) return;
  try {
    const data = await api("/users/count");
    state.registeredUsers = Number(data?.count || 0);
  } catch (_) {
    // اگر بک‌اند قدیمی باشد این آمار نمایش داده نمی‌شود
  }
  updateDashboardStats();
}

function resetAnnouncementForm() {
  $("#announcementForm").reset();
  $("#announcementId").value = "";
  $("#announcementActive").checked = true;
  $("#announcementSubmitBtn").textContent = "انتشار اعلامیه";
  $("#announcementCancelEditBtn").hidden = true;
  const msg = $("#announcementFormMessage");
  msg.textContent = "";
  msg.className = "form-message";
}

function renderAdminAnnouncements() {
  const container = $("#adminAnnouncementsList");
  const items = state.announcements || [];
  if (!items.length) {
    container.innerHTML = '<div class="empty-state"><h3>هنوز اعلامیه‌ای ثبت نشده است</h3><p>اولین اعلامیه را از فرم بالا منتشر کنید.</p></div>';
    return;
  }
  container.innerHTML = items.map((item) => `
    <div class="admin-item announcement-admin-item">
      <div class="admin-item-head">
        <h4>${escapeHtml(item.title || "بدون عنوان")}</h4>
        <span class="badge ${item.active ? "easy" : "inactive"}">${item.active ? "منتشرشده" : "پنهان"}</span>
      </div>
      <p>${escapeHtml(item.body || "")}</p>
      <div class="admin-item-meta">
        <span>🕒 ${escapeHtml(formatDate(item.created_at))}</span>
      </div>
      <div class="item-actions">
        <button type="button" class="btn btn-ghost btn-small" data-action="edit-announcement" data-id="${item.id}">ویرایش</button>
        <button type="button" class="btn btn-ghost btn-small" data-action="toggle-announcement" data-id="${item.id}" data-active="${item.active ? "1" : "0"}">${item.active ? "پنهان کردن" : "انتشار"}</button>
        <button type="button" class="btn btn-danger-ghost btn-small" data-action="delete-announcement" data-id="${item.id}">حذف</button>
      </div>
    </div>`).join("");
}

async function loadAdminAnnouncements() {
  const container = $("#adminAnnouncementsList");
  container.innerHTML = '<p style="color:var(--dim);font-size:.85rem">در حال بارگذاری...</p>';
  try {
    const data = await api("/announcements", { auth: true });
    state.announcements = data.announcements || [];
    renderAdminAnnouncements();
  } catch (err) {
    container.innerHTML = `<p style="color:#ff8f80;font-size:.85rem">${escapeHtml(err.message)}</p>`;
  }
}

/* ------------------------- مدیریت آموزش‌ها (دوره و درس) ------------------------- */
function resetCourseForm() {
  $("#courseForm").reset();
  $("#courseId").value = "";
  $("#courseActive").checked = true;
  $("#courseSubmitBtn").textContent = "انتشار دوره";
  $("#courseCancelEditBtn").hidden = true;
  const msg = $("#courseFormMessage");
  msg.textContent = "";
  msg.className = "form-message";
}

function renderAdminCourses() {
  const container = $("#adminCoursesList");
  const items = state.adminCourses || [];
  if (!items.length) {
    container.innerHTML = '<div class="empty-state"><h3>هنوز دوره‌ای ثبت نشده است</h3><p>اولین دورهٔ آموزشی را از فرم بالا بسازید، بعد درس‌هایش را اضافه کنید.</p></div>';
    return;
  }

  container.innerHTML = items.map((course) => {
    const lessons = course.lessons || [];
    const freeId = Number(course.freeLessonId);
    const faNum = (value) => Number(value || 0).toLocaleString("fa-IR");
    return `
      <div class="admin-item course-admin-item">
        <div class="admin-item-head">
          <h4>${escapeHtml(course.emoji || "📚")} ${escapeHtml(course.title)}</h4>
          <span class="badge ${course.active ? "easy" : "inactive"}">${course.active ? "منتشرشده" : "پنهان"}</span>
        </div>
        <p>${escapeHtml(course.description || "(بدون توضیحات)")}</p>
        <div class="admin-item-meta">
          <span>📖 ${faNum(lessons.length)} درس</span>
          <span>🎬 درس اول رایگان: ${escapeHtml(lessons.find((l) => Number(l.id) === freeId)?.title || "—")}</span>
        </div>
        <div class="item-actions">
          <button type="button" class="btn btn-ghost btn-small" data-action="edit-course" data-id="${course.id}">ویرایش دوره</button>
          <button type="button" class="btn btn-ghost btn-small" data-action="toggle-course" data-id="${course.id}" data-active="${course.active ? "1" : "0"}">
            ${course.active ? "غیرفعال کردن" : "فعال کردن"}
          </button>
          <button type="button" class="btn btn-ghost btn-small" data-action="toggle-lessons" data-id="${course.id}">📖 درس‌ها (${faNum(lessons.length)})</button>
          <button type="button" class="btn btn-danger-ghost btn-small" data-action="delete-course" data-id="${course.id}">حذف دوره</button>
        </div>

        <div class="course-lessons-admin" data-course-lessons="${course.id}" hidden>
          <h5>درس‌های این دوره</h5>
          <ul class="lesson-admin-list">
            ${lessons.map((lesson) => `
              <li>
                <span class="lesson-admin-title">
                  <strong>${faNum(lesson.sortOrder)}.</strong> ${escapeHtml(lesson.title)}
                  ${Number(lesson.id) === freeId ? '<span class="lesson-badge free">رایگان</span>' : ""}
                  ${lesson.active ? "" : '<span class="lesson-badge locked">غیرفعال</span>'}
                </span>
                <span class="item-actions">
                  <button type="button" class="btn btn-ghost btn-small" data-action="toggle-lesson" data-course="${course.id}" data-id="${lesson.id}" data-active="${lesson.active ? "1" : "0"}">${lesson.active ? "غیرفعال" : "فعال"}</button>
                  <button type="button" class="btn btn-ghost btn-small" data-action="edit-lesson" data-course="${course.id}" data-id="${lesson.id}">ویرایش</button>
                  <button type="button" class="btn btn-danger-ghost btn-small" data-action="delete-lesson" data-course="${course.id}" data-id="${lesson.id}">حذف</button>
                </span>
              </li>`).join("") || `<li class="muted">هنوز درسی برای این دوره ثبت نشده است.</li>`}
          </ul>

          <form class="lesson-form" data-course="${course.id}" autocomplete="off">
            <input type="hidden" name="lessonId" />
            <div class="form-grid">
              <div class="field">
                <label>عنوان درس *</label>
                <input type="text" name="title" maxlength="200" placeholder="مثال: قسمت اول: آشنایی با HTML" required />
              </div>
              <div class="field">
                <label>ترتیب نمایش</label>
                <input type="number" name="sortOrder" min="0" placeholder="خودکار (آخرین)" />
              </div>
              <div class="field full">
                <label>متن درس</label>
                <textarea name="content" rows="6" placeholder="محتوای درس را بنویس؛ هر پاراگراف را با یک خط خالی جدا کن."></textarea>
                <small>درس اول هر دوره به‌صورت خودکار برای همه رایگان است؛ بقیهٔ درس‌ها فقط برای کاربران ثبت‌نام‌شده نمایش داده می‌شود.</small>
              </div>
              <div class="field full">
                <label>آدرس عکس پوستر (اختیاری)</label>
                <input type="text" name="poster" maxlength="500" placeholder="https://example.com/poster.jpg" />
              </div>
              <div class="field full checkbox-field">
                <input type="checkbox" name="active" id="lesson-active-${course.id}" checked />
                <label for="lesson-active-${course.id}">درس فعال باشد</label>
              </div>
            </div>
            <div class="form-actions">
              <button type="submit" class="btn btn-primary btn-small" data-submit-label>افزودن درس</button>
              <button type="button" class="btn btn-ghost btn-small" data-action="cancel-lesson-edit" hidden>انصراف از ویرایش</button>
            </div>
            <p class="form-message" aria-live="polite"></p>
          </form>
        </div>
      </div>`;
  }).join("");
}

async function loadAdminCourses() {
  const container = $("#adminCoursesList");
  container.innerHTML = '<p style="color:var(--dim);font-size:.85rem">در حال بارگذاری...</p>';
  try {
    const data = await api("/courses", { auth: true });
    state.adminCourses = data.courses || [];
    renderAdminCourses();
  } catch (err) {
    container.innerHTML = `<p style="color:#ff8f80;font-size:.85rem">${escapeHtml(err.message)}</p>`;
  }
}

/** بعد از رندر مجدد لیست، پنل درس‌های یک دوره را دوباره باز می‌گذارد */
function reopenLessonsPanel(courseId) {
  const panel = document.querySelector(`[data-course-lessons="${courseId}"]`);
  if (panel) panel.hidden = false;
}

function resetLessonForm(form) {
  if (!form) return;
  form.reset();
  form.lessonId.value = "";
  $('[data-submit-label]', form).textContent = "افزودن درس";
  $('[data-action="cancel-lesson-edit"]', form).hidden = true;
  const msg = $(".form-message", form);
  msg.textContent = "";
  msg.className = "form-message";
}

function renderRankingPublic(data) {
  const section = $("#rankingSection");
  const board = $("#rankingBoard");
  const entries = data?.entries || [];
  const contestLabel = $("#rankingContestLabel");
  if (!entries.length) {
    section.hidden = true;
    board.innerHTML = "";
    contestLabel.hidden = true;
    return;
  }
  section.hidden = false;
  if (data.contest_title) {
    contestLabel.textContent = `🏁 ${data.contest_title}`;
    contestLabel.hidden = false;
  } else {
    contestLabel.hidden = true;
    contestLabel.textContent = "";
  }
  $("#rankingWeekLabel").textContent = data.week_start
    ? `هفتهٔ ${weekLabel(data.week_start)}`
    : "رتبهبندی هفتگی";
  board.innerHTML = rankingBoardHtml(data);
  setupScrollReveal();
}

async function loadRankingPublic() {
  if (!isReal("#rankingBoard") && !isReal("#statWeek")) return;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const data = await api("/rankings");
      state.ranking = data;
      renderRankingPublic(data);
      updateDashboardStats();
      return;
    } catch {
      // اگر دیتابیس تازه بیدار شده باشد، کمی بعد دوباره تلاش می‌کنیم
      if (attempt < 2) await delay(1200 * (attempt + 1));
    }
  }
  state.ranking = null;
  $("#rankingSection").hidden = true;
  updateDashboardStats();
  loadOverallRanking();
}

/* جدول رتبه‌بندی کلی: جمع امتیاز پاسخ‌های نمره‌گرفته، بدون ریست */
async function loadOverallRanking() {
  if (!isReal("#overallRankingBoard") && !isReal("#homeBoardBody")) return;
  const board = $("#overallRankingBoard");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const data = await api("/rankings/overall");
      const entries = Array.isArray(data.entries) ? data.entries : [];
      if (!entries.length) {
        board.innerHTML = `
          <div class="empty-state">
            <h3>هنوز امتیازی ثبت نشده</h3>
            <p>به‌محض اینکه نمره‌ای روی پاسخ‌ها ثبت شود، نام دانش‌آموزان اینجا نمایش داده می‌شود.</p>
          </div>`;
        renderHomeRanking(entries);
        return;
      }
      board.innerHTML = `
        <div class="users-table-wrap">
          <table class="users-table overall-table">
            <thead>
              <tr>
                <th>رتبه</th>
                <th>نام و نام خانوادگی</th>
                <th>مدرسه</th>
                <th>پایه</th>
                <th>تعداد نمره</th>
                <th>امتیاز کل</th>
              </tr>
            </thead>
            <tbody>
              ${entries
                .map((entry) => {
                  const rank = Number(entry.rank);
                  const medal =
                    rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : "";
                  return `
                <tr class="overall-row${rank <= 3 ? " overall-top" : ""}">
                  <td><span class="overall-rank">${medal} ${rank.toLocaleString("fa-IR")}</span></td>
                  <td>
                    <strong>${escapeHtml(entry.name || "—")}</strong>
                    <span class="overall-sub">${escapeHtml(entry.school || "—")} • ${escapeHtml(entry.grade || "—")} • ${Number(entry.graded_count || 0).toLocaleString("fa-IR")} پاسخ</span>
                  </td>
                  <td>${escapeHtml(entry.school || "—")}</td>
                  <td>${escapeHtml(entry.grade || "—")}</td>
                  <td>${Number(entry.graded_count || 0).toLocaleString("fa-IR")} پاسخ</td>
                  <td><span class="overall-score">${Number(entry.total_score || 0).toLocaleString("fa-IR")}</span></td>
                </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>`;
      renderHomeRanking(entries);
      return;
    } catch {
      if (attempt < 2) await delay(1200 * (attempt + 1));
    }
  }
  board.innerHTML = `
    <div class="empty-state">
      <h3>جدول رتبه‌بندی در دسترس نیست</h3>
      <p>چند لحظه دیگر صفحه را تازه‌سازی کنید.</p>
    </div>`;
}

function renderRankingAdmin(data) {
  const box = $("#rankingAdminPreview");
  const board = rankingBoardHtml(data);
  const contestNote = data?.contest_title ? ` • ${data.contest_title}` : "";
  const week = `${weekLabel($("#rankingWeek").value)}${contestNote}`;
  box.innerHTML = `
    <p style="color:var(--dim);font-size:.85rem;margin-bottom:10px">رتبهبندی فعلی: ${escapeHtml(week)}</p>
    ${board
      ? `<div class="ranking-board">${board}</div>`
      : '<div class="ranking-empty">هنوز رتبهبندیای منتشر نشده است.</div>'}`;
}

async function loadRankingForAdmin(week) {
  const selected = week || $("#rankingWeek").value || "";
  try {
    const query = selected ? `?week=${encodeURIComponent(selected)}` : "";
    const data = await api(`/rankings/admin${query}`, { auth: true });
    setRankingWeek(selected || data.week_start || currentWeekStart());
    await fillRankingContestOptions(data.contest_id);
    [1, 2, 3].forEach((rank) => {
      const entry = (data.entries || []).find((item) => Number(item.rank) === rank);
      $(`#rank${rank}Name`).value = entry?.name || "";
      $(`#rank${rank}Note`).value = entry?.note || "";
    });
    renderRankingAdmin(data);
  } catch (err) {
    $("#rankingAdminPreview").innerHTML = `<p style="color:#ff8f80;font-size:.85rem">${escapeHtml(err.message)}</p>`;
  }
}

function updateDashboardStats() {
  const contests = state.contests || [];
  const fallback = contests.reduce((sum, contest) => sum + Number(contest.participants_count || 0), 0);
  const stats = state.contestStats || {};
  const participants = Number.isFinite(Number(stats.participants)) ? Number(stats.participants) : fallback;
  const faNumber = (value) => Number(value || 0).toLocaleString("fa-IR");
  const active = $("#statActiveContests");
  if (active) active.textContent = faNumber(contests.length);
  const people = $("#statParticipants");
  if (people) people.textContent = faNumber(participants);
  const registered = $("#statRegisteredUsers");
  if (registered) registered.textContent = faNumber(state.registeredUsers || 0);
  const week = $("#statWeek");
  if (week) {
    week.textContent = state.ranking && state.ranking.week_start
      ? formatDate(state.ranking.week_start)
      : "—";
  }
  const activeAnnouncements = $("#statActiveAnnouncements");
  if (activeAnnouncements) {
    const count = (state.announcements || []).filter((item) => item.active).length;
    activeAnnouncements.textContent = faNumber(count);
  }
}

function renderPublicContests() {
  const grid = $("#contestsGrid");
  const contests = state.contests;

  updateDashboardStats();
  $("#contestCount").textContent = `${contests.length} مسابقه فعال`;

  if (!contests.length) {
    renderEmpty("هنوز مسابقه فعالی وجود ندارد", "به محض انتشار اولین مسابقه در پنل مدیریت، اینجا نمایش داده میشود.");
    return;
  }

  // مدیر (معلم) فیلدهای اطلاعاتی را خودش وارد می‌کند؛ کاربر عادی اطلاعاتش را اصلاً نمی‌پرسیم (از ثبت‌نام می‌آید)
  const isTeacher = Boolean(state.token);

  grid.innerHTML = contests.map((contest) => {
    const deadline = deadlineLabel(contest.deadline);
    const tags = String(contest.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean);
    const participants = Number(contest.participants_count || 0);
    return `
      <article class="contest-card" data-id="${contest.id}" data-status="${deadline.expired ? "done" : "active"}">
        <div class="card-top">
          <span class="badge ${difficultyClass(contest.difficulty)}">${escapeHtml(contest.difficulty)}</span>
          <div class="card-top-meta">
            <span class="card-deadline ${deadline.expired ? "expired" : ""}">⏳ ${escapeHtml(deadline.text)}</span>
            <span class="card-participants">👥 ${participants.toLocaleString("fa-IR")} شرکت‌کننده</span>
          </div>
        </div>
        <h3>${escapeHtml(contest.title)}</h3>
        ${contestDescriptionBlock(contest)}
        ${contestCodeBlock(contest)}
        ${tags.length ? `<div class="tag-row">${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
        ${fileListHtml(contest.files)}
        <div class="card-footer">
          <button type="button" class="btn btn-primary btn-block" data-action="toggle-answer">${canSubmitAnswers() ? "ارسال پاسخ" : "ثبت نام"}</button>
          <form class="answer-form" hidden>
            <div class="form-grid">
              ${isTeacher ? `
              <div class="field full">
                <label for="answer-name-${contest.id}">نام و نام خانوادگی *</label>
                <input id="answer-name-${contest.id}" type="text" class="answer-name" maxlength="60" minlength="2" placeholder="مثال: علی محمدی" required />
                <small>فقط حروف، فاصله و خط تیره مجاز است.</small>
              </div>
              <div class="field full">
                <label for="answer-school-${contest.id}">نام مدرسه *</label>
                <input id="answer-school-${contest.id}" type="text" class="answer-school" maxlength="60" minlength="2" placeholder="مثال: مدرسه انرژی اتمی" required />
                <small>فقط حروف، فاصله و خط تیره مجاز است.</small>
              </div>
              <div class="field full">
                <label for="answer-grade-${contest.id}">پایه *</label>
                <input id="answer-grade-${contest.id}" type="text" class="answer-grade" maxlength="20" minlength="1" placeholder="مثال: پایه ۱۲" required />
                <small>فقط حروف، رقم و فاصله مجاز است.</small>
              </div>` : `
              <div class="field full">
                <p class="answer-note">👤 نام، مدرسه و پایه شما خودکار از حساب ثبت‌نام‌شده‌تان گرفته می‌شود؛ کد یا توضیح پاسخ را وارد کنید.</p>
              </div>`}
              <div class="field full">
                <label for="answer-code-${contest.id}">کد پاسخ (اختیاری)</label>
                <textarea id="answer-code-${contest.id}" class="answer-code" dir="ltr" spellcheck="false" maxlength="60000" placeholder="کد خودت را اینجا بچسبان (Paste)...&#10;&#10;def solve():&#10;    return 42"></textarea>
                <small>نیازی به آپلود فایل نیست؛ کدت را مستقیم اینجا بگذار تا برای مدیر ارسال شود. ${state.token ? "به‌عنوان مدیر می‌توانید چند پاسخ برای همین مسابقه بفرستید." : "برای هر مسابقه فقط یک پاسخ پذیرفته می‌شود."}</small>
              </div>
              <div class="field full">
                <label for="answer-text-${contest.id}">توضیح پاسخ (اختیاری)</label>
                <textarea id="answer-text-${contest.id}" class="answer-text" minlength="10" maxlength="10000" placeholder="رویکرد خودت را کوتاه توضیح بده..."></textarea>
                <small>اگر کد را وارد کردی، توضیح لازم نیست؛ وگرنه حداقل ۱۰ کاراکتر بنویس.</small>
              </div>
            </div>
            <p class="form-message"></p>
            <div class="form-actions answer-actions">
              <button type="submit" class="btn btn-primary">ارسال نهایی</button>
              <button type="button" class="btn btn-ghost" data-action="close-answer">بستن فرم</button>
            </div>
          </form>
        </div>
      </article>`;
  }).join("");

  // کارت‌های تازه رندرشده هم انیمیشن ظاهر شدن بگیرند
  setupScrollReveal();
}

async function loadContests(showLoading = false) {
  if (!isReal("#contestsGrid") && !isReal("#heroCountCard") && !isReal("#adminSection")) return;
  if (showLoading) renderSkeletons();
  try {
    const data = await api("/contests");
    state.contests = data.contests || [];
    state.contestStats = data.stats || { participants: 0 };
    renderPublicContests();
    renderHeroContest();
  } catch (err) {
    renderEmpty("فعلاً نمی‌توانیم مسابقات را نمایش دهیم", "اتصال برقرار نشد. چند لحظه بعد دوباره تلاش کنید.");
    showToast("اتصال به سرور برقرار نشد", "error");
  }
}

/** کاربر می‌تواند پاسخ بفرستد اگر ثبت‌نام کرده باشد یا اینکه مدیر (معلم) وارد پنل شده باشد */
function canSubmitAnswers() {
  return Boolean(state.userToken || state.token);
}

async function submitAnswer(form) {
  // بدون ثبت‌نام (یا ورود مدیر) ارسال ممکن نیست
  if (!canSubmitAnswers()) {
    showAccountModal();
    return;
  }
  const card = form.closest(".contest-card");
  const contestId = Number(card.dataset.id);
  const isTeacher = Boolean(state.token);
  const explanation = $(".answer-text", form).value.trim();
  const code = ($(".answer-code", form)?.value || "").replace(/\r\n/g, "\n").trim();
  const file = $(".answer-file", form)?.files?.[0];
  const message = $(".form-message", form);
  const button = $('button[type="submit"]', form);

  message.className = "form-message";
  message.textContent = "";

  // نام/مدرسه/پایه: مدیر خودش وارد می‌کند؛ کاربر عادی از حساب ثبت‌نام‌شده گرفته می‌شود
  let name = "";
  let school = "";
  let grade = "";
  if (isTeacher) {
    name = $(".answer-name", form)?.value.trim() || "";
    school = $(".answer-school", form)?.value.trim() || "";
    grade = $(".answer-grade", form)?.value.trim() || "";
    if (!/^[\p{L}\s\-'.]{2,60}$/u.test(name)) {
      message.className = "form-message error";
      message.textContent = "نام باید فقط شامل حروف باشد و حداقل ۲ کاراکتر داشته باشد.";
      return;
    }
    if (!/^[\p{L}\s\-'.]{2,60}$/u.test(school)) {
      message.className = "form-message error";
      message.textContent = "نام مدرسه باید فقط شامل حروف باشد و حداقل ۲ کاراکتر داشته باشد.";
      return;
    }
    if (!/^[\p{L}\s\p{Nd}\-'.]{1,20}$/u.test(grade)) {
      message.className = "form-message error";
      message.textContent = "پایه معتبر نیست؛ فقط حروف، رقم و فاصله مجاز است.";
      return;
    }
  } else {
    if (!state.currentUser) await restoreUserSession();
    const user = state.currentUser;
    name = (user && (user.fullName || user.full_name || user.fullname)) || "";
    school = (user && user.school) || "";
    grade = (user && user.grade) || "";
    if (!name || !school || !grade) {
      message.className = "form-message error";
      message.textContent = "اطلاعات حساب شما کامل نیست؛ دوباره ثبت‌نام کنید.";
      return;
    }
  }

  if (!explanation && !code && !file) {
    message.className = "form-message error";
    message.textContent = "کد یا توضیح پاسخ را وارد کنید.";
    return;
  }
  if (code && !explanation && code.replace(/\s+/g, "").length < 5) {
    message.className = "form-message error";
    message.textContent = "کد پاسخ خیلی کوتاه است؛ کد کامل خود را بچسبانید.";
    return;
  }
  if (explanation && !code && explanation.replace(/\s+/g, "").length < 10) {
    message.className = "form-message error";
    message.textContent = "توضیح پاسخ خیلی کوتاه است؛ حداقل ۱۰ کاراکتر بنویسید یا کد خود را وارد کنید.";
    return;
  }

  const formData = new FormData();
  formData.append("contest_id", String(contestId));
  formData.append("participant_name", name);
  formData.append("school_name", school);
  formData.append("grade", grade);
  formData.append("explanation", explanation);
  if (code) formData.append("code", code);
  formData.append("viewer_token", getViewerToken());
  if (file) formData.append("attachment", file);

  button.disabled = true;
  button.textContent = "در حال ارسال...";
  try {
    // مدیر: توکن معلم (چند پاسخ مجاز) — کاربر عادی: توکن ثبت‌نام (اطلاعات از حساب)
    const options = { method: "POST", body: formData };
    if (isTeacher) options.auth = true;
    else options.userAuth = true;
    const result = await api("/submissions", options);
    if (result.viewer_token) localStorage.setItem(VIEWER_KEY, result.viewer_token);
    form.reset();
    message.className = "form-message success";
    message.textContent = isTeacher
      ? "✅ پاسخ ذخیره شد. به‌عنوان مدیر می‌توانید پاسخ‌های بیشتری هم برای همین مسابقه بفرستید."
      : "✅ پاسخ شما با موفقیت ذخیره شد.";
    showToast(isTeacher ? "پاسخ مدیر ثبت شد؛ می‌توانید چند پاسخ برای یک سوال بفرستید." : "پاسخ شما ثبت شد. از دکمه «پاسخهای من» میتوانید وضعیت آن را ببینید.");
    // اگر پنل مدیریت باز است، لیست پاسخ‌ها بلافاصله تازه می‌شود
    if (isTeacher && !$("#adminSection").hidden) loadSubmissions();
  } catch (err) {
    // توکن منقضی/نامعتبر کاربر → پاک شود و دوباره ثبت‌نام کند
    if (err.status === 401 && !isTeacher) {
      state.userToken = ""; state.currentUser = null;
      localStorage.removeItem("atomic_user_token");
      renderPublicContests();
      showToast(err.message, "error");
      showAccountModal();
      return;
    }
    message.className = "form-message error";
    message.textContent = err.message;
  } finally {
    button.disabled = false;
    button.textContent = "ارسال نهایی";
  }
}

/* ------------------------- حساب کاربری ------------------------- */
function showAccountModal() {
  $("#accountModal").hidden = false;
  if (state.userToken) restoreUserSession();
  else {
    $("#registerView").hidden = false;
    $("#accountView").hidden = true;
  }
}

async function restoreUserSession() {
  try {
    const data = await api("/users/me", { userAuth: true });
    const user = data.user || {};
    // Postgres نام ستون‌ها را lowercase برمی‌گرداند؛ هر دو شکل را پشتیبانی می‌کنیم
    user.fullName = user.fullName || user.full_name || user.fullname || "";
    state.currentUser = user;
    $("#registerView").hidden = true;
    $("#accountView").hidden = false;
    $("#accountName").textContent = user.fullName;
    $("#accountSummary").innerHTML = `<p><b>مدرسه:</b> ${escapeHtml(user.school || "—")}</p><p><b>پایه:</b> ${escapeHtml(user.grade || "—")}</p><p><b>شماره موبایل:</b> ${escapeHtml(user.mobile || "ثبت نشده")}</p>`;
  } catch (err) {
    if (err.status === 401 || err.status === 404) {
      state.userToken = ""; state.currentUser = null;
      localStorage.removeItem("atomic_user_token");
    }
    $("#registerView").hidden = false;
    $("#accountView").hidden = true;
  }
}

/* ------------------------- پنل مدیریت ------------------------- */

function showTab(tab) {
  $$(".admin-tabs button, .admin-side [data-tab]").forEach((button) => {
    const on = button.dataset.tab === tab;
    button.classList.toggle("active", on);
    button.classList.toggle("on", on);
  });
  $$(".tab-panel").forEach((panel) => { panel.hidden = panel.id !== `tab-${tab}`; });

  if (tab === "list") loadAdminContests();
  if (tab === "submissions") loadSubmissions();
  if (tab === "ranking") loadRankingForAdmin();
  if (tab === "announcements") loadAdminAnnouncements();
  if (tab === "messages") loadAdminMessages();
  if (tab === "tutorials") loadAdminCourses();
  if (tab === "users") loadAdminUsers();
}

function enterAdmin() {
  $("#adminSection").hidden = false;
  $("#adminLoginBtn").hidden = true;
  const gate = document.getElementById("adminGate");
  if (gate) gate.hidden = true;
  showTab("create");
  loadAdminContests();
  loadSubmissions();
  loadAdminAnnouncements();
  loadAdminMessages();
  // دکمه کارت‌های مسابقه برای مدیر به «ارسال پاسخ» تغییر کند (چند پاسخ مجاز است)
  if (state.contests.length) renderPublicContests();
}

async function loadAdminUsers() {
  const container = $("#adminUsersList");
  container.innerHTML = '<p class="muted">در حال بارگذاری کاربران...</p>';
  try {
    const data = await api("/users/admin", { auth: true });
    $("#userCountBadge").textContent = Number(data.count || 0).toLocaleString("fa-IR");
    $("#usersTotal").textContent = `${Number(data.count || 0).toLocaleString("fa-IR")} نفر`;
    if (!data.users?.length) { container.innerHTML = '<p class="muted">هنوز کاربری ثبت‌نام نکرده است.</p>'; return; }
    container.innerHTML = `<div class="users-table-wrap"><table class="users-table"><thead><tr><th>#</th><th>نام و نام خانوادگی</th><th>مدرسه</th><th>پایه</th><th>شماره موبایل</th><th>تاریخ ثبت‌نام</th><th>عملیات</th></tr></thead><tbody>${data.users.map((user, i) => `<tr><td>${(i + 1).toLocaleString("fa-IR")}</td><td>${escapeHtml(user.fullName || user.full_name || user.fullname || "—")}</td><td>${escapeHtml(user.school || "—")}</td><td>${escapeHtml(user.grade || "—")}</td><td>${escapeHtml(user.mobile || "ثبت نشده")}</td><td>${user.createdAt || user.created_at || user.createdat ? new Date(user.createdAt || user.created_at || user.createdat).toLocaleDateString("fa-IR") : "—"}</td><td><button type="button" class="btn btn-danger btn-small" data-action="delete-user" data-id="${user.id}">حذف</button></td></tr>`).join("")}</tbody></table></div>`;
  } catch (err) { container.innerHTML = `<p class="form-message">${escapeHtml(err.message)}</p>`; }
}

// حذف کاربر توسط مدیر
document.addEventListener("DOMContentLoaded", () => {
  const usersList = $("#adminUsersList");
  if (!usersList) return;
  usersList.addEventListener("click", async (event) => {
    const btn = event.target.closest('[data-action="delete-user"]');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    if (!Number.isFinite(id)) return;
    if (!confirm("این کاربر حذف شود؟ این عمل قابل برگشت نیست.")) return;
    try {
      await api(`/users/admin/${id}`, { method: "DELETE", auth: true });
      showToast("کاربر حذف شد.");
      loadAdminUsers();
      if (typeof loadRegisteredUsersCount === "function") loadRegisteredUsersCount();
    } catch (err) {
      showToast(err.message || "خطا در حذف کاربر");
    }
  });
});

// ---------------- پیام‌های «ارتباط با ما» در پنل مدیریت ----------------
async function loadAdminMessages() {
  const container = document.getElementById("adminMessagesList");
  if (!container) return;
  container.innerHTML = '<p class="muted">در حال بارگذاری پیام‌ها…</p>';
  try {
    const data = await api("/messages", { auth: true });
    const messages = data.messages || [];
    const unread = messages.filter((m) => !m.is_read).length;
    const badge = document.getElementById("messagesBadge");
    if (badge) badge.textContent = unread.toLocaleString("fa-IR");
    const total = document.getElementById("messagesTotal");
    if (total) total.textContent = `${messages.length.toLocaleString("fa-IR")} پیام`;
    if (!messages.length) {
      container.innerHTML = '<p class="muted">هنوز پیامی از صفحهٔ ارتباط با ما نرسیده است.</p>';
      return;
    }
    container.innerHTML = messages
      .map((m) => {
        const when = m.created_at ? new Date(m.created_at).toLocaleString("fa-IR") : "—";
        const accountTag = m.account_school
          ? `<span class="tag">🏫 ${escapeHtml(m.account_school)}</span>`
          : m.user_id
            ? ""
            : '<span class="tag">بدون حساب (قبل از ثبت‌نام اجباری)</span>';
        return `
      <div class="admin-msg${m.is_read ? "" : " unread"}">
        <div class="admin-msg-head">
          <b>${escapeHtml(m.name || "—")}</b>
          ${m.is_read ? "" : '<span class="tag tag-ink">جدید</span>'}
          ${m.subject ? `<span class="tag">${escapeHtml(m.subject)}</span>` : ""}
          ${accountTag}
          <span class="muted">${when}</span>
        </div>
        <p class="admin-msg-body">${escapeHtml(m.body || "")}</p>
        <div class="admin-msg-foot">
          <span class="muted">راه ارتباطی: ${escapeHtml(m.contact || "—")}</span>
          <span class="admin-msg-actions">
            <button type="button" class="btn btn-ghost btn-small" data-action="toggle-read" data-id="${m.id}" data-read="${m.is_read ? 1 : 0}">${m.is_read ? "خوانده‌نشده شود" : "خوانده شد"}</button>
            <button type="button" class="btn btn-danger-ghost btn-small" data-action="delete-message" data-id="${m.id}">حذف</button>
          </span>
        </div>
        <div class="admin-msg-reply">
          ${m.reply ? `<div class="admin-msg-reply-sent"><b>✅ جواب ارسال‌شده:</b> ${escapeHtml(m.reply)}${m.replied_at ? ` <span class="muted">— ${new Date(m.replied_at).toLocaleString("fa-IR")}</span>` : ""}</div>` : ""}
          <textarea rows="2" maxlength="5000" data-reply-input placeholder="متن جواب برای ${escapeHtml(m.name || "این کاربر")}… (در صفحهٔ ارتباط با ما برایش نمایش داده می‌شود)">${escapeHtml(m.reply || "")}</textarea>
          <div class="admin-msg-reply-actions">
            <button type="button" class="btn btn-primary btn-small" data-action="send-reply" data-id="${m.id}">${m.reply ? "به‌روزرسانی جواب" : "ارسال جواب"}</button>
            ${m.reply ? `<button type="button" class="btn btn-ghost btn-small" data-action="clear-reply" data-id="${m.id}">حذف جواب</button>` : ""}
          </div>
        </div>
      </div>`;
      })
      .join("");
  } catch (err) {
    container.innerHTML = `<p class="form-message error">${escapeHtml(err.message)}</p>`;
  }
}

// عملیات روی پیام‌ها: علامت‌گذاری خوانده/خوانده‌نشده و حذف
document.addEventListener("DOMContentLoaded", () => {
  const list = document.getElementById("adminMessagesList");
  if (!list) return;
  list.addEventListener("click", async (event) => {
    const btn = event.target.closest("[data-action]");
    if (!btn) return;
    const id = Number(btn.dataset.id);
    if (!Number.isFinite(id)) return;
    try {
      if (btn.dataset.action === "toggle-read") {
        const nextRead = btn.dataset.read !== "1";
        await api(`/messages/${id}`, { method: "PATCH", auth: true, body: { is_read: nextRead } });
        showToast(nextRead ? "پیام به‌عنوان خوانده‌شده علامت خورد." : "پیام خوانده‌نشده شد.");
        loadAdminMessages();
      } else if (btn.dataset.action === "send-reply") {
        const input = btn.closest(".admin-msg-reply") && btn.closest(".admin-msg-reply").querySelector("[data-reply-input]");
        const reply = String((input && input.value) || "").trim();
        if (!reply) { showToast("متن جواب را بنویس", "error"); return; }
        await api(`/messages/${id}`, { method: "PATCH", auth: true, body: { reply } });
        showToast("جواب ثبت شد؛ کاربر آن را در صفحهٔ ارتباط با ما می‌بیند.");
        loadAdminMessages();
      } else if (btn.dataset.action === "clear-reply") {
        if (!confirm("جواب این پیام حذف شود؟")) return;
        await api(`/messages/${id}`, { method: "PATCH", auth: true, body: { reply: "" } });
        showToast("جواب حذف شد.");
        loadAdminMessages();
      } else if (btn.dataset.action === "delete-message") {
        if (!confirm("این پیام حذف شود؟ این عمل قابل برگشت نیست.")) return;
        await api(`/messages/${id}`, { method: "DELETE", auth: true });
        showToast("پیام حذف شد.");
        loadAdminMessages();
      }
    } catch (err) {
      showToast(err.message || "خطا در انجام عملیات");
    }
  });
});

function exitAdmin() {
  state.token = "";
  localStorage.removeItem("atomic_admin_token");
  $("#adminSection").hidden = true;
  $("#adminLoginBtn").hidden = false;
  const gate = document.getElementById("adminGate");
  if (gate) gate.hidden = false;
  showToast("از پنل مدیریت خارج شدید.");
  // برگرداندن دکمه کارت‌ها به حالت قبل (ثبت نام یا ارسال پاسخ)
  if (state.contests.length) renderPublicContests();
}

async function loadAdminContests() {
  const container = $("#adminContestsList");
  container.innerHTML = '<p style="color:var(--dim);font-size:.85rem">در حال بارگذاری...</p>';
  try {
    const data = await api("/contests", { auth: true });
    state.adminContests = data.contests || [];
    renderAdminContests();
  } catch (err) {
    container.innerHTML = `<p style="color:#ff8f80;font-size:.85rem">${escapeHtml(err.message)}</p>`;
  }
}

function renderAdminContests() {
  const container = $("#adminContestsList");
  if (!state.adminContests.length) {
    container.innerHTML = '<div class="empty-state"><h3>مسابقهای ثبت نشده است</h3><p>از تب «مسابقه جدید» اولین مسابقه را منتشر کنید.</p></div>';
    return;
  }

  container.innerHTML = state.adminContests.map((contest) => {
    const deadline = deadlineLabel(contest.deadline);
    const tags = String(contest.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean);
    return `
      <div class="admin-item">
        <div class="admin-item-head">
          <h4>${escapeHtml(contest.title)}</h4>
          <div class="badge ${contest.active ? difficultyClass(contest.difficulty) : "inactive"}">
            ${contest.active ? escapeHtml(contest.difficulty) : "غیرفعال"}
          </div>
        </div>
        <p>${escapeHtml(contest.description || "(بدون توضیحات متنی)")}</p>
        <div class="admin-item-meta">
          <span>📅 ${escapeHtml(deadline.text)}</span>
          <span>👥 ${contest.submission_count ?? 0} پاسخ</span>
          ${contest.code_block ? "<span>💻 کد مسابقه دارد</span>" : ""}
          ${tags.length ? `<span>🏷️ ${escapeHtml(tags.join(" · "))}</span>` : ""}
        </div>
        ${fileListHtml(contest.files)}
        <div class="item-actions">
          <button type="button" class="btn btn-ghost btn-small" data-action="edit-contest" data-id="${contest.id}">ویرایش</button>
          <button type="button" class="btn btn-ghost btn-small" data-action="toggle-active" data-id="${contest.id}" data-active="${contest.active ? "1" : "0"}">
            ${contest.active ? "غیرفعال کردن" : "فعال کردن"}
          </button>
          <button type="button" class="btn btn-danger-ghost btn-small" data-action="delete-contest" data-id="${contest.id}">حذف مسابقه</button>
        </div>

        <form class="edit-contest-form" data-id="${contest.id}" hidden style="margin-top:16px;border-top:1px solid var(--border-soft);padding-top:16px">
          <div class="form-grid">
            <div class="field"><label>عنوان</label><input name="title" maxlength="120" value="${escapeHtml(contest.title)}" required /></div>
            <div class="field"><label>سطح</label>
              <select name="difficulty">
                ${["آسان", "متوسط", "سخت"].map((level) => `<option value="${level}" ${contest.difficulty === level ? "selected" : ""}>${level}</option>`).join("")}
              </select>
            </div>
            <div class="field"><label>برچسبها</label><input name="tags" value="${escapeHtml(contest.tags || "")}" /></div>
            <div class="field deadline-field">
              <label>مهلت</label>
              <select name="deadline_preset" data-deadline-preset>${deadlinePresetOptions(contest.deadline ? "custom" : "")}</select>
              <div class="deadline-custom" ${contest.deadline ? "" : "hidden"}>
                ${jalaliGroupHtml(contest.deadline)}
              </div>
            </div>
            <div class="field full"><label>توضیحات</label><textarea name="description">${escapeHtml(contest.description || "")}</textarea></div>
            <div class="field full"><label>💻 کد مسابقه</label><textarea name="code_block" class="code-input" dir="ltr" spellcheck="false" autocomplete="off" rows="8">${escapeHtml(contest.code_block || "")}</textarea></div>
            ${contest.files.length ? `
              <div class="field full">
                <label>حذف فایلهای فعلی (علامت بزنید):</label>
                ${contest.files.map((file) => `
                  <label class="remove-file-row">
                    <input type="checkbox" name="remove_files" value="${file.id}" />
                    ${escapeHtml(file.original_name)}
                  </label>`).join("")}
              </div>` : ""}
            <div class="field full"><label>افزودن فایل جدید</label><input type="file" name="files" multiple /></div>
            <div class="field full checkbox-field">
              <input type="checkbox" name="active" id="edit-active-${contest.id}" ${contest.active ? "checked" : ""} />
              <label for="edit-active-${contest.id}">فعال باشد</label>
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary btn-small">ذخیره تغییرات</button>
            <button type="button" class="btn btn-ghost btn-small" data-action="cancel-edit">انصراف</button>
          </div>
        </form>
      </div>`;
  }).join("");

  initAllJalaliGroups(container);
}

async function loadSubmissions() {
  const container = $("#adminSubmissionsList");
  container.innerHTML = '<p style="color:var(--dim);font-size:.85rem">در حال بارگذاری...</p>';
  try {
    const data = await api("/submissions", { auth: true });
    // شناسه همیشه عدد باشد — Postgres شناسه را رشته برمی‌گرداند و مقایسهٔ === می‌شکست
    state.submissions = (data.submissions || []).map((s) => ({ ...s, id: Number(s.id) }));
    $("#submissionBadge").textContent = String(state.submissions.length);
    renderSubmissions();
  } catch (err) {
    container.innerHTML = `<p style="color:#ff8f80;font-size:.85rem">${escapeHtml(err.message)}</p>`;
  }
}

/* نام نمره‌گذار — در نظری که برای دانش‌آموز نمایش داده می‌شود */
const GRADER_NAME_KEY = "atomic_grader_name";
const GRADER_NAME_DEFAULT = "بهراد طالبی";
function graderName() {
  try {
    return (localStorage.getItem(GRADER_NAME_KEY) || "").trim() || GRADER_NAME_DEFAULT;
  } catch {
    return GRADER_NAME_DEFAULT;
  }
}

function renderSubmissions() {
  const container = $("#adminSubmissionsList");
  if (!state.submissions.length) {
    container.innerHTML = '<div class="empty-state"><h3>هنوز پاسخی ارسال نشده است</h3><p>پاسخهای شرکتکنندگان بلافاصله بعد از ارسال در اینجا ظاهر میشوند.</p></div>';
    return;
  }

  container.innerHTML = state.submissions.map((submission) => `
    <div class="submission-item compact">
      <div class="submission-head">
        <strong>👤 ${escapeHtml(submission.participant_name)}</strong>
        <span class="submission-badges">
          ${submission.ai_used ? '<span class="badge ai">🤖 هوش مصنوعی</span>' : ""}
          <span class="badge ${submission.reviewed ? "easy" : "medium"}">${submission.reviewed ? "بررسی شد" : "جدید"}</span>
          ${submission.score !== null && submission.score !== undefined
            ? `<span class="badge easy">نمره: ${Number(submission.score).toLocaleString("fa-IR")} از ۱۰۰</span>`
            : '<span class="badge inactive">بدون نمره</span>'}
        </span>
      </div>
      <p class="submission-ref">مسابقه: ${escapeHtml(submission.contest_title || "—")} — ${escapeHtml(formatDate(submission.created_at))}</p>
      ${(submission.school_name || submission.grade) ? `<p class="submission-ref">🏫 ${escapeHtml(submission.school_name || "—")} — پایه: ${escapeHtml(submission.grade || "—")}</p>` : ""}
      <div class="item-actions">
        <button type="button" class="btn btn-primary btn-small" data-action="view-submission" data-id="${submission.id}">👁 دیدن پاسخ (کد و توضیح)</button>
        ${submission.has_file ? `
        <button type="button" class="btn btn-ghost btn-small" data-action="download-submission" data-id="${submission.id}">
          📥 دانلود فایل: ${escapeHtml(submission.original_name || "پاسخ")}
        </button>` : ""}
        <button type="button" class="btn btn-ghost btn-small" data-action="review-submission" data-id="${submission.id}" data-reviewed="${submission.reviewed ? "1" : "0"}">
          ${submission.reviewed ? "لغو علامت بررسی" : "علامت بررسی شد"}
        </button>
        <button type="button" class="btn btn-ghost btn-small btn-ai ${submission.ai_used ? "btn-ai-on" : ""}" data-action="toggle-ai" data-id="${submission.id}" data-ai="${submission.ai_used ? "1" : "0"}" title="علامت‌گذاری پاسخی که با کمک هوش مصنوعی نوشته شده است">
          ${submission.ai_used ? "🤖 استفاده از هوش مصنوعی: بله" : "🤖 استفاده از هوش مصنوعی: خیر"}
        </button>
        <button type="button" class="btn btn-danger-ghost btn-small" data-action="delete-submission" data-id="${submission.id}">حذف پاسخ</button>
      </div>
    </div>`).join("");

  refreshSubmissionModal();
}

/* ------------------------- مودال جزئیات پاسخ (کد + توضیح) ------------------------- */
state.openSubmissionId = null;

function fillSubmissionModal(submission) {
  $("#subModalTitle").textContent = `پاسخ ${submission.participant_name || "شرکتکننده"}`;
  $("#subModalRef").textContent = `مسابقه: ${submission.contest_title || "—"} — ${formatDate(submission.created_at)}`;
  $("#subModalBody").innerHTML = `
    <div class="submission-badges" style="margin-bottom:12px">
      ${submission.ai_used ? '<span class="badge ai">🤖 هوش مصنوعی</span>' : ""}
      <span class="badge ${submission.reviewed ? "easy" : "medium"}">${submission.reviewed ? "بررسی شد" : "جدید"}</span>
      ${(submission.school_name || submission.grade) ? `<span class="badge inactive">🏫 ${escapeHtml(submission.school_name || "—")} — پایه: ${escapeHtml(submission.grade || "—")}</span>` : ""}
    </div>
    <div class="explanation-box">
      <span>توضیح شرکتکننده</span>
      <p>${escapeHtml(submission.explanation || "(توضیح متنی ثبت نشده است)")}</p>
    </div>
    ${submission.code ? `
    <div class="code-box">
      <span>💻 کد ارسالی شرکتکننده</span>
      <pre><code>${escapeHtml(submission.code)}</code></pre>
      <button type="button" class="btn btn-ghost btn-small" data-action="copy-submission-code" data-id="${submission.id}">📋 کپی کد</button>
    </div>` : '<p class="muted">کدی برای این پاسخ ثبت نشده است.</p>'}
    ${submission.has_file ? `
    <div class="item-actions" style="margin-top:10px">
      <button type="button" class="btn btn-ghost btn-small" data-action="download-submission" data-id="${submission.id}">
        📥 دانلود فایل: ${escapeHtml(submission.original_name || "پاسخ")}
      </button>
    </div>` : ""}
    <div class="grade-box" data-grade-id="${submission.id}">
      <label>🎯 نمره (از ۱۰۰)</label>
      <div class="grade-row">
        <input type="number" class="grade-input" min="0" max="100" step="1" placeholder="مثلاً ۸۵" value="${submission.score === null || submission.score === undefined ? "" : Number(submission.score)}" />
        <input type="text" class="feedback-input" placeholder="نظر و توضیح (در «پاسخ‌های من» دانش‌آموز دیده می‌شود)" value="${escapeHtml(submission.feedback || "")}" maxlength="2000" />
        <input type="text" class="grader-input" placeholder="نام شما (کنار نظر نمایش داده می‌شود)" value="${escapeHtml(submission.graded_by || graderName())}" maxlength="60" />
        <button type="button" class="btn btn-primary btn-small" data-action="grade-submission" data-id="${submission.id}">ثبت نمره</button>
      </div>
      ${submission.score !== null && submission.score !== undefined ? `<span class="badge easy grade-badge">نمره فعلی: ${Number(submission.score).toLocaleString("fa-IR")} از ۱۰۰${submission.graded_by ? ` • نظر ${escapeHtml(submission.graded_by)}` : ""}</span>` : '<span class="grade-badge grade-none">بدون نمره</span>'}
    </div>`;
}

function openSubmissionDetail(id) {
  const submission = state.submissions.find((item) => Number(item.id) === Number(id));
  if (!submission) return;
  state.openSubmissionId = id;
  fillSubmissionModal(submission);
  $("#submissionModal").hidden = false;
}

function closeSubmissionModal() {
  const modal = $("#submissionModal");
  if (modal) modal.hidden = true;
  state.openSubmissionId = null;
}

/* اگر مودال باز است و لیست تازه شد (نمره/حذف/بررسی)، محتوای مودال هم تازه شود */
function refreshSubmissionModal() {
  const modal = $("#submissionModal");
  if (!modal || modal.hidden || state.openSubmissionId === null) return;
  const submission = state.submissions.find((item) => Number(item.id) === Number(state.openSubmissionId));
  if (submission) fillSubmissionModal(submission);
  else closeSubmissionModal();
}

(function setupSubmissionModal() {
  document.addEventListener("DOMContentLoaded", () => {
    const modal = $("#submissionModal");
    if (!modal) return;
    modal.addEventListener("click", (e) => { if (e.target === modal) closeSubmissionModal(); });
    const closeBtn = $("#subModalClose");
    if (closeBtn) closeBtn.addEventListener("click", closeSubmissionModal);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.hidden) closeSubmissionModal();
    });
  });
})();

async function downloadSubmission(id) {
  const submission = state.submissions.find((item) => Number(item.id) === Number(id));
  try {
    const response = await fetch(`${API_BASE}/submissions/${id}/file`, {
      headers: { Authorization: `Bearer ${state.token}` },
    });
    if (!response.ok) throw new Error("دانلود فایل ممکن نشد");
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = submission?.original_name || "پاسخ";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    showToast(err.message, "error");
  }
}

/* ------------------------- پاسخهای خودم ------------------------- */

async function openMyAnswers() {
  const modal = $("#myAnswersModal");
  const container = $("#myAnswersList");
  modal.hidden = false;
  container.innerHTML = '<p style="color:var(--dim);font-size:.85rem">در حال بارگذاری...</p>';

  try {
    const data = await api("/submissions/mine", {
      method: "POST",
      body: { viewer_token: getViewerToken() },
      userAuth: true,
    });
    const answers = data.submissions || [];
    if (!answers.length) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>هنوز پاسخی از این مرورگر ارسال نشده است</h3>
          <p>بعد از ارسال پاسخ، وضعیت بررسی آن در همینجا نمایش داده میشود.</p>
        </div>`;
      return;
    }
    container.innerHTML = answers.map((answer) => `
      <div class="my-answer-item">
        <div class="submission-head">
          <strong>${escapeHtml(answer.contest_title || "مسابقه")}</strong>
          <span class="submission-badges">
            <span class="badge ${answer.ai_used ? "ai" : "inactive"}">${answer.ai_used ? "🤖 هوش مصنوعی: بله" : "🤖 هوش مصنوعی: خیر"}</span>
            <span class="badge ${answer.reviewed ? "easy" : "medium"}">
              ${answer.reviewed ? "✓ بررسی شد" : "⏳ در انتظار بررسی"}
            </span>
          </span>
        </div>
        <p class="my-answer-meta">${escapeHtml(formatDate(answer.created_at))} — ${escapeHtml(answer.participant_name)}</p>
        ${(answer.school_name || answer.grade) ? `<p class="my-answer-meta">🏫 ${escapeHtml(answer.school_name || "—")} — پایه: ${escapeHtml(answer.grade || "—")}</p>` : ""}
        ${answer.explanation ? `<div class="explanation-box"><span>توضیح ارسالی شما</span><p>${escapeHtml(answer.explanation)}</p></div>` : ""}
        ${answer.code ? `<div class="code-box"><span>💻 کد ارسالی شما</span><pre><code>${escapeHtml(answer.code)}</code></pre></div>` : ""}
        ${
          answer.score !== null && answer.score !== undefined
            ? `<div class="grade-result">
                <span class="grade-result-score">🎯 نمره شما: ${Number(answer.score).toLocaleString("fa-IR")} از ۱۰۰</span>
                ${
                  answer.feedback
                    ? `<p class="grade-result-feedback"><b>نظر ${escapeHtml(answer.graded_by || "مدیر سایت")}:</b> ${escapeHtml(answer.feedback)}</p>`
                    : `<p class="grade-result-feedback">نظری ثبت نشده است.</p>`
                }
              </div>`
            : `<p class="my-answer-meta grade-pending">⏳ هنوز نمره‌ای ثبت نشده است</p>`
        }
        ${answer.has_file ? `
          <button type="button" class="btn btn-ghost btn-small my-answer-file" data-action="download-my-answer" data-id="${answer.id}">
            📎 دانلود فایل من: ${escapeHtml(answer.file_name || "پاسخ")}
          </button>` : ""}
        <button type="button" class="btn btn-danger-ghost btn-small my-answer-delete" data-action="delete-my-answer" data-id="${answer.id}">
          🗑 حذف پاسخ من
        </button>
      </div>`).join("");
  } catch (err) {
    container.innerHTML = `<p style="color:#ff8f80;font-size:.85rem">${escapeHtml(err.message)}</p>`;
  }
}

async function downloadMyAnswer(id, button) {
  const originalButtonText = button.textContent;
  button.disabled = true;
  button.textContent = "در حال دانلود...";
  try {
    const response = await fetch(`${API_BASE}/submissions/${id}/my-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ viewer_token: getViewerToken() }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "دانلود فایل ممکن نشد");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const match = originalButtonText.match(/دانلود فایل من:\s*(.+)$/);
    link.href = url;
    link.download = match ? match[1].trim() : "پاسخ";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = originalButtonText;
  }
}

/* ------------------------- رویدادها ------------------------- */

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  const id = Number(button.dataset.id);

  if (action === "retry-load") {
    await boot();
    return;
  }

  if (action === "toggle-answer") {
    // کاربر عادی باید اول ثبت‌نام کند، ولی مدیر (معلم واردشده) می‌تواند مستقیم پاسخ بفرستد
    if (!canSubmitAnswers()) {
      showAccountModal();
      return;
    }
    // اگر توکن کاربر قدیمی/منقضی باشد، اینجا بررسی و در صورت نیاز پاک می‌شود
    if (!state.token && !state.currentUser && state.userToken) {
      await restoreUserSession();
      if (!state.userToken) {
        renderPublicContests();
        showAccountModal();
        return;
      }
    }
    const form = $(".answer-form", button.closest(".contest-card"));
    form.hidden = !form.hidden;
    const defaultLabel = canSubmitAnswers() ? "ارسال پاسخ" : "ثبت نام";
    button.textContent = form.hidden ? defaultLabel : "بستن فرم پاسخ";
    if (!form.hidden) {
      // همین لحظه‌ای که فرم باز می‌شود، بک‌اند را گرم می‌کنیم
      pingBackend(20000);
      // کاربر عادی فقط توضیح/فایل دارد؛ مدیر روی اولین فیلدش می‌نشیند
      const firstField = $(".answer-name", form) || $(".answer-text", form);
      if (firstField) firstField.focus();
    }
    return;
  }

  if (action === "close-answer") {
    const card = button.closest(".contest-card");
    $(".answer-form", card).hidden = true;
    const toggle = $('[data-action="toggle-answer"]', card);
    if (toggle) toggle.textContent = canSubmitAnswers() ? "ارسال پاسخ" : "ثبت نام";
    return;
  }

  if (action === "close-my-answers") {
    $("#myAnswersModal").hidden = true;
    return;
  }

  if (action === "open-description") {
    const card = button.closest(".contest-card");
    const contest = state.contests.find((item) => String(item.id) === String(card?.dataset.id));
    if (!contest) return;
    $("#descriptionModalTitle").textContent = contest.title;
    const tags = String(contest.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean);
    $("#descriptionModalMeta").textContent = [`سطح ${contest.difficulty}`, ...tags].join(" • ");
    $("#descriptionModalBody").innerHTML = descriptionParagraphs(contest.description)
      || "<p>برای این مسابقه توضیح متنی ثبت نشده است.</p>";
    $("#descriptionModal").hidden = false;
    return;
  }

  if (action === "close-description") {
    $("#descriptionModal").hidden = true;
    return;
  }

  if (action === "admin-login") {
    $("#loginModal").hidden = false;
    $("#loginPin").value = "";
    $("#loginError").textContent = "";
    $("#loginPin").focus();
    return;
  }

  if (action === "login-cancel") {
    $("#loginModal").hidden = true;
    return;
  }

  if (action === "admin-logout") {
    exitAdmin();
    return;
  }

  if (action === "edit-contest") {
    const form = $(`.edit-contest-form[data-id="${id}"]`);
    form.hidden = !form.hidden;
    return;
  }

  if (action === "cancel-edit") {
    button.closest(".edit-contest-form").hidden = true;
    return;
  }

  if (action === "toggle-active") {
    try {
      await api(`/contests/${id}`, {
        method: "PATCH",
        auth: true,
        body: { active: button.dataset.active === "1" ? "false" : "true" },
      });
      showToast("وضعیت مسابقه تغییر یافت.");
      await loadAdminContests();
      await loadContests();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "delete-contest") {
    if (!confirm("این مسابقه و تمام پاسخهای آن حذف میشود. ادامه میدهید؟")) return;
    try {
      await api(`/contests/${id}`, { method: "DELETE", auth: true });
      showToast("مسابقه حذف شد.");
      await loadAdminContests();
      await loadSubmissions();
      await loadContests();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "view-submission") {
    openSubmissionDetail(id);
    return;
  }

  if (action === "copy-submission-code") {
    const submission = state.submissions.find((item) => Number(item.id) === Number(id));
    if (!submission || !submission.code) return;
    try {
      await navigator.clipboard.writeText(submission.code);
      showToast("کد کپی شد ✅");
    } catch {
      showToast("کپی کد ممکن نشد؛ خودت متن را انتخاب کن", "error");
    }
    return;
  }

  if (action === "review-submission") {
    try {
      await api(`/submissions/${id}`, {
        method: "PATCH",
        auth: true,
        body: { reviewed: button.dataset.reviewed === "1" ? "false" : "true" },
      });
      await loadSubmissions();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "grade-submission") {
    const box = document.querySelector(`[data-grade-id="${id}"]`);
    const scoreValue = box ? box.querySelector(".grade-input").value.trim() : "";
    const feedbackValue = box ? box.querySelector(".feedback-input").value.trim() : "";
    const graderValue = box ? box.querySelector(".grader-input").value.trim() : "";
    const who = graderValue || graderName();
    try {
      localStorage.setItem(GRADER_NAME_KEY, who);
    } catch { /* حالت خصوصی مرورگر */ }
    const body = { feedback: feedbackValue, graded_by: who };
    if (scoreValue === "") {
      body.score = null;
    } else {
      const score = Number(scoreValue);
      if (!Number.isInteger(score) || score < 0 || score > 100) {
        showToast("نمره باید عدد صحیح بین ۰ تا ۱۰۰ باشد", "error");
        return;
      }
      body.score = score;
    }
    try {
      await api(`/submissions/${id}`, { method: "PATCH", auth: true, body });
      showToast(`نمره و نظر ثبت شد (${who}).`);
      await loadSubmissions();
      await loadOverallRanking();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "toggle-ai") {
    try {
      await api(`/submissions/${id}`, {
        method: "PATCH",
        auth: true,
        body: { ai_used: button.dataset.ai !== "1" },
      });
      await loadSubmissions();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "delete-submission") {
    if (!confirm("این پاسخ حذف میشود. ادامه میدهید؟")) return;
    try {
      await api(`/submissions/${id}`, { method: "DELETE", auth: true });
      showToast("پاسخ حذف شد.");
      await loadSubmissions();
      await loadAdminContests();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "rank-week-prev" || action === "rank-week-next" || action === "rank-week-current") {
    const base = $("#rankingWeek").value || currentWeekStart();
    const target = action === "rank-week-current"
      ? currentWeekStart()
      : shiftWeek(base, action === "rank-week-prev" ? -1 : 1);
    await loadRankingForAdmin(target);
    return;
  }

  if (action === "clear-ranking") {
    const week = $("#rankingWeek").value;
    if (!week) {
      showToast("اول تاریخ شروع هفته را مشخص کنید", "error");
      return;
    }
    if (!confirm("رتبهبندی این هفته حذف شود؟")) return;
    try {
      await api(`/rankings/${encodeURIComponent(week)}`, { method: "DELETE", auth: true });
      showToast("رتبهبندی حذف شد.");
      await loadRankingForAdmin();
      await loadRankingPublic();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "edit-announcement") {
    const item = state.announcements.find((a) => a.id === id);
    if (!item) return;
    $("#announcementId").value = String(item.id);
    $("#announcementTitle").value = item.title || "";
    $("#announcementBody").value = item.body || "";
    $("#announcementActive").checked = Boolean(item.active);
    $("#announcementSubmitBtn").textContent = "ذخیره تغییرات اعلامیه";
    $("#announcementCancelEditBtn").hidden = false;
    $("#announcementBody").focus();
    showTab("announcements");
    return;
  }

  if (action === "toggle-announcement") {
    try {
      await api(`/announcements/${id}`, {
        method: "PATCH",
        auth: true,
        body: { active: button.dataset.active !== "1" },
      });
      await loadAdminAnnouncements();
      await loadAnnouncementsPublic();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "delete-announcement") {
    if (!confirm("این اعلامیه حذف شود؟")) return;
    try {
      await api(`/announcements/${id}`, { method: "DELETE", auth: true });
      showToast("اعلامیه حذف شد.");
      resetAnnouncementForm();
      await loadAdminAnnouncements();
      await loadAnnouncementsPublic();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  /* ---------- مدیریت آموزش‌ها (دوره و درس) ---------- */
  if (action === "edit-course") {
    const course = (state.adminCourses || []).find((c) => c.id === id);
    if (!course) return;
    $("#courseId").value = String(course.id);
    $("#courseTitle").value = course.title || "";
    $("#courseCategory").value = course.category || "general";
    $("#courseEmoji").value = course.emoji || "";
    $("#courseImage").value = course.image || "";
    $("#courseDescription").value = course.description || "";
    $("#courseActive").checked = Boolean(course.active);
    $("#courseSubmitBtn").textContent = "ذخیره تغییرات دوره";
    $("#courseCancelEditBtn").hidden = false;
    const msg = $("#courseFormMessage");
    msg.textContent = "";
    msg.className = "form-message";
    $("#courseTitle").focus();
    $("#courseForm").scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  if (action === "toggle-course") {
    try {
      await api(`/courses/${id}`, {
        method: "PATCH",
        auth: true,
        body: { active: button.dataset.active !== "1" },
      });
      showToast("وضعیت دوره تغییر یافت.");
      await loadAdminCourses();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "delete-course") {
    if (!confirm("این دوره و تمام درس‌های آن حذف می‌شود. ادامه می‌دهید؟")) return;
    try {
      await api(`/courses/${id}`, { method: "DELETE", auth: true });
      showToast("دوره حذف شد.");
      resetCourseForm();
      await loadAdminCourses();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "toggle-lessons") {
    const panel = document.querySelector(`[data-course-lessons="${id}"]`);
    if (panel) panel.hidden = !panel.hidden;
    return;
  }

  if (action === "toggle-lesson") {
    const courseId = Number(button.dataset.course);
    try {
      await api(`/courses/${courseId}/lessons/${id}`, {
        method: "PATCH",
        auth: true,
        body: { active: button.dataset.active !== "1" },
      });
      showToast("وضعیت درس تغییر یافت.");
      await loadAdminCourses();
      reopenLessonsPanel(courseId);
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "edit-lesson") {
    const courseId = Number(button.dataset.course);
    const course = (state.adminCourses || []).find((c) => c.id === courseId);
    const lesson = course?.lessons?.find((l) => l.id === id);
    const form = document.querySelector(`.lesson-form[data-course="${courseId}"]`);
    if (!lesson || !form) return;
    form.lessonId.value = String(lesson.id);
    form.title.value = lesson.title || "";
    form.sortOrder.value = lesson.sortOrder ?? "";
    form.content.value = lesson.content || "";
    form.poster.value = lesson.poster || "";
    form.active.checked = Boolean(lesson.active);
    $('[data-submit-label]', form).textContent = "ذخیره تغییرات درس";
    $('[data-action="cancel-lesson-edit"]', form).hidden = false;
    $(".form-message", form).textContent = "";
    form.title.focus();
    form.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  if (action === "cancel-lesson-edit") {
    const form = button.closest(".lesson-form");
    resetLessonForm(form);
    return;
  }

  if (action === "delete-lesson") {
    const courseId = Number(button.dataset.course);
    if (!confirm("این درس حذف شود؟")) return;
    try {
      await api(`/courses/${courseId}/lessons/${id}`, { method: "DELETE", auth: true });
      showToast("درس حذف شد.");
      await loadAdminCourses();
      reopenLessonsPanel(courseId);
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (action === "delete-my-answer") {
    if (!confirm("این پاسخ برای همیشه حذف شود؟")) return;
    button.disabled = true;
    try {
      await api(`/submissions/${id}/mine`, {
        method: "DELETE",
        body: { viewer_token: getViewerToken() },
      });
      showToast("پاسخ شما حذف شد.");
      await openMyAnswers();
    } catch (err) {
      showToast(err.message, "error");
      button.disabled = false;
    }
    return;
  }

  if (action === "download-my-answer") {
    await downloadMyAnswer(id, button);
    return;
  }

  if (action === "download-submission") {
    await downloadSubmission(id);
  }
});

document.addEventListener("change", (event) => {
  const preset = event.target.closest?.("select[data-deadline-preset]");
  if (preset) {
    const field = preset.closest(".deadline-field") || preset.closest(".field");
    const custom = field?.querySelector(".deadline-custom");
    if (!custom) return;
    const show = preset.value === "custom";
    custom.hidden = !show;
    if (show) initJalaliGroup(custom.querySelector("[data-jalali]"));
    return;
  }

  const jalaliSelect = event.target.closest?.("[data-jalali] select");
  if (jalaliSelect) {
    refreshJalaliDays(jalaliSelect.closest("[data-jalali]"));
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target;

  if (form.id === "registerForm") {
    event.preventDefault();
    const button = $("#registerSubmitBtn");
    const error = $("#registerError");
    error.textContent = "";
    button.disabled = true; button.textContent = "در حال ثبت‌نام...";
    try {
      const data = await api("/users/register", { method: "POST", body: {
        fullName: $("#regFullName").value.trim(), school: $("#regSchool").value.trim(),
        grade: $("#regGrade").value, mobile: $("#regMobile").value.trim(), password: $("#regPassword").value,
      }});
      state.userToken = data.token;
      localStorage.setItem("atomic_user_token", data.token);
      state.currentUser = data.user;
      $("#regPassword").value = "";
      await restoreUserSession();
      renderPublicContests();
      showToast("ثبت‌نام با موفقیت انجام شد.");
    } catch (err) { error.textContent = err.message; }
    finally { button.disabled = false; button.textContent = "ثبت‌نام و ورود به حساب"; }
    return;
  }

  if (form.matches(".answer-form")) {
    event.preventDefault();
    await submitAnswer(form);
    return;
  }

  if (form.id === "loginForm") {
    event.preventDefault();
    const errorElement = $("#loginError");
    errorElement.textContent = "";
    try {
      const data = await api("/auth/teacher-login", {
        method: "POST",
        body: { pin: $("#loginPin").value.trim() },
      });
      state.token = data.token;
      localStorage.setItem("atomic_admin_token", data.token);
      $("#loginModal").hidden = true;
      enterAdmin();
      showToast("خوش آمدید، پنل مدیریت آماده است.");
    } catch (err) {
      errorElement.textContent = err.message;
    }
    return;
  }

  if (form.id === "contestForm") {
    event.preventDefault();
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    button.textContent = "در حال انتشار...";

    const formData = new FormData();
    formData.append("title", $("#contestTitle").value.trim());
    formData.append("description", $("#contestDescription").value.trim());
    formData.append("code_block", $("#contestCode").value.replace(/\r\n/g, "\n"));
    formData.append("difficulty", $("#contestDifficulty").value);
    formData.append("tags", $("#contestTags").value.trim());
    formData.append("deadline", resolveDeadline(form, $("#contestDeadlinePreset").value));
    formData.append("active", $("#contestActive").checked ? "true" : "false");
    Array.from($("#contestFiles").files).forEach((file) => formData.append("files", file));

    try {
      await api("/contests", { method: "POST", auth: true, body: formData });
      form.reset();
      $("#contestActive").checked = true;
      $(".deadline-custom", form).hidden = true;
      initJalaliGroup($("[data-jalali]", form), true);
      showToast("مسابقه منتشر شد و در صفحه اول قابل مشاهده است.");
      await loadAdminContests();
      await loadContests();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      button.disabled = false;
      button.textContent = "انتشار مسابقه";
    }
    return;
  }

  if (form.id === "announcementForm") {
    event.preventDefault();
    const id = Number($("#announcementId").value);
    const msg = $("#announcementFormMessage");
    const button = $("#announcementSubmitBtn");
    msg.textContent = "";
    msg.className = "form-message";
    button.disabled = true;
    button.textContent = "در حال ذخیره...";
    try {
      const payload = {
        title: $("#announcementTitle").value.trim(),
        body: $("#announcementBody").value.trim(),
        active: $("#announcementActive").checked,
      };
      if (id) {
        await api(`/announcements/${id}`, { method: "PATCH", auth: true, body: payload });
        showToast("اعلامیه ویرایش شد.");
      } else {
        await api("/announcements", { method: "POST", auth: true, body: payload });
        showToast("اعلامیه منتشر شد.");
      }
      resetAnnouncementForm();
      await loadAdminAnnouncements();
      await loadAnnouncementsPublic();
    } catch (err) {
      msg.textContent = err.message;
      msg.className = "form-message error";
    } finally {
      button.disabled = false;
      button.textContent = $("#announcementId").value ? "ذخیره تغییرات اعلامیه" : "انتشار اعلامیه";
    }
    return;
  }

  if (form.id === "courseForm") {
    event.preventDefault();
    const id = Number($("#courseId").value);
    const msg = $("#courseFormMessage");
    const button = $("#courseSubmitBtn");
    msg.textContent = "";
    msg.className = "form-message";
    button.disabled = true;
    button.textContent = "در حال ذخیره...";
    try {
      const payload = {
        title: $("#courseTitle").value.trim(),
        description: $("#courseDescription").value.trim(),
        category: $("#courseCategory").value,
        emoji: $("#courseEmoji").value.trim() || "📚",
        image: $("#courseImage").value.trim(),
        active: $("#courseActive").checked,
      };
      if (id) {
        await api(`/courses/${id}`, { method: "PATCH", auth: true, body: payload });
        showToast("دوره ویرایش شد.");
      } else {
        await api("/courses", { method: "POST", auth: true, body: payload });
        showToast("دوره منتشر شد؛ حالا درس‌هایش را اضافه کنید.");
      }
      resetCourseForm();
      await loadAdminCourses();
    } catch (err) {
      msg.textContent = err.message;
      msg.className = "form-message error";
    } finally {
      button.disabled = false;
      button.textContent = $("#courseId").value ? "ذخیره تغییرات دوره" : "انتشار دوره";
    }
    return;
  }

  if (form.matches(".lesson-form")) {
    event.preventDefault();
    const courseId = Number(form.dataset.course);
    const lessonId = Number(form.lessonId.value);
    const msg = $(".form-message", form);
    const button = $('[data-submit-label]', form);
    msg.textContent = "";
    msg.className = "form-message";
    button.disabled = true;
    button.textContent = "در حال ذخیره...";
    try {
      const payload = {
        title: form.title.value.trim(),
        content: form.content.value,
        poster: form.poster.value.trim(),
        active: form.active.checked,
      };
      const sortValue = form.sortOrder.value;
      if (sortValue !== "") payload.sortOrder = Number(sortValue);
      if (lessonId) {
        await api(`/courses/${courseId}/lessons/${lessonId}`, { method: "PATCH", auth: true, body: payload });
        showToast("درس ویرایش شد.");
      } else {
        await api(`/courses/${courseId}/lessons`, { method: "POST", auth: true, body: payload });
        showToast("درس اضافه شد.");
      }
      await loadAdminCourses();
      reopenLessonsPanel(courseId);
    } catch (err) {
      msg.textContent = err.message;
      msg.className = "form-message error";
    } finally {
      button.disabled = false;
      button.textContent = lessonId ? "ذخیره تغییرات درس" : "افزودن درس";
    }
    return;
  }

  if (form.id === "rankingForm") {
    event.preventDefault();
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    button.textContent = "در حال ذخیره...";
    try {
      await api("/rankings", {
        method: "POST",
        auth: true,
        body: {
          week_start: $("#rankingWeek").value,
          contest_id: $("#rankingContest").value || null,
          first_name: $("#rank1Name").value.trim(),
          first_note: $("#rank1Note").value.trim(),
          second_name: $("#rank2Name").value.trim(),
          second_note: $("#rank2Note").value.trim(),
          third_name: $("#rank3Name").value.trim(),
          third_note: $("#rank3Note").value.trim(),
        },
      });
      showToast("رتبهبندی هفتگی منتشر شد.");
      await loadRankingForAdmin();
      await loadRankingPublic();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      button.disabled = false;
      button.textContent = "ذخیره و انتشار رتبهبندی";
    }
    return;
  }

  if (form.matches(".edit-contest-form")) {
    event.preventDefault();
    const formData = new FormData();
    formData.append("title", $('[name="title"]', form).value.trim());
    formData.append("description", $('[name="description"]', form).value.trim());
    formData.append("code_block", $('[name="code_block"]', form).value.replace(/\r\n/g, "\n"));
    formData.append("difficulty", $('[name="difficulty"]', form).value);
    formData.append("tags", $('[name="tags"]', form).value.trim());
    formData.append("deadline", resolveDeadline(form, $('[name="deadline_preset"]', form).value));
    formData.append("active", $('[name="active"]', form).checked ? "true" : "false");

    const removed = $$('[name="remove_files"]:checked', form).map((checkbox) => Number(checkbox.value));
    formData.append("remove_files", JSON.stringify(removed));
    $$('[name="files"]', form).forEach((input) => {
      Array.from(input.files).forEach((file) => formData.append("files", file));
    });

    try {
      await api(`/contests/${form.dataset.id}`, { method: "PATCH", auth: true, body: formData });
      showToast("تغییرات ذخیره شد.");
      await loadAdminContests();
      await loadContests();
    } catch (err) {
      showToast(err.message, "error");
    }
  }
});

/* header dropdown menus */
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
  // دو فریم تا مرورگر حالت بسته را ثبت کند و ترنزیشن باز شدن اجرا شود
  requestAnimationFrame(() => {
    requestAnimationFrame(() => menu.classList.add("is-open"));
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

$("#refreshBtn").addEventListener("click", () => boot());
$("#myAnswersNavBtn").addEventListener("click", openMyAnswers);
// دکمهٔ مستقل «پاسخ‌های من» در موبایل (کنار دکمهٔ منو)
const myAnswersMobileBtn = $("#myAnswersMobileBtn");
if (myAnswersMobileBtn) myAnswersMobileBtn.addEventListener("click", openMyAnswers);
// درون مodal حساب: اول حساب بسته می‌شود، بعد «پاسخ‌های من» باز می‌شود
const accountMyAnswersBtn = $("#accountMyAnswersBtn");
if (accountMyAnswersBtn) {
  accountMyAnswersBtn.addEventListener("click", () => {
    $("#accountModal").hidden = true;
    openMyAnswers();
  });
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) pingBackend(20000);
});
$("#myAnswersModal").addEventListener("click", (event) => {
  if (event.target.id === "myAnswersModal") $("#myAnswersModal").hidden = true;
});
$("#descriptionModal").addEventListener("click", (event) => {
  if (event.target.id === "descriptionModal") $("#descriptionModal").hidden = true;
});
$("#accountBtn").addEventListener("click", showAccountModal);


/* ---------------- منوی موبایل (هدر ☰ فقط در موبایل) ---------------- */
(function setupMobileMenu() {
  const burger = $("#navBurger");
  const menu = $("#mobileMenu");
  const header = document.querySelector(".site-header");
  if (!isReal("#navBurger") || !isReal("#mobileMenu")) return;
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
    burger.setAttribute("aria-label", "باز کردن منو");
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
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      finishClose();
    };
    menu.addEventListener("transitionend", onEnd);
    closeTimer = setTimeout(() => { finishClose(); closeTimer = null; }, 320);
  };

  const open = () => {
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    if (header) menu.style.top = `${Math.max(0, header.getBoundingClientRect().bottom)}px`;
    menu.hidden = false;
    menu.classList.remove("is-closing");
    // دو فریم تا حالت اولیه ثبت شود و ترنزیشن باز شدن دیده شود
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

  // آیتم‌های اکشن، همان دکمه‌های هدر دسکتاپ را فعال می‌کنند
  const actionMap = {
    "my-answers": "#myAnswersNavBtn",
    refresh: "#refreshBtn",
    account: "#accountBtn",
    admin: "#headerLoginBtn",
  };

  menu.addEventListener("click", (event) => {
    const action = event.target.closest("[data-mobile-action]");
    if (action) {
      const selector = actionMap[action.dataset.mobileAction];
      const target = selector ? $(selector) : null;
      close();
      // کمی تاخیر تا انیمیشن بسته شدن دیده شود
      setTimeout(() => { if (target) target.click(); }, 140);
      return;
    }
    // لینک‌های اسکرولی خودشان منو را می‌بندند
    if (event.target.closest("a")) close();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.classList.contains("is-open")) close();
  });
  window.addEventListener("resize", () => {
    // اگر کاربر از موبایل به لپ‌تاپ رفت، منو جمع شود
    if (window.innerWidth > 760 && (menu.classList.contains("is-open") || !menu.hidden)) close(true);
  });
})();
$("#accountCloseBtn").addEventListener("click", () => $("#accountModal").hidden = true);
$("#accountModal").addEventListener("click", (event) => { if (event.target.id === "accountModal") $("#accountModal").hidden = true; });
$("#deleteAccountBtn").addEventListener("click", async () => {
  if (!confirm("حساب کاربری و اطلاعات ثبت‌نامی شما برای همیشه حذف شود؟")) return;
  try {
    await api("/users/me", { method: "DELETE", userAuth: true });
    state.userToken = ""; state.currentUser = null;
    localStorage.removeItem("atomic_user_token");
    $("#accountModal").hidden = true;
    showToast("حساب کاربری حذف شد.");
    // دکمهٔ کارت‌های مسابقه به «ثبت نام» برگردد
    if (state.contests.length) renderPublicContests();
  } catch (err) { showToast(err.message, "error"); }
});
$("#adminLoginBtn").addEventListener("click", () => $("#loginModal").hidden = false);
const headerLoginBtn = document.getElementById("headerLoginBtn");
if (headerLoginBtn) headerLoginBtn.addEventListener("click", () => { $("#loginModal").hidden = false; });
$("#adminLogoutBtn").addEventListener("click", exitAdmin);
$("#loginCancelBtn").addEventListener("click", () => $("#loginModal").hidden = true);
const annCancel = document.getElementById("announcementCancelEditBtn");
if (annCancel) annCancel.addEventListener("click", resetAnnouncementForm);
const courseCancel = document.getElementById("courseCancelEditBtn");
if (courseCancel) courseCancel.addEventListener("click", resetCourseForm);
$$(".admin-tabs button, .admin-side [data-tab]").forEach((button) => {
  button.addEventListener("click", () => showTab(button.dataset.tab));
});

async function restoreAdminSession() {
  let rejected = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await api("/auth/verify", { auth: true });
      enterAdmin();
      return;
    } catch (err) {
      rejected = err.status === 401 || err.status === 403;
      if (rejected) break;
      // خطای شبکه یا بیدار شدن دیتابیس؛ توکن را پاک نمی‌کنیم و دوباره تلاش می‌کنیم
      if (attempt < 2) await delay(1500 * (attempt + 1));
    }
  }
  if (rejected) {
    state.token = "";
    localStorage.removeItem("atomic_admin_token");
  }
}

async function init() {
  initAllJalaliGroups();
  setupScrollReveal();
  await boot();
  setupScrollReveal();
  if (state.token) await restoreAdminSession();
  if (state.userToken) await restoreUserSession();
}

init();

// build refresh: forces GitHub Pages to redeploy assets/app.js
