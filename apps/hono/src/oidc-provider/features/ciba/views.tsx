/** @jsxImportSource hono/jsx */
import type { JSX } from 'hono/jsx/jsx-runtime';
import { DecisionOutcome, Layout, ScopeList, type Views } from '../../views.js';

export interface CibaPendingRequestParams {
  authReqId: string;
  clientId: string;
  scopes: string[];
  bindingMessage?: string;
  expiresInSeconds: number;
  csrfToken: string;
}

export interface CibaPendingRequestsPageParams {
  requests: CibaPendingRequestParams[];
}

export interface CibaCompletedPageParams {
  approved: boolean;
  clientId: string;
}

declare module '../../views.js' {
  interface Views {
    cibaPendingRequestsPage?(params: CibaPendingRequestsPageParams): ViewResult;
    cibaCompletedPage?(params: CibaCompletedPageParams): ViewResult;
  }
}

function defaultCibaPendingRequestsPage(params: CibaPendingRequestsPageParams): JSX.Element {
  if (params.requests.length === 0) {
    return (
      <Layout title="Sign-in Requests">
        <h1>Sign-in Requests</h1>
        <p>No pending sign-in requests.</p>
      </Layout>
    );
  }

  // [^ciba.views.1]
  return (
    <Layout title="Sign-in Requests">
      <h1>Sign-in Requests</h1>
      <p>Only approve a request you started yourself on another device.</p>
      {params.requests.map((request) => (
        <section>
          <p>Client <strong>{request.clientId}</strong> is requesting access to the following scopes:</p>
          <ScopeList scopes={request.scopes} />
          {request.bindingMessage ? (
            <p>Confirm that your device is showing this message: <strong>{request.bindingMessage}</strong></p>
          ) : null}
          <p>This request expires in {request.expiresInSeconds} seconds.</p>
          <form method="post" action="/ciba/approve">
            <input type="hidden" name="auth_req_id" value={request.authReqId} />
            <input type="hidden" name="csrf_token" value={request.csrfToken} />
            <button type="submit" name="decision" value="approve">Approve</button>
            <button type="submit" name="decision" value="deny">Deny</button>
          </form>
        </section>
      ))}
    </Layout>
  );
}

function defaultCibaCompletedPage(params: CibaCompletedPageParams): JSX.Element {
  return (
    <Layout title="Sign-in Requests">
      <h1>Sign-in Requests</h1>
      <DecisionOutcome approved={params.approved} clientId={params.clientId} />
      <p>You can close this page and go back to your device.</p>
    </Layout>
  );
}

export function cibaViews(views: Partial<Views>): Required<Pick<Views, 'cibaPendingRequestsPage' | 'cibaCompletedPage'>> {
  return {
    cibaPendingRequestsPage: views.cibaPendingRequestsPage ?? defaultCibaPendingRequestsPage,
    cibaCompletedPage: views.cibaCompletedPage ?? defaultCibaCompletedPage,
  };
}
