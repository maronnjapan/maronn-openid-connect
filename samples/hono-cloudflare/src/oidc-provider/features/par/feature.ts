import { pendingRequestContext } from './pending.js';
import { defineFeature } from '../feature.js';
import './dependencies.js';
import { parConfig } from './config.js';
import { parRoute } from './endpoints/par/pipeline.js';
import { parStore } from './store.js';

export const par = defineFeature({
  id: 'par',
  routes: [parRoute],
  discovery: (issuer) => ({
    ...(parConfig.signedRequestAlgorithms ? { require_signed_request_object: true } : {}),
    pushed_authorization_request_endpoint: `${issuer}/par`,
    ...(parConfig.requirePushedAuthorizationRequests ? { require_pushed_authorization_requests: true } : {}),
  }),
  context: ({ deps, stores }) => {
    const store = stores.parStore ?? parStore;
    return parConfig.allowPendingRequestReuse ? pendingRequestContext(store, deps.transactionStore) : { parStore: store };
  },
});
