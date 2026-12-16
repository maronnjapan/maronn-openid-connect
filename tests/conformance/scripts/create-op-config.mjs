import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BASIC_OP_TEST_PLAN =
  'oidcc-basic-certification-test-plan[server_metadata=discovery][client_registration=static_client]';

export const IMPLICIT_OP_TEST_PLAN =
  'oidcc-implicit-certification-test-plan[server_metadata=discovery][client_registration=static_client]';

export const HYBRID_OP_TEST_PLAN =
  'oidcc-hybrid-certification-test-plan[server_metadata=discovery][client_registration=static_client]';

// The suite registers every client of the Dynamic OP plan itself (RFC 7591),
// and they authenticate at the token endpoint with private_key_jwt (OIDC Core
// 1.0 §9). The plan fixes server_metadata=discovery,
// client_registration=dynamic_client, client_auth_type=private_key_jwt and
// response_mode=default itself (OIDCCDynamicTestPlan of the conformance
// suite), and the suite refuses a plan that sets them again, so only
// response_type is chosen here.
export const DYNAMIC_OP_TEST_PLAN = 'oidcc-dynamic-certification-test-plan[response_type=code]';

// The Config OP plan fixes its variants (discovery, static_client) itself.
export const CONFIG_OP_TEST_PLAN = 'oidcc-config-certification-test-plan';

// The three plans of the Form Post OP profile run the modules of the Basic OP,
// Implicit OP and Hybrid OP plans with response_mode=form_post (OAuth 2.0 Form
// Post Response Mode), and change no other variant (AbstractFormPostTestPlan of
// the conformance suite). As in those plans, server_metadata and
// client_registration are the tester's choice.
export const FORMPOST_BASIC_OP_TEST_PLAN =
  'oidcc-formpost-basic-certification-test-plan[server_metadata=discovery][client_registration=static_client]';

export const FORMPOST_IMPLICIT_OP_TEST_PLAN =
  'oidcc-formpost-implicit-certification-test-plan[server_metadata=discovery][client_registration=static_client]';

export const FORMPOST_HYBRID_OP_TEST_PLAN =
  'oidcc-formpost-hybrid-certification-test-plan[server_metadata=discovery][client_registration=static_client]';

// The FAPI 2.0 Security Profile plan (FAPI2SPFinalTestPlan of the conformance
// suite) for clients that authenticate with private_key_jwt and whose access
// tokens are bound to a DPoP key. The plan fixes fapi_request_method=unsigned
// and fapi_response_mode=plain_response itself, and the suite refuses a plan
// that sets them again; authorization_request_type (simple) and
// grant_management (disabled) keep their defaults. openid=openid_connect also
// earns the "FAPI2SP OP OpenID Connect" profile.
export const FAPI2_OP_TEST_PLAN =
  'fapi2-security-profile-final-test-plan[openid=openid_connect][client_auth_type=private_key_jwt][sender_constrain=dpop][fapi_profile=plain_fapi]';

// The plans of the logout profiles (connect_op_logout_testing of the OpenID
// Foundation): RP-Initiated Logout OP, and the Session OP, Front-Channel
// Logout OP and Back-Channel Logout OP that are certified together with it.
// Each plan fixes server_metadata=discovery, client_auth_type=client_secret_basic
// and response_mode=default for its modules (OIDCCRpInitiatedLogoutTestPlan,
// OIDCCSessionManagementTestPlan, OIDCCFrontchannelRpInitiatedLogoutTestPlan
// and OIDCCBackchannelRpInitiatedLogoutTestPlan of the conformance suite), so
// a run chooses only response_type and client_registration
// (logoutTestPlanFor()).
export const RP_INITIATED_LOGOUT_OP_TEST_PLAN = 'oidcc-rp-initiated-logout-certification-test-plan';

export const SESSION_MANAGEMENT_OP_TEST_PLAN = 'oidcc-session-management-certification-test-plan';

export const FRONTCHANNEL_LOGOUT_OP_TEST_PLAN = 'oidcc-frontchannel-rp-initiated-logout-certification-test-plan';

export const BACKCHANNEL_LOGOUT_OP_TEST_PLAN = 'oidcc-backchannel-rp-initiated-logout-certification-test-plan';

/**
 * The response types a logout plan runs with: every one the sample OP
 * supports (the Authorization Code Flow, the Implicit Flow and the Hybrid
 * Flow of OIDC Core 1.0 §3). A logout profile has to be run for each
 * response type the OP supports (connect_op_logout_testing).
 */
export const LOGOUT_RESPONSE_TYPES = [
  'code',
  'id_token',
  'id_token token',
  'code id_token',
  'code token',
  'code id_token token',
];

/**
 * The plan argument of run-test-plan.py for one response type of a logout
 * plan, with the static client of the run.
 */
export function logoutTestPlanFor(testPlan, responseType) {
  return `${testPlan}[response_type=${responseType}][client_registration=static_client]`;
}

/**
 * The modules of the Basic OP plan, in its order (OIDCCBasicTestPlan of the
 * conformance suite). A run names them only to leave the manual review ones
 * out; the suite ignores a name its plan does not have.
 */
const BASIC_OP_MODULES = [
  'oidcc-server',
  'oidcc-response-type-missing',
  'oidcc-idtoken-signature',
  'oidcc-idtoken-unsigned',
  'oidcc-userinfo-get',
  'oidcc-userinfo-post-header',
  'oidcc-userinfo-post-body',
  'oidcc-ensure-request-without-nonce-succeeds-for-code-flow',
  'oidcc-scope-profile',
  'oidcc-scope-email',
  'oidcc-scope-address',
  'oidcc-scope-phone',
  'oidcc-scope-all',
  'oidcc-alternate-happy-flow',
  'oidcc-display-page',
  'oidcc-display-popup',
  'oidcc-prompt-login',
  'oidcc-prompt-none-not-logged-in',
  'oidcc-prompt-none-logged-in',
  'oidcc-max-age-1',
  'oidcc-max-age-10000',
  'oidcc-ensure-request-with-unknown-parameter-succeeds',
  'oidcc-id-token-hint',
  'oidcc-login-hint',
  'oidcc-ui-locales',
  'oidcc-claims-locales',
  'oidcc-ensure-request-with-acr-values-succeeds',
  'oidcc-codereuse',
  'oidcc-codereuse-30seconds',
  'oidcc-ensure-registered-redirect-uri',
  'oidcc-ensure-post-request-succeeds',
  'oidcc-server-client-secret-post',
  'oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported',
  'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported',
  'oidcc-claims-essential',
  'oidcc-ensure-request-object-with-redirect-uri',
  'oidcc-refresh-token',
  'oidcc-ensure-request-with-valid-pkce-succeeds',
];

/**
 * The modules the Implicit OP plan runs once with response_type=id_token and
 * once with id_token token, in its order (OIDCCImplicitTestPlan of the
 * conformance suite).
 */
const IMPLICIT_OP_MODULES_PER_RESPONSE_TYPE = [
  'oidcc-server',
  'oidcc-idtoken-signature',
  'oidcc-ensure-request-without-nonce-fails',
  'oidcc-scope-profile',
  'oidcc-scope-email',
  'oidcc-scope-address',
  'oidcc-scope-phone',
  'oidcc-scope-all',
  'oidcc-alternate-happy-flow',
  'oidcc-display-page',
  'oidcc-display-popup',
  'oidcc-prompt-login',
  'oidcc-prompt-none-not-logged-in',
  'oidcc-prompt-none-logged-in',
  'oidcc-max-age-1',
  'oidcc-max-age-10000',
  'oidcc-ensure-request-with-unknown-parameter-succeeds',
  'oidcc-id-token-hint',
  'oidcc-login-hint',
  'oidcc-ui-locales',
  'oidcc-claims-locales',
  'oidcc-ensure-request-with-acr-values-succeeds',
  'oidcc-ensure-registered-redirect-uri',
  'oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported',
  'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported',
  'oidcc-ensure-request-object-with-redirect-uri',
  'oidcc-claims-essential',
];

/**
 * The modules of the Implicit OP plan, in its order: those of
 * IMPLICIT_OP_MODULES_PER_RESPONSE_TYPE for id_token and again for id_token
 * token, then the UserInfo modules and oidcc-response-type-missing, which it
 * runs once, with id_token token. run-test-plan.py takes one module of the
 * plan for each time a selection names it, so a module is named once for each
 * response type it runs with.
 */
const IMPLICIT_OP_MODULES = [
  ...IMPLICIT_OP_MODULES_PER_RESPONSE_TYPE,
  ...IMPLICIT_OP_MODULES_PER_RESPONSE_TYPE,
  'oidcc-userinfo-get',
  'oidcc-userinfo-post-header',
  'oidcc-userinfo-post-body',
  'oidcc-response-type-missing',
];

/**
 * The modules the Hybrid OP plan runs for each of its response types, in its
 * order (OIDCCHybridTestPlan of the conformance suite): the modules of the
 * Basic OP plan, with oidcc-ensure-request-without-nonce-fails for the
 * response types that return an ID Token from the authorization endpoint
 * (OIDC Core 1.0 §3.3.2.11) and
 * oidcc-ensure-request-without-nonce-succeeds-for-code-flow for code token.
 * The first run (code id_token) also has the modules the plan runs once:
 * oidcc-response-type-missing, oidcc-alternate-happy-flow and
 * oidcc-ensure-request-with-valid-pkce-succeeds.
 */
const HYBRID_OP_MODULES_PER_RESPONSE_TYPE = {
  'code id_token': [
    'oidcc-server',
    'oidcc-response-type-missing',
    'oidcc-idtoken-signature',
    'oidcc-userinfo-get',
    'oidcc-userinfo-post-header',
    'oidcc-userinfo-post-body',
    'oidcc-ensure-request-without-nonce-fails',
    'oidcc-scope-profile',
    'oidcc-scope-email',
    'oidcc-scope-address',
    'oidcc-scope-phone',
    'oidcc-scope-all',
    'oidcc-alternate-happy-flow',
    'oidcc-display-page',
    'oidcc-display-popup',
    'oidcc-prompt-login',
    'oidcc-prompt-none-not-logged-in',
    'oidcc-prompt-none-logged-in',
    'oidcc-max-age-1',
    'oidcc-max-age-10000',
    'oidcc-ensure-request-with-unknown-parameter-succeeds',
    'oidcc-id-token-hint',
    'oidcc-login-hint',
    'oidcc-ui-locales',
    'oidcc-claims-locales',
    'oidcc-ensure-request-with-acr-values-succeeds',
    'oidcc-codereuse',
    'oidcc-codereuse-30seconds',
    'oidcc-ensure-registered-redirect-uri',
    'oidcc-server-client-secret-post',
    'oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported',
    'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported',
    'oidcc-claims-essential',
    'oidcc-ensure-request-object-with-redirect-uri',
    'oidcc-refresh-token',
    'oidcc-ensure-request-with-valid-pkce-succeeds',
  ],
  'code token': [
    'oidcc-server',
    'oidcc-idtoken-signature',
    'oidcc-userinfo-get',
    'oidcc-userinfo-post-header',
    'oidcc-userinfo-post-body',
    'oidcc-ensure-request-without-nonce-succeeds-for-code-flow',
    'oidcc-scope-profile',
    'oidcc-scope-email',
    'oidcc-scope-address',
    'oidcc-scope-phone',
    'oidcc-scope-all',
    'oidcc-display-page',
    'oidcc-display-popup',
    'oidcc-prompt-login',
    'oidcc-prompt-none-not-logged-in',
    'oidcc-prompt-none-logged-in',
    'oidcc-max-age-1',
    'oidcc-max-age-10000',
    'oidcc-ensure-request-with-unknown-parameter-succeeds',
    'oidcc-id-token-hint',
    'oidcc-login-hint',
    'oidcc-ui-locales',
    'oidcc-claims-locales',
    'oidcc-ensure-request-with-acr-values-succeeds',
    'oidcc-codereuse',
    'oidcc-codereuse-30seconds',
    'oidcc-ensure-registered-redirect-uri',
    'oidcc-server-client-secret-post',
    'oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported',
    'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported',
    'oidcc-claims-essential',
    'oidcc-ensure-request-object-with-redirect-uri',
    'oidcc-refresh-token',
  ],
  'code id_token token': [
    'oidcc-server',
    'oidcc-idtoken-signature',
    'oidcc-userinfo-get',
    'oidcc-userinfo-post-header',
    'oidcc-userinfo-post-body',
    'oidcc-ensure-request-without-nonce-fails',
    'oidcc-scope-profile',
    'oidcc-scope-email',
    'oidcc-scope-address',
    'oidcc-scope-phone',
    'oidcc-scope-all',
    'oidcc-display-page',
    'oidcc-display-popup',
    'oidcc-prompt-login',
    'oidcc-prompt-none-not-logged-in',
    'oidcc-prompt-none-logged-in',
    'oidcc-max-age-1',
    'oidcc-max-age-10000',
    'oidcc-ensure-request-with-unknown-parameter-succeeds',
    'oidcc-id-token-hint',
    'oidcc-login-hint',
    'oidcc-ui-locales',
    'oidcc-claims-locales',
    'oidcc-ensure-request-with-acr-values-succeeds',
    'oidcc-codereuse',
    'oidcc-codereuse-30seconds',
    'oidcc-ensure-registered-redirect-uri',
    'oidcc-server-client-secret-post',
    'oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported',
    'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported',
    'oidcc-claims-essential',
    'oidcc-ensure-request-object-with-redirect-uri',
    'oidcc-refresh-token',
  ],
};

/**
 * The modules of the Hybrid OP plan, in its order: those of code id_token,
 * then code token, then code id_token token. run-test-plan.py takes one
 * module of the plan for each time a selection names it, so a module is named
 * once for each response type it runs with.
 */
const HYBRID_OP_MODULES = [
  ...HYBRID_OP_MODULES_PER_RESPONSE_TYPE['code id_token'],
  ...HYBRID_OP_MODULES_PER_RESPONSE_TYPE['code token'],
  ...HYBRID_OP_MODULES_PER_RESPONSE_TYPE['code id_token token'],
];

/**
 * The modules of the Dynamic OP plan (OIDCCDynamicTestPlan of the
 * conformance suite): the automated ones, the ones that wait for a
 * screenshot, and oidcc-server-rotate-keys, which a person starts after
 * rotating the OP's keys (README).
 */
const DYNAMIC_OP_MODULES = [
  'oidcc-idtoken-rs256',
  'oidcc-idtoken-unsigned',
  'oidcc-userinfo-rs256',
  'oidcc-redirect-uri-query-OK',
  'oidcc-redirect-uri-regfrag',
  'oidcc-discovery-endpoint-verification',
  'oidcc-server',
  'oidcc-registration-jwks-uri',
  'oidcc-registration-sector-uri',
  'oidcc-registration-sector-bad',
  'oidcc-refresh-token-rp-key-rotation',
  'oidcc-request-uri-unsigned',
  'oidcc-request-uri-signed-rs256',
  'oidcc-ensure-request-object-with-redirect-uri',
  'oidcc-refresh-token',
  'oidcc-ensure-client-assertion-with-iss-aud-succeeds',
  'oidcc-ensure-redirect-uri-in-authorization-request',
  'oidcc-redirect-uri-query-mismatch',
  'oidcc-redirect-uri-query-added',
  'oidcc-registration-logo-uri',
  'oidcc-registration-policy-uri',
  'oidcc-registration-tos-uri',
  'oidcc-server-rotate-keys',
];

/** The one module of the Config OP plan (OIDCCConfigTestPlan of the conformance suite). */
const CONFIG_OP_MODULES = ['oidcc-discovery-endpoint-verification'];

/**
 * The modules of the RP-Initiated Logout OP plan, in its order
 * (OIDCCRpInitiatedLogoutTestPlan of the conformance suite). The plan runs
 * them for the response type of its variant.
 */
const RP_INITIATED_LOGOUT_OP_MODULES = [
  'oidcc-rp-initiated-logout-discovery-endpoint-verification',
  'oidcc-rp-initiated-logout',
  'oidcc-rp-initiated-logout-bad-post-logout-redirect-uri',
  'oidcc-rp-initiated-logout-modified-id-token-hint',
  'oidcc-rp-initiated-logout-no-id-token-hint',
  'oidcc-rp-initiated-logout-no-params',
  'oidcc-rp-initiated-logout-no-post-logout-redirect-uri',
  'oidcc-rp-initiated-logout-no-state',
  'oidcc-rp-initiated-logout-only-state',
  'oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri',
  'oidcc-rp-initiated-logout-bad-id-token-hint',
];

/** The modules of the Session OP plan (OIDCCSessionManagementTestPlan). */
const SESSION_MANAGEMENT_OP_MODULES = [
  'oidcc-session-management-discovery-endpoint-verification',
  'oidcc-session-management-rp-initiated-logout',
];

/** The modules of the Front-Channel Logout OP plan (OIDCCFrontchannelRpInitiatedLogoutTestPlan). */
const FRONTCHANNEL_LOGOUT_OP_MODULES = [
  'oidcc-frontchannel-logout-discovery-endpoint-verification',
  'oidcc-frontchannel-rp-initiated-logout',
];

/** The modules of the Back-Channel Logout OP plan (OIDCCBackchannelRpInitiatedLogoutTestPlan). */
const BACKCHANNEL_LOGOUT_OP_MODULES = [
  'oidcc-backchannel-logout-discovery-endpoint-verification',
  'oidcc-backchannel-rp-initiated-logout',
];

/**
 * What the screen of the OP shows when a module of the RP-Initiated Logout OP
 * plan waits for a screenshot of it (a placeholder of the module), keyed by
 * module: the confirmation screen (confirm), or the logged-out screen after
 * the browser has confirmed the logout where the OP asks (loggedOut). The
 * browser automation of each module waits for the text of that screen and
 * hands the page to the placeholder, so the module ends in REVIEW without a
 * person; the reviewer of a certification looks at those pages.
 *
 * - The OP must not redirect, and must show an error or ask the End-User
 *   (RP-Initiated Logout 1.0 §2, §3), when the post_logout_redirect_uri is
 *   not registered (bad-post-logout-redirect-uri, query-added-to-...), and
 *   when the id_token_hint is missing or is not one the OP issued
 *   (no-id-token-hint, modified-id-token-hint, bad-id-token-hint). The OP
 *   asks the End-User.
 * - The OP must log the End-User out and show that it did when the request
 *   has no post_logout_redirect_uri (no-params, no-post-logout-redirect-uri,
 *   only-state). Without a valid id_token_hint (no-params, only-state) the OP
 *   asks first, and the browser confirms.
 */
const RP_INITIATED_LOGOUT_SCREENSHOTS = {
  'oidcc-rp-initiated-logout-bad-post-logout-redirect-uri': 'confirm',
  'oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri': 'confirm',
  'oidcc-rp-initiated-logout-modified-id-token-hint': 'confirm',
  'oidcc-rp-initiated-logout-bad-id-token-hint': 'confirm',
  'oidcc-rp-initiated-logout-no-id-token-hint': 'confirm',
  'oidcc-rp-initiated-logout-no-params': 'loggedOut',
  'oidcc-rp-initiated-logout-no-post-logout-redirect-uri': 'loggedOut',
  'oidcc-rp-initiated-logout-only-state': 'loggedOut',
};

/**
 * The texts the default views of the logout screens show (views.tsx of the
 * rp-initiated-logout feature), which the browser automation waits for.
 */
const LOGOUT_SCREEN_TEXTS = {
  confirm: 'Do you want to log out of the OpenID Provider\\?',
  loggedOut: 'You have been logged out\\.',
};

/**
 * The modules of the FAPI 2.0 plan that apply to private_key_jwt, DPoP,
 * openid_connect and plain_fapi, in its order (FAPI2MessageSigningFinalTestPlan
 * .testModules of the conformance suite without the ones FAPI2SPFinalTestPlan
 * removes, and without the ones whose @VariantNotApplicable or
 * @VariantApplicableOnly excludes these variants).
 */
const FAPI2_OP_MODULES = [
  'fapi2-security-profile-final-discovery-end-point-verification',
  'fapi2-security-profile-final-happy-flow',
  'fapi2-security-profile-final-user-rejects-authentication',
  'fapi2-security-profile-final-ensure-authorization-request-without-state-success',
  'fapi2-security-profile-final-ensure-authorization-request-without-nonce-success',
  'fapi2-security-profile-final-ensure-authorization-request-with-64-char-nonce-success',
  'fapi2-security-profile-final-ensure-other-scope-order-succeeds',
  'fapi2-security-profile-final-test-claims-parameter-identity-claims',
  'fapi2-security-profile-final-access-token-type-header-case-sensitivity',
  'fapi2-security-profile-final-check-dpop-proof-nbf-exp',
  'fapi2-security-profile-final-ensure-dpopproof-with-iat-10seconds-before-succeeds',
  'fapi2-security-profile-final-ensure-dpopproof-with-iat-10seconds-after-succeeds',
  'fapi2-security-profile-final-ensure-mismatched-dpop-jkt-fails',
  'fapi2-security-profile-final-ensure-token-endpoint-fails-with-mismatched-dpop-proof-jkt',
  'fapi2-security-profile-final-ensure-token-endpoint-fails-with-mismatched-dpop-jkt',
  'fapi2-security-profile-final-ensure-dpopproof-at-par-endpoint-binding-success',
  'fapi2-security-profile-final-ensure-dpop-auth-code-binding-success',
  'fapi2-security-profile-final-ensure-different-nonce-inside-and-outside-request-object',
  'fapi2-security-profile-final-ensure-different-state-inside-and-outside-request-object',
  'fapi2-security-profile-final-ensure-authorization-request-with-long-nonce',
  'fapi2-security-profile-final-ensure-authorization-request-with-long-state',
  'fapi2-security-profile-final-state-only-outside-request-object-not-used',
  'fapi2-security-profile-final-ensure-request-object-without-redirect-uri-fails',
  'fapi2-security-profile-final-plain-fapi-tolerate-unregistered-redirect-uri',
  'fapi2-security-profile-final-ensure-unsigned-authorization-request-without-using-par-fails',
  'fapi2-security-profile-final-ensure-redirect-uri-in-authorization-request',
  'fapi2-security-profile-final-ensure-response-type-code-idtoken-fails',
  'fapi2-security-profile-final-ensure-response-type-token-fails',
  'fapi2-security-profile-final-ensure-client-id-in-token-endpoint',
  'fapi2-security-profile-final-ensure-holder-of-key-required',
  'fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint',
  'fapi2-security-profile-final-ensure-authorization-code-is-bound-to-client',
  'fapi2-security-profile-final-attempt-reuse-authorization-code-after-one-second',
  'fapi2-security-profile-final-ensure-token-endpoint-fails-with-expired-auth-code',
  'fapi2-security-profile-final-ensure-signed-client-assertion-with-RS256-fails',
  'fapi2-security-profile-final-ensure-client-assertion-in-token-endpoint',
  'fapi2-security-profile-final-ensure-client-assertion-with-exp-is-5-minutes-in-past-fails',
  'fapi2-security-profile-final-ensure-client-assertion-with-wrong-aud-fails',
  'fapi2-security-profile-final-ensure-client-assertion-with-no-sub-fails',
  'fapi2-security-profile-final-ensure-invalid-client-assertions-fail',
  'fapi2-security-profile-final-dpop-negative-tests',
  'fapi2-security-profile-final-refresh-token',
  'fapi2-security-profile-final-par-ensure-reused-request-uri-prior-to-auth-completion-succeeds',
  'fapi2-security-profile-final-par-attempt-reuse-request_uri',
  'fapi2-security-profile-final-par-attempt-to-use-expired-request_uri',
  'fapi2-security-profile-final-par-attempt-to-use-request_uri-for-different-client',
  'fapi2-security-profile-final-par-authorization-request-containing-request_uri-form-param',
  'fapi2-security-profile-final-par-attempt-invalid-http-method',
  'fapi2-security-profile-final-par-ensure-pkce-required',
  'fapi2-security-profile-final-ensure-pkce-code-verifier-required',
  'fapi2-security-profile-final-incorrect-pkce-code-verifier-rejected',
  'fapi2-security-profile-final-par-plain-pkce-rejected',
  'fapi2-security-profile-final-par-without-duplicate-parameters',
];

/**
 * The modules of the FAPI 2.0 plan an unattended run leaves out. The first
 * four end on an error page of the OP, whose screenshot a person uploads: the
 * OP answers an authorization request that was not pushed
 * (requirePushedAuthorizationRequests) and a request_uri that was used,
 * expired or pushed by another client without redirecting (RFC 9126 §4). The
 * last one needs a person who opens the login page and does not sign in until
 * the suite opens it a second time.
 */
export const FAPI2_OP_MANUAL_REVIEW_MODULES = [
  'fapi2-security-profile-final-ensure-unsigned-authorization-request-without-using-par-fails',
  'fapi2-security-profile-final-par-attempt-reuse-request_uri',
  'fapi2-security-profile-final-par-attempt-to-use-expired-request_uri',
  'fapi2-security-profile-final-par-attempt-to-use-request_uri-for-different-client',
  'fapi2-security-profile-final-par-ensure-reused-request-uri-prior-to-auth-completion-succeeds',
];

/**
 * The modules that wait for a screenshot (manual review; see the README) in
 * the Basic OP, Implicit OP and Hybrid OP plans, and in the Form Post OP plans
 * that run their modules. An unattended run never uploads one, and
 * run-test-plan.py waits 240 s for each before it gives up.
 */
export const MANUAL_REVIEW_MODULES = [
  'oidcc-prompt-login',
  'oidcc-max-age-1',
  'oidcc-ensure-registered-redirect-uri',
];

/**
 * The modules of the Dynamic OP plan an unattended run leaves out: six wait
 * for a screenshot (an error page, or the logo and links on the login page),
 * and oidcc-server-rotate-keys waits for a person to rotate the OP's keys and
 * press Start (manual-review-screenshots.md).
 */
export const DYNAMIC_OP_MANUAL_REVIEW_MODULES = [
  'oidcc-ensure-redirect-uri-in-authorization-request',
  'oidcc-redirect-uri-query-mismatch',
  'oidcc-redirect-uri-query-added',
  'oidcc-registration-logo-uri',
  'oidcc-registration-policy-uri',
  'oidcc-registration-tos-uri',
  'oidcc-server-rotate-keys',
];

/**
 * What the clients of the Basic OP plan share: confidential clients of the
 * Authorization Code Flow (response_type=code), which authenticate at the
 * token endpoint with their secret.
 */
const CODE_FLOW_CLIENT = {
  clientType: 'confidential',
  grantTypes: ['authorization_code', 'refresh_token'],
  responseTypes: ['code'],
};

/**
 * What the clients of the Hybrid OP plan share: confidential clients of the
 * three response types of the Hybrid Flow (OIDC Core 1.0 §3.3), which
 * exchange the code at the token endpoint with their secret. OIDC Dynamic
 * Client Registration 1.0 §2 pairs those response types with the
 * authorization_code and implicit grant types.
 */
const HYBRID_FLOW_CLIENT = {
  clientType: 'confidential',
  grantTypes: ['authorization_code', 'implicit', 'refresh_token'],
  responseTypes: ['code id_token', 'code token', 'code id_token token'],
};

/**
 * The static clients of the Basic OP plan, and of the Form Post Basic OP plan,
 * which runs the same modules: client2 is the second client of
 * oidcc-refresh-token, and client_secret_post the client of
 * oidcc-server-client-secret-post.
 */
const BASIC_OP_CLIENTS = [
  {
    configKey: 'client',
    clientId: 'oidf-basic-client',
    clientSecret: 'oidf-basic-client-secret',
    ...CODE_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'client_secret_basic',
  },
  {
    configKey: 'client2',
    clientId: 'oidf-basic-client-2',
    clientSecret: 'oidf-basic-client-2-secret',
    ...CODE_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'client_secret_basic',
  },
  {
    configKey: 'client_secret_post',
    clientId: 'oidf-post-client',
    clientSecret: 'oidf-post-client-secret',
    ...CODE_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'client_secret_post',
  },
];

/**
 * The static client of the Implicit OP plan, and of the Form Post Implicit OP
 * plan. OIDC Core 1.0 §3.2: the client of both response types of the Implicit
 * Flow and of the implicit grant type that pairs with them (OIDC Dynamic
 * Client Registration 1.0 §2). It never calls the token endpoint, so it is a
 * public (browser-based) client without a secret; the plan's
 * client_auth_type=client_secret_basic is not used by any of its modules.
 */
const IMPLICIT_OP_CLIENTS = [
  {
    configKey: 'client',
    clientId: 'oidf-implicit-client',
    clientType: 'public',
    grantTypes: ['implicit'],
    responseTypes: ['id_token', 'id_token token'],
    tokenEndpointAuthMethod: 'none',
  },
];

/**
 * The static clients of the Hybrid OP plan, and of the Form Post Hybrid OP
 * plan: the same three clients as the Basic OP plan, registered for the hybrid
 * response types. client2 is the second client of oidcc-refresh-token, and
 * client_secret_post the client of oidcc-server-client-secret-post, both of
 * which the plan runs for each response type.
 */
const HYBRID_OP_CLIENTS = [
  {
    configKey: 'client',
    clientId: 'oidf-hybrid-client',
    clientSecret: 'oidf-hybrid-client-secret',
    ...HYBRID_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'client_secret_basic',
  },
  {
    configKey: 'client2',
    clientId: 'oidf-hybrid-client-2',
    clientSecret: 'oidf-hybrid-client-2-secret',
    ...HYBRID_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'client_secret_basic',
  },
  {
    configKey: 'client_secret_post',
    clientId: 'oidf-hybrid-post-client',
    clientSecret: 'oidf-hybrid-post-client-secret',
    ...HYBRID_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'client_secret_post',
  },
];

// FAPI 2.0 Security Profile §5.3.2.1 / OIDC Core 1.0 §9: the two clients of the
// FAPI 2.0 plan authenticate with private_key_jwt. The suite signs the client
// assertions with the private half (the jwks of the suite-side client) and the
// OP verifies them against the public half (the private_key_jwt keys of the
// client on the OP). ES256 is one of the algorithms the profile allows (§5.4).
//
// As the Request Object key below, these keys are throwaway and scoped to the
// local/CI Docker conformance run only. They are NOT production secrets.
export const FAPI2_CLIENT_SIGNING_ALG = 'ES256';

export const FAPI2_CLIENT_PRIVATE_JWKS = [
  {
    kty: 'EC',
    crv: 'P-256',
    x: 'RsmZru3-iRfEp_duKgE5zJe3veBKMQa_sc_8jp64sgg',
    y: 'tRiSBwIRu8mF6KDCa4pZnkdpIHXMOVLeHLvl7ZPdHe0',
    d: 'baVUBDQjSWWAYYasnkeiBrVarS7SDtl3GwGZgJx4U-4',
    alg: 'ES256',
    use: 'sig',
    kid: 'maronn-conformance-fapi2-client-key',
  },
  {
    kty: 'EC',
    crv: 'P-256',
    x: 'W71tEYJPFppz7wiO70R4-gDJdFMcRXDixEjnZMq3zSU',
    y: '7f6dDoQQnPr_QIuAoMohYG-etFlpwiIjsQ_oCn9UQZY',
    d: 'sONKjxPq69_dlqFJAd5MVrSWy4yM8tKGeoLLXMs0Vqs',
    alg: 'ES256',
    use: 'sig',
    kid: 'maronn-conformance-fapi2-client-2-key',
  },
];

/** The public halves of FAPI2_CLIENT_PRIVATE_JWKS: the members of a private EC key without d. */
export const FAPI2_CLIENT_PUBLIC_JWKS = FAPI2_CLIENT_PRIVATE_JWKS.map(({ d: _d, ...publicJwk }) => publicJwk);

/**
 * The static clients of the FAPI 2.0 plan: confidential clients of the
 * Authorization Code Flow that authenticate with private_key_jwt (signingKey
 * is the index of their key in FAPI2_CLIENT_PRIVATE_JWKS) and get ID Tokens
 * signed with ES256. client2 is the client the plan checks the binding of
 * codes, request_uris and refresh tokens against.
 *
 * dpop_bound_access_tokens is not registered, so the run checks the setting
 * of the OP rather than the registration of a client: the OP of the run
 * issues only sender-constrained access tokens
 * (requireSenderConstrainedAccessTokens) and answers a token request without
 * a DPoP proof with invalid_request.
 * fapi2-security-profile-final-ensure-holder-of-key-required accepts
 * invalid_request, invalid_grant and invalid_dpop_proof (each with 400), so
 * a client that registered dpop_bound_access_tokens, which gets
 * invalid_dpop_proof, would pass it too.
 */
const FAPI2_OP_CLIENTS = [
  {
    configKey: 'client',
    clientId: 'oidf-fapi2-client',
    ...CODE_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'private_key_jwt',
    signingKey: 0,
  },
  {
    configKey: 'client2',
    clientId: 'oidf-fapi2-client-2',
    ...CODE_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'private_key_jwt',
    signingKey: 1,
  },
];

/**
 * The static client of the logout plans: a confidential client of every
 * response type in LOGOUT_RESPONSE_TYPES, since one run of a logout plan uses
 * the same client for each of them. OIDC Dynamic Client Registration 1.0 §2
 * pairs the response types of the Implicit Flow and of the Hybrid Flow with
 * the implicit grant type. Its secret authenticates it at the token endpoint
 * for the response types that return a code (client_secret_basic, which the
 * plans fix).
 *
 * The logout metadata (logout) is the URLs the suite serves under the alias
 * of the run (createLogoutMetadata()): the plans give the client a
 * post_logout_redirect_uri for every module, a frontchannel_logout_uri in the
 * Front-Channel Logout OP plan and a backchannel_logout_uri in the
 * Back-Channel Logout OP plan (OIDCCFrontChannelRpInitiatedLogout and
 * OIDCCBackChannelRpInitiatedLogout of the conformance suite).
 */
const LOGOUT_OP_CLIENTS = [
  {
    configKey: 'client',
    clientId: 'oidf-logout-client',
    clientSecret: 'oidf-logout-client-secret',
    clientType: 'confidential',
    grantTypes: ['authorization_code', 'implicit', 'refresh_token'],
    responseTypes: LOGOUT_RESPONSE_TYPES,
    tokenEndpointAuthMethod: 'client_secret_basic',
  },
];

/**
 * The plans of OpenID Connect Core certification a run can check
 * (CONFORMANCE_PLAN), and the static clients each needs. A client is
 * registered on the OP (oidc-clients.json) and configured on the suite under
 * configKey.
 */
const PLANS = new Map([
  [
    'basic',
    {
      name: 'basic',
      displayName: 'Basic OP',
      testPlan: BASIC_OP_TEST_PLAN,
      modules: BASIC_OP_MODULES,
      manualReviewModules: MANUAL_REVIEW_MODULES,
      defaultAlias: 'maronn-basic-op',
      clients: BASIC_OP_CLIENTS,
    },
  ],
  [
    'implicit',
    {
      name: 'implicit',
      displayName: 'Implicit OP',
      testPlan: IMPLICIT_OP_TEST_PLAN,
      modules: IMPLICIT_OP_MODULES,
      manualReviewModules: MANUAL_REVIEW_MODULES,
      defaultAlias: 'maronn-implicit-op',
      clients: IMPLICIT_OP_CLIENTS,
    },
  ],
  [
    'hybrid',
    {
      name: 'hybrid',
      displayName: 'Hybrid OP',
      testPlan: HYBRID_OP_TEST_PLAN,
      modules: HYBRID_OP_MODULES,
      manualReviewModules: MANUAL_REVIEW_MODULES,
      defaultAlias: 'maronn-hybrid-op',
      clients: HYBRID_OP_CLIENTS,
    },
  ],
  [
    'dynamic',
    {
      name: 'dynamic',
      displayName: 'Dynamic OP',
      testPlan: DYNAMIC_OP_TEST_PLAN,
      modules: DYNAMIC_OP_MODULES,
      manualReviewModules: DYNAMIC_OP_MANUAL_REVIEW_MODULES,
      // The suite skips these, and the certification allows it: the OP issues
      // no unsigned ID Token (id_token_signing_alg_values_supported has no
      // none) and no pairwise subject (subject_types_supported is public only).
      expectedSkips: ['oidcc-idtoken-unsigned', 'oidcc-registration-sector-uri', 'oidcc-registration-sector-bad'],
      defaultAlias: 'maronn-dynamic-op',
      // The suite registers its clients at the registration endpoint of the
      // OP (RFC 7591) with their own keys, so the OP has no static client and
      // the suite configuration only names the clients it registers.
      clients: [],
      suiteConfig: {
        client: { client_name: 'maronn-dynamic-op-client' },
        client2: { client_name: 'maronn-dynamic-op-client-2' },
      },
    },
  ],
  [
    'config',
    {
      name: 'config',
      displayName: 'Config OP',
      testPlan: CONFIG_OP_TEST_PLAN,
      modules: CONFIG_OP_MODULES,
      manualReviewModules: [],
      defaultAlias: 'maronn-config-op',
      // The plan reads the discovery document and the JWKS only.
      clients: [],
    },
  ],
  // The Form Post OP profile (OAuth 2.0 Form Post Response Mode): each plan
  // runs the modules of the Basic OP, Implicit OP or Hybrid OP plan with
  // response_mode=form_post, so it has the modules, the manual review modules
  // and the static clients of that plan. The OP answers each authorization
  // response with an HTML form that the browser posts to the redirect URI
  // (Form Post Response Mode §2).
  [
    'formpost-basic',
    {
      name: 'formpost-basic',
      displayName: 'Form Post Basic OP',
      testPlan: FORMPOST_BASIC_OP_TEST_PLAN,
      modules: BASIC_OP_MODULES,
      manualReviewModules: MANUAL_REVIEW_MODULES,
      defaultAlias: 'maronn-formpost-basic-op',
      clients: BASIC_OP_CLIENTS,
    },
  ],
  [
    'formpost-implicit',
    {
      name: 'formpost-implicit',
      displayName: 'Form Post Implicit OP',
      testPlan: FORMPOST_IMPLICIT_OP_TEST_PLAN,
      modules: IMPLICIT_OP_MODULES,
      manualReviewModules: MANUAL_REVIEW_MODULES,
      defaultAlias: 'maronn-formpost-implicit-op',
      clients: IMPLICIT_OP_CLIENTS,
    },
  ],
  [
    'formpost-hybrid',
    {
      name: 'formpost-hybrid',
      displayName: 'Form Post Hybrid OP',
      testPlan: FORMPOST_HYBRID_OP_TEST_PLAN,
      modules: HYBRID_OP_MODULES,
      manualReviewModules: MANUAL_REVIEW_MODULES,
      defaultAlias: 'maronn-formpost-hybrid-op',
      clients: HYBRID_OP_CLIENTS,
    },
  ],
  // The FAPI 2.0 Security Profile plan, for private_key_jwt and DPoP. The OP
  // runs as an authorization server of the profile
  // (OIDC_FAPI2_SECURITY_PROFILE=1, run-op.sh), which only hono-cloudflare,
  // generated with the par and dpop features, can do.
  [
    'fapi2',
    {
      name: 'fapi2',
      displayName: 'FAPI 2.0 Security Profile OP (private_key_jwt + DPoP)',
      testPlan: FAPI2_OP_TEST_PLAN,
      modules: FAPI2_OP_MODULES,
      manualReviewModules: FAPI2_OP_MANUAL_REVIEW_MODULES,
      // The suite skips these: the OP publishes no mtls_endpoint_aliases
      // token endpoint, and the client keys are not RSA keys (the module signs
      // a client assertion with RS256 instead of PS256).
      expectedSkips: [
        'fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint',
        'fapi2-security-profile-final-ensure-signed-client-assertion-with-RS256-fails',
      ],
      // The suite warns about this one condition, and the run expects it:
      // hono-cloudflare is generated with the frontchannel-logout and
      // backchannel-logout features, so every ID Token issued in a browser
      // session carries sid (Front-Channel Logout 1.0 §3, Back-Channel Logout
      // 1.0 §2.1). CheckForUnexpectedClaimsInIdToken warns about each claim
      // outside OIDC Core 1.0 §2 and §5.1 that the suite does not know, and
      // sid is not one it knows (idTokenNonIdentityClaims of
      // ValidateIdTokenStandardClaims). No other module of the plan calls it.
      expectedWarnings: [
        {
          module: 'fapi2-security-profile-final-test-claims-parameter-identity-claims',
          condition: 'CheckForUnexpectedClaimsInIdToken',
          comment: 'The sid claim of Front-Channel Logout 1.0 §3 and Back-Channel Logout 1.0 §2.1, which the suite does not know',
        },
      ],
      defaultAlias: 'maronn-fapi2-op',
      clients: FAPI2_OP_CLIENTS,
      sampleApps: ['hono-cloudflare'],
      // The resource the modules call with the access token: the UserInfo
      // endpoint, which verifies the DPoP proof of a DPoP-bound token.
      resourcePath: '/userinfo',
      // fapi2-security-profile-final-user-rejects-authentication: the user
      // signs in and denies the consent. It is the other development user,
      // who has not approved the clients before: the OP asks a user who
      // already consented (testuser, in the modules before this one) nothing.
      denyConsentModules: ['fapi2-security-profile-final-user-rejects-authentication'],
    },
  ],
  // The logout profiles. Each plan runs once for every response type in
  // LOGOUT_RESPONSE_TYPES (responseTypes), with the static client of
  // LOGOUT_OP_CLIENTS. Only hono-cloudflare is generated with the logout
  // features. No module waits for a person: the browser automation hands the
  // pages the modules want a screenshot of to their placeholders
  // (RP_INITIATED_LOGOUT_SCREENSHOTS).
  [
    'rp-initiated-logout',
    {
      name: 'rp-initiated-logout',
      displayName: 'RP-Initiated Logout OP',
      testPlan: RP_INITIATED_LOGOUT_OP_TEST_PLAN,
      responseTypes: LOGOUT_RESPONSE_TYPES,
      modules: RP_INITIATED_LOGOUT_OP_MODULES,
      manualReviewModules: [],
      defaultAlias: 'maronn-rp-initiated-logout-op',
      clients: LOGOUT_OP_CLIENTS,
      sampleApps: ['hono-cloudflare'],
      logout: { screenshots: RP_INITIATED_LOGOUT_SCREENSHOTS },
    },
  ],
  [
    'session-management',
    {
      name: 'session-management',
      displayName: 'Session OP',
      testPlan: SESSION_MANAGEMENT_OP_TEST_PLAN,
      responseTypes: LOGOUT_RESPONSE_TYPES,
      modules: SESSION_MANAGEMENT_OP_MODULES,
      manualReviewModules: [],
      defaultAlias: 'maronn-session-management-op',
      clients: LOGOUT_OP_CLIENTS,
      sampleApps: ['hono-cloudflare'],
      logout: { sessionManagement: true, screenshots: {} },
    },
  ],
  [
    'frontchannel-logout',
    {
      name: 'frontchannel-logout',
      displayName: 'Front-Channel Logout OP',
      testPlan: FRONTCHANNEL_LOGOUT_OP_TEST_PLAN,
      responseTypes: LOGOUT_RESPONSE_TYPES,
      modules: FRONTCHANNEL_LOGOUT_OP_MODULES,
      manualReviewModules: [],
      defaultAlias: 'maronn-frontchannel-logout-op',
      clients: LOGOUT_OP_CLIENTS,
      sampleApps: ['hono-cloudflare'],
      logout: { frontchannel: true, screenshots: {} },
    },
  ],
  [
    'backchannel-logout',
    {
      name: 'backchannel-logout',
      displayName: 'Back-Channel Logout OP',
      testPlan: BACKCHANNEL_LOGOUT_OP_TEST_PLAN,
      responseTypes: LOGOUT_RESPONSE_TYPES,
      modules: BACKCHANNEL_LOGOUT_OP_MODULES,
      manualReviewModules: [],
      defaultAlias: 'maronn-backchannel-logout-op',
      clients: LOGOUT_OP_CLIENTS,
      sampleApps: ['hono-cloudflare'],
      logout: { backchannel: true, screenshots: {} },
    },
  ],
]);

export function resolvePlan(plan = 'basic') {
  const normalized = String(plan).trim().toLowerCase();
  const metadata = PLANS.get(normalized);
  if (!metadata) {
    throw new Error(
      `Unsupported CONFORMANCE_PLAN "${plan}". Expected one of: ${[...PLANS.keys()].join(', ')}`,
    );
  }
  return metadata;
}

/**
 * The test plan argument of run-test-plan.py: the whole plan, or, with
 * skipManualReview, its modules without the manual review ones
 * (`<plan>:<module>,<module>`).
 *
 * A logout plan (one with responseTypes) has an argument for each of its
 * response types, one per line, in the order of LOGOUT_RESPONSE_TYPES
 * (run-suite-runner.sh passes each with the configuration of the run).
 * responseTypes narrows them to the ones named, for a run that checks fewer;
 * a response type the plan does not run is refused.
 */
export function opTestPlan({ plan = 'basic', skipManualReview = false, responseTypes } = {}) {
  const { name, testPlan, modules, manualReviewModules, responseTypes: planResponseTypes } = resolvePlan(plan);
  if (planResponseTypes !== undefined) {
    const selected = responseTypes ?? planResponseTypes;
    const unknown = selected.filter((responseType) => !planResponseTypes.includes(responseType));
    if (unknown.length > 0) {
      throw new Error(
        `CONFORMANCE_PLAN "${name}" runs with these response types only: ${planResponseTypes.join(', ')} (not ${unknown.join(', ')})`,
      );
    }
    return planResponseTypes
      .filter((responseType) => selected.includes(responseType))
      .map((responseType) => logoutTestPlanFor(testPlan, responseType))
      .join('\n');
  }
  if (responseTypes !== undefined) {
    throw new Error(`CONFORMANCE_PLAN "${name}" fixes its response types; CONFORMANCE_RESPONSE_TYPES applies to the logout plans only`);
  }
  if (!skipManualReview) return testPlan;
  const automated = modules.filter((module) => !manualReviewModules.includes(module));
  return `${testPlan}:${automated.join(',')}`;
}

const DEFAULT_OP_ISSUER = 'https://op-tls:3443';
const DEFAULT_SUITE_BASE_URL = 'https://conformance-nginx:8443';
const DEFAULT_OUT_DIR = fileURLToPath(new URL('../.generated', import.meta.url));

// OIDC Core 1.0 §6.1 / RFC 9101 (JAR): a fixed RS256 keypair so the Request
// Object modules of the Basic OP and Implicit OP plans become a real automated
// test target rather than a manual-review / skipped path.
//
// The OIDF Conformance Suite signs the Request Object with the PRIVATE half
// (registered on the suite-side static client config below) and the sample OP
// verifies the signature against the PUBLIC half (registered on the OP-side
// `oidc-clients.json`). Both halves must come from the same keypair, so they are
// pinned here as a single coherent unit.
//
// This key is throwaway and scoped to the local/CI Docker conformance run only.
// It is NOT a production secret: it only lets the suite drive the OP's request
// object verification path during certification checks.
export const REQUEST_OBJECT_SIGNING_ALG = 'RS256';
const REQUEST_OBJECT_KEY_ID = 'maronn-conformance-request-object-key';

export const REQUEST_OBJECT_PUBLIC_JWK = {
  kty: 'RSA',
  n: '38qX6StSWz5Bsi3_UzQMRQ62VBLLLBvdGdrChEbBO2pJ6z45dy-ZVqDurhvj7OlCEhvX_a3HZdzJp5B-3LmffrfH3mfSlqEHSoFwhlNP58wdUI4T_ZEIQditasMDKjkMxnbFsMdMRzDJ5qUhfnM2QkGluQ6FGLbkD5zaUVb9yBOI_7kpvAqtCeABoe1nDW-dFic0hs7LO0AseTYdjzWnSWD7no7q6CQtjc6Se65EXZ8NXexIPmedEH2zNKMj203LViL63WWfxJKTBMyom1zgziT2Sa5v6en7YY0GR_28lD6zKocWP5LUxRf87XB_mxr82KsDY2qoo3UVs__RdPT4MQ',
  e: 'AQAB',
  alg: REQUEST_OBJECT_SIGNING_ALG,
  use: 'sig',
  kid: REQUEST_OBJECT_KEY_ID,
};

export const REQUEST_OBJECT_PRIVATE_JWK = {
  kty: 'RSA',
  n: '38qX6StSWz5Bsi3_UzQMRQ62VBLLLBvdGdrChEbBO2pJ6z45dy-ZVqDurhvj7OlCEhvX_a3HZdzJp5B-3LmffrfH3mfSlqEHSoFwhlNP58wdUI4T_ZEIQditasMDKjkMxnbFsMdMRzDJ5qUhfnM2QkGluQ6FGLbkD5zaUVb9yBOI_7kpvAqtCeABoe1nDW-dFic0hs7LO0AseTYdjzWnSWD7no7q6CQtjc6Se65EXZ8NXexIPmedEH2zNKMj203LViL63WWfxJKTBMyom1zgziT2Sa5v6en7YY0GR_28lD6zKocWP5LUxRf87XB_mxr82KsDY2qoo3UVs__RdPT4MQ',
  e: 'AQAB',
  d: 'CNvt51O5FQZaBq4SOFacQTwXvOyJCTgZqLk7n82mvt3Caxr5nqWeW_rvM-qD-3gQ7uNWCbNwTDChNX5PfVimTxeCpKPmxuJ9RcZpwFGKPV57zxluwmgUQ_oKRGqPpKNhRXaEdS7wjrVoWrZxBN7V-Cm94B1qaKvty43tqRBo57uGSluGeKZMJfXpuHKBGMnwEEeGXdqmgTJm7NRn14Rm2sjUkn4QJ3auYwVCbONZNdtGMQg5_h5jKXqF1Qqe-5kDnyQrY2BDg3oOTCRSL9bMZKrNZc_0wKsTOEKB6JxEUqcsiwkbCG84SoWvYfTWSzsfApIH8uYSJNNPeQJdikr3GQ',
  p: '8dVOnJc3ikvxuUGt7ES58BdOy6gMeze-x_vY6Yyw_eYcaDYu6SCC-q1rt6_ZrewyNEalA7TkXurKiudeQQbTSTWuKClwEmEaVnQ-KVjbMKjEeL-7w5yL1s1LjRQIi2CKe5TertmvwwaFWdNGNZvnlSiTjqWJYvLS2clktJn8Y1k',
  q: '7Oa3-pHMEDorPvqHYnslz1Aew0sHTOIswRw_X8FRvuSTWE54yNqg57cv7m4pKsfds-wBUSh9biQm8lH8RWv4PFLTbME9m7jXZNdxZH2gcH3effJo7bx0sFgKpJJC7hYQlQ759uE-KT4AaP5K4F7y2QjCaJlq6EeWGseH1EbPWJk',
  dp: 'bWyNM4Gg2ezfJWo4nk3CrIZ_WtthOmfQ5YBpd9P3SgtTEzxhIY9adL7_nI_vOSlE1i6ZAAJbyy8GEq_6EAZcmCW39eg6E7boSfIzJlZUZ8IVlGV9OledVsZxxxYnf5lhT-XelNNfGinbMPfOLveqY-2GRudUMPeavHzKGoYKk5E',
  dq: 'eo00WcR4q2BcJN1XkiOgwKly8JZstWI_wrqJMlEAp975NnKJ22X2XUiP3ClS1JXGZCBP4hsvH_5Fw4-UEJm1Ngem5hjldRxfGQS23UR77hW_Nqpji7C1MNCq2M3tH9t8QpAX0ZZeINm5PpdmRsH3oTz9zTyoaHc3-KyF4NOsyek',
  qi: 'eHXDgGQZcqKp1l1CYQ6ygUvD2QoFnJyjPSVkLYws4eJ3Nsr8zr0Jqhnu1XLwhJtCmZxGU22JUXd_nejqhj1oFZ8xFCfqelEcptwks_S4TKkMYunTYk5WjPMOjymqv3XiQbb-RgxWRwl4ypVH9kJ7n1W7kMuzwcui6DmSZccCnAE',
  alg: REQUEST_OBJECT_SIGNING_ALG,
  use: 'sig',
  kid: REQUEST_OBJECT_KEY_ID,
};

// Public half trusted by the OP; private half held by the suite to sign with.
const REQUEST_OBJECT_PUBLIC_JWKS = { keys: [REQUEST_OBJECT_PUBLIC_JWK] };
const REQUEST_OBJECT_PRIVATE_JWKS = { keys: [REQUEST_OBJECT_PRIVATE_JWK] };

const SAMPLE_APPS = new Map([
  [
    'hono-cloudflare',
    {
      name: 'hono-cloudflare',
      displayName: 'Hono Cloudflare',
      packageName: '@maronn-openid-connect/sample-hono-cloudflare',
      defaultStartCommand: 'corepack enable && pnpm --dir samples/hono-cloudflare start',
      // The sample is generated with --enable id-jag, whose discovery adds
      // these two fields (draft-ietf-oauth-identity-assertion-authz-grant §7).
      extensionMetadataFields: [
        'identity_chaining_requested_token_types_supported',
        'authorization_grant_profiles_supported',
      ],
    },
  ],
  [
    'express-flyio',
    {
      name: 'express-flyio',
      displayName: 'Express',
      packageName: '@maronn-openid-connect/sample-express-flyio',
      defaultStartCommand: 'node samples/express-flyio/dist/server.js',
    },
  ],
  [
    'fastify-flyio',
    {
      name: 'fastify-flyio',
      displayName: 'Fastify',
      packageName: '@maronn-openid-connect/sample-fastify-flyio',
      defaultStartCommand: 'node samples/fastify-flyio/dist/server.js',
    },
  ],
  [
    'nextjs-vercel',
    {
      name: 'nextjs-vercel',
      displayName: 'Next.js',
      packageName: '@maronn-openid-connect/sample-nextjs-vercel',
      defaultStartCommand: 'corepack enable && pnpm --dir samples/nextjs-vercel start',
    },
  ],
]);

export function resolveSampleApp(sampleApp = 'hono-cloudflare') {
  const normalized = String(sampleApp).trim().toLowerCase();
  const metadata = SAMPLE_APPS.get(normalized);
  if (!metadata) {
    throw new Error(
      `Unsupported CONFORMANCE_SAMPLE_APP "${sampleApp}". Expected one of: ${[
        ...SAMPLE_APPS.keys(),
      ].join(', ')}`,
    );
  }
  return metadata;
}

export function createOpConformanceArtifacts(options = {}) {
  const plan = resolvePlan(options.plan ?? 'basic');
  const alias = options.alias ?? plan.defaultAlias;
  const opIssuer = normalizeBaseUrl(options.opIssuer ?? DEFAULT_OP_ISSUER, 'opIssuer');
  const suiteBaseUrl = normalizeBaseUrl(
    options.suiteBaseUrl ?? DEFAULT_SUITE_BASE_URL,
    'suiteBaseUrl',
  );
  const sampleApp = resolveSampleApp(options.sampleApp ?? 'hono-cloudflare');
  if (plan.sampleApps !== undefined && !plan.sampleApps.includes(sampleApp.name)) {
    throw new Error(
      `CONFORMANCE_PLAN "${plan.name}" runs only on: ${plan.sampleApps.join(', ')} (not on "${sampleApp.name}")`,
    );
  }
  const redirectUris = createRedirectUris({ suiteBaseUrl, alias });
  // OIDC Core 1.0 §6.1 / RFC 9101: the suite signs Request Objects with the
  // private half of REQUEST_OBJECT_*_JWK; register the matching public JWKS on the
  // static clients so the OP can verify the signature. Defaults to the fixed
  // conformance key so signed Request Objects are exercised out of the box; an
  // explicit clientJwks overrides the OP-trusted public set.
  const clientJwks = options.clientJwks ?? REQUEST_OBJECT_PUBLIC_JWKS;
  const logout = plan.logout === undefined ? undefined : createLogoutMetadata({ plan, suiteBaseUrl, alias });

  return {
    plan: plan.name,
    testPlan: opTestPlan({
      plan: plan.name,
      skipManualReview: options.skipManualReview,
      responseTypes: options.responseTypes,
    }),
    expectedSkips: createExpectedSkips(plan),
    expectedFailures: createExpectedFailures(plan),
    sampleApp,
    config: {
      alias,
      description: `maronn-openid-connect ${plan.displayName} certification check for the ${sampleApp.displayName} sample`,
      server: createSuiteServer({ opIssuer, plan, sampleApp }),
      ...Object.fromEntries(
        plan.clients.map((client) => [client.configKey, createSuiteClient(client)]),
      ),
      ...(plan.suiteConfig ?? {}),
      ...(plan.resourcePath === undefined ? {} : { resource: { resourceUrl: `${opIssuer}${plan.resourcePath}` } }),
      browser: createBrowserAutomation({
        opIssuer,
        suiteBaseUrl,
        logout: plan.logout !== undefined,
        sessionCheck: plan.logout?.sessionManagement === true,
      }),
      ...createModuleOverrides({ plan, opIssuer, suiteBaseUrl }),
    },
    clients: plan.clients.map((client) =>
      createStaticClient({ ...client, redirectUris, requestObjectJwks: clientJwks, logout }),
    ),
  };
}

/**
 * The logout metadata of the static clients of a logout plan: the URLs the
 * suite serves under the alias of the run (base_url of the module). The suite
 * sends the post_logout_redirect_uri of every module (CreatePostLogoutRedirectUri
 * of the conformance suite), and expects a frontchannel_logout_uri in the
 * Front-Channel Logout OP plan (CreateFrontchannelLogoutUri) and a
 * backchannel_logout_uri in the Back-Channel Logout OP plan
 * (CreateBackchannelLogoutUri). The plans need the sid of the session in both
 * (OIDCCFrontchannelLogoutDiscoveryEndpointVerification and
 * OIDCCBackchannelLogoutDiscoveryEndpointVerification), so the client requires
 * it (connect_op_logout_testing names these values for a static client).
 */
function createLogoutMetadata({ plan, suiteBaseUrl, alias }) {
  const baseUrl = `${suiteBaseUrl}/test/a/${alias}`;
  return {
    postLogoutRedirectUris: [`${baseUrl}/post_logout_redirect`],
    ...(plan.logout.frontchannel
      ? { frontchannelLogoutUri: `${baseUrl}/frontchannel_logout`, frontchannelLogoutSessionRequired: true }
      : {}),
    ...(plan.logout.backchannel
      ? { backchannelLogoutUri: `${baseUrl}/backchannel_logout`, backchannelLogoutSessionRequired: true }
      : {}),
  };
}

/**
 * The modules of the plan the suite may skip, in the form of the
 * --expected-skips-file of run-test-plan.py (the .gitlab-ci/expected-skips-*.json
 * of the conformance suite). run-test-plan.py fails a run with a skip that is
 * not listed, and one with a listed skip that did not happen, so a module that
 * starts to run (pairwise subjects implemented, say) has to leave the list.
 * run-test-plan.py also takes a listed module that FAILED for a skip; the
 * FAILURE conditions of such a module still fail the run.
 */
function createExpectedSkips(plan) {
  return (plan.expectedSkips ?? []).map((module) => ({
    'test-name': module,
    variant: '*',
    'configuration-filename': `*${plan.name}-op-config.json`,
  }));
}

/**
 * The conditions the suite may warn about, in the form of the
 * --expected-failures-file of run-test-plan.py (the
 * .gitlab-ci/expected-failures-*.json of the conformance suite). The entry
 * matches the condition in any block of the module ('*'). run-test-plan.py
 * fails a run with a WARNING that is not listed, and one with a listed
 * WARNING that did not happen, so the list has to change when the ID Token
 * of the sample stops carrying sid.
 */
function createExpectedFailures(plan) {
  return (plan.expectedWarnings ?? []).map(({ module, condition, comment }) => ({
    'test-name': module,
    variant: '*',
    'configuration-filename': `*${plan.name}-op-config.json`,
    'current-block': '*',
    condition,
    'expected-result': 'warning',
    comment,
  }));
}

/** The modules that check the discovery document against the known metadata fields. */
const DISCOVERY_VERIFICATION_MODULES = [
  'oidcc-discovery-endpoint-verification',
  'fapi2-security-profile-final-discovery-end-point-verification',
];

/**
 * The server of the suite configuration. oidcc-discovery-endpoint-verification
 * (the Dynamic OP and Config OP plans) and
 * fapi2-security-profile-final-discovery-end-point-verification (the FAPI 2.0
 * plan) warn about every discovery field
 * outside RFC 8414 and OpenID Connect Discovery 1.0, unless the configuration
 * names it in allow_unexpected_metadata_fields (CheckForUnexpectedParameters
 * InServerMetadata of the conformance suite). Only the extension fields the
 * sample publishes on purpose are named, so any other unexpected field still
 * warns.
 */
function createSuiteServer({ opIssuer, plan, sampleApp }) {
  const discoveryUrl = `${opIssuer}/.well-known/openid-configuration`;
  const extensionFields = sampleApp.extensionMetadataFields ?? [];
  const verifiesDiscovery = DISCOVERY_VERIFICATION_MODULES.some((module) => plan.modules.includes(module));
  if (!verifiesDiscovery || extensionFields.length === 0) {
    return { discoveryUrl };
  }
  return { discoveryUrl, allow_unexpected_metadata_fields: [...extensionFields] };
}

// OIDC Core 1.0 §6.1 / RFC 9101: a suite-side static client. `jwks` gives the
// suite the private key and `request_object_signing_alg` selects RS256, so the
// OIDF Request Object modules (oidcc-ensure-request-object-with-redirect-uri /
// oidcc-unsigned-request-object-...) sign a Request Object the OP can verify
// against the registered public JWKS instead of falling back to manual review.
// A public client has no client_secret.
function createSuiteClient({ clientId, clientSecret, signingKey }) {
  if (signingKey !== undefined) {
    // FAPI 2.0 plan: the suite signs the client assertions with the key of the
    // client (private_key_jwt) and generates a DPoP key of its own for the
    // algorithm named here (GenerateDpopKey of the conformance suite).
    return {
      client_id: clientId,
      // ReverseScopeOrderInAuthorizationEndpointRequest needs two distinct scopes.
      scope: 'openid profile',
      jwks: { keys: [FAPI2_CLIENT_PRIVATE_JWKS[signingKey]] },
      dpop_signing_alg: FAPI2_CLIENT_SIGNING_ALG,
    };
  }
  return {
    client_id: clientId,
    ...(clientSecret === undefined ? {} : { client_secret: clientSecret }),
    scope: 'openid',
    jwks: REQUEST_OBJECT_PRIVATE_JWKS,
    request_object_signing_alg: REQUEST_OBJECT_SIGNING_ALG,
  };
}

export async function writeOpConformanceArtifacts(options = {}) {
  const outDir = options.outDir ?? DEFAULT_OUT_DIR;
  const artifacts = createOpConformanceArtifacts(options);
  await mkdir(outDir, { recursive: true });

  const configPath = join(outDir, `${artifacts.plan}-op-config.json`);
  const clientsPath = join(outDir, 'oidc-clients.json');
  const metadataPath = join(outDir, 'metadata.json');
  const testPlanPath = join(outDir, 'test-plan.txt');
  const expectedSkipsPath = join(outDir, 'expected-skips.json');
  const expectedFailuresPath = join(outDir, 'expected-failures.json');

  await writeJsonFile(configPath, artifacts.config);
  await writeJsonFile(clientsPath, artifacts.clients);
  await writeJsonFile(metadataPath, {
    plan: artifacts.plan,
    testPlan: artifacts.testPlan,
    sampleApp: artifacts.sampleApp,
    configPath,
    clientsPath,
  });
  await writeFile(testPlanPath, `${artifacts.testPlan}\n`);
  await writeJsonFile(expectedSkipsPath, artifacts.expectedSkips);
  await writeJsonFile(expectedFailuresPath, artifacts.expectedFailures);

  return {
    ...artifacts,
    paths: {
      configPath,
      clientsPath,
      metadataPath,
      testPlanPath,
      expectedSkipsPath,
      expectedFailuresPath,
    },
  };
}

function createRedirectUris({ suiteBaseUrl, alias }) {
  const callbackUri = `${suiteBaseUrl}/test/a/${alias}/callback`;
  return [
    callbackUri,
    `${callbackUri}?dummy1=lorem&dummy2=ipsum`,
  ];
}

function createStaticClient({
  clientId,
  clientSecret,
  redirectUris,
  clientType,
  grantTypes,
  tokenEndpointAuthMethod,
  responseTypes,
  requestObjectJwks,
  signingKey,
  logout,
}) {
  const client = {
    clientId,
    // A public client has no clientSecret.
    ...(clientSecret === undefined ? {} : { clientSecret }),
    redirectUris,
    clientType,
    grantTypes,
    tokenEndpointAuthMethods: [tokenEndpointAuthMethod],
    responseTypes,
    // The logout metadata of a client of a logout plan (createLogoutMetadata()).
    ...(logout ?? {}),
  };
  if (signingKey !== undefined) {
    // OIDC Core 1.0 §9 / FAPI 2.0 Security Profile §5.4: a client of the FAPI
    // 2.0 plan registers its public key for client assertions, signs them with
    // ES256, and gets ID Tokens signed with ES256 (the OP of the run has an
    // ES256 key beside the RS256 one). The plan sends no Request Object.
    client.keys = { private_key_jwt: { keys: [FAPI2_CLIENT_PUBLIC_JWKS[signingKey]] } };
    client.tokenEndpointAuthSigningAlg = FAPI2_CLIENT_SIGNING_ALG;
    client.idTokenSignedResponseAlg = FAPI2_CLIENT_SIGNING_ALG;
    return client;
  }
  // OIDC Core 1.0 §6.1: register the client JWKS as the keys of the
  // request_object purpose, the ones the OP verifies signed Request Objects
  // with, only when supplied (keeps the default config shape unchanged).
  if (requestObjectJwks !== undefined) {
    client.keys = { request_object: requestObjectJwks };
  }
  return client;
}

/**
 * The per-module parts of the suite configuration (its `override` member,
 * which replaces members of the configuration for the named module): the
 * modules in which the user denies the consent get a browser automation that
 * presses Deny.
 */
function createModuleOverrides({ plan, opIssuer, suiteBaseUrl }) {
  const denyConsentModules = plan.denyConsentModules ?? [];
  const screenshots = Object.entries(plan.logout?.screenshots ?? {});
  if (denyConsentModules.length === 0 && screenshots.length === 0) return {};
  return {
    override: Object.fromEntries([
      ...denyConsentModules.map((module) => [
        module,
        { browser: createBrowserAutomation({ opIssuer, suiteBaseUrl, username: 'otheruser', consent: 'deny' }) },
      ]),
      // The modules of a logout plan that want a screenshot of the screen the
      // OP shows at its end session endpoint (RP_INITIATED_LOGOUT_SCREENSHOTS).
      ...screenshots.map(([module, screen]) => [
        module,
        { browser: createBrowserAutomation({ opIssuer, suiteBaseUrl, logout: true, logoutScreenshot: screen }) },
      ]),
    ]),
  };
}

/**
 * The browser automation of the suite (the browser member of its
 * configuration): an entry for the pages the browser sees from the
 * authorization request on, for a logout plan (logout) one for the pages it
 * sees from the end session endpoint of the OP on
 * (createLogoutBrowserAutomation()), and for the Session OP plan
 * (sessionCheck) one for the session check pages of the suite
 * (createSessionCheckBrowserAutomation()).
 */
function createBrowserAutomation({
  opIssuer,
  suiteBaseUrl,
  username = 'testuser',
  consent = 'approve',
  logout = false,
  logoutScreenshot,
  sessionCheck = false,
}) {
  return [
    ...createAuthorizationBrowserAutomation({ opIssuer, suiteBaseUrl, username, consent }),
    ...(logout ? [createLogoutBrowserAutomation({ opIssuer, suiteBaseUrl, screenshot: logoutScreenshot })] : []),
    ...(sessionCheck ? [createSessionCheckBrowserAutomation({ suiteBaseUrl })] : []),
  ];
}

/**
 * The browser automation of the session check pages of the suite
 * (session_verify and second_session_verify of
 * oidcc-session-management-rp-initiated-logout).
 *
 * Such a page embeds the check_session_iframe of the OP and an iframe of the
 * suite, which posts "<client_id> <session_state>" to the OP's iframe and
 * sends the browser to session_result (second_session_result) with the answer
 * (OIDC Session Management 1.0 §3.1, §3.2). The browser only waits up to 10
 * seconds for that page: the scripts of the two iframes do the rest.
 */
function createSessionCheckBrowserAutomation({ suiteBaseUrl }) {
  return {
    match: `${suiteBaseUrl}/test/*session_verify*`,
    tasks: [
      {
        task: 'Wait for the answer of the check_session_iframe',
        commands: [['wait', 'match', `^${escapeRegExp(suiteBaseUrl)}/test/.*session_result`, 10]],
      },
      {
        task: 'Verify Complete',
        match: `${suiteBaseUrl}/test/*session_result*`,
      },
    ],
  };
}

/**
 * The browser automation from the end session endpoint of the OP
 * (/logout of the rp-initiated-logout feature) on.
 *
 * Without screenshot, the browser confirms the logout where the OP asks
 * (the confirmation screen posts to /logout/approve), then waits up to 10
 * seconds for the post_logout_redirect_uri of the suite: the OP redirects at
 * once, or after the page that renders the frontchannel_logout_uri of the
 * logged-in clients in iframes has run its script. The click is optional, so
 * a page without the button (the OP redirected, or that page is showing) is
 * not an error.
 *
 * With screenshot, the browser waits for the text of that screen
 * (LOGOUT_SCREEN_TEXTS) and hands the page to the placeholder of the module
 * (update-image-placeholder of BrowserControl in the conformance suite). For
 * loggedOut it confirms the logout first where the OP asks.
 */
function createLogoutBrowserAutomation({ opIssuer, suiteBaseUrl, screenshot }) {
  const confirm = {
    task: 'Confirm logout',
    optional: true,
    match: `${opIssuer}/logout*`,
    commands: [['click', 'css', 'button[type="submit"]', 'optional']],
  };
  if (screenshot === 'confirm') {
    return {
      match: `${opIssuer}/logout*`,
      tasks: [
        {
          task: 'Expect the logout confirmation',
          match: `${opIssuer}/logout*`,
          commands: [['wait', 'xpath', '//*', 10, LOGOUT_SCREEN_TEXTS.confirm, 'update-image-placeholder']],
        },
      ],
    };
  }
  if (screenshot === 'loggedOut') {
    return {
      match: `${opIssuer}/logout*`,
      tasks: [
        confirm,
        {
          task: 'Expect the logged-out screen',
          match: `${opIssuer}/logout*`,
          commands: [['wait', 'xpath', '//*', 10, LOGOUT_SCREEN_TEXTS.loggedOut, 'update-image-placeholder']],
        },
      ],
    };
  }
  return {
    match: `${opIssuer}/logout*`,
    tasks: [
      confirm,
      {
        task: 'Wait for the post_logout_redirect_uri',
        commands: [['wait', 'match', `^${escapeRegExp(suiteBaseUrl)}/test/.*/post_logout_redirect`, 10]],
      },
      {
        task: 'Verify Complete',
        match: `${suiteBaseUrl}/test/*/post_logout_redirect*`,
      },
    ],
  };
}

/** A string with the characters a regular expression gives a meaning to escaped. */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The browser automation from the authorization request on: sign in, consent
 * and wait for the callback of the suite.
 */
function createAuthorizationBrowserAutomation({ opIssuer, suiteBaseUrl, username, consent }) {
  return [
    {
      match: `${opIssuer}/authorize*`,
      tasks: [
        {
          task: 'Login',
          optional: true,
          match: `${opIssuer}/login*`,
          commands: [
            ['text', 'name', 'username', username, 'optional'],
            ['text', 'name', 'password', 'password', 'optional'],
            ['click', 'css', 'button[type="submit"]'],
          ],
        },
        {
          task: 'Consent',
          optional: true,
          match: `${opIssuer}/consent*`,
          commands: [
            ['click', 'css', `button[name="action"][value="${consent}"]`],
          ],
        },
        {
          // optional: some modules of both plans legitimately do not end on a
          // suite callback. ensure-registered-redirect-uri lands on the OP's invalid
          // redirect_uri error page (no callback), and prompt-login / max-age-1
          // pause on a screenshot/manual-review placeholder before any callback.
          // Without optional, the browser runner would block on this task and the
          // module would be reported INTERRUPTED / WebRunner timeout, masking the
          // fact that the OP behaved correctly. Marking it optional lets those
          // modules fall through to manual review instead of failing automation.
          //
          // The pattern is anchored to the suite: the authorization request
          // carries the callback in its redirect_uri query parameter, so
          // '*/test/*/callback*' also matches the URL of the OP, and on the
          // error page of ensure-registered-redirect-uri the browser would wait
          // for a submission that never comes (INTERRUPTED, not manual review).
          task: 'Verify Complete',
          optional: true,
          match: `${suiteBaseUrl}/test/*/callback*`,
          commands: [
            ['wait', 'id', 'submission_complete', 10],
          ],
        },
      ],
    },
  ];
}

function normalizeBaseUrl(value, fieldName) {
  const normalized = String(value).trim().replace(/\/+$/, '');
  if (!normalized) {
    throw new Error(`${fieldName} must not be empty`);
  }
  return normalized;
}

async function writeJsonFile(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function main() {
  const artifacts = await writeOpConformanceArtifacts({
    // CONFORMANCE_PLAN: basic (the default), implicit, hybrid, dynamic, config,
    // formpost-basic, formpost-implicit, formpost-hybrid, fapi2,
    // rp-initiated-logout, session-management, frontchannel-logout or
    // backchannel-logout.
    plan: process.env.CONFORMANCE_PLAN,
    alias: process.env.CONFORMANCE_ALIAS,
    opIssuer: process.env.CONFORMANCE_OP_ISSUER,
    suiteBaseUrl: process.env.CONFORMANCE_SUITE_BASE_URL,
    sampleApp: process.env.CONFORMANCE_SAMPLE_APP,
    outDir: process.env.CONFORMANCE_OUT_DIR,
    // OIDC Core 1.0 §6.1: optional client JWKS (JSON) for signed Request Object
    // verification, e.g. CONFORMANCE_CLIENT_JWKS='{"keys":[...]}'.
    clientJwks: process.env.CONFORMANCE_CLIENT_JWKS
      ? JSON.parse(process.env.CONFORMANCE_CLIENT_JWKS)
      : undefined,
    // CONFORMANCE_SKIP_MANUAL_REVIEW=1 (CI) leaves out the modules that wait
    // for a screenshot.
    skipManualReview: process.env.CONFORMANCE_SKIP_MANUAL_REVIEW === '1',
    // CONFORMANCE_RESPONSE_TYPES: the response types a logout plan runs with,
    // comma-separated ('code,code id_token'); every one by default.
    responseTypes: process.env.CONFORMANCE_RESPONSE_TYPES
      ? process.env.CONFORMANCE_RESPONSE_TYPES.split(',').map((value) => value.trim()).filter(Boolean)
      : undefined,
  });

  console.log(JSON.stringify({
    plan: artifacts.plan,
    testPlan: artifacts.testPlan,
    sampleApp: artifacts.sampleApp.name,
    configPath: artifacts.paths.configPath,
    clientsPath: artifacts.paths.clientsPath,
  }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
