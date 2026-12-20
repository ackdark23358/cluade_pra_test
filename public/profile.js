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

// ---------- 프로필 이미지 변경 (#4, #22) ----------
// 고른 원본을 브라우저에서 가운데 정사각형으로 잘라 줄인 뒤 올린다.
// 최종 검사(형식, 5MB)는 서버(#3)가 파일 내용으로 한다.
const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"];
const AVATAR_SOURCE_MAX_BYTES = 20 * 1024 * 1024; // 원본 제한. 줄인 결과는 서버 제한 5MB보다 훨씬 작다
const AVATAR_MAX_BYTES = 5 * 1024 * 1024; // 서버 제한
const AVATAR_SIZE = 512;
const AVATAR_QUALITY = 0.9;

let pendingAvatar = null; // { file, previewUrl }
let avatarPickId = 0; // 처리 중에 다른 파일을 고르면 앞의 결과는 버린다

/** 파일을 그릴 수 있는 이미지로 읽는다. 읽지 못하면 오류를 던진다. */
async function decodeImage(file) {
  if (typeof createImageBitmap === "function") return createImageBitmap(file);
  // createImageBitmap이 없는 브라우저용
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * 가운데 기준 정사각형으로 잘라 AVATAR_SIZE 이하로 줄인다 (작은 이미지는 키우지 않는다).
 * WEBP로 만들고, 브라우저가 WEBP를 못 만들면 PNG로 만든다.
 * @returns {Promise<File>}
 */
async function resizeAvatar(file) {
  const image = await decodeImage(file);
  const width = image.width;
  const height = image.height;
  if (!width || !height) throw new Error("empty image");
  const side = Math.min(width, height);
  const size = Math.min(side, AVATAR_SIZE);

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
  if (image.close) image.close();

  let blob = await canvasToBlob(canvas, "image/webp", AVATAR_QUALITY);
  // WEBP를 지원하지 않는 브라우저는 PNG를 돌려주거나 null을 돌려준다.
  if (!blob || blob.type !== "image/webp") blob = await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error("encode failed");
  const ext = blob.type === "image/webp" ? "webp" : "png";
  return new File([blob], `avatar.${ext}`, { type: blob.type });
}

/** 미리보기할 (줄인) 이미지를 정한다. null이면 지운다. keepInput이면 고른 파일 이름은 남긴다. */
function setAvatarPending(file, { keepInput = false } = {}) {
  if (pendingAvatar) URL.revokeObjectURL(pendingAvatar.previewUrl);
  pendingAvatar = file ? { file, previewUrl: URL.createObjectURL(file) } : null;
  $("avatar-save").disabled = !file;
  $("avatar-cancel").disabled = !file;
  if (file) {
    $("avatar").src = pendingAvatar.previewUrl;
  } else {
    if (!keepInput) $("avatar-input").value = "";
    if (user) $("avatar").src = user.avatarUrl || DEFAULT_AVATAR;
  }
}

function setAvatarUploading(uploading) {
  $("avatar-input").disabled = uploading;
  $("avatar-save").disabled = uploading || !pendingAvatar;
  $("avatar-cancel").disabled = uploading || !pendingAvatar;
  $("avatar-save").textContent = uploading ? "업로드 중…" : "저장";
}

$("avatar-input").addEventListener("change", async () => {
  const msg = $("avatar-msg");
  const input = $("avatar-input");
  const file = input.files[0];
  const pickId = ++avatarPickId;
  if (!file) return setAvatarPending(null);
  if (!AVATAR_TYPES.includes(file.type)) {
    setAvatarPending(null);
    return showMsg(msg, "PNG, JPG, WEBP 파일만 올릴 수 있습니다.", false);
  }
  if (file.size > AVATAR_SOURCE_MAX_BYTES) {
    setAvatarPending(null);
    return showMsg(msg, "20MB 이하의 이미지만 고를 수 있습니다.", false);
  }

  // 줄이는 동안에는 저장할 수 없게 앞의 미리보기를 지운다.
  setAvatarPending(null, { keepInput: true });
  showMsg(msg, "이미지를 줄이는 중입니다…", true);
  let resized;
  try {
    resized = await resizeAvatar(file);
  } catch {
    if (pickId !== avatarPickId) return; // 그 사이 다른 파일을 골랐다
    setAvatarPending(null);
    return showMsg(msg, "이미지를 읽을 수 없습니다. 다른 파일을 골라 주세요.", false);
  }
  if (pickId !== avatarPickId) return;
  if (resized.size > AVATAR_MAX_BYTES) {
    setAvatarPending(null);
    return showMsg(msg, "5MB 이하의 이미지만 올릴 수 있습니다.", false);
  }
  setAvatarPending(resized);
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
// ---------- 비밀번호 변경 (#7) ----------
// 서버(#6)와 같은 규칙. 최종 검사는 서버가 한다.
const PW_RULES = {
  length: (pw) => pw.length >= 8,
  letter: (pw) => /[A-Za-z]/.test(pw),
  digit: (pw) => /\d/.test(pw),
  different: (pw, current) => pw.length > 0 && pw !== current,
};

/** 규칙 목록에 맞은 항목을 표시하고, 모두 맞으면 true. */
function updatePwRules() {
  const pw = $("pw-new").value;
  const current = $("pw-current").value;
  let allOk = true;
  for (const li of $("pw-rules").children) {
    const ok = PW_RULES[li.dataset.rule](pw, current);
    li.classList.toggle("ok", ok);
    allOk &&= ok;
  }
  return allOk;
}

function checkPwConfirm() {
  const confirm = $("pw-confirm").value;
  if (confirm && confirm !== $("pw-new").value) {
    showMsg($("pw-msg"), "새 비밀번호가 일치하지 않습니다.", false);
  } else {
    clearMsg($("pw-msg"));
  }
}

for (const id of ["pw-current", "pw-new"]) $(id).addEventListener("input", updatePwRules);
$("pw-new").addEventListener("input", () => $("pw-confirm").value && checkPwConfirm());
$("pw-confirm").addEventListener("input", checkPwConfirm);

function setPwSaving(saving) {
  for (const id of ["pw-current", "pw-new", "pw-confirm", "pw-submit"]) $(id).disabled = saving;
  $("pw-submit").textContent = saving ? "변경 중…" : "비밀번호 변경";
}

$("pw-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("pw-msg");
  const currentPassword = $("pw-current").value;
  const newPassword = $("pw-new").value;

  if (!currentPassword) return showMsg(msg, "현재 비밀번호를 입력하세요.", false);
  if (!updatePwRules()) return showMsg(msg, "새 비밀번호가 규칙에 맞지 않습니다.", false);
  if (newPassword !== $("pw-confirm").value) return showMsg(msg, "새 비밀번호가 일치하지 않습니다.", false);

  setPwSaving(true);
  try {
    await requestJson("PUT", "/api/me/password", { currentPassword, newPassword });
    $("pw-form").reset();
    updatePwRules();
    showMsg(msg, "비밀번호가 변경되었습니다. 다른 기기에서는 로그아웃되었습니다.", true);
  } catch (err) {
    // 현재 비밀번호가 틀린 401은 세션 만료와 다르다. 로그인 페이지로 보내지 않는다.
    if (err.code !== "WRONG_PASSWORD" && handleAuthError(err)) return;
    if (err.code === "WRONG_PASSWORD") {
      $("pw-current").value = "";
      updatePwRules();
    }
    showMsg(msg, err.message, false);
  } finally {
    setPwSaving(false);
  }
});
// ---------- 로그아웃 (#8) ----------
$("logout").addEventListener("click", async () => {
  const button = $("logout");
  button.disabled = true;
  try {
    await requestJson("POST", "/api/logout");
  } catch (err) {
    button.disabled = false;
    return showMsg($("logout-msg"), `로그아웃하지 못했습니다. ${err.message}`, false);
  }
  // 예전 데모가 남긴 브라우저 저장소 값도 지운다. 세션 쿠키는 서버가 지운다.
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("demo.")) localStorage.removeItem(key);
  }
  // replace: 뒤로 가기 기록에 프로필 페이지를 남기지 않는다.
  location.replace("login.html");
});

// 뒤로 가기로 메모리에 저장된 페이지(bfcache)가 다시 보이면, 로그인 상태를 다시 확인한다.
window.addEventListener("pageshow", (e) => {
  if (e.persisted) loadProfile();
});

loadProfile();
