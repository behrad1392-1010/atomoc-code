// routes/announcements.js - public announcements API (teacher-managed)
const express = require("express");
const { db } = require("../db");
const { requireTeacher, optionalTeacher } = require("../middleware/auth");

const router = express.Router();

function clean(value, max = 2000) {
  return String(value ?? "").trim().slice(0, max);
}

function parseBool(value, fallback = true) {
  if (value === undefined) return fallback;
  return ["1", "true", "on", "yes"].includes(String(value).toLowerCase());
}

function shape(row) {
  return {
    ...row,
    id: Number(row.id),
    active: Boolean(row.active),
  };
}

// GET /api/announcements — عمومی فقط فعال‌ها را می‌بیند، معلم همه را می‌بیند
router.get("/", optionalTeacher, async (req, res) => {
  try {
    const rows = req.teacher
      ? await db.all("SELECT * FROM announcements ORDER BY created_at DESC")
      : await db.all("SELECT * FROM announcements WHERE active ORDER BY created_at DESC");
    res.json({ announcements: rows.map(shape) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت اعلامیه‌ها" });
  }
});

// POST /api/announcements — ساخت اعلامیه (فقط معلم)
router.post("/", requireTeacher, async (req, res) => {
  const title = clean(req.body.title, 120);
  const body = clean(req.body.body, 5000);
  const active = parseBool(req.body.active, true);

  if (!body) return res.status(400).json({ error: "متن اعلامیه الزامی است" });

  try {
    const result = await db.run(
      `INSERT INTO announcements (title, body, active, created_at)
       VALUES (?, ?, ?, ?)`,
      [title, body, active, new Date().toISOString()]
    );
    const row = await db.get("SELECT * FROM announcements WHERE id = ?", [Number(result.lastInsertRowid)]);
    res.status(201).json({ announcement: shape(row) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ذخیره اعلامیه" });
  }
});

// PATCH /api/announcements/:id — ویرایش/فعال‌سازی (فقط معلم)
router.patch("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT * FROM announcements WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "اعلامیه پیدا نشد" });

  const updates = [];
  const values = [];

  if (req.body.title !== undefined) {
    updates.push("title = ?");
    values.push(clean(req.body.title, 120));
  }
  if (req.body.body !== undefined) {
    const body = clean(req.body.body, 5000);
    if (!body) return res.status(400).json({ error: "متن اعلامیه نمی‌تواند خالی باشد" });
    updates.push("body = ?");
    values.push(body);
  }
  if (req.body.active !== undefined) {
    updates.push("active = ?");
    values.push(parseBool(req.body.active, true));
  }

  if (!updates.length) return res.status(400).json({ error: "هیچ تغییری برای ذخیره ارسال نشده است" });

  try {
    values.push(id);
    await db.run(`UPDATE announcements SET ${updates.join(", ")} WHERE id = ?`, values);
    const row = await db.get("SELECT * FROM announcements WHERE id = ?", [id]);
    res.json({ announcement: shape(row) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ویرایش اعلامیه" });
  }
});

// DELETE /api/announcements/:id — حذف (فقط معلم)
router.delete("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT id FROM announcements WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "اعلامیه پیدا نشد" });

  try {
    await db.run("DELETE FROM announcements WHERE id = ?", [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در حذف اعلامیه" });
  }
});

module.exports = router;
