// 프로필 기능의 주요 사용자 흐름을 실제 브라우저로 확인한다. 실행: `npm run e2e`
// 시나리오마다 새 서버(임시 DB, 임시 업로드 폴더)와 새 브라우저 컨텍스트에서 시작한다.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const {
  startServer, launchBrowser, openPage, waitForPath, fill, signupViaUi, loginViaUi, TINY_PNG,
} = require("./helpers");

const USER = { name: "브라우저테스터", email: "e2e@example.com", password: "abcd1234" };

describe("프로필 E2E", () => {
  let browser;
  let server;
  let ctx; // { context, page, errors }
  // 업로드할 파일을 둘 폴더. Windows에서는 Chrome이 파일을 잡고 있으므로 브라우저를 닫은 뒤 지운다.
  let fileDir;

  before(async () => {
    fileDir = fs.mkdtempSync(path.join(os.tmpdir(), "pra-e2e-files-"));
    try {
      browser = await launchBrowser();
    } catch (err) {
      console.error(`E2E 테스트를 실행할 수 없습니다: ${err.message}`);
      throw err;
    }
  });

  after(async () => {
    if (browser) await browser.close();
    fs.rmSync(fileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  beforeEach(async () => {
    server = await startServer();
    ctx = await openPage(browser);
  });

  afterEach(async () => {
    // 모든 시나리오에서 페이지 JS 오류가 없어야 한다.
    const errors = ctx ? ctx.errors : [];
    if (ctx) await ctx.context.close();
    if (server) await server.stop();
    ctx = null;
    server = null;
    assert.deepEqual(errors, [], "페이지에서 JS 오류가 발생했습니다.");
  });

  it("로그인 없이 프로필에 접근하면 로그인 페이지로 이동한다", async () => {
    const { page } = ctx;
    await page.goto(`${server.baseUrl}/profile.html`);
    await waitForPath(page, "/login.html");
    await page.waitForSelector("#login-form", { visible: true });
  });

  it("회원가입하면 프로필이 표시된다", async () => {
    const { page } = ctx;
    await signupViaUi(page, server.baseUrl, USER);
    assert.equal(await page.$eval("#name", (el) => el.textContent), USER.name);
    assert.equal(await page.$eval("#email", (el) => el.textContent), USER.email);
  });

  it("소개를 저장하면 표시되고, HTML은 실행되지 않고 글자로 보인다", async () => {
    const { page } = ctx;
    await signupViaUi(page, server.baseUrl, USER);
    const bio = '<img src=x onerror="window.__xss=1"><b>굵게</b>';

    await page.click("#bio-edit");
    await page.waitForSelector("#bio-form", { visible: true });
    await fill(page, "#bio-input", bio);
    await page.click("#bio-save");
    await page.waitForSelector("#bio-text", { visible: true });

    assert.equal(await page.$eval("#bio-text", (el) => el.textContent), bio);
    assert.equal(await page.$eval("#bio-text", (el) => el.children.length), 0, "소개가 HTML 요소로 들어갔습니다.");
    assert.equal(await page.evaluate("window.__xss"), undefined, "소개의 HTML이 실행되었습니다.");

    // 새로고침해도 서버에 저장된 값이 보인다.
    await page.reload();
    await page.waitForSelector("#profile-view", { visible: true });
    assert.equal(await page.$eval("#bio-text", (el) => el.textContent), bio);
    assert.equal(await page.evaluate("window.__xss"), undefined, "소개의 HTML이 실행되었습니다.");
  });

  it("프로필 이미지를 올리면 /uploads/ 이미지가 보인다", async () => {
    const { page } = ctx;
    await signupViaUi(page, server.baseUrl, USER);

    const file = path.join(fileDir, "avatar.png");
    fs.writeFileSync(file, TINY_PNG);
    const input = await page.$("#avatar-input");
    await input.uploadFile(file);
    await page.waitForSelector("#avatar-save:not([disabled])");
    await page.click("#avatar-save");

    // 크기 제한 메시지나 미리보기 방식은 바뀔 수 있으므로 결과 이미지만 확인한다.
    await page.waitForFunction(
      (el) => new URL(el.src).pathname.startsWith("/uploads/") && el.complete && el.naturalWidth > 0,
      {},
      await page.$("#avatar")
    );
  });

  it("비밀번호를 바꾸면 새 비밀번호로 로그인되고, 예전 비밀번호로는 되지 않는다", async () => {
    const { page } = ctx;
    await signupViaUi(page, server.baseUrl, USER);
    const newPassword = "newpass5678";

    await fill(page, "#pw-current", USER.password);
    await fill(page, "#pw-new", newPassword);
    await fill(page, "#pw-confirm", newPassword);
    await page.click("#pw-submit");
    await page.waitForFunction((el) => el.classList.contains("ok") && el.textContent.length > 0, {}, await page.$("#pw-msg"));

    await page.click("#logout");
    await waitForPath(page, "/login.html");

    await loginViaUi(page, server.baseUrl, { email: USER.email, password: USER.password });
    await page.waitForFunction((el) => el.textContent.length > 0, {}, await page.$("#msg"));
    assert.equal(new URL(page.url()).pathname, "/login.html");

    await loginViaUi(page, server.baseUrl, { email: USER.email, password: newPassword });
    await waitForPath(page, "/profile.html");
    await page.waitForSelector("#profile-view", { visible: true });
    assert.equal(await page.$eval("#name", (el) => el.textContent), USER.name);
  });

  it("로그아웃 후 뒤로 가기를 해도 프로필이 보이지 않는다", async () => {
    const { page } = ctx;
    await signupViaUi(page, server.baseUrl, USER);
    // 로그인 화면 → 프로필 순서로 기록을 남긴다.
    await page.click("#logout");
    await waitForPath(page, "/login.html");
    await loginViaUi(page, server.baseUrl, USER);
    await waitForPath(page, "/profile.html");
    await page.waitForSelector("#profile-view", { visible: true });

    await page.click("#logout");
    await waitForPath(page, "/login.html");

    await page.goBack();
    // 뒤로 간 곳이 프로필 페이지라면 로그인 페이지로 다시 보내져야 한다.
    await new Promise((r) => setTimeout(r, 500));
    if (new URL(page.url()).pathname === "/profile.html") await waitForPath(page, "/login.html");
    const profileShown = await page.$eval("body", (body) => {
      const view = body.querySelector("#profile-view");
      return Boolean(view && !view.hidden);
    });
    assert.equal(profileShown, false, "로그아웃 후 뒤로 가기에서 프로필이 보입니다.");
    const text = await page.$eval("body", (body) => body.innerText);
    assert.ok(!text.includes(USER.email), "로그아웃 후 뒤로 가기에서 사용자 정보가 보입니다.");

    // 프로필 주소로 바로 가도 로그인 페이지로 이동한다.
    await page.goto(`${server.baseUrl}/profile.html`);
    await waitForPath(page, "/login.html");
  });
});
