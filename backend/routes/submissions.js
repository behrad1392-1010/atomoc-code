// routes/submissions.js — ارسال پاسخ توسط شرکتکنندگان + مشاهده توسط معلم
const express = require("express");
const crypto = require("crypto");
const { db } = require("../db");
const { requireTeacher, requireUserOrTeacher, optionalUser } = require("../middleware/auth");
const { uploader, persistUploads, removeStoredFile, readStoredFile } = require("../uploads");
const { createLimiter } = require("../rateLimit");

const router = express.Router();
const uploadSubmission = uploader("submissions", { field: "attachment", maxCount: 1 });

// حداکثر ۸ ارسال از هر آدرس IP در ۱۰ دقیقه (جلوگیری از کرم/اسپم)
const submitLimiter = createLimiter({
  max: 8,
  windowMs: 10 * 60 * 1000,
  message: "تعداد ارسالها از این دستگاه زیاد شد",
});

// مدیر (معلم واردشده) از محدودیت تعداد ارسال معاف است تا بتواند چند پاسخ برای یک سوال بفرستد
function submitLimiterForGuest(req, res, next) {
  if (req.teacher) return next();
  return submitLimiter(req, res, next);
}

const TOKEN_PATTERN = /^[a-f0-9]{32}$/i;

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function validName(name) {
  return /^[\p{L}\s\-'.]{2,60}$/u.test(name);
}

function validSchoolName(name) {
  return /^[\p{L}\s\-'.]{2,60}$/u.test(name);
}

function validGrade(grade) {
  return /^[\p{L}\s\p{Nd}\-'.]{1,20}$/u.test(grade);
}

function meaningfulText(text) {
  const compact = text.replace(/\s+/g, "");
  return compact.length >= 10 && new Set(compact).size >= 4;
}

async function sendStoredFile(res, subdir, storedName, originalName) {
  const file = await readStoredFile(subdir, storedName);
  const safeName = String(originalName || "پاسخ").replace(/[\r\n"]/g, "_");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`);
  res.setHeader("Content-Type", file.contentType || "application/octet-stream");
  file.stream.on("error", () => res.destroy());
  file.stream.pipe(res);
}

// POST /api/submissions — ارسال پاسخ: فقط کاربر ثبت‌نام‌شده یا معلم (مدیر)
// اطلاعات نام/مدرسه/پایه برای کاربران عادی از حساب ثبت‌نام‌شده گرفته می‌شود
// اگر کاربر مدیر (معلم واردشده) باشد می‌تواند چند پاسخ برای یک مسابقه ارسال کند
router.post("/", requireUserOrTeacher, submitLimiterForGuest, uploadSubmission, async (req, res) => {
  const contestId = Number(req.body.contest_id);
  let name = String(req.body.participant_name || "").trim().slice(0, 120);
  let school = String(req.body.school_name || "").trim().slice(0, 120);
  let grade = String(req.body.grade || "").trim().slice(0, 40);
  const explanation = String(req.body.explanation || "").trim().slice(0, 10000);
  // کد پاسخ: شرکتکننده به‌جای آپلود فایل، کدش را مستقیم اینجا می‌چسباند (اختیاری)
  const code = String(req.body.code || "").replace(/\r\n/g, "\n").slice(0, 60000);
  const file = req.file;
  let userId = null;

  let viewerToken = String(req.body.viewer_token || "").trim();
  let issuedToken = null;
  if (!TOKEN_PATTERN.test(viewerToken)) {
    viewerToken = crypto.randomBytes(16).toString("hex");
    issuedToken = viewerToken;
  }
  const viewerHash = hashToken(viewerToken);

  const cleanupFile = async () => {
    if (file) await removeStoredFile("submissions", file.filename);
  };

  // کاربر عادی: نام، مدرسه و پایه فقط از حساب ثبت‌نام‌شده خوانده می‌شود
  if (!req.teacher) {
    const user = await db.get("SELECT id, full_name, school, grade FROM users WHERE id = ?", [req.userId]);
    if (!user) {
      await cleanupFile();
      return res.status(401).json({ error: "حساب کاربری شما پیدا نشد؛ دوباره ثبت‌نام کنید" });
    }
    userId = Number(user.id);
    name = String(user.full_name || "").trim().slice(0, 120);
    school = String(user.school || "").trim().slice(0, 120);
    grade = String(user.grade || "").trim().slice(0, 40);
  }

  if (!Number.isInteger(contestId) || contestId <= 0) {
    await cleanupFile();
    return res.status(400).json({ error: "مسابقه مشخص نشده است" });
  }
  if (!req.teacher) {
    // برای کاربران عادی اطلاعات از ثبت‌نام می‌آید؛ فقط خالی نبودن کنترل می‌شود
    if (!name || !school || !grade) {
      await cleanupFile();
      return res.status(400).json({ error: "اطلاعات حساب شما کامل نیست؛ ثبت‌نام را تکمیل کنید" });
    }
  } else {
    if (!validName(name)) {
      await cleanupFile();
      return res.status(400).json({ error: "نام باید فقط شامل حروف باشد و بین ۲ تا ۶۰ کاراکتر باشد" });
    }
    if (!validSchoolName(school)) {
      await cleanupFile();
      return res.status(400).json({ error: "نام مدرسه باید فقط شامل حروف باشد و بین ۲ تا ۶۰ کاراکتر باشد" });
    }
    if (!validGrade(grade)) {
      await cleanupFile();
      return res.status(400).json({ error: "پایه معتبر نیست؛ فقط حروف، رقم و فاصله مجاز است" });
    }
  }
  if (!explanation && !code && !file) {
    await cleanupFile();
    return res.status(400).json({ error: "توضیح متنی یا کد پاسخ الزامی است" });
  }
  if (explanation && !meaningfulText(explanation)) {
    await cleanupFile();
    return res.status(400).json({ error: "توضیح خیلی کوتاه یا تکراری است؛ حداقل ۱۰ کاراکتر معتبر بنویسید" });
  }
  // فقط کد فرستاده شده (بدون توضیح): کد باید حداقل ۵ کاراکتر غیرفاصله داشته باشد
  if (!explanation && code.replace(/\s+/g, "").length < 5) {
    await cleanupFile();
    return res.status(400).json({ error: "کد پاسخ خیلی کوتاه است؛ کد کامل خود را اینجا بچسبانید" });
  }

  const contest = await db.get("SELECT id FROM contests WHERE id = ? AND active", [contestId]);
  if (!contest) {
    await cleanupFile();
    return res.status(404).json({ error: "این مسابقه فعال نیست یا پیدا نشد" });
  }

  // محدودیت «فقط یک پاسخ برای هر مسابقه» فقط برای کاربران عادی اعمال می‌شود
  // شناسه بر اساس حساب ثبت‌نام‌شده است (پاسخ‌های قدیمی مهمان‌دار بر اساس مرورگر)
  if (!req.teacher) {
    const countRow = await db.get(
      `SELECT COUNT(*) AS count FROM submissions
       WHERE contest_id = ? AND (user_id = ? OR (user_id IS NULL AND viewer_hash = ?))`,
      [contestId, userId, viewerHash]
    );
    if (Number(countRow.count) >= 1) {
      await cleanupFile();
      return res.status(429).json({ error: "شما قبلاً برای این مسابقه پاسخ ارسال کرده‌اید. اگر لازم است، از بخش «پاسخ‌های من» پاسخ قبلی را حذف کنید و دوباره ارسال کنید." });
    }

    if (explanation) {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const duplicate = await db.get(
        `SELECT id FROM submissions
         WHERE contest_id = ? AND (user_id = ? OR (user_id IS NULL AND viewer_hash = ?)) AND explanation = ? AND created_at > ?
         LIMIT 1`,
        [contestId, userId, viewerHash, explanation, oneHourAgo]
      );
      if (duplicate) {
        await cleanupFile();
        return res.status(429).json({ error: "پاسخ مشابهی را اخیراً ارسال کرده اید" });
      }
    }
  }

  try {
    await persistUploads("submissions", file ? [file] : []);
    const result = await db.run(
      `INSERT INTO submissions
        (contest_id, participant_name, school_name, grade, explanation, code, original_name, stored_name, mime, size, viewer_hash, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        contestId,
        name,
        school,
        grade,
        explanation,
        code || null,
        file ? file.originalname.slice(0, 180) : null,
        file ? file.filename : null,
        file ? file.mimetype : null,
        file ? file.size : null,
        viewerHash,
        userId,
        new Date().toISOString(),
      ]
    );

    const payload = { ok: true, id: Number(result.lastInsertRowid) };
    if (issuedToken) payload.viewer_token = issuedToken;
    res.status(201).json(payload);
  } catch (err) {
    await cleanupFile();
    console.error(err);
    res.status(500).json({ error: "خطا در ثبت پاسخ" });
  }
});

// POST /api/submissions/mine — پاسخهای همان شرکتکننده + وضعیت بررسی
router.post("/mine", optionalUser, async (req, res) => {
  const token = String(req.body.viewer_token || "").trim();
  const validViewer = TOKEN_PATTERN.test(token);
  if (!validViewer && !req.userId) {
    return res.status(400).json({ error: "شناسه شرکتکننده معتبر نیست" });
  }

  try {
    const SELECT_MINE = `SELECT s.id, s.contest_id, s.participant_name, s.school_name, s.grade, s.explanation, s.code, s.reviewed, s.ai_used,
              s.score, s.feedback, s.graded_by, s.created_at, s.original_name, s.stored_name, c.title AS contest_title
       FROM submissions s JOIN contests c ON c.id = s.contest_id`;

    // کاربر ثبت‌نام‌شده: پاسخ‌های همان حساب + پاسخ‌های مهمانِ همین مرورگر
    // بازدیدکنندهٔ قدیمی: فقط بر اساس توکن مرورگر
    let rows;
    if (req.userId && validViewer) {
      rows = await db.all(
        `${SELECT_MINE} WHERE s.user_id = ? OR s.viewer_hash = ? ORDER BY s.created_at DESC`,
        [req.userId, hashToken(token)]
      );
    } else if (req.userId) {
      rows = await db.all(
        `${SELECT_MINE} WHERE s.user_id = ? ORDER BY s.created_at DESC`,
        [req.userId]
      );
    } else {
      rows = await db.all(
        `${SELECT_MINE} WHERE s.viewer_hash = ? ORDER BY s.created_at DESC`,
        [hashToken(token)]
      );
    }

    res.json({
      submissions: rows.map((row) => ({
        id: row.id,
        contest_id: row.contest_id,
        contest_title: row.contest_title,
        participant_name: row.participant_name,
        school_name: row.school_name,
        grade: row.grade,
        explanation: row.explanation,
        code: row.code || "",
        reviewed: Boolean(row.reviewed),
        ai_used: Boolean(row.ai_used),
        score: row.score === null || row.score === undefined ? null : Number(row.score),
        feedback: row.feedback || "",
        graded_by: row.graded_by || "",
        has_file: Boolean(row.stored_name),
        file_name: row.original_name,
        created_at: row.created_at,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت پاسخها" });
  }
});

// POST /api/submissions/:id/my-file — دانلود فایل پاسخ توسط همان شرکتکننده
router.post("/:id/my-file", async (req, res) => {
  const token = String(req.body.viewer_token || "").trim();
  if (!TOKEN_PATTERN.test(token)) {
    return res.status(400).json({ error: "شناسه شرکتکننده معتبر نیست" });
  }

  const submission = await db.get(
    "SELECT original_name, stored_name, viewer_hash FROM submissions WHERE id = ?",
    [Number(req.params.id)]
  );
  if (!submission || !submission.stored_name) {
    return res.status(404).json({ error: "فایلی برای این پاسخ وجود ندارد" });
  }
  if (submission.viewer_hash !== hashToken(token)) {
    return res.status(403).json({ error: "این پاسخ متعلق به شما نیست" });
  }

  try {
    await sendStoredFile(res, "submissions", submission.stored_name, submission.original_name);
  } catch {
    res.status(404).json({ error: "فایل پیدا نشد" });
  }
});

// GET /api/submissions — لیست کامل پاسخها (فقط معلم)
router.get("/", requireTeacher, async (req, res) => {
  try {
    const rows = await db.all(
      `SELECT s.id, s.contest_id, s.participant_name, s.school_name, s.grade, s.explanation, s.code, s.original_name,
              s.stored_name, s.mime, s.size, s.reviewed, s.ai_used, s.user_id, s.score, s.feedback, s.graded_by, s.created_at, c.title AS contest_title
       FROM submissions s JOIN contests c ON c.id = s.contest_id
       ORDER BY s.created_at DESC`
    );

    const submissions = rows.map((row) => ({
      ...row,
      reviewed: Boolean(row.reviewed),
      ai_used: Boolean(row.ai_used),
      has_file: Boolean(row.stored_name),
      file_url: row.stored_name ? `/api/submissions/${row.id}/file` : null,
    }));
    res.json({ submissions });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در دریافت پاسخها" });
  }
});

// GET /api/submissions/:id/file — دانلود فایل پاسخ (فقط معلم)
router.get("/:id/file", requireTeacher, async (req, res) => {
  const submission = await db.get(
    "SELECT original_name, stored_name FROM submissions WHERE id = ?",
    [Number(req.params.id)]
  );
  if (!submission || !submission.stored_name) {
    return res.status(404).json({ error: "فایلی برای این پاسخ وجود ندارد" });
  }

  try {
    await sendStoredFile(res, "submissions", submission.stored_name, submission.original_name);
  } catch {
    res.status(404).json({ error: "فایل پیدا نشد" });
  }
});

// DELETE /api/submissions/:id/mine — حذف پاسخ توسط خود شرکت‌کننده
router.delete("/:id/mine", async (req, res) => {
  const token = String(req.body.viewer_token || "").trim();
  if (!TOKEN_PATTERN.test(token)) {
    return res.status(400).json({ error: "شناسه شرکت‌کننده معتبر نیست" });
  }

  const id = Number(req.params.id);
  const submission = await db.get(
    "SELECT stored_name, viewer_hash FROM submissions WHERE id = ?",
    [id]
  );
  if (!submission) return res.status(404).json({ error: "پاسخ پیدا نشد" });
  if (submission.viewer_hash !== hashToken(token)) {
    return res.status(403).json({ error: "این پاسخ متعلق به شما نیست" });
  }

  try {
    await db.run("DELETE FROM submissions WHERE id = ?", [id]);
    await removeStoredFile("submissions", submission.stored_name);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "خطا در حذف پاسخ" });
  }
});

// PATCH /api/submissions/:id — علامت «بررسی شد» و «استفاده از هوش مصنوعی» (فقط معلم)
router.patch("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get("SELECT reviewed, ai_used FROM submissions WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "پاسخ پیدا نشد" });

  const toBool = (value) => ["1", "true", "on", "yes"].includes(String(value).toLowerCase());
  const updates = [];
  const params = [];

  if (req.body.reviewed !== undefined) {
    updates.push("reviewed = ?");
    params.push(toBool(req.body.reviewed));
  }
  if (req.body.ai_used !== undefined) {
    updates.push("ai_used = ?");
    params.push(toBool(req.body.ai_used));
  }
  // نمره‌گذاری معلم: عدد صحیح ۰ تا ۱۰۰ (خالی/null = حذف نمره)
  if (req.body.score !== undefined) {
    const raw = req.body.score;
    if (raw === null || raw === "") {
      updates.push("score = ?");
      params.push(null);
    } else {
      const score = Number(raw);
      if (!Number.isInteger(score) || score < 0 || score > 100) {
        return res.status(400).json({ error: "نمره باید عددی صحیح بین ۰ تا ۱۰۰ باشد" });
      }
      updates.push("score = ?");
      params.push(score);
    }
  }
  // بازخورد (در «پاسخ‌های من» دانش‌آموز دیده می‌شود)
  if (req.body.feedback !== undefined) {
    updates.push("feedback = ?");
    params.push(String(req.body.feedback || "").trim().slice(0, 2000));
  }
  // نام نمره‌گذار کنار نظر نمایش داده می‌شود تا دانش‌آموز بداند نظر از طرف کیست
  if (req.body.graded_by !== undefined) {
    updates.push("graded_by = ?");
    params.push(String(req.body.graded_by || "").trim().slice(0, 60));
  }
  if (!updates.length) {
    return res.status(400).json({ error: "هیچ تغییری برای ذخیره ارسال نشده است" });
  }

  params.push(id);
  await db.run(`UPDATE submissions SET ${updates.join(", ")} WHERE id = ?`, params);

  const updated = await db.get("SELECT reviewed, ai_used, score, feedback, graded_by FROM submissions WHERE id = ?", [id]);
  res.json({
    ok: true,
    reviewed: Boolean(updated.reviewed),
    ai_used: Boolean(updated.ai_used),
    score: updated.score === null || updated.score === undefined ? null : Number(updated.score),
    feedback: updated.feedback || "",
    graded_by: updated.graded_by || "",
  });
});

// DELETE /api/submissions/:id — حذف پاسخ (فقط معلم)
router.delete("/:id", requireTeacher, async (req, res) => {
  const id = Number(req.params.id);
  const submission = await db.get("SELECT stored_name FROM submissions WHERE id = ?", [id]);
  if (!submission) return res.status(404).json({ error: "پاسخ پیدا نشد" });

  await db.run("DELETE FROM submissions WHERE id = ?", [id]);
  await removeStoredFile("submissions", submission.stored_name);
  res.json({ ok: true });
});

module.exports = router;
