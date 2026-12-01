// middleware/auth.js — بررسی توکن معلم
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET;

function readToken(req) {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

function verify(token) {
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return payload && payload.role === "teacher";
  } catch {
    return false;
  }
}

/** فقط معلم واردشده اجازه دارد */
function requireTeacher(req, res, next) {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ error: "برای این کار باید وارد پنل مدیریت شوید" });
  }
  if (!verify(token)) {
    return res.status(401).json({ error: "ورود شما منقضی شده است، دوباره وارد شوید" });
  }
  req.teacher = true;
  next();
}

/** اگر توکن معتبر بود تشخیص میدهد وگرنه بدون خطا ادامه میدهد (برای لیست عمومی) */
function optionalTeacher(req, res, next) {
  const token = readToken(req);
  req.teacher = token ? verify(token) : false;
  next();
}

module.exports = { requireTeacher, optionalTeacher };
