const express = require("express");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const { validatePassword } = require("./auth");

/** 현재 비밀번호를 확인하고 새 비밀번호로 바꾼다. 다른 기기의 세션은 끊는다. */
function passwordRouter({ db, auth, sessions, bcryptRounds, rateLimitMax }) {
  const router = express.Router();
  const findById = db.prepare("SELECT id, password_hash FROM users WHERE id = ?");
  const updateHash = db.prepare("UPDATE users SET password_hash = ? WHERE id = ?");

  // 로그인한 상태에서 현재 비밀번호를 무차별 대입하지 못하게 사용자별로 제한한다.
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: rateLimitMax,
    keyGenerator: (req) => `user:${req.userId}`,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "요청이 너무 많습니다. 잠시 후 다시 시도하세요." },
  });

  router.put("/me/password", auth, limiter, async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== "string" || !currentPassword) {
      return res.status(400).json({ error: "현재 비밀번호를 입력하세요." });
    }
    const pwError = validatePassword(newPassword);
    if (pwError) return res.status(400).json({ error: pwError });
    if (newPassword === currentPassword) {
      return res.status(400).json({ error: "현재 비밀번호와 다른 비밀번호를 입력하세요." });
    }

    const user = findById.get(req.userId);
    if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
    if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
      // 세션 만료(401)와 구분할 수 있게 code를 붙인다.
      return res.status(401).json({ error: "현재 비밀번호가 올바르지 않습니다.", code: "WRONG_PASSWORD" });
    }

    updateHash.run(await bcrypt.hash(newPassword, bcryptRounds), user.id);
    sessions.destroyOthers(user.id, req.sessionToken);
    res.status(204).end();
  });

  return router;
}

module.exports = { passwordRouter };
