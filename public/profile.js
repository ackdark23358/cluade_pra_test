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

// ---------- 프로필 이미지 변경 (#4) ----------
// 서버(#3)와 같은 규칙으로 먼저 검사한다. 최종 검사는 서버가 파일 내용으로 한다.
const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"];
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

let pendingAvatar = null; // { file, previewUrl }

function setAvatarPending(file) {
  if (pendingAvatar) URL.revokeObjectURL(pendingAvatar.previewUrl);
  pendingAvatar = file ? { file, previewUrl: URL.createObjectURL(file) } : null;
  $("avatar-save").disabled = !file;
  $("avatar-cancel").disabled = !file;
  if (file) {
    $("avatar").src = pendingAvatar.previewUrl;
  } else {
    $("avatar-input").value = "";
    if (user) $("avatar").src = user.avatarUrl || DEFAULT_AVATAR;
  }
}

function setAvatarUploading(uploading) {
  $("avatar-input").disabled = uploading;
  $("avatar-save").disabled = uploading || !pendingAvatar;
  $("avatar-cancel").disabled = uploading || !pendingAvatar;
  $("avatar-save").textContent = uploading ? "업로드 중…" : "저장";
}

$("avatar-input").addEventListener("change", () => {
  const msg = $("avatar-msg");
  const file = $("avatar-input").files[0];
  if (!file) return setAvatarPending(null);
  if (!AVATAR_TYPES.includes(file.type)) {
    setAvatarPending(null);
    return showMsg(msg, "PNG, JPG, WEBP 파일만 올릴 수 있습니다.", false);
  }
  if (file.size > AVATAR_MAX_BYTES) {
    setAvatarPending(null);
    return showMsg(msg, "5MB 이하의 이미지만 올릴 수 있습니다.", false);
  }
  setAvatarPending(file);
  showMsg(msg, "미리보기입니다. 저장을 눌러 적용하세요.", true);
});

$("avatar-save").addEventListener("click", async () => {
  if (!pendingAvatar) return;
  const msg = $("avatar-msg");
  const form = new FormData();
  form.append("avatar", pendingAvatar.file);

  setAvatarUploading(true);
  showMsg(msg, "업로드 중입니다…", true);
  try {
    ({ user } = await requestJson("POST", "/api/me/avatar", form));
    setAvatarPending(null);
    renderProfile();
    showMsg(msg, "프로필 이미지가 변경되었습니다.", true);
  } catch (err) {
    if (handleAuthError(err)) return;
    showMsg(msg, err.message, false);
  } finally {
    setAvatarUploading(false);
  }
});

$("avatar-cancel").addEventListener("click", () => {
  setAvatarPending(null);
  clearMsg($("avatar-msg"));
});

// ---------- 소개 변경 (#5) ----------
const BIO_MAX = 200; // 서버(#2)와 같은 제한

function updateBioRemaining() {
  const remaining = BIO_MAX - $("bio-input").value.length;
  $("bio-remaining").textContent = remaining;
  $("bio-remaining").parentElement.classList.toggle("over", remaining < 0);
}

function setBioEditing(editing) {
  $("bio-form").hidden = !editing;
  $("bio-text").hidden = editing;
  $("bio-edit").hidden = editing;
  if (editing) {
    $("bio-input").value = user.bio;
    updateBioRemaining();
    $("bio-input").focus();
  }
}

function setBioSaving(saving) {
  $("bio-input").disabled = saving;
  $("bio-save").disabled = saving;
  $("bio-cancel").disabled = saving;
  $("bio-save").textContent = saving ? "저장 중…" : "저장";
}

$("bio-edit").addEventListener("click", () => {
  clearMsg($("bio-msg"));
  setBioEditing(true);
});

$("bio-cancel").addEventListener("click", () => {
  clearMsg($("bio-msg"));
  setBioEditing(false);
});

$("bio-input").addEventListener("input", updateBioRemaining);

$("bio-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("bio-msg");
  const bio = $("bio-input").value.trim();
  if (bio.length > BIO_MAX) return showMsg(msg, `소개는 ${BIO_MAX}자 이하로 입력하세요.`, false);

  setBioSaving(true);
  try {
    ({ user } = await requestJson("PATCH", "/api/me", { bio }));
    setBioEditing(false);
    renderProfile();
    showMsg(msg, "소개가 변경되었습니다.", true);
  } catch (err) {
    if (handleAuthError(err)) return;
    // 입력한 내용은 그대로 두고 다시 저장할 수 있게 한다.
    showMsg(msg, err.message, false);
  } finally {
    setBioSaving(false);
  }
});
$("pw-form").addEventListener("submit", (e) => {
  e.preventDefault();
  notReady("pw-msg", 7);
});
$("logout").addEventListener("click", () => notReady("bio-msg", 8));

loadProfile();
