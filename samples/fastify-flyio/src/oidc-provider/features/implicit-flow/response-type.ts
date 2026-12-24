import {
  completeAuthTransaction,
  IMPLICIT_RESPONSE_TYPES,
} from '../../core/index.js';
import type { AuthorizationResponseTypeHandler } from '../../endpoints/authorize/response-type.js';
import { contribute } from '../../endpoints/step.js';
import { implicitResponseModeOf } from './response-mode.js';
import { issueImplicitTokens } from './tokens.js';

export const contribution = contribute({
  endpoint: 'authorize',
  step: 'issue-authorization-code',
  feature: 'implicit-flow',
  calls: ['issueImplicitTokens'],
  spec: 'OIDC Core 1.0 §3.2.2.5',
});

export const implicitResponseTypeHandler: AuthorizationResponseTypeHandler = {
  names: IMPLICIT_RESPONSE_TYPES,
  async respond(deps, { transactionId, transaction, session, issuer, responseMode, sid, extras }) {
    const transactionStore = deps.transactionStore;
    const consentResolver = deps.consentResolver;

    const grantedScope = transaction.scope.split(' ').filter(Boolean);

    const responseParams = await completeAuthTransaction(transactionId, transaction, transactionStore);
    const { parameters, grantId } = await issueImplicitTokens(deps, {
      responseType: transaction.responseType,
      responseParams,
      session,
      grantedScope,
      sid,
    });
    await consentResolver?.recordGrant?.(session.subject, transaction.clientId, grantId);

    const mode = implicitResponseModeOf(responseMode, issuer);
    const response = await mode.respond(transaction.redirectUri, { ...extras.parameters, ...parameters });
    return { kind: 'authorization_response', response, cookies: extras.cookies };
  },
};
