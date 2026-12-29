// server.js — نقطه ورود بکاند
require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");

const { db, initDb } = require("./db");
const authRoutes = require("./routes/auth");
const contestRoutes = require("./routes/contests");
const submissionRoutes = require("./routes/submissions");
const rankingRoutes = require("./routes/rankings");
const announcementRoutes = require("./routes/announcements");
const userRoutes = require("./routes/users");
const courseRoutes = require("./routes/courses");
const messageRoutes = require("./routes/messages");
const { readStoredFile } = require("./uploads");

if (!process.env.JWT_SECRET || !process.env.TEACHER_PIN) {
  console.error("❌ فایل .env موجود نیست یا JWT_SECRET / TEACHER_PIN تنظیم نشده است.");
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 4000;
// Render بهطور خودکار آدرس سایتتان را در RENDER_EXTERNAL_URL میگذارد
const configuredOrigins = (process.env.FRONTEND_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = configuredOrigins.length ? configuredOrigins : "*";

app.set("trust proxy", 1);
app.use(cors({ origin: allowedOrigins, methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"], allowedHeaders: ["Content-Type", "Authorization"] }));
app.use(express.json({ limit: "1mb" }));

// فایلهای ضمیمه مسابقات قابل دانلود برای همگان (روی دیسک محلی یا Cloudflare R2)
app.get("/files/contests/:name", async (req, res) => {
  try {
    const file = await readStoredFile("contests", req.params.name);
    res.setHeader("X-Content-Type-Options", "nosniff");
    // فایل آپلودشده حتی اگر HTML باشد نتواند به localStorage یا کوکی سایت دسترسی پیدا کند
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Content-Type", file.contentType || "application/octet-stream");
    file.stream.on("error", () => res.destroy());
    file.stream.pipe(res);
  } catch {
    res.status(404).json({ error: "فایل پیدا نشد" });
  }
});

app.get("/api/health", async (req, res) => {
  try {
    await db.get("SELECT 1 AS ok");
    res.json({ ok: true, message: "سرور مسابقات فعال است" });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/contests", contestRoutes);
app.use("/api/submissions", submissionRoutes);
app.use("/api/rankings", rankingRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/users", userRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/messages", messageRoutes);

// سرویسدهی صفحه سایت (فقط index.html/tutorials.html و پوشه assets، نه فایلهای بکاند)
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "..", "index.html")));
app.get("/tutorials", (req, res) => res.sendFile(path.join(__dirname, "..", "tutorials.html")));
app.use("/assets", express.static(path.join(__dirname, "..", "assets")));

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "داده ارسالشده معتبر نیست" });
  }
  if (err.name === "MulterError") {
    const messages = {
      LIMIT_FILE_SIZE: "حجم فایل نباید بیشتر از ۱۰ مگابایت باشد",
      LIMIT_FILE_COUNT: "تعداد فایلها بیش از حد مجاز است",
      LIMIT_UNEXPECTED_FILE: "نام فیلد آپلود معتبر نیست",
    };
    return res.status(400).json({ error: messages[err.code] || "خطا در آپلود فایل" });
  }
  if (err.message && err.message.includes("مجاز نیست")) {
    return res.status(400).json({ error: err.message });
  }
  console.error("🔴 Error:", err);
  res.status(500).json({ error: "خطای داخلی سرور" });
});

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log("✅ سرور مسابقات آماده است");
      console.log(`   سایت:    http://localhost:${PORT}`);
      console.log(`   بکاند:  http://localhost:${PORT}/api/health`);
    });
  })
  .catch((err) => {
    console.error("❌ خطا در راهاندازی دیتابیس:", err);
    process.exit(1);
  });
