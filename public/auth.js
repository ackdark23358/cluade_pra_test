// 로그인·회원가입 페이지가 함께 쓰는 도우미

function showMsg(el, text, ok) {
  el.textContent = text;
  el.className = "msg " + (ok ? "ok" : "err");
}

function clearMsg(el) {
  el.textContent = "";
  el.className = "msg";
}

/** JSON을 POST하고, 실패하면 서버가 보낸 오류 메시지로 Error를 던진다. */
async function postJson(url, body) {
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("서버에 연결할 수 없습니다.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "요청에 실패했습니다.");
  return data;
}
