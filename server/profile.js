const express = require("express");
const { publicUser } = require("./auth");

const BIO_MAX = 200;

/** 로그인한 사용자 본인의 프로필 API. 모든 경로에 auth 미들웨어가 붙는다. */
function profileRouter({ db, auth }) {
  const router = express.Router();
  const findById = db.prepare("SELECT * FROM users WHERE id = ?");
  const updateBio = db.prepare("UPDATE users SET bio = ? WHERE id = ? RETURNING *");

  router.get("/me", auth, (req, res) => {
    const user = findById.get(req.userId);
    if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
    res.json({ user: publicUser(user) });
  });

  // 지금은 소개만 바꿀 수 있다. 다른 필드는 무시한다.
  router.patch("/me", auth, (req, res) => {
    const { bio } = req.body ?? {};
    if (typeof bio !== "string") {
      return res.status(400).json({ error: "소개(bio)를 문자열로 보내세요." });
    }
    const trimmed = bio.trim();
    if (trimmed.length > BIO_MAX) {
      return res.status(400).json({ error: `소개는 ${BIO_MAX}자 이하로 입력하세요.` });
    }
    // 저장은 원문 그대로 한다. 화면에 출력할 때 textContent로 넣어 XSS를 막는다.
    const user = updateBio.get(trimmed, req.userId);
    if (!user) return res.status(401).json({ error: "로그인이 필요합니다." });
    res.json({ user: publicUser(user) });
  });

  return router;
}

module.exports = { profileRouter, BIO_MAX };
