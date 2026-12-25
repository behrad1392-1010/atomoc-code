// routes/rankings.js — رتبهبندی هفتگی نفرات برتر (تنظیم توسط مدیر، نمایش برای همگان)
const express = require("express");
const { db, transaction } = require("../db");
const { requireTeacher } = require("../middleware/auth");

const router = express.Router();

const NAME_PATTERN = /^[\p{L}\p{M}\p{N}\s\-'.\u200c\u200d]{2,60}$/u;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function cleanName(value) {
  return String(value || "").trim().slice(0, 60);
}

function latestWeekRows() {
  return db.all(
    `SELECT week_start, rank, name, note, created_at
     FROM weekly_rankings
     WHERE week_start = (SELECT MAX(week_start) FROM weekly_rankings)
     ORDER BY rank ASC`
  );
}

function weekRows(weekStart) {
  return db.all(
    `SELECT week_start, rank, name, note, created_at
     FROM weekly_rankings
     WHERE week_start = ?
     ORDER BY rank ASC`,
    [weekStart]
  );
}

function metaFor(weekStart) {
  if (!weekStart) return null;
  return db.get(
    "SELECT contest_id, contest_title FROM weekly_ranking_meta WHERE week_start = ?",
    [weekStart]
  );
}

function payload(rows, meta = null) {
  return {
    week_start: rows.length ? rows[0].week_start : null,
    contest_id: meta?.contest_id ? Number(meta.contest_id) : null,
    contest_title: meta?.contest_title || "",
    entries: rows.map((row) => ({
      rank: Number(row.rank),
      name: row.name,
      note: row.note || "",
      created_at: row.created_at,
    })),
  };
}

// GET /api/rankings — آخرین رتبهبندی منتشرشده (عمومی)
router.get("/", async (req, res) => {
  try {
    const rows = await latestWeekRows();
    res.json(payload(rows, rows.length ? await metaFor(rows[0].week_start) : null));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت رتبهبندی" });
  }
});

// GET /api/rankings/overall — جدول رتبه‌بندی کلی (عمومی)
// جمع امتیاز (score) همهٔ پاسخ‌های نمره‌گرفتهٔ هر کاربر؛ بدون ریست و انباشته.
// فقط کسانی که حداقل یک نمره دارند در جدول می‌آیند و همهٔ آن‌ها لیست می‌شوند (نه فقط ۳ نفر).
router.get("/overall", async (req, res) => {
  try {
    const rows = await db.all(
      `SELECT u.id AS user_id, u.full_name, u.school, u.grade,
              SUM(s.score) AS total_score,
              COUNT(s.score) AS graded_count
       FROM users u
       JOIN submissions s ON s.user_id = u.id AND s.score IS NOT NULL
       GROUP BY u.id, u.full_name, u.school, u.grade
       ORDER BY total_score DESC, graded_count DESC, u.full_name ASC`
    );
    res.json({
      entries: rows.map((row, index) => ({
        rank: index + 1,
        user_id: Number(row.user_id),
        name: row.full_name,
        school: row.school || "",
        grade: row.grade || "",
        total_score: Number(row.total_score || 0),
        graded_count: Number(row.graded_count || 0),
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت رتبهبندی کلی" });
  }
});

// GET /api/rankings/admin — همان رتبهبندی فعلی برای فرم مدیر
router.get("/admin", requireTeacher, async (req, res) => {
  const week = String(req.query.week || "").trim();
  if (week && !DATE_PATTERN.test(week)) {
    return res.status(400).json({ error: "تاریخ هفته معتبر نیست" });
  }
  try {
    const rows = await (week ? weekRows(week) : latestWeekRows());
    const metaWeek = rows.length ? rows[0].week_start : week;
    res.json(payload(rows, metaWeek ? await metaFor(metaWeek) : null));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت رتبهبندی" });
  }
});

// POST /api/rankings — ذخیره/ویرایش رتبهبندی هفته (فقط مدیر)
// body: { week_start, first_name, second_name, third_name, first_note, second_note, third_note }
router.post("/", requireTeacher, async (req, res) => {
  const weekStart = String(req.body.week_start || "").trim();
  if (!DATE_PATTERN.test(weekStart)) {
    return res.status(400).json({ error: "تاریخ شروع هفته معتبر نیست" });
  }

  const people = [1, 2, 3].map((rank) => {
    const name = cleanName(req.body[`${rank === 1 ? "first" : rank === 2 ? "second" : "third"}_name`]);
    const note = String(req.body[`${rank === 1 ? "first" : rank === 2 ? "second" : "third"}_note`] || "")
      .trim()
      .slice(0, 120);
    return { rank, name, note };
  });

  if (!people.some((person) => person.name)) {
    return res.status(400).json({
      error: "هیچ نامی وارد نشده؛ برای حذف کامل این هفته از دکمه «حذف رتبه‌بندی این هفته» استفاده کنید",
    });
  }
  for (const person of people) {
    if (person.name && !NAME_PATTERN.test(person.name)) {
      return res.status(400).json({ error: "نامها فقط شامل حروف، فاصله و خط تیره باشند" });
    }
  }

  const contestId = Number(req.body.contest_id);
  let contest = null;
  if (Number.isInteger(contestId) && contestId > 0) {
    contest = await db.get("SELECT id, title FROM contests WHERE id = ?", [contestId]);
    if (!contest) {
      return res.status(400).json({ error: "مسابقه انتخاب‌شده پیدا نشد" });
    }
  }

  try {
    const now = new Date().toISOString();
    await transaction(async (tx) => {
      for (const person of people) {
        const existing = await tx.get(
          "SELECT id FROM weekly_rankings WHERE week_start = ? AND rank = ?",
          [weekStart, person.rank]
        );
        if (person.name) {
          if (existing) {
            await tx.run(
              "UPDATE weekly_rankings SET name = ?, note = ?, created_at = ? WHERE id = ?",
              [person.name, person.note, now, existing.id]
            );
          } else {
            await tx.run(
              `INSERT INTO weekly_rankings (week_start, rank, name, note, created_at)
               VALUES (?, ?, ?, ?, ?)`,
              [weekStart, person.rank, person.name, person.note, now]
            );
          }
        } else if (existing) {
          await tx.run("DELETE FROM weekly_rankings WHERE id = ?", [existing.id]);
        }
      }
      await tx.run("DELETE FROM weekly_ranking_meta WHERE week_start = ?", [weekStart]);
      if (contest) {
        await tx.run(
          `INSERT INTO weekly_ranking_meta (week_start, contest_id, contest_title, updated_at)
           VALUES (?, ?, ?, ?)`,
          [weekStart, contest.id, contest.title, now]
        );
      }
    });
    res.json({ ok: true, ...payload(await weekRows(weekStart), await metaFor(weekStart)) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ذخیره رتبهبندی" });
  }
});

// DELETE /api/rankings/:week — حذف کامل یک هفته (فقط مدیر)
router.delete("/:week", requireTeacher, async (req, res) => {
  try {
    await transaction(async (tx) => {
      await tx.run("DELETE FROM weekly_rankings WHERE week_start = ?", [req.params.week]);
      await tx.run("DELETE FROM weekly_ranking_meta WHERE week_start = ?", [req.params.week]);
    });
    const rows = await latestWeekRows();
    res.json({ ok: true, ...payload(rows, rows.length ? await metaFor(rows[0].week_start) : null) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در حذف رتبهبندی" });
  }
});

module.exports = router;
