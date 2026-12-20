const request = require("supertest");
const { openDb } = require("../server/db");
const { createApp } = require("../server/app");

const VALID = { email: "user@example.com", password: "abcd1234", name: "테스터" };

/** 메모리 DB로 앱을 만든다. */
function setupApp(options = {}) {
  const db = openDb(":memory:");
  return { db, ...createApp({ db, bcryptRounds: 4, rateLimitMax: 100, ...options }) };
}

const sidFrom = (res) => {
  const cookie = (res.headers["set-cookie"] || []).find((c) => c.startsWith("sid="));
  return cookie && cookie.split(";")[0];
};

/** 가입하고 { sid: "sid=...", user }를 돌려준다. */
async function signup(app, overrides = {}) {
  const res = await request(app).post("/api/signup").send({ ...VALID, ...overrides });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { sid: sidFrom(res), user: res.body.user };
}

module.exports = { VALID, setupApp, sidFrom, signup };
