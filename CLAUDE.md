# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Practice repository (`ackdark23358/cluade_pra_test` on GitHub; note the repo name is spelled `cluade`, not `claude`). A profile feature (signup/login, profile view and edit, avatar, password change, logout) is being built issue by issue; follow `.claude/commands/solve-issue.md` (`/solve-issue <number>`).

## Stack (decided in issue #9)

- Node 24 + Express 5, SQLite via the built-in `node:sqlite` (experimental; the npm scripts hide its warning)
- Server-side sessions in the `sessions` table with an `HttpOnly` `sid` cookie; passwords hashed with bcryptjs
- Tests: `node:test` + supertest. Lint: ESLint flat config (`eslint.config.js`)

## Layout

- `server/app.js` - `createApp({ db, bcryptRounds, rateLimitMax })`; register new authenticated APIs here with the `requireAuth` middleware it builds. `/api/` responses and HTML pages are sent with `Cache-Control: no-store` so the profile is not shown from cache after logout
- `server/auth.js` - `/api/signup`, `/api/login`, `/api/logout`, `requireAuth`, `publicUser` (never return `password_hash`)
- `server/profile.js` - `GET /api/me`, `PATCH /api/me` (bio only)
- `server/avatar.js` - `POST /api/me/avatar` (multer in memory, type checked by magic bytes, 5MB) and `/uploads/` static serving
- `server/password.js` - `PUT /api/me/password`; wrong current password is 401 with `code: "WRONG_PASSWORD"` (a 401 without `code` means the session ended)
- `server/sessions.js` - session store: `create`, `getUserId`, `destroy` (logout, #8), `destroyOthers` (password change, #6)
- `server/db.js` - schema (`users`, `sessions`)
- `uploads/` - uploaded avatars on local disk (git-ignored; `UPLOAD_DIR` env var overrides)
- `public/` - the only folder served as static files: `index.html` (counter test page), `login.html`, `signup.html`, `profile.html` + `profile.js` (loads `GET /api/me`, redirects to the login page on 401)
- `public/common.js` - browser globals shared by the pages: `requestJson(method, url, body)`, `postJson`, `ApiError` (has `status` and the server's `code`), `showMsg`, `clearMsg`. Put user text on the page with `textContent`, never `innerHTML`
- `test/` - API tests; `test/helpers.js` has `setupApp()` (in-memory DB) and `signup()`
- `docs/api.md` - API documentation; update it when an API changes

## Commands

```
npm install
npm start        # http://localhost:3000, DB at data/app.db (PORT, DB_FILE, UPLOAD_DIR env vars override)
npm test
npm run e2e      # browser tests in test/e2e/*.e2e.js: system Chrome headless (CHROME_PATH env var overrides), fresh server with temp DB per test
npm run lint
```

## Resolving issues in parallel

- `bash scripts/run-parallel.sh 19 20 21` runs `scripts/resolve-issue.sh` for each issue at once. Each gets a worktree `../cluade_pra_test-issue-<n>` on branch `issue-<n>` from `origin/main`, where `claude -p "/resolve-issue <n>"` (`.claude/commands/resolve-issue.md`) works without asking and stops at an open PR (no merge)
- `bash scripts/progress.sh` prints a TODO list from each worktree's `.progress.md`, the logs in `.parallel/logs/` and the PR state, and saves it to `.parallel/TODO.md`
- Issues run in parallel should list disjoint files under "수정할 파일" so their PRs do not conflict
- After merging, remove a worktree with `git worktree remove ../cluade_pra_test-issue-<n>`

## GitHub labels

The repo uses prefixed labels for issues and PRs, alongside GitHub's defaults:

- `area: frontend`, `area: backend`
- `complexity: hard`, `complexity: medium`, `complexity: easy`
- `type: docs`, `type: feature`, `type: test`

Example: `gh issue create --title "..." --body "..." --label "area: frontend,type: feature"`
