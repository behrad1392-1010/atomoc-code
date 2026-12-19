// ثبت‌نام کاربران و مدیریت حساب شخصی
const express = require("express");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const { promisify } = require("node:util");
const { db } = require("../db");
const { requireTeacher, requireUser } = require("../middleware/auth");
const router = express.Router();
const scrypt = promisify(crypto.scrypt);

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64);
  return `${salt}:${derived.toString("hex")}`;
}
async function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const actual = await scrypt(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// شمارش عمومی کاربران ثبت‌نامی (برای داشبورد)
router.get("/count", async (req, res, next) => {
  try {
    const row = await db.get("SELECT COUNT(*) AS count FROM users");
    res.json({ count: Number(row?.count || row?.["COUNT(*)"] || 0) });
  } catch (err) { next(err); }
});

router.post("/register", async (req, res, next) => {
  try {
    const fullName = String(req.body?.fullName || "").trim();
    const school = String(req.body?.school || "").trim();
    const grade = String(req.body?.grade || "").trim();
    const mobile = String(req.body?.mobile || "").trim();
    const password = String(req.body?.password || "");
    if (!fullName || !school || !grade || !password) return res.status(400).json({ error: "لطفا تمام فیلدهای ستاره‌دار را تکمیل کنید" });
    if (fullName.length > 100 || school.length > 120 || grade.length > 40 || mobile.length > 20) return res.status(400).json({ error: "طول یکی از اطلاعات واردشده بیش از حد مجاز است" });
    // نام و مدرسه فقط حروف (فارسی/لاتین)، نشانه‌گذاری، رقم و فاصله — برای لیست‌های تمیز مدیر
    const identityPattern = /^[\p{L}\p{M}\p{N}\s\-'.]{2,}$/u;
    if (!identityPattern.test(fullName)) return res.status(400).json({ error: "نام و فامیل باید فقط شامل حروف، رقم و فاصله باشد" });
    if (!identityPattern.test(school)) return res.status(400).json({ error: "نام مدرسه باید فقط شامل حروف، رقم و فاصله باشد" });
    if (password.length < 8) return res.status(400).json({ error: "رمز عبور باید حداقل ۸ کاراکتر باشد" });
    const passwordHash = await hashPassword(password);
    const result = await db.run(
      "INSERT INTO users (full_name, school, grade, mobile, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [fullName, school, grade, mobile || null, passwordHash, new Date().toISOString()]
    );
    const token = jwt.sign({ role: "user", userId: result.lastInsertRowid }, process.env.JWT_SECRET, { expiresIn: "10y" });
    res.status(201).json({ token, user: { id: result.lastInsertRowid, fullName, school, grade, mobile } });
  } catch (err) { next(err); }
});

router.get("/me", requireUser, async (req, res, next) => {
  try {
    // در Postgres نام ستون به‌صورت lowercase برمی‌گردد؛ به همین دلیل alias نمی‌زنیم و خودمان نگاشت می‌کنیم
    const row = await db.get("SELECT id, full_name, school, grade, mobile FROM users WHERE id = ?", [req.userId]);
    if (!row) return res.status(404).json({ error: "حساب کاربری پیدا نشد" });
    res.json({ user: { id: row.id, fullName: row.full_name, school: row.school, grade: row.grade, mobile: row.mobile } });
  } catch (err) { next(err); }
});

router.delete("/me", requireUser, async (req, res, next) => {
  try {
    await db.run("DELETE FROM users WHERE id = ?", [req.userId]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.delete("/admin/:id", requireTeacher, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: "شناسه نامعتبر است." });
    const user = await db.get("SELECT id FROM users WHERE id = ?", [id]);
    if (!user) return res.status(404).json({ error: "کاربر پیدا نشد." });
    await db.run("DELETE FROM users WHERE id = ?", [id]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.get("/admin", requireTeacher, async (req, res, next) => {
  try {
    const rows = await db.all("SELECT id, full_name, school, grade, mobile, created_at FROM users ORDER BY id DESC");
    // نگاشت صریح در جاوااسکریپت تا خروجی در SQLite و Postgres یکسان باشد
    const users = rows.map((row) => ({
      id: row.id,
      fullName: row.full_name,
      school: row.school,
      grade: row.grade,
      mobile: row.mobile,
      createdAt: row.created_at,
    }));
    res.json({ count: users.length, users });
  } catch (err) { next(err); }
});

module.exports = router;
