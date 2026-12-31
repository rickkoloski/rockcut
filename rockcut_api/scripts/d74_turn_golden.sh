#!/usr/bin/env bash
# D74 Stop 4 (brief step A): the turn page's saved output.
#   scripts/d74_turn_golden.sh build   # copy the dev DB (read only) and make the turn states
#   scripts/d74_turn_golden.sh save    # render every case into tmp/d74_turn_golden/*.json
#   scripts/d74_turn_golden.sh check   # render again and diff against the saved files
# Every run works on a fresh copy of tmp/d74_turn_golden/golden.db; the dev DB is only read by build.
set -euo pipefail
cd "$(dirname "$0")/.."
dir=tmp/d74_turn_golden
mkdir -p "$dir"
case "${1:-}" in
  build)
    rm -f "$dir/golden.db"*
    sqlite3 rockcut_api_dev.db ".backup '$dir/golden.db'"
    DATABASE_PATH="$PWD/$dir/golden.db" mix run scripts/d74_turn_golden.exs build
    ;;
  save|check)
    rm -f "$dir/run.db"*
    sqlite3 "$dir/golden.db" ".backup '$dir/run.db'"
    DATABASE_PATH="$PWD/$dir/run.db" mix run scripts/d74_turn_golden.exs "$1"
    ;;
  *) echo "usage: $0 build | save | check" >&2; exit 2 ;;
esac
