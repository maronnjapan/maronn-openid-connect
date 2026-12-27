import { describe, expect, it, vi } from 'vitest';
import { providerDependencies, providerRequestTo } from '../../../../../../test-support/context';
import { edge } from '../../../../provider';
import { loginGoogleRoute } from './pages';
import { completeGoogleLogin } from './pipeline';

// The functions of steps.config.ts are wired in by the CLI, so no step of this app answers in place of the screen.
vi.mock('./pipeline', async (importActual) => {
  const actual = await importActual<typeof import('./pipeline')>();
  return { ...actual, completeGoogleLogin: vi.fn(actual.completeGoogleLogin) };
});

describe('loginGoogleRoute', () => {
  it('should send the response of a function in place of the redirect to the consent screen', async () => {
    vi.mocked(completeGoogleLogin).mockResolvedValueOnce({ kind: 'response', response: { status: 403, headers: { 'X-Policy': 'closed' }, body: { closed: true } } });
    const { deps } = await providerDependencies();
    const response = await loginGoogleRoute.handlers.POST({ request: providerRequestTo('/login/google', { method: 'POST' }), deps, edge });

    expect(response).toMatchObject({ status: 403, headers: { 'X-Policy': 'closed' }, body: '{"closed":true}' });
  });

  // OIDC Core 1.0 §3.1.2.3: the login goes on with the methods the loginPolicy asks for, on the login page.
  it('should redirect to the login page while the login needs another method', async () => {
    vi.mocked(completeGoogleLogin).mockResolvedValueOnce({ kind: 'continue', transactionId: 'txn-1' });
    const { deps } = await providerDependencies();
    const response = await loginGoogleRoute.handlers.POST({ request: providerRequestTo('/login/google', { method: 'POST' }), deps, edge });

    expect(response).toEqual({
      status: 302,
      headers: { Location: 'https://op.example.com/login?transaction_id=txn-1' },
      cookies: [],
      body: null,
    });
  });

  // /device and /ciba ask for a login on the login page, which offers the Google button too.
  it('should redirect to the screen of the provider that asked for the login, with the cookies of the login', async () => {
    vi.mocked(completeGoogleLogin).mockResolvedValueOnce({ kind: 'returned', location: 'https://op.example.com/ciba', cookies: ['session_id=s1'] });
    const { deps } = await providerDependencies();
    const response = await loginGoogleRoute.handlers.POST({ request: providerRequestTo('/login/google', { method: 'POST' }), deps, edge });

    expect(response).toEqual({
      status: 302,
      headers: { Location: 'https://op.example.com/ciba' },
      cookies: ['session_id=s1'],
      body: null,
    });
  });
});
