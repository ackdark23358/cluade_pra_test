#!/usr/bin/env bash
# 여러 이슈를 scripts/resolve-issue.sh로 동시에 처리한다.
# 사용법: bash scripts/run-parallel.sh 19 20 21 22
# 로그: .parallel/logs/issue-<번호>.log, 진행 상황: bash scripts/progress.sh

set -euo pipefail

if [[ $# -eq 0 ]]; then
    echo "사용법: bash scripts/run-parallel.sh <ISSUE_NUMBER>..."
    exit 1
fi
for n in "$@"; do
    [[ "$n" =~ ^[0-9]+$ ]] || { echo "이슈 번호가 아닙니다: $n"; exit 1; }
done

PROJECT_ROOT=$(git rev-parse --show-toplevel)
cd "$PROJECT_ROOT"
LOG_DIR="$PROJECT_ROOT/.parallel/logs"
mkdir -p "$LOG_DIR"
echo "$@" > "$PROJECT_ROOT/.parallel/issues"

pids=()
for n in "$@"; do
    rm -f "$LOG_DIR/issue-$n.exit"
    (
        set +e
        bash scripts/resolve-issue.sh "$n" > "$LOG_DIR/issue-$n.log" 2>&1
        echo $? > "$LOG_DIR/issue-$n.exit"
    ) &
    pids+=($!)
    echo "#$n 시작 (로그: .parallel/logs/issue-$n.log)"
    # git worktree add가 동시에 실행되면 잠금 파일이 겹칠 수 있어 조금씩 늦게 시작한다.
    sleep 5
done

wait "${pids[@]}" || true
echo
bash scripts/progress.sh
