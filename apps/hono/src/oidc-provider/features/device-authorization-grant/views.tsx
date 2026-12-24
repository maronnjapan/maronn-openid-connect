/** @jsxImportSource hono/jsx */
import type { JSX } from 'hono/jsx/jsx-runtime';
import {
  CredentialFields,
  DecisionOutcome,
  FormError,
  Layout,
  ScopeList,
  type Views,
} from '../../views.js';

export interface DeviceVerificationPageParams {
  userCode?: string;
  error?: string;
}

export interface DeviceLoginPageParams {
  userCode: string;
  csrfToken: string;
  error?: string;
  remainingAttempts?: number;
}

export interface DeviceApprovalPageParams {
  userCode: string;
  csrfToken: string;
  clientId: string;
  scopes: string[];
}

export interface DeviceCompletedPageParams {
  approved: boolean;
  clientId: string;
}

declare module '../../views.js' {
  interface Views {
    deviceVerificationPage?(params: DeviceVerificationPageParams): ViewResult;
    deviceLoginPage?(params: DeviceLoginPageParams): ViewResult;
    deviceApprovalPage?(params: DeviceApprovalPageParams): ViewResult;
    deviceCompletedPage?(params: DeviceCompletedPageParams): ViewResult;
  }
}

function defaultDeviceVerificationPage(params: DeviceVerificationPageParams): JSX.Element {
  return (
    <Layout title="Device Activation">
      <h1>Device Activation</h1>
      <p>Enter the code shown on your device.</p>
      <FormError error={params.error} />
      <form method="post" action="/device">
        <div>
          <label for="user_code">Code:</label>
          <input type="text" id="user_code" name="user_code" value={params.userCode ?? ''} required />
        </div>
        <button type="submit">Continue</button>
      </form>
    </Layout>
  );
}

function defaultDeviceLoginPage(params: DeviceLoginPageParams): JSX.Element {
  return (
    <Layout title="Login">
      <h1>Login</h1>
      <p>Activating device code <strong>{params.userCode}</strong></p>
      <FormError error={params.error} remainingAttempts={params.remainingAttempts} />
      <form method="post" action="/device/login">
        <input type="hidden" name="user_code" value={params.userCode} />
        <input type="hidden" name="csrf_token" value={params.csrfToken} />
        <CredentialFields />
        <button type="submit">Login</button>
      </form>
    </Layout>
  );
}

function defaultDeviceApprovalPage(params: DeviceApprovalPageParams): JSX.Element {
  // [^device-authorization-grant.views.1]
  return (
    <Layout title="Authorize Device">
      <h1>Authorize Device</h1>
      <p>Confirm that your device is showing this code: <strong>{params.userCode}</strong></p>
      <p>Do not continue if the code does not match.</p>
      <p>Client <strong>{params.clientId}</strong> is requesting access to the following scopes:</p>
      <ScopeList scopes={params.scopes} />
      <form method="post" action="/device/approve">
        <input type="hidden" name="user_code" value={params.userCode} />
        <input type="hidden" name="csrf_token" value={params.csrfToken} />
        <button type="submit" name="decision" value="approve">Approve</button>
        <button type="submit" name="decision" value="deny">Deny</button>
      </form>
    </Layout>
  );
}

function defaultDeviceCompletedPage(params: DeviceCompletedPageParams): JSX.Element {
  return (
    <Layout title="Device Activation">
      <h1>Device Activation</h1>
      <DecisionOutcome approved={params.approved} clientId={params.clientId} />
      <p>You can close this page and go back to your device.</p>
    </Layout>
  );
}

export function deviceViews(views: Partial<Views>): Required<Pick<Views, 'deviceVerificationPage' | 'deviceLoginPage' | 'deviceApprovalPage' | 'deviceCompletedPage'>> {
  return {
    deviceVerificationPage: views.deviceVerificationPage ?? defaultDeviceVerificationPage,
    deviceLoginPage: views.deviceLoginPage ?? defaultDeviceLoginPage,
    deviceApprovalPage: views.deviceApprovalPage ?? defaultDeviceApprovalPage,
    deviceCompletedPage: views.deviceCompletedPage ?? defaultDeviceCompletedPage,
  };
}
