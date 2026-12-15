#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFORMANCE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ROOT_DIR="$(cd "${CONFORMANCE_DIR}/../.." && pwd)"
GENERATED_DIR="${CONFORMANCE_DIR}/.generated"
RESULTS_DIR="${CONFORMANCE_DIR}/results"
COMPOSE_FILE="${CONFORMANCE_DIR}/docker-compose.yml"

# The certification plan of the run: basic (the default), implicit, hybrid,
# dynamic, config, formpost-basic, formpost-implicit, formpost-hybrid, fapi2,
# rp-initiated-logout, session-management, frontchannel-logout or
# backchannel-logout (create-op-config.mjs).
PLAN="${1:-${CONFORMANCE_PLAN:-basic}}"
SAMPLE_APP="${CONFORMANCE_SAMPLE_APP:-hono-cloudflare}"
CONFORMANCE_OP_ISSUER="${CONFORMANCE_OP_ISSUER:-https://op-tls:3443}"
CONFORMANCE_SUITE_BASE_URL="${CONFORMANCE_SUITE_BASE_URL:-https://conformance-nginx:8443}"
CONFORMANCE_OP_ISSUER="${CONFORMANCE_OP_ISSUER%/}"
CONFORMANCE_SUITE_BASE_URL="${CONFORMANCE_SUITE_BASE_URL%/}"

# Every plan but fapi2 runs the Request Object modules of OIDC Core, which need
# an OP that accepts unsigned Request Objects, and none but fapi2 runs the OP
# as an authorization server of the FAPI 2.0 Security Profile.
DEFAULT_ALLOW_UNSIGNED_REQUEST_OBJECT=1
DEFAULT_FAPI2_SECURITY_PROFILE=0

case "${PLAN}" in
  basic)
    # The Basic OP plan has modules of the authorization code flow without
    # PKCE (README).
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1
    ;;
  implicit)
    # The Implicit OP plan issues no authorization code.
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0
    ;;
  hybrid)
    # The Hybrid OP plan exchanges the code of every module without PKCE,
    # as the Basic OP plan does (README).
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1
    ;;
  dynamic)
    # The Dynamic OP plan registers its clients (private_key_jwt) and runs
    # the code flow of each without PKCE (README).
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1
    ;;
  config)
    # The Config OP plan reads the discovery document only.
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0
    ;;
  formpost-basic)
    # The Form Post Basic OP plan runs the modules of the Basic OP plan with
    # response_mode=form_post, so it exchanges codes without PKCE too.
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1
    ;;
  formpost-implicit)
    # The Form Post Implicit OP plan issues no authorization code, as the
    # Implicit OP plan does not.
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0
    ;;
  formpost-hybrid)
    # The Form Post Hybrid OP plan runs the modules of the Hybrid OP plan with
    # response_mode=form_post, so it exchanges codes without PKCE too.
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1
    ;;
  fapi2)
    # The FAPI 2.0 Security Profile plan: every code is exchanged with PKCE,
    # no Request Object is sent, and the sample runs with the settings of the
    # profile (OIDC_FAPI2_SECURITY_PROFILE of samples/hono-cloudflare; README).
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0
    DEFAULT_ALLOW_UNSIGNED_REQUEST_OBJECT=0
    DEFAULT_FAPI2_SECURITY_PROFILE=1
    ;;
  rp-initiated-logout|session-management|frontchannel-logout|backchannel-logout)
    # The logout plans run for every response type of the OP, and exchange
    # the code of those that return one without PKCE (README).
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1
    ;;
  *)
    echo "Unsupported CONFORMANCE_PLAN \"${PLAN}\". Expected one of: basic, implicit, hybrid, dynamic, config, formpost-basic, formpost-implicit, formpost-hybrid, fapi2, rp-initiated-logout, session-management, frontchannel-logout, backchannel-logout" >&2
    exit 1
    ;;
esac

case "${SAMPLE_APP}" in
  hono-cloudflare)
    SAMPLE_PACKAGE="@maronn-openid-connect/sample-hono-cloudflare"
    DEFAULT_START_COMMAND="corepack enable && pnpm --dir samples/hono-cloudflare start"
    ;;
  express-flyio)
    SAMPLE_PACKAGE="@maronn-openid-connect/sample-express-flyio"
    DEFAULT_START_COMMAND="node samples/express-flyio/dist/server.js"
    ;;
  fastify-flyio)
    SAMPLE_PACKAGE="@maronn-openid-connect/sample-fastify-flyio"
    DEFAULT_START_COMMAND="node samples/fastify-flyio/dist/server.js"
    ;;
  nextjs-vercel)
    SAMPLE_PACKAGE="@maronn-openid-connect/sample-nextjs-vercel"
    DEFAULT_START_COMMAND="corepack enable && pnpm --dir samples/nextjs-vercel start"
    ;;
  *)
    echo "Unsupported CONFORMANCE_SAMPLE_APP \"${SAMPLE_APP}\". Expected one of: hono-cloudflare, express-flyio, fastify-flyio, nextjs-vercel" >&2
    exit 1
    ;;
esac

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is required to run the OpenID Foundation conformance suite" >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "docker daemon is not available; start Docker before running the OpenID Foundation conformance suite" >&2
  exit 1
fi

mkdir -p "${GENERATED_DIR}/nginx" "${RESULTS_DIR}"

cd "${ROOT_DIR}"

pnpm --filter @maronn-openid-connect/cli build
pnpm --filter "${SAMPLE_PACKAGE}" build

CONFORMANCE_PLAN="${PLAN}" \
CONFORMANCE_ALIAS="${CONFORMANCE_ALIAS:-maronn-${PLAN}-op}" \
CONFORMANCE_OP_ISSUER="${CONFORMANCE_OP_ISSUER}" \
CONFORMANCE_SUITE_BASE_URL="${CONFORMANCE_SUITE_BASE_URL}" \
CONFORMANCE_SAMPLE_APP="${SAMPLE_APP}" \
CONFORMANCE_OUT_DIR="${GENERATED_DIR}" \
CONFORMANCE_RESPONSE_TYPES="${CONFORMANCE_RESPONSE_TYPES:-}" \
pnpm --filter @maronn-openid-connect/conformance generate

"${SCRIPT_DIR}/ensure-op-tls-cert.sh"
# The mount point of the tmpfs the op service writes wrangler's bundles to: it
# has to exist, because the workspace is mounted read-only.
mkdir -p "${ROOT_DIR}/samples/${SAMPLE_APP}/.wrangler"
cp "${CONFORMANCE_DIR}/nginx/op-tls.conf" "${GENERATED_DIR}/nginx/op-tls.conf"

export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-maronn_oidf_conformance}"
export CONFORMANCE_SAMPLE_APP="${SAMPLE_APP}"
export CONFORMANCE_SAMPLE_START_COMMAND="${CONFORMANCE_SAMPLE_START_COMMAND:-${DEFAULT_START_COMMAND}}"
export CONFORMANCE_OP_ISSUER
export CONFORMANCE_SUITE_BASE_URL
export CONFORMANCE_SERVER="${CONFORMANCE_SUITE_BASE_URL}/"
export CONFORMANCE_SERVER_MTLS="${CONFORMANCE_SERVER_MTLS:-${CONFORMANCE_SERVER}}"
export CONFORMANCE_CONFIG_PATH="/workspace/tests/conformance/.generated/${PLAN}-op-config.json"
export CONFORMANCE_RESULTS_DIR="/workspace/tests/conformance/results"
# The plan, without the manual review modules when
# CONFORMANCE_SKIP_MANUAL_REVIEW=1 (create-op-config.mjs writes it). A logout
# plan has one line for each response type it runs with; run-suite-runner.sh
# passes each line with the configuration of the run.
export CONFORMANCE_TEST_PLAN="${CONFORMANCE_TEST_PLAN:-$(cat "${GENERATED_DIR}/test-plan.txt")}"
export OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW="${OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW:-${DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW}}"
# OIDC Core 1.0 §6.1 / RFC 9101: both plans skip the Request Object modules
# (oidcc-unsigned-request-object-... / oidcc-ensure-request-object-with-redirect-uri)
# unless the OP advertises 'none' in request_object_signing_alg_values_supported, i.e.
# accepts unsigned Request Objects. Enable that compatibility for the conformance OP so
# both modules run (and pass) instead of being skipped. The FAPI 2.0 plan has
# no such module, so its OP keeps refusing unsigned Request Objects.
export OIDC_ALLOW_UNSIGNED_REQUEST_OBJECT="${OIDC_ALLOW_UNSIGNED_REQUEST_OBJECT:-${DEFAULT_ALLOW_UNSIGNED_REQUEST_OBJECT}}"
# FAPI 2.0 Security Profile §5.3.2.1 / §5.3.2.2: 1 only for the fapi2 plan. The
# hono-cloudflare sample then issues only sender-constrained access tokens to
# confidential clients, accepts only pushed authorization requests and client
# assertions whose aud is the issuer string, keeps a code for 60 seconds, does
# not rotate refresh tokens and signs ID Tokens with ES256 for the clients that
# registered it.
export OIDC_FAPI2_SECURITY_PROFILE="${OIDC_FAPI2_SECURITY_PROFILE:-${DEFAULT_FAPI2_SECURITY_PROFILE}}"
# OIDC Core 1.0 §10.1.1: the token of POST /operator/signing-keys/rotate of the
# sample, with which a person rotates the OP's signing key before starting
# oidcc-server-rotate-keys (manual-review-screenshots.md). Local to this run.
export OIDC_SIGNING_KEY_ROTATION_TOKEN="${OIDC_SIGNING_KEY_ROTATION_TOKEN:-conformance-rotation-token}"
export OIDC_CLIENTS_JSON
OIDC_CLIENTS_JSON="$(tr -d '\n' < "${GENERATED_DIR}/oidc-clients.json")"
# RP-Initiated Logout 1.0 §3: the post_logout_redirect_uri values of the static
# clients of a logout plan ({} for the other plans), which hono-cloudflare reads
# from OIDC_POST_LOGOUT_REDIRECT_URIS_JSON.
export OIDC_POST_LOGOUT_REDIRECT_URIS_JSON
OIDC_POST_LOGOUT_REDIRECT_URIS_JSON="$(tr -d '\n' < "${GENERATED_DIR}/post-logout-redirect-uris.json")"

set +e
docker compose -f "${COMPOSE_FILE}" up --build --abort-on-container-exit --exit-code-from runner runner
status=$?
set -e

docker compose -f "${COMPOSE_FILE}" logs --no-color > "${RESULTS_DIR}/docker-compose.log" 2>/dev/null || true

if [[ "${status}" -ne 0 ]]; then
  # The output above is the runner's only: an OP that did not come up says why
  # in its own log (all of it is in docker-compose.log of the results).
  echo "The last lines of the op service:" >&2
  docker compose -f "${COMPOSE_FILE}" logs --no-color --tail 80 op >&2 || true
fi

if [[ "${CONFORMANCE_KEEP_SERVICES:-0}" != "1" ]]; then
  docker compose -f "${COMPOSE_FILE}" down -v --remove-orphans >/dev/null 2>&1 || true
fi

exit "${status}"
