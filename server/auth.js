const express = require("express");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const { sessionCookieOptions, SESSION_COOKIE } = require("./sessions");

const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
const PASSWORD_MAX_BYTES = 72; // bcrypt는 72바이트 뒤를 무시한다.
const NAME_MAX = 50;

const LOGIN_FAILED = "이메일 또는 비밀번호가 올바르지 않습니다.";

/** 응답에 내보내도 되는 사용자 필드만 고른다. 비밀번호 해시는 절대 넣지 않는다. */
function publicUser(row) {
  return { id: row.id, email: row.email, name: row.name, bio: row.bio, avatarUrl: row.avatar_url };
}

function validatePassword(password) {
  if (typeof password !== "string" || !PASSWORD_RULE.test(password)) {
    return "비밀번호는 8자 이상이며 영문과 숫자를 모두 포함해야 합니다.";
  }
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
    return `비밀번호는 ${PASSWORD_MAX_BYTES}바이트 이하여야 합니다.`;
  }
  return null;
}

const normalizeEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : "");

/** 세션 쿠키를 확인해 로그인하지 않은 요청은 401로 막는다. req.userId, req.sessionToken을 채운다. */
function requireAuth(sessions) {
  return (req, res, next) => {
    const token = req.cookies?.[SESSION_COOKIE];
    const userId = sessions.getUserId(token);
    if (!userId) {
      if (token) res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
      return res.status(401).json({ error: "로그인이 필요합니다." });
    }
    req.userId = userId;
    req.sessionToken = token;
    next();
  };
}

function authRouter({ db, sessions, bcryptRounds, rateLimitMax }) {
  const router = express.Router();
  const findByEmail = db.prepare("SELECT * FROM users WHERE email = ?");
  const insertUser = db.prepare(
    "INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?) RETURNING *"
  );

  // 없는 이메일로 로그인해도 해시 비교를 한 번 해서, 응답 시간으로 계정 존재 여부가 드러나지 않게 한다.
  const dummyHash = bcrypt.hashSync("dummy-password-0", bcryptRounds);

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: rateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "요청이 너무 많습니다. 잠시 후 다시 시도하세요." },
  });

  function startSession(res, userId) {
    const token = sessions.create(userId);
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  }

  router.post("/signup", limiter, async (req, res) => {
    const { password } = req.body ?? {};
    const email = normalizeEmail(req.body?.email);
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";

    if (!EMAIL_RULE.test(email) || email.length > 254) {
      return res.status(400).json({ error: "올바른 이메일을 입력하세요." });
    }
    const pwError = validatePassword(password);
    if (pwError) return res.status(400).json({ error: pwError });
    if (!name || name.length > NAME_MAX) {
      return res.status(400).json({ error: `이름은 1~${NAME_MAX}자로 입력하세요.` });
    }
    if (findByEmail.get(email)) {
      return res.status(409).json({ error: "이미 가입된 이메일입니다." });
    }

    const hash = await bcrypt.hash(password, bcryptRounds);
    let user;
    try {
      user = insertUser.get(email, hash, name);
    } catch (err) {
      // 위 중복 검사와 INSERT 사이에 같은 이메일이 먼저 가입된 경우
      if (String(err.message).includes("UNIQUE")) {
        return res.status(409).json({ error: "이미 가입된 이메일입니다." });
      }
      throw err;
    }
    startSession(res, user.id);
    res.status(201).json({ user: publicUser(user) });
  });

  router.post("/login", limiter, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    const user = email ? findByEmail.get(email) : undefined;
    const ok = await bcrypt.compare(password, user ? user.password_hash : dummyHash);
    if (!user || !ok) return res.status(401).json({ error: LOGIN_FAILED });

    sessions.destroy(req.cookies?.[SESSION_COOKIE]);
    startSession(res, user.id);
    res.json({ user: publicUser(user) });
  });

  // 세션이 이미 끝났어도 쿠키를 지우고 성공으로 응답한다. 여러 번 불러도 결과가 같다.
  router.post("/logout", (req, res) => {
    sessions.destroy(req.cookies?.[SESSION_COOKIE]);
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
    res.status(204).end();
  });

  return router;
}

module.exports = { authRouter, requireAuth, publicUser, validatePassword };
