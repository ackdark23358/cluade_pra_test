#!/usr/bin/env bash
# 이슈 하나를 전용 git worktree에서 Claude Code(/resolve-issue)로 PR까지 처리한다.
# 사용법: bash scripts/resolve-issue.sh <ISSUE_NUMBER>
# 여러 이슈를 동시에 처리하려면 scripts/run-parallel.sh, 진행 상황은 scripts/progress.sh

set -euo pipefail

# 1. Issue 번호 입력
ISSUE_NUMBER="${1:-}"

# 2. 입력 검증
if [[ ! "$ISSUE_NUMBER" =~ ^[0-9]+$ ]]; then
    echo "사용법: bash resolve-issue.sh <ISSUE_NUMBER>"
    echo "예시: bash resolve-issue.sh 72"
    exit 1
fi

# 3. 프로젝트 루트 확인
PROJECT_ROOT=$(git rev-parse --show-toplevel)

# 4. 변수 설정
PROJECT_NAME=$(basename "$PROJECT_ROOT")
BRANCH_NAME="issue-$ISSUE_NUMBER"

WORKTREE_PATH="$(
    dirname "$PROJECT_ROOT"
)/${PROJECT_NAME}-issue-${ISSUE_NUMBER}"

echo "================================="
echo "GitHub Issue 자동 해결"
echo "================================="
echo "Issue: #$ISSUE_NUMBER"
echo "Branch: $BRANCH_NAME"
echo "Worktree: $WORKTREE_PATH"

# 5. 기존 Issue 확인
echo "GitHub Issue 확인 중..."

gh issue view "$ISSUE_NUMBER" \
    --json title,body,labels,state > /dev/null

# 6. 최신 원격 브랜치 가져오기
echo "원격 저장소 동기화..."

git fetch origin main

# 7. 기존 브랜치 충돌 확인
if git show-ref --verify --quiet "refs/heads/$BRANCH_NAME"; then
    echo "이미 존재하는 브랜치입니다: $BRANCH_NAME"
    exit 1
fi

# 8. 기존 Worktree 확인
if [[ -e "$WORKTREE_PATH" ]]; then
    echo "이미 존재하는 경로입니다: $WORKTREE_PATH"
    exit 1
fi

# 9. Worktree 생성
echo "Worktree 생성 중..."

if git worktree add \
    -b "$BRANCH_NAME" \
    "$WORKTREE_PATH" \
    origin/main
then
    echo "Worktree 생성 성공!"
else
    echo "Worktree 생성 실패!"
    exit 1
fi

# 10. Worktree 이동
cd "$WORKTREE_PATH" || exit 1

echo "현재 디렉터리: $(pwd)"

# 진행 기록 파일. Claude가 단계마다 갱신하고 scripts/progress.sh가 읽는다.
cat > .progress.md <<'PROGRESS'
상태: 시작 전
현재 단계: Claude Code 실행 대기
- [ ] 이슈 읽기
- [ ] 의존성 확인
- [ ] 패키지 설치
- [ ] 구현
- [ ] 테스트
- [ ] 린트
- [ ] 문서
- [ ] 커밋
- [ ] 푸시
- [ ] PR 생성
PR:
메모:
PROGRESS

# 11. Claude Code 실행
echo "Claude Code 실행..."
echo "Issue 번호: $ISSUE_NUMBER"

# -p(비대화형)에서는 권한을 물어볼 수 없으므로, 필요한 도구만 허용하고 위험한 명령은 막는다.
set +e
claude -p "/resolve-issue $ISSUE_NUMBER" \
    --permission-mode acceptEdits \
    --allowedTools "Read" "Edit" "Write" "Glob" "Grep" \
        "Bash(npm:*)" "Bash(npx:*)" "Bash(node:*)" "Bash(git:*)" "Bash(gh:*)" \
        "Bash(ls:*)" "Bash(cat:*)" "Bash(head:*)" "Bash(tail:*)" "Bash(grep:*)" "Bash(sed:*)" \
        "Bash(find:*)" "Bash(wc:*)" "Bash(mkdir:*)" "Bash(rm -rf .parallel-tmp:*)" \
        "Bash(curl:*)" "Bash(sleep:*)" "Bash(echo:*)" \
    --disallowedTools "Bash(gh pr merge:*)" "Bash(git push --force:*)" "Bash(git push -f:*)" \
        "Bash(git push origin main:*)" "Bash(git checkout main:*)" "Bash(git switch main:*)"
CLAUDE_EXIT=$?
set -e

# Claude가 완료로 표시하지 못하고 끝났으면 실패로 남긴다.
if ! grep -q "^상태: 완료" .progress.md; then
    sed -i "s/^상태: .*/상태: 실패/" .progress.md
    grep -q "^메모: ." .progress.md || sed -i "s/^메모:.*/메모: Claude Code 종료 코드 $CLAUDE_EXIT, 로그 확인 필요/" .progress.md
fi

echo "================================="
echo "Claude Code 작업 종료 (종료 코드 $CLAUDE_EXIT)"
echo "현재 브랜치: $BRANCH_NAME"
echo "================================="
exit "$CLAUDE_EXIT"
