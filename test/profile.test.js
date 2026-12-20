const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { setupApp, signup } = require("./helpers");

describe("GET /api/me", () => {
  let ctx, me;
  beforeEach(async () => {
    ctx = setupApp();
    me = await signup(ctx.app);
  });

  test("로그인하지 않으면 401", async () => {
    assert.equal((await request(ctx.app).get("/api/me")).status, 401);
  });

  test("내 프로필을 돌려주고 민감 정보는 없음", async () => {
    const res = await request(ctx.app).get("/api/me").set("Cookie", me.sid);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.user, me.user);
    assert.ok(!JSON.stringify(res.body).includes("password"));
  });

  test("다른 사용자의 세션으로는 그 사용자의 정보만 보임", async () => {
    const other = await signup(ctx.app, { email: "other@example.com", name: "다른 사람" });
    const res = await request(ctx.app).get("/api/me").set("Cookie", other.sid);
    assert.equal(res.body.user.name, "다른 사람");
  });
});

describe("PATCH /api/me", () => {
  let ctx, me;
  beforeEach(async () => {
    ctx = setupApp();
    me = await signup(ctx.app);
  });

  const patch = (body, sid = me.sid) => request(ctx.app).patch("/api/me").set("Cookie", sid).send(body);

  test("로그인하지 않으면 401", async () => {
    assert.equal((await request(ctx.app).patch("/api/me").send({ bio: "x" })).status, 401);
  });

  test("소개를 저장하고 앞뒤 공백을 지움", async () => {
    const res = await patch({ bio: "  안녕하세요\n반갑습니다  " });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.bio, "안녕하세요\n반갑습니다");
    const again = await request(ctx.app).get("/api/me").set("Cookie", me.sid);
    assert.equal(again.body.user.bio, "안녕하세요\n반갑습니다");
  });

  test("200자는 되고 201자는 400", async () => {
    assert.equal((await patch({ bio: "가".repeat(200) })).status, 200);
    const res = await patch({ bio: "가".repeat(201) });
    assert.equal(res.status, 400);
    const after = await request(ctx.app).get("/api/me").set("Cookie", me.sid);
    assert.equal(after.body.user.bio.length, 200);
  });

  test("빈 문자열로 소개를 지울 수 있음", async () => {
    await patch({ bio: "something" });
    assert.equal((await patch({ bio: "" })).body.user.bio, "");
  });

  test("bio가 없거나 문자열이 아니면 400", async () => {
    assert.equal((await patch({})).status, 400);
    assert.equal((await patch({ bio: 123 })).status, 400);
  });

  test("다른 필드(이메일, 이름, id)는 바꾸지 않음", async () => {
    const res = await patch({ bio: "hi", email: "hacker@x.com", name: "바뀜", id: 999 });
    assert.equal(res.body.user.email, me.user.email);
    assert.equal(res.body.user.name, me.user.name);
    assert.equal(res.body.user.id, me.user.id);
  });

  test("다른 사용자의 소개는 바뀌지 않음", async () => {
    const other = await signup(ctx.app, { email: "other@example.com" });
    await patch({ bio: "내 소개" });
    const res = await request(ctx.app).get("/api/me").set("Cookie", other.sid);
    assert.equal(res.body.user.bio, "");
  });

  test("HTML이 들어 있어도 원문 그대로 저장 (출력 시 이스케이프)", async () => {
    const bio = '<img src=x onerror="alert(1)">';
    assert.equal((await patch({ bio })).body.user.bio, bio);
  });
});
