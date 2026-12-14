import { pendingRequestContext } from './pending';
import { defineFeature } from '../feature';
import './dependencies';
import { parConfig } from './config';
import { parStore } from './store';

/**
 * EXPERIMENTAL — Pushed Authorization Requests (RFC 9126): POST /par, and the
 * resolve-pushed-request block of authorize/route.ts, which
 * expands a URN request_uri into the pushed parameters. Settings are in
 * config.ts.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it
 * may change in a breaking way between releases.
 */
export const par = defineFeature({
  id: 'par',
  // RFC 9126 §5 metadata. require_pushed_authorization_requests is only
  // advertised when PAR is actually enforced (its default is false).
  discovery: (issuer) => ({
    ...(parConfig.signedRequestAlgorithms ? { require_signed_request_object: true } : {}),
    pushed_authorization_request_endpoint: `${issuer}/par`,
    ...(parConfig.requirePushedAuthorizationRequests ? { require_pushed_authorization_requests: true } : {}),
  }),
  context: ({ deps }) => parConfig.allowPendingRequestReuse ? pendingRequestContext(parStore, deps.transactionStore) : { parStore },
});
