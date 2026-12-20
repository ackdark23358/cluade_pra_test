# cluade_pra_test

프로필 기능을 이슈 단위로 하나씩 만들어 보는 연습 프로젝트입니다. Express 서버와 SQLite로 회원 계정과 프로필을 관리하고, 간단한 HTML 페이지에서 사용합니다.

## 기능
- **회원가입 / 로그인** - 이메일, 비밀번호, 이름으로 가입하고 로그인합니다. 로그인 상태는 서버 세션과 `HttpOnly` `sid` 쿠키로 유지됩니다.
- **프로필 조회** - 로그인한 사용자의 이메일, 이름, 소개, 프로필 이미지를 봅니다.
- **소개 수정** - 프로필의 소개(bio)를 고칩니다.
- **프로필 이미지** - 이미지(최대 5MB)를 올려 프로필 이미지로 씁니다.
- **비밀번호 변경** - 현재 비밀번호를 확인한 뒤 바꾸고, 다른 기기의 세션은 끝냅니다.
- **로그아웃** - 세션을 끝내고, 브라우저 캐시에 프로필이 남지 않게 합니다.

## 요구 사항
- Node.js 24 이상 (내장 `node:sqlite`를 사용합니다)

## 실행 방법
```
npm install
npm start
```
브라우저에서 http://localhost:3000 에 접속합니다. 로그인 페이지는 `/login.html`, 회원가입은 `/signup.html`, 프로필은 `/profile.html`입니다.

환경 변수로 기본값을 바꿀 수 있습니다.

| 변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `3000` | 서버 포트 |
| `DB_FILE` | `data/app.db` | SQLite 데이터베이스 파일 |
| `UPLOAD_DIR` | `uploads/` | 업로드한 프로필 이미지를 저장하는 폴더 |

예시 (Bash):
```
PORT=4000 DB_FILE=./tmp/app.db UPLOAD_DIR=./tmp/uploads npm start
```

## 테스트와 린트
```
npm test        # node:test + supertest로 API 테스트 (메모리 DB 사용)
npm run lint    # ESLint
```

## 폴더 구조
```
server/   Express 서버 (app.js, 인증, 세션, 프로필, 프로필 이미지, 비밀번호 변경, DB 스키마)
public/   브라우저 페이지 (login.html, signup.html, profile.html 등). 정적 파일로 제공되는 유일한 폴더
test/     API 테스트
docs/     문서 (api.md)
scripts/  이슈를 병렬로 처리하는 스크립트
```
`data/`(DB 파일)와 `uploads/`(업로드한 이미지)는 실행하면 만들어지며 git에 올리지 않습니다.

## API 문서
API 요청과 응답 형식은 [docs/api.md](docs/api.md)를 보세요.

## 이슈 처리 방법
기능은 GitHub 이슈 하나씩 만들어 갑니다.

- **`/solve-issue <번호>`** - Claude Code에서 이슈 하나를 대화하며 해결합니다 (`.claude/commands/solve-issue.md`).
- **`bash scripts/resolve-issue.sh <번호>`** - 이슈 전용 git worktree(`../cluade_pra_test-issue-<번호>`, 브랜치 `issue-<번호>`)를 만들고, Claude Code가 묻지 않고 PR까지 만듭니다. 병합은 직접 합니다.
- **`bash scripts/run-parallel.sh 19 20 21`** - 여러 이슈를 동시에 처리합니다. 진행 상황은 `bash scripts/progress.sh`로 봅니다.

자세한 개발 규칙은 [CLAUDE.md](CLAUDE.md)에 있습니다.
