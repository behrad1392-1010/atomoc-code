// routes/messages.js — پیام‌های «ارتباط با ما»
// ارسال: فقط کاربر ثبت‌نام‌شده (نام از حساب خودش خوانده می‌شود)
// خواندن لیست/پاسخ/حذف: فقط مدیر — پاسخ مدیر در صفحهٔ ارتباط با ما برای فرستنده نمایش داده می‌شود
const express = require("express");
const { db } = require("../db");
const { requireTeacher, requireUser } = require("../middleware/auth");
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

// اطلاعات حساب فرستنده همراه پیام (برای نمایش هویت واقعی به مدیر)
const SELECT_WITH_ACCOUNT = `
  SELECT cm.*, u.full_name AS account_name, u.school AS account_school
  FROM contact_messages cm
  LEFT JOIN users u ON u.id = cm.user_id
`;

function shape(row) {
  return {
    id: Number(row.id),
    name: row.name,
    contact: row.contact,
    subject: row.subject,
    body: row.body,
    is_read: Boolean(row.is_read),
    created_at: row.created_at,
    user_id: row.user_id === null || row.user_id === undefined ? null : Number(row.user_id),
    reply: row.reply || "",
    replied_at: row.replied_at || null,
    account_name: row.account_name || null,
    account_school: row.account_school || null,
  };
}

// POST /api/messages — فقط کاربر ثبت‌نام‌شده؛ نام و مدرسه از حساب خودش می‌آید
router.post("/", requireUser, sendLimiter, async (req, res) => {
  const subject = clean(req.body.subject, 160);
  const body = clean(req.body.body, 5000);
  const providedContact = clean(req.body.contact, 200); // فقط اگر کاربر شمارهٔ تماس در حساب ندارد

  if (!body) return res.status(400).json({ error: "متن پیام الزامی است" });

  try {
    const user = await db.get("SELECT id, full_name, school, mobile FROM users WHERE id = ?", [req.userId]);
    if (!user) return res.status(401).json({ error: "حساب شما پیدا نشد؛ دوباره ثبت‌نام کنید" });

    const name = clean(user.full_name, 120) || "کاربر اتم کد";
    const contact = clean(user.mobile, 200) || providedContact || "";

    // is_read عمداً در INSERT نمی‌آید تا مقدار پیش‌فرض هر دو دیتابیس (0 / FALSE) اعمال شود
    const result = await db.run(
      `INSERT INTO contact_messages (name, contact, subject, body, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name, contact, subject, body, user.id, new Date().toISOString()]
    );
    res.status(201).json({ ok: true, id: result.lastInsertRowid });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ذخیره پیام؛ لطفاً دوباره تلاش کنید" });
  }
});

// GET /api/messages/mine — کاربر ثبت‌نام‌شده: پیام‌های خودش + پاسخ مدیر
// (قبل از GET / قرار دارد تا با مسیر /:id اشتباه گرفته نشود)
router.get("/mine", requireUser, async (req, res) => {
  try {
    const rows = await db.all(
      `${SELECT_WITH_ACCOUNT} WHERE cm.user_id = ? ORDER BY cm.created_at DESC, cm.id DESC`,
      [req.userId]
    );
    res.json({ messages: rows.map(shape) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت پیام‌ها" });
  }
});

// GET /api/messages — فقط مدیر: لیست همهٔ پیام‌ها (جدیدترین اول)
router.get("/", requireTeacher, async (req, res) => {
  try {
    const rows = await db.all(`${SELECT_WITH_ACCOUNT} ORDER BY cm.created_at DESC, cm.id DESC`);
    res.json({ messages: rows.map(shape) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت پیام‌ها" });
  }
});

// PATCH /api/messages/:id — فقط مدیر: خوانده/خوانده‌نشده یا نوشتن/ویرایش پاسخ
router.patch("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT id FROM contact_messages WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "پیام پیدا نشد" });

  const body = req.body || {};
  const updates = [];
  const params = [];

  if (Object.prototype.hasOwnProperty.call(body, "is_read")) {
    const isRead = body.is_read === true || body.is_read === 1 || body.is_read === "1";
    // 1/0 هم در SQLite (عدد) و هم در Postgres (boolean از متن '1'/'0') پذیرفته می‌شود
    updates.push("is_read = ?");
    params.push(isRead ? 1 : 0);
  }

  if (Object.prototype.hasOwnProperty.call(body, "reply")) {
    const reply = clean(body.reply, 5000);
    updates.push("reply = ?", "replied_at = ?");
    params.push(reply, reply ? new Date().toISOString() : null);
  }

  if (!updates.length) return res.status(400).json({ error: "چیزی برای بروزرسانی ارسال نشده است" });

  try {
    await db.run(`UPDATE contact_messages SET ${updates.join(", ")} WHERE id = ?`, [...params, id]);
    const row = await db.get(`${SELECT_WITH_ACCOUNT} WHERE cm.id = ?`, [id]);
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
