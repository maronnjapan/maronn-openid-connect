import { completeAuthTransaction, HYBRID_RESPONSE_TYPES } from '../../core/index.js';
import type { AuthorizationResponseTypeHandler } from '../../endpoints/authorize/response-type.js';
import { contribute } from '../../endpoints/step.js';
import { createFragmentResponseMode } from '../implicit-flow/response-mode.js';
import { confirmationOf } from '../../token-binding.js';
import { issueHybridTokens } from './tokens.js';

export const contribution = contribute({
  endpoint: 'authorize',
  step: 'issue-authorization-code',
  feature: 'hybrid-flow',
  calls: ['issueHybridTokens'],
  spec: 'OIDC Core 1.0 §3.3.2.5',
});

export const hybridResponseTypeHandler: AuthorizationResponseTypeHandler = {
  names: HYBRID_RESPONSE_TYPES,
  async respond(deps, { transactionId, transaction, session, issuer, responseMode, sid, extras }) {
    const transactionStore = deps.transactionStore;
    const consentResolver = deps.consentResolver;

    const grantedScope = transaction.scope.split(' ').filter(Boolean);

    const responseParams = await completeAuthTransaction(transactionId, transaction, transactionStore);
    const { parameters, grantId } = await issueHybridTokens(deps, {
      responseType: transaction.responseType,
      responseParams,
      session,
      grantedScope,
      codeConfirmation: confirmationOf(transaction),
      sid,
    });
    await consentResolver?.recordGrant?.(session.subject, transaction.clientId, grantId);

    const mode = responseMode ?? createFragmentResponseMode({ issuer });
    const response = await mode.respond(transaction.redirectUri, { ...extras.parameters, ...parameters });
    return { kind: 'authorization_response', response, cookies: extras.cookies };
  },
};
