// routes/messages.js — پیام‌های «ارتباط با ما» (بازدیدکننده ارسال می‌کند، مدیر در پنل می‌بیند)
const express = require("express");
const { db } = require("../db");
const { requireTeacher } = require("../middleware/auth");
const { createLimiter } = require("../rateLimit");

const router = express.Router();

// جلوگیری از اسپم: هر IP در هر ۱۰ دقیقه حداکثر ۵ پیام
const sendLimiter = createLimiter({
  max: 5,
  windowMs: 10 * 60 * 1000,
  message: "تعداد پیام‌های ارسال‌شده زیاد شد",
});

function clean(value, max = 2000) {
  return String(value ?? "").trim().slice(0, max);
}

function shape(row) {
  return {
    id: Number(row.id),
    name: row.name,
    contact: row.contact,
    subject: row.subject,
    body: row.body,
    is_read: Boolean(row.is_read),
    created_at: row.created_at,
  };
}

// POST /api/messages — عمومی: ثبت پیام جدید از صفحهٔ ارتباط با ما
router.post("/", sendLimiter, async (req, res) => {
  const name = clean(req.body.name, 120);
  const contact = clean(req.body.contact, 200);
  const subject = clean(req.body.subject, 160);
  const body = clean(req.body.body, 5000);

  if (!name) return res.status(400).json({ error: "نام و نام خانوادگی الزامی است" });
  if (!contact) return res.status(400).json({ error: "ایمیل یا شمارهٔ تماس برای پاسخ لازم است" });
  if (!body) return res.status(400).json({ error: "متن پیام الزامی است" });

  try {
    // is_read عمداً در INSERT نمی‌آید تا مقدار پیش‌فرض هر دو دیتابیس (0 / FALSE) اعمال شود
    const result = await db.run(
      `INSERT INTO contact_messages (name, contact, subject, body, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [name, contact, subject, body, new Date().toISOString()]
    );
    res.status(201).json({ ok: true, id: result.lastInsertRowid });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ذخیره پیام؛ لطفاً دوباره تلاش کنید" });
  }
});

// GET /api/messages — فقط مدیر: لیست همهٔ پیام‌ها (جدیدترین اول)
router.get("/", requireTeacher, async (req, res) => {
  try {
    const rows = await db.all(
      "SELECT * FROM contact_messages ORDER BY created_at DESC, id DESC"
    );
    res.json({ messages: rows.map(shape) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت پیام‌ها" });
  }
});

// PATCH /api/messages/:id — فقط مدیر: علامت‌گذاری خوانده/خوانده‌نشده
router.patch("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT id FROM contact_messages WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "پیام پیدا نشد" });

  const isRead = req.body && (req.body.is_read === true || req.body.is_read === 1 || req.body.is_read === "1");
  try {
    // 1/0 هم در SQLite (عدد) و هم در Postgres (boolean از متن '1'/'0') پذیرفته می‌شود
    await db.run("UPDATE contact_messages SET is_read = ? WHERE id = ?", [isRead ? 1 : 0, id]);
    const row = await db.get("SELECT * FROM contact_messages WHERE id = ?", [id]);
    res.json({ message: shape(row) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در بروزرسانی پیام" });
  }
});

// DELETE /api/messages/:id — فقط مدیر: حذف پیام
router.delete("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT id FROM contact_messages WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "پیام پیدا نشد" });

  try {
    await db.run("DELETE FROM contact_messages WHERE id = ?", [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در حذف پیام" });
  }
});

module.exports = router;
