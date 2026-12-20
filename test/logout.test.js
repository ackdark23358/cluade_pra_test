const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { setupApp, signup, sidFrom, VALID } = require("./helpers");

describe("POST /api/logout", () => {
  let ctx, me;
  beforeEach(async () => {
    ctx = setupApp();
    me = await signup(ctx.app);
  });

  const logout = (sid) => {
    const req = request(ctx.app).post("/api/logout");
    return sid ? req.set("Cookie", sid) : req;
  };

  test("204, 쿠키를 지우라고 응답", async () => {
    const res = await logout(me.sid);
    assert.equal(res.status, 204);
    const cookie = res.headers["set-cookie"].find((c) => c.startsWith("sid="));
    assert.match(cookie, /^sid=;/);
    assert.match(cookie, /Expires=Thu, 01 Jan 1970/);
    assert.match(cookie, /HttpOnly/i);
  });

  test("서버 세션을 지워서 같은 쿠키로는 더 못 씀", async () => {
    await logout(me.sid);
    assert.equal((await request(ctx.app).get("/api/me").set("Cookie", me.sid)).status, 401);
    assert.equal(ctx.db.prepare("SELECT COUNT(*) n FROM sessions").get().n, 0);
  });

  test("다른 기기 세션은 그대로", async () => {
    const other = sidFrom(await request(ctx.app).post("/api/login").send({ email: VALID.email, password: VALID.password }));
    await logout(me.sid);
    assert.equal((await request(ctx.app).get("/api/me").set("Cookie", other)).status, 200);
  });

  test("쿠키가 없거나 이미 로그아웃했어도 204", async () => {
    assert.equal((await logout()).status, 204);
    await logout(me.sid);
    assert.equal((await logout(me.sid)).status, 204);
  });
});

describe("브라우저 캐시", () => {
  test("API 응답은 no-store (로그아웃 후 뒤로 가기에서 캐시된 프로필 방지)", async () => {
    const { app } = setupApp();
    const me = await signup(app);
    const res = await request(app).get("/api/me").set("Cookie", me.sid);
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal((await request(app).get("/api/nope")).headers["cache-control"], "no-store");
  });

  test("HTML은 no-store로 내보냄 (뒤로 가기 캐시 방지)", async () => {
    const { app } = setupApp();
    for (const page of ["/profile.html", "/login.html"]) {
      const res = await request(app).get(page);
      assert.equal(res.headers["cache-control"], "no-store", page);
    }
  });
});
