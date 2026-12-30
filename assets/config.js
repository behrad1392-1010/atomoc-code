// config.js — تنظیمات اتصال سایت به بک‌اند
// روی Render، خودِ بک‌اند همین صفحه را سرو می‌کند؛ پس آدرس نسبی کافی است.
// روی GitHub Pages فقط فایل‌های سایت سرو می‌شوند و باید به بک‌اند Render وصل شویم.
const RENDER_BACKEND = "https://atomoc-contests.onrender.com";
// میزبان‌های فایل-محور: فقط فایل‌های سایت را سرو می‌کنند و API ندارند
const STATIC_HOST_SUFFIXES = ["github.io", "gerdoo.app", "gerdoo.cloud"];
const IS_STATIC_HOST = STATIC_HOST_SUFFIXES.some((suffix) => location.hostname.endsWith(suffix));
const BACKEND_ORIGIN = IS_STATIC_HOST ? RENDER_BACKEND : "";

const API_BASE = BACKEND_ORIGIN
  ? `${BACKEND_ORIGIN}/api`
  : location.protocol === "file:"
    ? "http://localhost:4000/api"
    : `${location.origin}/api`;

const FILES_BASE = BACKEND_ORIGIN
  ? `${BACKEND_ORIGIN}/files/contests`
  : location.protocol === "file:"
    ? "http://localhost:4000/files/contests"
    : `${location.origin}/files/contests`;

/* --- گرم نگه داشتن بک‌اند و دیتابیس برای کاربر عادی ---
   هر ۳ دقیقه یک درخواست سبک می‌فرستد تا بعد از پایان ثانیه‌شمار،
   ارسال پاسخ و «پاسخ‌های من» بدون معطلی انجام شود. */
(function () {
  const KEEP_ALIVE_INTERVAL = 3 * 60 * 1000;
  function warmBackend() {
    fetch(`${API_BASE}/health`, { cache: "no-store" }).catch(() => {});
  }
  setInterval(warmBackend, KEEP_ALIVE_INTERVAL);
  window.__atomicWarmStarted = true;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) warmBackend();
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest('[data-action="toggle-answer"], #myAnswersBtn')) {
      warmBackend();
    }
  }, true);
})();
