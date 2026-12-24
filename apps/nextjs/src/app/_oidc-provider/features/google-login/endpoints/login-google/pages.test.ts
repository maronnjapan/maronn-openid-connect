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
});
