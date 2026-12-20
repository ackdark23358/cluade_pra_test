const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const { openDb } = require("../server/db");
const { createApp } = require("../server/app");

const VALID = { email: "User@Example.com", password: "abcd1234", name: "테스터" };

function setup(options = {}) {
  const db = openDb(":memory:");
  const created = createApp({ db, bcryptRounds: 4, rateLimitMax: 100, ...options });

  // 인증 미들웨어 확인용으로, 보호된 API가 하나 있는 앱
  const protectedApp = express();
  protectedApp.use(cookieParser());
  protectedApp.get("/protected", created.requireAuth, (req, res) => res.json({ userId: req.userId }));

  return { db, ...created, protectedApp };
}

const sidFrom = (res) => {
  const cookie = (res.headers["set-cookie"] || []).find((c) => c.startsWith("sid="));
  return cookie && cookie.split(";")[0];
};

describe("POST /api/signup", () => {
  let ctx;
  beforeEach(() => { ctx = setup(); });

  test("가입하면 201, 세션 쿠키 발급, 비밀번호 해시는 응답에 없음", async () => {
    const res = await request(ctx.app).post("/api/signup").send(VALID);
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body.user).sort(), ["avatarUrl", "bio", "email", "id", "name"]);
    assert.equal(res.body.user.email, "user@example.com");
    assert.ok(!JSON.stringify(res.body).includes("password"));

    const cookie = res.headers["set-cookie"].find((c) => c.startsWith("sid="));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });

  test("비밀번호는 bcrypt 해시로 저장", async () => {
    await request(ctx.app).post("/api/signup").send(VALID);
    const row = ctx.db.prepare("SELECT password_hash FROM users").get();
    assert.match(row.password_hash, /^\$2[aby]\$/);
    assert.notEqual(row.password_hash, VALID.password);
  });

  test("이메일 중복이면 409 (대소문자 무시)", async () => {
    await request(ctx.app).post("/api/signup").send(VALID);
    const res = await request(ctx.app).post("/api/signup").send({ ...VALID, email: "user@EXAMPLE.com" });
    assert.equal(res.status, 409);
  });

  for (const [label, body] of [
    ["8자 미만", { ...VALID, password: "abc123" }],
    ["숫자 없음", { ...VALID, password: "abcdefgh" }],
    ["영문 없음", { ...VALID, password: "12345678" }],
    ["72바이트 초과", { ...VALID, password: "a1" + "가".repeat(30) }],
    ["이메일 형식 오류", { ...VALID, email: "not-an-email" }],
    ["이름 없음", { ...VALID, name: "  " }],
    ["이름 50자 초과", { ...VALID, name: "a".repeat(51) }],
    ["비밀번호가 문자열이 아님", { ...VALID, password: 12345678 }],
  ]) {
    test(`${label}이면 400`, async () => {
      const res = await request(ctx.app).post("/api/signup").send(body);
      assert.equal(res.status, 400);
      assert.equal(ctx.db.prepare("SELECT COUNT(*) n FROM users").get().n, 0);
    });
  }

  test("JSON 형식이 깨지면 400", async () => {
    const res = await request(ctx.app)
      .post("/api/signup")
      .set("Content-Type", "application/json")
      .send("{bad json");
    assert.equal(res.status, 400);
  });
});

describe("POST /api/login", () => {
  let ctx;
  beforeEach(async () => {
    ctx = setup();
    await request(ctx.app).post("/api/signup").send(VALID);
  });

  test("맞으면 200과 새 세션 쿠키", async () => {
    const res = await request(ctx.app)
      .post("/api/login")
      .send({ email: "user@example.com", password: VALID.password });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.name, VALID.name);
    assert.ok(sidFrom(res));
  });

  test("비밀번호가 틀린 경우와 없는 이메일은 같은 401 메시지", async () => {
    const wrongPw = await request(ctx.app).post("/api/login").send({ email: VALID.email, password: "wrong1234" });
    const noUser = await request(ctx.app).post("/api/login").send({ email: "nobody@example.com", password: "wrong1234" });
    assert.equal(wrongPw.status, 401);
    assert.equal(noUser.status, 401);
    assert.equal(wrongPw.body.error, noUser.body.error);
    assert.equal(sidFrom(wrongPw), undefined);
  });

  test("요청 횟수를 넘으면 429", async () => {
    const limited = setup({ rateLimitMax: 3 });
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const res = await request(limited.app).post("/api/login").send({ email: "a@b.co", password: "x" });
      statuses.push(res.status);
    }
    assert.deepEqual(statuses, [401, 401, 401, 429]);
  });
});

describe("인증 미들웨어와 세션", () => {
  let ctx, sid, userId;
  beforeEach(async () => {
    ctx = setup();
    const res = await request(ctx.app).post("/api/signup").send(VALID);
    sid = sidFrom(res);
    userId = res.body.user.id;
  });

  test("쿠키가 없으면 401", async () => {
    const res = await request(ctx.protectedApp).get("/protected");
    assert.equal(res.status, 401);
  });

  test("잘못된 쿠키면 401", async () => {
    const res = await request(ctx.protectedApp).get("/protected").set("Cookie", "sid=forged");
    assert.equal(res.status, 401);
  });

  test("유효한 세션이면 통과하고 사용자 id를 넘김", async () => {
    const res = await request(ctx.protectedApp).get("/protected").set("Cookie", sid);
    assert.equal(res.status, 200);
    assert.equal(res.body.userId, userId);
  });

  test("DB에는 토큰 원문이 아니라 해시만 저장", () => {
    const token = sid.slice("sid=".length);
    const row = ctx.db.prepare("SELECT token_hash FROM sessions").get();
    assert.notEqual(row.token_hash, token);
    assert.match(row.token_hash, /^[0-9a-f]{64}$/);
  });

  test("만료된 세션은 401", async () => {
    ctx.db.prepare("UPDATE sessions SET expires_at = ?").run(Date.now() - 1);
    const res = await request(ctx.protectedApp).get("/protected").set("Cookie", sid);
    assert.equal(res.status, 401);
  });

  test("destroy하면 그 세션은 더 쓸 수 없음 (#8 로그아웃용)", async () => {
    ctx.sessions.destroy(sid.slice("sid=".length));
    const res = await request(ctx.protectedApp).get("/protected").set("Cookie", sid);
    assert.equal(res.status, 401);
  });

  test("destroyOthers는 현재 세션만 남김 (#6 비밀번호 변경용)", async () => {
    const other = sidFrom(
      await request(ctx.app).post("/api/login").send({ email: VALID.email, password: VALID.password })
    );
    ctx.sessions.destroyOthers(userId, sid.slice("sid=".length));
    assert.equal((await request(ctx.protectedApp).get("/protected").set("Cookie", sid)).status, 200);
    assert.equal((await request(ctx.protectedApp).get("/protected").set("Cookie", other)).status, 401);
  });
});

describe("정적 파일", () => {
  test("public 폴더 밖의 파일은 내보내지 않음", async () => {
    const { app } = setup();
    assert.equal((await request(app).get("/login.html")).status, 200);
    assert.equal((await request(app).get("/package.json")).status, 404);
    assert.equal((await request(app).get("/server/auth.js")).status, 404);
  });

  test("없는 API는 JSON 404", async () => {
    const { app } = setup();
    const res = await request(app).get("/api/nope");
    assert.equal(res.status, 404);
    assert.ok(res.body.error);
  });
});
