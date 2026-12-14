#!/usr/bin/env bash
# OIDF suite (dev mode) on loopback only. See ../README.md.
set -euo pipefail
cd "$(dirname "$0")/../../.."
root="$PWD/tests/conformance"
gen="$root/.generated"
runner="${CONFORMANCE_SUITE_DIR:?Set CONFORMANCE_SUITE_DIR to the official conformance-suite checkout}/scripts/run-test-plan.py"
test -f "$runner"
python3 -c "import httpx, pyparsing"
pnpm --filter @maronn-openid-connect/core --filter @maronn-openid-connect/experimental --filter @maronn-openid-connect/cli run build
bash "$root/fapi2/build.sh" "${1:-sp}"
bash "$root/scripts/ensure-op-tls-cert.sh"
node "$root/fapi2/config.mjs" "$@"
compose=(docker compose -f "$root/fapi2/compose.yaml")
cleanup_fapi_suite() {
  if [[ "${CONFORMANCE_KEEP_SERVICES:-0}" != 1 ]]; then
    "${compose[@]}" down -v
  fi
}
trap cleanup_fapi_suite EXIT
"${compose[@]}" up -d
# A bind mount can change without Compose noticing. Reload the registered clients.
"${compose[@]}" restart -t 1 op
export CONFORMANCE_DEV_MODE=1 CONFORMANCE_SERVER=https://127.0.0.1:18443/
export CONFORMANCE_SERVER_MTLS="$CONFORMANCE_SERVER"
for url in "https://127.0.0.1:13443/.well-known/openid-configuration" "${CONFORMANCE_SERVER}api/runner/available"; do
  curl --cacert "$gen/certs/ca.crt" -fsS --retry 60 --retry-delay 2 --retry-all-errors --max-time 10 "$url" -o /dev/null
done
plan="$(cat "$gen/fapi2-plan.txt")"
# Ask the installed suite for the modules that apply to this exact variant.
# The runner otherwise silently drops unknown names from an explicit selection.
modules="$(curl --cacert "$gen/certs/ca.crt" -fsS -H 'Content-Type: application/json' \
  --data-binary "@$gen/fapi2-config.json" "${CONFORMANCE_SERVER}api/plan?$(cat "$gen/fapi2-query.txt")" |
  python3 -c '
import json, os, sys
available = [m["testModule"] for m in json.load(sys.stdin)["modules"]]
selected = os.environ.get("FAPI_MODULES", "").split(",") if os.environ.get("FAPI_MODULES") else available
if not selected or set(selected) - set(available):
    sys.exit("No applicable modules or unknown selection: " + str(set(selected) - set(available)))
print("\n".join(selected))
')"
run_modules() {
  local scenario="$1" tests="$2"
  local args=()
  if [[ "$scenario" == config ]]; then args+=(--expected-skips-file "$gen/fapi2-skips.json"); fi
  mkdir -p "$root/results/fapi2/$scenario"
  python3 "$runner" --no-parallel --export-dir "$root/results/fapi2/$scenario" "${args[@]}" \
    "$plan:$tests" "$gen/fapi2-$scenario.json"
}
normal=()
while read -r name; do
  case "$name" in
    fapi2-security-profile-final-user-rejects-authentication) run_modules deny "$name" ;;
    fapi2-security-profile-final-par-ensure-reused-request-uri-prior-to-auth-completion-succeeds) run_modules revisit "$name" ;;
    *) normal+=("$name") ;;
  esac
done <<< "$modules"
if (( ${#normal[@]} )); then
  IFS=,
  run_modules config "${normal[*]}"
fi
