#!/usr/bin/env bash
# D74 (spec §3.5): `mix test` as usual, then the seed and the failing tests'
# names and lines at the end, for the deliverable's Runs table. A first-run
# failure is replayed with `mix test --seed N` before it's called a flake.
#
#   cd rockcut_api && scripts/test_summary.sh [mix test args…]
#
# The whole output also goes to tmp/mix_test_<time>.log. Exits with mix test's status.
set -o pipefail
cd "$(dirname "$0")/.." || exit 1
mkdir -p tmp
log="tmp/mix_test_$(date +%Y%m%d-%H%M%S).log"

MIX_ENV=test mix test "$@" 2>&1 | tee "$log"
status=$?

echo
echo "=== mix test summary (log: rockcut_api/$log) ==="
grep -m1 -E '^Running ExUnit with seed: [0-9]+' "$log" | sed -E 's/^Running ExUnit with (seed: [0-9]+).*/\1/'
grep -E '^[0-9]+ (tests?|doctests?|properties)|^Result:|[0-9]+ failures?' "$log" | tail -1
# A failure is "  N) test <name> (<Module>)" followed by its "     test/…:line".
awk '/^ +[0-9]+\) (test|doctest|property) /{name=$0; sub(/^ +/, "", name); getline loc; sub(/^ +/, "", loc); print "  " name "  " loc}' "$log"
exit $status
