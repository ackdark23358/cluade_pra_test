const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const request = require("supertest");
const { setupApp, signup } = require("./helpers");
const { detectImageType } = require("../server/avatar");

// 형식별 최소 매직 넘버를 가진 가짜 이미지
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(32)]);

describe("detectImageType", () => {
  test("PNG, JPG, WEBP를 내용으로 알아냄", () => {
    assert.equal(detectImageType(PNG), "png");
    assert.equal(detectImageType(JPG), "jpg");
    assert.equal(detectImageType(WEBP), "webp");
  });
  test("다른 형식이나 빈 파일은 null", () => {
    assert.equal(detectImageType(Buffer.from("GIF89a")), null);
    assert.equal(detectImageType(Buffer.from("<svg></svg>")), null);
    assert.equal(detectImageType(Buffer.alloc(0)), null);
  });
});

describe("POST /api/me/avatar", () => {
  let ctx, me;
  beforeEach(async () => {
    ctx = setupApp();
    me = await signup(ctx.app);
  });

  const upload = (buf, filename = "a.png", contentType = "image/png", sid = me.sid) =>
    request(ctx.app).post("/api/me/avatar").set("Cookie", sid).attach("avatar", buf, { filename, contentType });

  const files = () => fs.readdirSync(ctx.uploadDir);

  test("로그인하지 않으면 401, 파일을 저장하지 않음", async () => {
    const res = await request(ctx.app).post("/api/me/avatar").attach("avatar", PNG, "a.png");
    assert.equal(res.status, 401);
    assert.deepEqual(files(), []);
  });

  for (const [type, buf, name, mime] of [
    ["png", PNG, "me.png", "image/png"],
    ["jpg", JPG, "me.jpeg", "image/jpeg"],
    ["webp", WEBP, "me.webp", "image/webp"],
  ]) {
    test(`${type}를 올리면 저장하고 프로필 이미지 URL을 갱신`, async () => {
      const res = await upload(buf, name, mime);
      assert.equal(res.status, 200);
      assert.match(res.body.user.avatarUrl, new RegExp(`^/uploads/[0-9a-f]{32}\\.${type}$`));
      assert.deepEqual(files(), [path.basename(res.body.user.avatarUrl)]);

      const me2 = await request(ctx.app).get("/api/me").set("Cookie", me.sid);
      assert.equal(me2.body.user.avatarUrl, res.body.user.avatarUrl);

      const served = await request(ctx.app).get(res.body.user.avatarUrl);
      assert.equal(served.status, 200);
      assert.equal(served.headers["x-content-type-options"], "nosniff");
      assert.ok(Buffer.from(served.body).equals(buf));
    });
  }

  test("올린 파일 이름은 쓰지 않음", async () => {
    const res = await upload(PNG, "../../evil name.png");
    assert.equal(res.status, 200);
    assert.ok(!res.body.user.avatarUrl.includes("evil"));
  });

  test("새 이미지를 올리면 이전 이미지를 지움", async () => {
    const first = await upload(PNG);
    const second = await upload(JPG, "b.jpg", "image/jpeg");
    assert.notEqual(first.body.user.avatarUrl, second.body.user.avatarUrl);
    // 이전 파일 삭제는 비동기라 잠시 기다린다.
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(files(), [path.basename(second.body.user.avatarUrl)]);
  });

  test("확장자와 Content-Type을 속여도 내용이 이미지가 아니면 400", async () => {
    const res = await upload(Buffer.from("<script>alert(1)</script>"), "x.png", "image/png");
    assert.equal(res.status, 400);
    assert.deepEqual(files(), []);
  });

  test("GIF는 400", async () => {
    const res = await upload(Buffer.from("GIF89a" + "\0".repeat(32)), "x.gif", "image/gif");
    assert.equal(res.status, 400);
  });

  test("5MB를 넘으면 400", async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    const res = await upload(big);
    assert.equal(res.status, 400);
    assert.match(res.body.error, /5MB/);
    assert.deepEqual(files(), []);
  });

  test("정확히 5MB는 허용", async () => {
    const exact = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 - PNG.length)]);
    assert.equal((await upload(exact)).status, 200);
  });

  test("파일 없이 보내면 400", async () => {
    const res = await request(ctx.app).post("/api/me/avatar").set("Cookie", me.sid).field("x", "y");
    assert.equal(res.status, 400);
  });

  test("다른 필드 이름으로 보내면 400", async () => {
    const res = await request(ctx.app).post("/api/me/avatar").set("Cookie", me.sid).attach("file", PNG, "a.png");
    assert.equal(res.status, 400);
  });

  test("다른 사용자의 이미지는 바뀌지 않음", async () => {
    const other = await signup(ctx.app, { email: "other@example.com" });
    await upload(PNG);
    const res = await request(ctx.app).get("/api/me").set("Cookie", other.sid);
    assert.equal(res.body.user.avatarUrl, null);
  });

  test("업로드 폴더 밖 경로는 내보내지 않음", async () => {
    const res = await request(ctx.app).get("/uploads/..%2Fpackage.json");
    assert.notEqual(res.status, 200);
  });
});
