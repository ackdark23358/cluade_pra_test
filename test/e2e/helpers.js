// 브라우저 E2E 테스트 도우미. `npm run e2e`로 실행한다 (`npm test`에는 들어가지 않는다).
// 시스템에 설치된 Chrome을 headless로 띄우고, 테스트마다 임시 DB와 임시 업로드 폴더로 실제 서버를 새로 띄운다.

const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const puppeteer = require("puppeteer-core");

const ROOT = path.join(__dirname, "..", "..");

/** Windows에 Chrome이 기본으로 설치되는 경로들 */
function defaultChromePaths() {
  const bases = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA]
    .concat(["C:\\Program Files", "C:\\Program Files (x86)"]);
  const paths = bases.filter(Boolean).map((base) => path.join(base, "Google", "Chrome", "Application", "chrome.exe"));
  return [...new Set(paths)];
}

/** CHROME_PATH 환경 변수, 없으면 Windows 기본 설치 경로에서 Chrome을 찾는다. 못 찾으면 이유와 함께 예외를 던진다. */
function findChrome() {
  if (process.env.CHROME_PATH) {
    if (fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
    throw new Error(`CHROME_PATH에 지정한 Chrome이 없습니다: ${process.env.CHROME_PATH}`);
  }
  const candidates = defaultChromePaths();
  const found = candidates.find((p) => fs.existsSync(p));
  if (found) return found;
  throw new Error(
    "Chrome을 찾지 못했습니다. CHROME_PATH 환경 변수로 chrome 실행 파일 경로를 지정하세요.\n" +
    `찾아본 경로:\n${candidates.map((p) => `  - ${p}`).join("\n")}`
  );
}

/** 비어 있는 TCP 포트 번호를 하나 얻는다. */
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/**
 * 임시 DB와 임시 업로드 폴더로 `server/index.js`를 띄운다.
 * @returns {Promise<{ baseUrl: string, stop: () => Promise<void> }>}
 */
async function startServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pra-e2e-"));
  const port = await freePort();
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "server/index.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DB_FILE: path.join(tmpDir, "app.db"),
      UPLOAD_DIR: path.join(tmpDir, "uploads"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  child.stdout.on("data", (d) => { output += d; });
  child.stderr.on("data", (d) => { output += d; });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`서버가 10초 안에 뜨지 않았습니다.\n${output}`)), 10_000);
    child.stdout.on("data", () => {
      if (output.includes("실행 중")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`서버가 종료되었습니다 (code ${code}).\n${output}`));
    });
  });

  const stop = async () => {
    if (child.exitCode === null) {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill();
      await exited;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };

  return { baseUrl: `http://127.0.0.1:${port}`, stop };
}

/** headless Chrome을 띄운다. */
function launchBrowser() {
  return puppeteer.launch({ executablePath: findChrome(), headless: true });
}

/**
 * 새 브라우저 컨텍스트(쿠키가 섞이지 않음)에서 페이지를 연다.
 * 페이지의 JS 오류는 `errors`에 모인다.
 */
async function openPage(browser) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  return { context, page, errors };
}

/** 페이지 경로(쿼리 제외)가 `pathname`이 될 때까지 기다린다. */
async function waitForPath(page, pathname) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (new URL(page.url()).pathname === pathname) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`${pathname}으로 이동하지 않았습니다. 현재 주소: ${page.url()}`);
}

/** 입력란을 비우고 값을 넣는다. */
async function fill(page, selector, value) {
  await page.$eval(selector, (el) => { el.value = ""; });
  await page.type(selector, value);
}

/** 회원가입 화면에서 가입하고 프로필 화면이 뜰 때까지 기다린다. */
async function signupViaUi(page, baseUrl, { name, email, password }) {
  await page.goto(`${baseUrl}/signup.html`);
  await fill(page, "#name", name);
  await fill(page, "#email", email);
  await fill(page, "#password", password);
  await fill(page, "#confirm", password);
  await page.click("#signup-form button[type=submit]");
  await waitForPath(page, "/profile.html");
  await page.waitForSelector("#profile-view", { visible: true });
}

/** 로그인 화면에서 로그인을 시도한다. */
async function loginViaUi(page, baseUrl, { email, password }) {
  await page.goto(`${baseUrl}/login.html`);
  await fill(page, "#email", email);
  await fill(page, "#password", password);
  await page.click("#login-form button[type=submit]");
}

/** 1x1 PNG */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

module.exports = {
  findChrome,
  startServer,
  launchBrowser,
  openPage,
  waitForPath,
  fill,
  signupViaUi,
  loginViaUi,
  TINY_PNG,
};
