const path = require("node:path");
const express = require("express");
const cookieParser = require("cookie-parser");
const { createSessionStore } = require("./sessions");
const { authRouter, requireAuth } = require("./auth");
const { profileRouter } = require("./profile");
const { avatarRouter, serveUploads } = require("./avatar");
const { passwordRouter } = require("./password");

const DEFAULT_UPLOAD_DIR = path.join(__dirname, "..", "uploads");

/**
 * Express 앱을 만든다. 테스트에서는 메모리 DB와 낮은 bcrypt 비용을 넘긴다.
 * @param {{ db: import("node:sqlite").DatabaseSync, bcryptRounds?: number, rateLimitMax?: number, uploadDir?: string }} options
 */
function createApp({ db, bcryptRounds = 12, rateLimitMax = 10, uploadDir = DEFAULT_UPLOAD_DIR }) {
  const app = express();
  const sessions = createSessionStore(db);
  const auth = requireAuth(sessions);

  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());

  app.use("/api", authRouter({ db, sessions, bcryptRounds, rateLimitMax }));
  app.use("/api", profileRouter({ db, auth }));
  app.use("/api", avatarRouter({ db, auth, uploadDir }));
  app.use("/api", passwordRouter({ db, auth, sessions, bcryptRounds, rateLimitMax }));
  // 이후 이슈(#8)의 API도 여기서 auth 미들웨어를 붙여 등록한다.

  app.use("/api", (req, res) => res.status(404).json({ error: "없는 API입니다." }));
  app.use("/uploads", serveUploads(uploadDir));
  app.use(express.static(path.join(__dirname, "..", "public")));

  // 요청 본문(비밀번호 등)은 로그에 남기지 않는다.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: "요청 형식이 올바르지 않습니다." });
    }
    console.error(`${req.method} ${req.path} 처리 중 오류:`, err.message);
    res.status(500).json({ error: "서버 오류가 발생했습니다." });
  });

  return { app, sessions, requireAuth: auth };
}

module.exports = { createApp };
