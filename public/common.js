// 여러 페이지가 함께 쓰는 도우미

function showMsg(el, text, ok) {
  el.textContent = text;
  el.className = "msg " + (ok ? "ok" : "err");
}

function clearMsg(el) {
  el.textContent = "";
  el.className = "msg";
}

/** API 오류. status로 401(로그인 필요) 등을, code로 같은 상태 안의 경우를 구분한다. */
class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * JSON API를 호출한다. body가 FormData면 그대로 보낸다.
 * 실패하면 서버가 보낸 오류 메시지로 ApiError를 던진다.
 */
async function requestJson(method, url, body) {
  const options = { method, credentials: "same-origin", headers: {} };
  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new ApiError("서버에 연결할 수 없습니다.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || "요청에 실패했습니다.", res.status, data.code);
  return data;
}

const postJson = (url, body) => requestJson("POST", url, body);
