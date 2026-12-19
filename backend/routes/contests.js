// routes/contests.js — مسابقات: لیست عمومی + مدیریت کامل توسط معلم
const express = require("express");
const { db, transaction } = require("../db");
const { requireTeacher, optionalTeacher } = require("../middleware/auth");
const { uploader, persistUploads, removeStoredFile } = require("../uploads");

const router = express.Router();
const uploadContestFiles = uploader("contests", { field: "files", maxCount: 5 });
const DIFFICULTIES = ["آسان", "متوسط", "سخت"];

function clean(value, max = 2000) {
  // FormData طبق استاندارد HTML خطوط جدید را به CRLF تبدیل می‌کند؛
  // برای حفظ دقیق فاصله‌های کد، همه‌جا به LF نرمال می‌کنیم.
  return String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
}

function parseTags(value) {
  return String(value ?? "")
    .split(/[،,\n]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 8)
    .join(",");
}

function parseBool(value, fallback = true) {
  if (value === undefined) return fallback;
  return ["1", "true", "on", "yes"].includes(String(value).toLowerCase());
}

async function insertFiles(tx, contestId, files) {
  const now = new Date().toISOString();
  for (const file of files || []) {
    await tx.run(
      `INSERT INTO contest_files (contest_id, original_name, stored_name, size, mime, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [contestId, clean(file.originalname, 180), file.filename, file.size, file.mimetype, now]
    );
  }
}

async function decorate(contest, teacher) {
  const files = await db.all(
    `SELECT id, original_name, stored_name, size, mime FROM contest_files
     WHERE contest_id = ? ORDER BY id ASC`,
    [contest.id]
  );

  const result = {
    ...contest,
    active: Boolean(contest.active),
    files: files.map((file) => ({
      id: file.id,
      original_name: file.original_name,
      size: file.size,
      mime: file.mime,
      url: `/files/contests/${encodeURIComponent(file.stored_name)}`,
    })),
  };

  const counts = await db.get(
    `SELECT COUNT(*) AS total, COUNT(DISTINCT viewer_hash) AS participants
     FROM submissions WHERE contest_id = ?`,
    [contest.id]
  );
  result.participants_count = counts ? Number(counts.participants) : 0;

  if (teacher) {
    result.submission_count = counts ? Number(counts.total) : 0;
  }
  return result;
}

// GET /api/contests — عمومی فقط مسابقات فعال را میبیند، معلم همه را میبیند
router.get("/", optionalTeacher, async (req, res) => {
  try {
    const rows = req.teacher
      ? await db.all("SELECT * FROM contests ORDER BY active DESC, created_at DESC")
      : await db.all("SELECT * FROM contests WHERE active ORDER BY created_at DESC");
    const contests = [];
    for (const row of rows) contests.push(await decorate(row, req.teacher));

    let stats = { participants: 0 };
    try {
      const statsRow = await db.get(
        `SELECT COUNT(DISTINCT s.viewer_hash) AS participants
         FROM submissions s
         JOIN contests c ON c.id = s.contest_id
         ${req.teacher ? "" : "WHERE c.active"}`
      );
      stats.participants = statsRow ? Number(statsRow.participants) : 0;
    } catch (err) {
      console.error(err);
    }

    res.json({ contests, stats });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت مسابقات" });
  }
});

// POST /api/contests — ساخت مسابقه (فقط معلم)
router.post("/", requireTeacher, uploadContestFiles, async (req, res) => {
  const title = clean(req.body.title, 120);
  const description = clean(req.body.description, 5000);
  const codeBlock = clean(req.body.code_block, 20000);
  const files = req.files || [];

  if (!title) return res.status(400).json({ error: "عنوان مسابقه الزامی است" });
  if (!description && !codeBlock && files.length === 0) {
    return res.status(400).json({ error: "توضیحات، کد مسابقه یا حداقل یک فایل برای مسابقه لازم است" });
  }

  const difficulty = DIFFICULTIES.includes(req.body.difficulty) ? req.body.difficulty : "متوسط";
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(req.body.deadline || "") ? req.body.deadline : null;
  const active = parseBool(req.body.active, true);

  let newId;
  try {
    await persistUploads("contests", files);
    await transaction(async (tx) => {
      const result = await tx.run(
        `INSERT INTO contests (title, description, code_block, difficulty, tags, deadline, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [title, description, codeBlock, difficulty, parseTags(req.body.tags), deadline, active, new Date().toISOString()]
      );
      newId = Number(result.lastInsertRowid);
      await insertFiles(tx, newId, files);
    });
  } catch (err) {
    files.forEach((file) => removeStoredFile("contests", file.filename));
    console.error(err);
    return res.status(500).json({ error: "خطا در ذخیره مسابقه" });
  }

  const contest = await db.get("SELECT * FROM contests WHERE id = ?", [newId]);
  res.status(201).json({ contest: await decorate(contest, true) });
});

// PATCH /api/contests/:id — ویرایش مسابقه (فقط معلم)
router.patch("/:id", requireTeacher, uploadContestFiles, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT * FROM contests WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "مسابقه پیدا نشد" });

  const updates = [];
  const values = [];

  if (req.body.title !== undefined) {
    const title = clean(req.body.title, 120);
    if (!title) return res.status(400).json({ error: "عنوان مسابقه نمیتواند خالی باشد" });
    updates.push("title = ?");
    values.push(title);
  }
  if (req.body.description !== undefined) {
    updates.push("description = ?");
    values.push(clean(req.body.description, 5000));
  }
  if (req.body.code_block !== undefined) {
    updates.push("code_block = ?");
    values.push(clean(req.body.code_block, 20000));
  }
  if (req.body.difficulty !== undefined) {
    updates.push("difficulty = ?");
    values.push(DIFFICULTIES.includes(req.body.difficulty) ? req.body.difficulty : "متوسط");
  }
  if (req.body.tags !== undefined) {
    updates.push("tags = ?");
    values.push(parseTags(req.body.tags));
  }
  if (req.body.deadline !== undefined) {
    updates.push("deadline = ?");
    values.push(/^\d{4}-\d{2}-\d{2}$/.test(req.body.deadline) ? req.body.deadline : null);
  }
  if (req.body.active !== undefined) {
    updates.push("active = ?");
    values.push(parseBool(req.body.active, Boolean(existing.active)));
  }

  let removeIds = [];
  try {
    const parsed = JSON.parse(req.body.remove_files || "[]");
    if (Array.isArray(parsed)) removeIds = parsed.map(Number).filter(Number.isInteger);
  } catch {
    return res.status(400).json({ error: "لیست فایلهای حذفی معتبر نیست" });
  }

  const toDelete = [];
  const newFiles = req.files || [];

  try {
    await persistUploads("contests", newFiles);
    await transaction(async (tx) => {
      if (updates.length) {
        await tx.run(`UPDATE contests SET ${updates.join(", ")} WHERE id = ?`, [...values, id]);
      }
      for (const fileId of removeIds) {
        const row = await tx.get(
          "SELECT stored_name FROM contest_files WHERE id = ? AND contest_id = ?",
          [fileId, id]
        );
        if (row) {
          await tx.run("DELETE FROM contest_files WHERE id = ?", [fileId]);
          toDelete.push(row.stored_name);
        }
      }
      await insertFiles(tx, id, newFiles);
    });
  } catch (err) {
    newFiles.forEach((file) => removeStoredFile("contests", file.filename));
    console.error(err);
    return res.status(500).json({ error: "خطا در بروزرسانی مسابقه" });
  }

  toDelete.forEach((name) => removeStoredFile("contests", name));
  const contest = await db.get("SELECT * FROM contests WHERE id = ?", [id]);
  res.json({ contest: await decorate(contest, true) });
});

// DELETE /api/contests/:id — حذف مسابقه و تمام فایلها و پاسخهای آن (فقط معلم)
router.delete("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT id FROM contests WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "مسابقه پیدا نشد" });

  const contestFiles = await db.all("SELECT stored_name FROM contest_files WHERE contest_id = ?", [id]);
  const submissionFiles = await db.all(
    "SELECT stored_name FROM submissions WHERE contest_id = ? AND stored_name IS NOT NULL",
    [id]
  );

  try {
    await transaction((tx) => tx.run("DELETE FROM contests WHERE id = ?", [id]));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "خطا در حذف مسابقه" });
  }

  contestFiles.forEach((file) => removeStoredFile("contests", file.stored_name));
  submissionFiles.forEach((file) => removeStoredFile("submissions", file.stored_name));
  res.json({ ok: true });
});

module.exports = router;
