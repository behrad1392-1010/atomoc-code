// uploads.js — سه حالت ذخیره فایل:
// ۱) محلی (پیشفرض بدون DATABASE_URL): پوشه backend/data/uploads
// ۲) Neon: اگر DATABASE_URL باشد ولی R2 تنظیم نشده باشد، فایلها داخل همان دیتابیس (BYTEA)
// ۳) Cloudflare R2: اگر متغیرهای R2 پر باشند (اختیاری)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");
const multer = require("multer");
const { db } = require("./db");

// تمام فایلهای محلی زیر data قرار میگیرند تا در دیپلوی فقط یک پوشه دائمی لازم باشد
const UPLOAD_ROOT = path.join(__dirname, "data", "uploads");

const ALLOWED_EXT = new Set([
  ".txt", ".md", ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv",
  ".py", ".js", ".jsx", ".ts", ".tsx", ".html", ".css", ".json", ".xml",
  ".java", ".c", ".cpp", ".cs", ".go", ".rb", ".php", ".sql", ".sh",
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".zip", ".rar", ".7z",
]);

const USE_R2 = Boolean(
  process.env.R2_ACCOUNT_ID &&
  process.env.R2_BUCKET &&
  process.env.R2_ACCESS_KEY_ID &&
  process.env.R2_SECRET_ACCESS_KEY
);
// اگر دیتابیس ابری داریم ولی R2 نیست، فایلها را همانجا ذخیره میکنیم
const USE_DB_FILES = Boolean(process.env.DATABASE_URL) && !USE_R2;

let s3 = null;
let S3Commands = null;
if (USE_R2) {
  const { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } = require("@aws-sdk/client-s3");
  s3 = new S3Client({
    region: "auto",
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  S3Commands = { PutObjectCommand, DeleteObjectCommand, GetObjectCommand };
}

function safeExtension(originalName) {
  const ext = path.extname(originalName).toLowerCase();
  return ALLOWED_EXT.has(ext) ? ext : "";
}

function randomName(originalName) {
  return `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${safeExtension(originalName)}`;
}

/** middleware آپلود؛ در حالت ابری فایلها در حافظه میمانند تا ذخیره شوند */
function uploader(subdir, { field, maxCount = 1 } = {}) {
  const destination = path.join(UPLOAD_ROOT, subdir);
  fs.mkdirSync(destination, { recursive: true });

  const storage = USE_R2 || USE_DB_FILES
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: (req, file, cb) => cb(null, destination),
        filename: (req, file, cb) => cb(null, randomName(file.originalname)),
      });

  const multerInstance = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024, files: maxCount, fieldSize: 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALLOWED_EXT.has(ext)) {
        return cb(new Error(`نوع فایل "${ext || "ناشناخته"}" مجاز نیست`));
      }
      cb(null, true);
    },
  });

  return maxCount === 1 ? multerInstance.single(field) : multerInstance.array(field, maxCount);
}

/** بعد از multer، فایلها را در حالت ابری ذخیره میکند و filename را به کلید ذخیره تبدیل میکند */
async function persistUploads(subdir, files) {
  if (!USE_R2 && !USE_DB_FILES) return files;

  for (const file of files || []) {
    const key = randomName(file.originalname);
    if (USE_R2) {
      await s3.send(new S3Commands.PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype || "application/octet-stream",
      }));
    } else {
      await db.run(
        "INSERT INTO stored_files (key, data, mime, created_at) VALUES (?, ?, ?, ?)",
        [key, file.buffer, file.mimetype || "application/octet-stream", new Date().toISOString()]
      );
    }
    file.filename = key;
  }
  return files;
}

/** حذف فایل از هر سه حالت */
async function removeStoredFile(subdir, storedName) {
  if (!storedName || path.basename(storedName) !== storedName) return;

  if (USE_R2) {
    await s3.send(new S3Commands.DeleteObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: storedName,
    }));
    return;
  }
  if (USE_DB_FILES) {
    await db.run("DELETE FROM stored_files WHERE key = ?", [storedName]);
    return;
  }

  await fs.promises.unlink(path.join(UPLOAD_ROOT, subdir, storedName)).catch(() => {});
}

/** خواندن فایل بهصورت Stream برای دانلود امن */
async function readStoredFile(subdir, storedName) {
  if (!storedName || path.basename(storedName) !== storedName) {
    throw new Error("نام فایل معتبر نیست");
  }

  if (USE_R2) {
    const result = await s3.send(new S3Commands.GetObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: storedName,
    }));
    return { stream: result.Body, contentType: result.ContentType || "application/octet-stream" };
  }

  if (USE_DB_FILES) {
    const row = await db.get("SELECT data, mime FROM stored_files WHERE key = ?", [storedName]);
    if (!row || !row.data) throw new Error("فایل پیدا نشد");
    return {
      stream: Readable.from([row.data]),
      contentType: row.mime || "application/octet-stream",
    };
  }

  const fullPath = path.join(UPLOAD_ROOT, subdir, storedName);
  if (!fs.existsSync(fullPath)) throw new Error("فایل پیدا نشد");
  return {
    stream: fs.createReadStream(fullPath),
    contentType: "application/octet-stream",
  };
}

module.exports = {
  UPLOAD_ROOT,
  uploader,
  persistUploads,
  removeStoredFile,
  readStoredFile,
  USE_R2,
  USE_DB_FILES,
};
