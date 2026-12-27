import { describe, expect, it, vi } from 'vitest';
import { providerDependencies, providerFormPost } from '../../../../../test-support/context.js';
import { createProviderEdge } from '../../../../app.js';
import type { ScreenInput } from '../../../../pages/screen.js';
import { defaultViews } from '../../../../views.js';
import { loginGoogleRoute } from './page.js';
import { completeGoogleLogin } from './pipeline.js';

// The functions of steps.config.ts are wired in by the CLI, so no step of this app answers in place of the screen.
vi.mock('./pipeline.js', async (importActual) => {
  const actual = await importActual<typeof import('./pipeline.js')>();
  return { ...actual, completeGoogleLogin: vi.fn(actual.completeGoogleLogin) };
});

/** What the handler takes for a callback of Google. */
async function callbackInput(): Promise<ScreenInput> {
  const { deps } = await providerDependencies();
  return {
    request: providerFormPost('/login/google', {}),
    deps,
    edge: createProviderEdge({}),
    views: defaultViews,
    loginMethodViews: [],
  };
}

describe('loginGoogleRoute', () => {
  it('should send the response of a function in place of the redirect to the consent screen', async () => {
    vi.mocked(completeGoogleLogin).mockResolvedValueOnce({ kind: 'response', response: { status: 403, headers: { 'X-Policy': 'closed' }, body: { closed: true } } });

    const response = await loginGoogleRoute.handlers.POST(await callbackInput());

    expect(response).toMatchObject({ status: 403, headers: { 'X-Policy': 'closed' }, body: '{"closed":true}' });
  });

  // OIDC Core 1.0 §3.1.2.3: the login goes on with the methods the loginPolicy asks for, on the login page.
  it('should redirect to the login page while the login needs another method', async () => {
    vi.mocked(completeGoogleLogin).mockResolvedValueOnce({ kind: 'continue', transactionId: 'txn-1' });

    const response = await loginGoogleRoute.handlers.POST(await callbackInput());

    expect(response).toEqual({
      status: 302,
      headers: { Location: 'https://op.example.com/login?transaction_id=txn-1' },
      cookies: [],
      body: null,
    });
  });

  it('should redirect to the screen of the OP that asked for the login, with the session cookie', async () => {
    vi.mocked(completeGoogleLogin).mockResolvedValueOnce({ kind: 'returned', location: 'https://op.example.com/ciba', cookies: ['session_id=sid-1'] });

    const response = await loginGoogleRoute.handlers.POST(await callbackInput());

    expect(response).toEqual({
      status: 302,
      headers: { Location: 'https://op.example.com/ciba' },
      cookies: ['session_id=sid-1'],
      body: null,
    });
  });
});
