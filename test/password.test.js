const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { setupApp, signup, sidFrom, VALID } = require("./helpers");

const NEW_PW = "newpass5678";

describe("PUT /api/me/password", () => {
  let ctx, me;
  beforeEach(async () => {
    ctx = setupApp();
    me = await signup(ctx.app);
  });

  const change = (body, sid = me.sid) => request(ctx.app).put("/api/me/password").set("Cookie", sid).send(body);
  const login = (password) => request(ctx.app).post("/api/login").send({ email: VALID.email, password });

  test("로그인하지 않으면 401 (code 없음)", async () => {
    const res = await request(ctx.app).put("/api/me/password").send({ currentPassword: VALID.password, newPassword: NEW_PW });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, undefined);
  });

  test("바꾸면 204, 새 비밀번호로만 로그인됨", async () => {
    const res = await change({ currentPassword: VALID.password, newPassword: NEW_PW });
    assert.equal(res.status, 204);
    assert.equal((await login(VALID.password)).status, 401);
    assert.equal((await login(NEW_PW)).status, 200);
  });

  test("bcrypt 해시로 저장", async () => {
    await change({ currentPassword: VALID.password, newPassword: NEW_PW });
    const row = ctx.db.prepare("SELECT password_hash FROM users").get();
    assert.match(row.password_hash, /^\$2[aby]\$/);
  });

  test("현재 비밀번호가 틀리면 401과 code WRONG_PASSWORD, 비밀번호는 그대로", async () => {
    const res = await change({ currentPassword: "wrong1234", newPassword: NEW_PW });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, "WRONG_PASSWORD");
    assert.equal((await login(VALID.password)).status, 200);
  });

  test("현재 비밀번호가 틀려도 지금 세션은 유지", async () => {
    await change({ currentPassword: "wrong1234", newPassword: NEW_PW });
    assert.equal((await request(ctx.app).get("/api/me").set("Cookie", me.sid)).status, 200);
  });

  for (const [label, newPassword] of [
    ["8자 미만", "abc123"],
    ["숫자 없음", "abcdefgh"],
    ["영문 없음", "12345678"],
    ["문자열 아님", 12345678],
  ]) {
    test(`새 비밀번호가 ${label}이면 400`, async () => {
      assert.equal((await change({ currentPassword: VALID.password, newPassword })).status, 400);
    });
  }

  test("현재 비밀번호가 없으면 400", async () => {
    assert.equal((await change({ newPassword: NEW_PW })).status, 400);
  });

  test("현재와 같은 비밀번호면 400", async () => {
    assert.equal((await change({ currentPassword: VALID.password, newPassword: VALID.password })).status, 400);
  });

  test("바꾸면 다른 기기 세션은 끊기고 지금 세션은 유지", async () => {
    const otherDevice = sidFrom(await login(VALID.password));
    await change({ currentPassword: VALID.password, newPassword: NEW_PW });
    assert.equal((await request(ctx.app).get("/api/me").set("Cookie", me.sid)).status, 200);
    assert.equal((await request(ctx.app).get("/api/me").set("Cookie", otherDevice)).status, 401);
  });

  test("다른 사용자의 비밀번호는 바뀌지 않음", async () => {
    await signup(ctx.app, { email: "other@example.com" });
    await change({ currentPassword: VALID.password, newPassword: NEW_PW });
    const res = await request(ctx.app).post("/api/login").send({ email: "other@example.com", password: VALID.password });
    assert.equal(res.status, 200);
  });

  test("사용자별 요청 횟수를 넘으면 429", async () => {
    const limited = setupApp({ rateLimitMax: 3 });
    const user = await signup(limited.app);
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const res = await request(limited.app).put("/api/me/password").set("Cookie", user.sid)
        .send({ currentPassword: "wrong1234", newPassword: NEW_PW });
      statuses.push(res.status);
    }
    assert.deepEqual(statuses, [401, 401, 401, 429]);
  });

  test("비밀번호가 로그에 남지 않음", async () => {
    const logged = [];
    const originals = { log: console.log, error: console.error, warn: console.warn };
    for (const k of Object.keys(originals)) console[k] = (...args) => logged.push(args.join(" "));
    try {
      await change({ currentPassword: "wrongSecret99", newPassword: NEW_PW });
      await change({ currentPassword: VALID.password, newPassword: "badSecret" });
      await change({ currentPassword: VALID.password, newPassword: NEW_PW });
    } finally {
      Object.assign(console, originals);
    }
    const all = logged.join("\n");
    for (const secret of ["wrongSecret99", "badSecret", NEW_PW, VALID.password]) {
      assert.ok(!all.includes(secret), `로그에 ${secret}이 있음`);
    }
  });
});
