// routes/auth.js — ورود مدیر با کد PIN (کد توی مرورگر ذخیره نمیشود)
const express = require("express");
const jwt = require("jsonwebtoken");
const { requireTeacher } = require("../middleware/auth");

const router = express.Router();
const TEACHER_PIN = process.env.TEACHER_PIN;

// جلوگیری ساده از حدس زدن مکرر کد
const attempts = new Map();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 60_000;

function tooManyAttempts(ip) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || now - entry.start > WINDOW_MS) {
    attempts.set(ip, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

router.post("/teacher-login", (req, res) => {
  const { pin } = req.body || {};

  if (!pin) {
    return res.status(400).json({ error: "کد ورود را وارد کنید" });
  }
  if (tooManyAttempts(req.ip || "unknown")) {
    return res.status(429).json({ error: "تلاش زیاد بود، یک دقیقه بعد دوباره تلاش کنید" });
  }
  if (pin !== TEACHER_PIN) {
    return res.status(401).json({ error: "کد وارد شده اشتباه است" });
  }

  const token = jwt.sign({ role: "teacher" }, process.env.JWT_SECRET, { expiresIn: "7d" });
  res.json({ token });
});

// GET /api/auth/verify — بررسی معتبر بودن توکن ذخیرهشده در مرورگر
router.get("/verify", requireTeacher, (req, res) => res.json({ ok: true }));

module.exports = router;
