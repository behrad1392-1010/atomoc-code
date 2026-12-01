// config.js — تنظیمات اتصال سایت به بکاند
// در دیپلوی معمولی بکاند همان index.html را هم سرو میکند، پس خالی بماند.
// فقط وقتی بکاند را روی دامنه جداگانه میگذارید، BACKEND_ORIGIN را به آن آدرس بدهید.
const BACKEND_ORIGIN = ""; // مثال: "https://api.your-domain.com"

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
