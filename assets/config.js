// config.js — تنظیمات اتصال سایت به بک‌اند
// روی Render، خودِ بک‌اند همین صفحه را سرو می‌کند؛ پس آدرس نسبی کافی است.
// روی GitHub Pages فقط فایل‌های سایت سرو می‌شوند و باید به بک‌اند Render وصل شویم.
const RENDER_BACKEND = "https://atomoc-contests.onrender.com";
const IS_STATIC_HOST = location.hostname.endsWith("github.io");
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
