// routes/courses.js — دوره‌ها و درس‌های آموزشی (مدیریت معلم، بازدید عمومی با قفل درس)
const express = require("express");
const { db } = require("../db");
const { requireTeacher, optionalTeacher, optionalUser } = require("../middleware/auth");

const router = express.Router();

function clean(value, max = 2000) {
  return String(value ?? "").trim().slice(0, max);
}

function parseBool(value, fallback = true) {
  if (value === undefined) return fallback;
  return ["1", "true", "on", "yes"].includes(String(value).toLowerCase());
}

function shapeCourse(row) {
  return {
    id: Number(row.id),
    title: row.title,
    description: row.description || "",
    category: row.category || "general",
    emoji: row.emoji || "📚",
    image: row.image || null,
    active: Boolean(row.active),
    createdAt: row.created_at,
  };
}

function shapeLesson(row, { locked = true, withContent = false } = {}) {
  return {
    id: Number(row.id),
    courseId: Number(row.course_id),
    title: row.title,
    poster: row.poster || null,
    sortOrder: Number(row.sort_order || 0),
    active: Boolean(row.active),
    locked,
    content: withContent ? (row.content || "") : "",
  };
}

/** شناسهٔ درس رایگان هر دوره = اولین درس فعال (کمترین sort_order، در صورت تساوی کمترین id) */
async function freeLessonId(courseId) {
  const row = await db.get(
    `SELECT id FROM lessons WHERE course_id = ? AND active
     ORDER BY sort_order ASC, id ASC LIMIT 1`,
    [courseId]
  );
  return row ? Number(row.id) : null;
}

async function loadLessons(courseId) {
  return db.all(
    "SELECT * FROM lessons WHERE course_id = ? ORDER BY sort_order ASC, id ASC",
    [courseId]
  );
}

// GET /api/courses — لیست دوره‌ها (بازدیدکننده فقط فعال‌ها؛ معلم همه را می‌بیند)
router.get("/", optionalTeacher, async (req, res) => {
  try {
    const rows = req.teacher
      ? await db.all("SELECT * FROM courses ORDER BY id DESC")
      : await db.all("SELECT * FROM courses WHERE active ORDER BY id DESC");

    const courses = await Promise.all(
      rows.map(async (row) => {
        const lessons = await loadLessons(Number(row.id));
        const visibleLessons = lessons.filter((l) => req.teacher || l.active);
        const freeId = await freeLessonId(Number(row.id));
        return {
          ...shapeCourse(row),
          lessonCount: visibleLessons.length,
          freeLessonId: freeId,
          lessons: visibleLessons.map((l) =>
            shapeLesson(l, {
              locked: !(req.teacher || Number(l.id) === freeId),
              withContent: Boolean(req.teacher),
            })
          ),
        };
      })
    );
    res.json({ courses });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت دوره‌ها" });
  }
});

// GET /api/courses/:id — جزئیات یک دوره
router.get("/:id", optionalTeacher, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const row = await db.get("SELECT * FROM courses WHERE id = ?", [id]);
    if (!row || (!req.teacher && !row.active)) {
      return res.status(404).json({ error: "دوره پیدا نشد" });
    }
    const lessons = await loadLessons(id);
    const visibleLessons = lessons.filter((l) => req.teacher || l.active);
    const freeId = await freeLessonId(id);
    res.json({
      course: {
        ...shapeCourse(row),
        lessonCount: visibleLessons.length,
        freeLessonId: freeId,
        lessons: visibleLessons.map((l) =>
          shapeLesson(l, {
            locked: !(req.teacher || Number(l.id) === freeId),
            withContent: Boolean(req.teacher),
          })
        ),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت دوره" });
  }
});

// GET /api/courses/:id/lessons/:lessonId — محتوای درس (اولین درس رایگان؛ بقیه فقط کاربران ثبت‌نام‌شده)
router.get("/:id/lessons/:lessonId", optionalTeacher, optionalUser, async (req, res) => {
  const courseId = Number(req.params.id);
  const lessonId = Number(req.params.lessonId);
  try {
    const course = await db.get("SELECT * FROM courses WHERE id = ?", [courseId]);
    if (!course || (!req.teacher && !course.active)) {
      return res.status(404).json({ error: "دوره پیدا نشد" });
    }
    const lesson = await db.get("SELECT * FROM lessons WHERE id = ? AND course_id = ?", [lessonId, courseId]);
    if (!lesson || (!req.teacher && !lesson.active)) {
      return res.status(404).json({ error: "درس پیدا نشد" });
    }

    const freeId = await freeLessonId(courseId);
    const isFree = Number(lesson.id) === freeId;
    const authorized = Boolean(req.teacher || req.userId);

    if (!isFree && !authorized) {
      return res.status(401).json({
        error: "برای مشاهدهٔ این درس ابتدا ثبت‌نام کنید",
        locked: true,
        freeLessonId: freeId,
      });
    }

    res.json({
      course: shapeCourse(course),
      lesson: shapeLesson(lesson, { locked: false, withContent: true }),
      freeLessonId: freeId,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت درس" });
  }
});

// POST /api/courses — ساخت دوره (معلم)
router.post("/", requireTeacher, async (req, res) => {
  const title = clean(req.body.title, 160);
  const description = clean(req.body.description, 3000);
  const category = clean(req.body.category, 60) || "general";
  const emoji = clean(req.body.emoji, 8) || "📚";
  const image = clean(req.body.image, 500) || null;
  const active = parseBool(req.body.active, true);

  if (!title) return res.status(400).json({ error: "عنوان دوره الزامی است" });

  try {
    const result = await db.run(
      `INSERT INTO courses (title, description, category, emoji, image, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [title, description, category, emoji, image, active, new Date().toISOString()]
    );
    const row = await db.get("SELECT * FROM courses WHERE id = ?", [Number(result.lastInsertRowid)]);
    res.status(201).json({ course: shapeCourse(row) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ذخیره دوره" });
  }
});

// PATCH /api/courses/:id — ویرایش/فعال‌وسازی دوره (معلم)
router.patch("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT * FROM courses WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "دوره پیدا نشد" });

  const updates = [];
  const values = [];

  const fields = { title: 160, description: 3000, category: 60, emoji: 8, image: 500 };
  for (const [key, max] of Object.entries(fields)) {
    if (req.body[key] !== undefined) {
      updates.push(`${key} = ?`);
      values.push(clean(req.body[key], max) || (key === "image" ? null : ""));
    }
  }
  if (req.body.active !== undefined) {
    updates.push("active = ?");
    values.push(parseBool(req.body.active, true));
  }
  if (req.body.title !== undefined && !clean(req.body.title, 160)) {
    return res.status(400).json({ error: "عنوان دوره نمی‌تواند خالی باشد" });
  }

  if (!updates.length) return res.status(400).json({ error: "هیچ تغییری برای ذخیره ارسال نشده است" });

  try {
    values.push(id);
    await db.run(`UPDATE courses SET ${updates.join(", ")} WHERE id = ?`, values);
    const row = await db.get("SELECT * FROM courses WHERE id = ?", [id]);
    res.json({ course: shapeCourse(row) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ویرایش دوره" });
  }
});

// DELETE /api/courses/:id — حذف دوره (معلم؛ درس‌ها با CASCADE حذف می‌شوند)
router.delete("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT id FROM courses WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "دوره پیدا نشد" });

  try {
    await db.run("DELETE FROM lessons WHERE course_id = ?", [id]);
    await db.run("DELETE FROM courses WHERE id = ?", [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در حذف دوره" });
  }
});

// POST /api/courses/:id/lessons — افزودن درس (معلم)
router.post("/:id/lessons", requireTeacher, async (req, res) => {
  const courseId = Number(req.params.id);
  const title = clean(req.body.title, 200);
  const content = clean(req.body.content, 60000);
  const poster = clean(req.body.poster, 500) || null;
  const sortOrder = Number.isFinite(Number(req.body.sortOrder)) ? Number(req.body.sortOrder) : null;
  const active = parseBool(req.body.active, true);

  if (!title) return res.status(400).json({ error: "عنوان درس الزامی است" });

  try {
    const course = await db.get("SELECT id FROM courses WHERE id = ?", [courseId]);
    if (!course) return res.status(404).json({ error: "دوره پیدا نشد" });

    let order = sortOrder;
    if (order === null) {
      const maxRow = await db.get("SELECT MAX(sort_order) AS m FROM lessons WHERE course_id = ?", [courseId]);
      order = Number(maxRow?.m || 0) + 1;
    }

    const result = await db.run(
      `INSERT INTO lessons (course_id, title, content, poster, sort_order, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [courseId, title, content, poster, order, active, new Date().toISOString()]
    );
    const row = await db.get("SELECT * FROM lessons WHERE id = ?", [Number(result.lastInsertRowid)]);
    const freeId = await freeLessonId(courseId);
    res.status(201).json({
      lesson: shapeLesson(row, { locked: false, withContent: true }),
      freeLessonId: freeId,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ذخیره درس" });
  }
});

// PATCH /api/courses/:id/lessons/:lessonId — ویرایش درس (معلم)
router.patch("/:id/lessons/:lessonId", requireTeacher, async (req, res) => {
  const courseId = Number(req.params.id);
  const lessonId = Number(req.params.lessonId);

  try {
    const existing = await db.get("SELECT * FROM lessons WHERE id = ? AND course_id = ?", [lessonId, courseId]);
    if (!existing) return res.status(404).json({ error: "درس پیدا نشد" });

    const updates = [];
    const values = [];

    if (req.body.title !== undefined) {
      const title = clean(req.body.title, 200);
      if (!title) return res.status(400).json({ error: "عنوان درس نمی‌تواند خالی باشد" });
      updates.push("title = ?");
      values.push(title);
    }
    if (req.body.content !== undefined) {
      updates.push("content = ?");
      values.push(clean(req.body.content, 60000));
    }
    if (req.body.poster !== undefined) {
      updates.push("poster = ?");
      values.push(clean(req.body.poster, 500) || null);
    }
    if (req.body.sortOrder !== undefined) {
      updates.push("sort_order = ?");
      values.push(Number(req.body.sortOrder) || 0);
    }
    if (req.body.active !== undefined) {
      updates.push("active = ?");
      values.push(parseBool(req.body.active, true));
    }

    if (!updates.length) return res.status(400).json({ error: "هیچ تغییری برای ذخیره ارسال نشده است" });

    values.push(lessonId);
    await db.run(`UPDATE lessons SET ${updates.join(", ")} WHERE id = ?`, values);

    const row = await db.get("SELECT * FROM lessons WHERE id = ?", [lessonId]);
    const freeId = await freeLessonId(courseId);
    res.json({
      lesson: shapeLesson(row, { locked: false, withContent: true }),
      freeLessonId: freeId,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در ویرایش درس" });
  }
});

// DELETE /api/courses/:id/lessons/:lessonId — حذف درس (معلم)
router.delete("/:id/lessons/:lessonId", requireTeacher, async (req, res) => {
  const courseId = Number(req.params.id);
  const lessonId = Number(req.params.lessonId);

  try {
    const existing = await db.get("SELECT id FROM lessons WHERE id = ? AND course_id = ?", [lessonId, courseId]);
    if (!existing) return res.status(404).json({ error: "درس پیدا نشد" });

    await db.run("DELETE FROM lessons WHERE id = ?", [lessonId]);
    const freeId = await freeLessonId(courseId);
    res.json({ ok: true, freeLessonId: freeId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در حذف درس" });
  }
});

module.exports = router;
