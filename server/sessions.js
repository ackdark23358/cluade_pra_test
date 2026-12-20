const crypto = require("node:crypto");

const SESSION_COOKIE = "sid";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

/**
 * 서버 세션 저장소. 세션을 서버에서 지울 수 있어서
 * 로그아웃(#8)과 비밀번호 변경 후 다른 기기 세션 무효화(#6)에 쓴다.
 */
function createSessionStore(db) {
  const insert = db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  );
  const find = db.prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?");
  const remove = db.prepare("DELETE FROM sessions WHERE token_hash = ?");
  const removeUserExcept = db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?");
  const removeExpired = db.prepare("DELETE FROM sessions WHERE expires_at <= ?");

  return {
    /** 새 세션을 만들고 쿠키에 넣을 토큰 원문을 돌려준다. */
    create(userId) {
      const token = crypto.randomBytes(32).toString("base64url");
      const now = Date.now();
      removeExpired.run(now);
      insert.run(hashToken(token), userId, now + SESSION_TTL_MS, now);
      return token;
    },

    /** 유효한 세션이면 사용자 id, 아니면 null. */
    getUserId(token) {
      if (!token) return null;
      const row = find.get(hashToken(token));
      if (!row) return null;
      if (row.expires_at <= Date.now()) {
        remove.run(hashToken(token));
        return null;
      }
      return row.user_id;
    },

    destroy(token) {
      if (token) remove.run(hashToken(token));
    },

    /** 이 토큰을 뺀 사용자의 모든 세션을 지운다. */
    destroyOthers(userId, keepToken) {
      removeUserExcept.run(userId, keepToken ? hashToken(keepToken) : "");
    },
  };
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_MS,
    path: "/",
  };
}

module.exports = { createSessionStore, sessionCookieOptions, SESSION_COOKIE };
