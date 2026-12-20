// 프로필 페이지. 로그인한 사용자의 정보를 GET /api/me로 받아 표시한다.
// 사용자 입력(이름, 소개)은 항상 textContent로 넣는다. innerHTML을 쓰지 않는다.

const $ = (id) => document.getElementById(id);

const DEFAULT_AVATAR = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">' +
  '<rect width="96" height="96" fill="#d0d7de"/>' +
  '<circle cx="48" cy="38" r="18" fill="#fff"/>' +
  '<path d="M14 96c4-22 18-32 34-32s30 10 34 32z" fill="#fff"/></svg>'
);

/** 현재 사용자. loadProfile() 뒤에 채워진다. */
let user = null;

const goToLogin = () => location.replace("login.html");

/** API 오류 공통 처리: 세션이 끝났으면 로그인 페이지로 보내고 true를 돌려준다. */
function handleAuthError(err) {
  if (err.status === 401) {
    goToLogin();
    return true;
  }
  return false;
}

function setView(name) {
  for (const view of ["loading", "error", "profile"]) {
    $(`${view}-view`).hidden = view !== name;
  }
}

function renderProfile() {
  $("name").textContent = user.name;
  $("email").textContent = user.email;
  $("avatar").src = user.avatarUrl || DEFAULT_AVATAR;
  $("bio-text").textContent = user.bio || "아직 소개가 없습니다.";
  $("bio-text").classList.toggle("empty", !user.bio);
}

async function loadProfile() {
  setView("loading");
  try {
    ({ user } = await requestJson("GET", "/api/me"));
    renderProfile();
    setView("profile");
  } catch (err) {
    if (handleAuthError(err)) return;
    $("error-text").textContent = err.message;
    setView("error");
  }
}

$("retry").addEventListener("click", loadProfile);

// ---------- 기능별 영역: 각 이슈에서 API와 연결한다 ----------
const notReady = (msgId, issue) => showMsg($(msgId), `아직 연결되지 않은 기능입니다 (#${issue}).`, false);

$("avatar-input").addEventListener("change", () => notReady("avatar-msg", 4));
$("bio-edit").addEventListener("click", () => notReady("bio-msg", 5));
$("pw-form").addEventListener("submit", (e) => {
  e.preventDefault();
  notReady("pw-msg", 7);
});
$("logout").addEventListener("click", () => notReady("bio-msg", 8));

loadProfile();
