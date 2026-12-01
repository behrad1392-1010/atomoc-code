// rateLimit.js — جلوگیری از ارسالهای مکرر و کرم زدن سرور
function createLimiter({ max, windowMs, message }) {
  const hits = new Map();

  return function limiter(req, res, next) {
    const key = req.ip || "unknown";
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || now - entry.start > windowMs) {
      entry = { start: now, count: 0 };
      hits.set(key, entry);
    }
    // جلوگیری از بزرگ شدن بیش از حد آدرسهای قدیمی
    if (hits.size > 1000) {
      for (const [savedKey, saved] of hits) {
        if (now - saved.start > windowMs) hits.delete(savedKey);
      }
    }
    entry.count += 1;

    if (entry.count > max) {
      const seconds = Math.ceil((entry.start + windowMs - now) / 1000);
      return res.status(429).json({
        error: `${message} — لطفاً ${seconds} ثانیه بعد دوباره تلاش کنید`,
      });
    }
    next();
  };
}

module.exports = { createLimiter };
