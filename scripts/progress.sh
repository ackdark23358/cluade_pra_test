#!/usr/bin/env bash
# 병렬 처리 중인 이슈의 진행 상황을 TODO 목록으로 보여 주고 .parallel/TODO.md에 저장한다.
# 사용법: bash scripts/progress.sh [ISSUE_NUMBER...]   (생략하면 마지막 run-parallel.sh의 이슈)

set -uo pipefail

PROJECT_ROOT=$(git rev-parse --show-toplevel)
PROJECT_NAME=$(basename "$PROJECT_ROOT")
PARENT=$(dirname "$PROJECT_ROOT")
LOG_DIR="$PROJECT_ROOT/.parallel/logs"

if [[ $# -gt 0 ]]; then
    ISSUES=("$@")
elif [[ -f "$PROJECT_ROOT/.parallel/issues" ]]; then
    read -r -a ISSUES < "$PROJECT_ROOT/.parallel/issues"
else
    echo "이슈 번호를 주거나 먼저 scripts/run-parallel.sh를 실행하세요."
    exit 1
fi

OUT="$PROJECT_ROOT/.parallel/TODO.md"
mkdir -p "$(dirname "$OUT")"
{
    echo "# 병렬 이슈 처리 TODO ($(date '+%Y-%m-%d %H:%M:%S'))"
    echo
    for n in "${ISSUES[@]}"; do
        progress="$PARENT/${PROJECT_NAME}-issue-$n/.progress.md"
        title=$(gh issue view "$n" --json title -q .title 2>/dev/null || echo "?")
        if [[ -f "$LOG_DIR/issue-$n.exit" ]]; then
            run="끝남 (종료 코드 $(cat "$LOG_DIR/issue-$n.exit"))"
        elif [[ -f "$LOG_DIR/issue-$n.log" ]]; then
            run="실행 중"
        else
            run="시작 안 함"
        fi
        pr=$(gh pr list --head "issue-$n" --state all --json url,state -q '.[0] // empty | "\(.url) (\(.state))"' 2>/dev/null)
        status=$(grep -m1 "^상태:" "$progress" 2>/dev/null | sed 's/^상태: *//')
        echo "## #$n $title"
        echo "- 프로세스: $run"
        echo "- 상태: ${status:-알 수 없음}"
        echo "- PR: ${pr:-없음}"
        if [[ -f "$progress" ]]; then
            grep -E "^(현재 단계|메모):" "$progress" | sed 's/^/- /'
            grep -E "^- \[[ x]\]" "$progress" | sed 's/^/  /'
        fi
        echo
    done
} > "$OUT"

cat "$OUT"
