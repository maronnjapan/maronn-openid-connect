import { describe, expect, it, vi } from 'vitest';
import { providerDependencies, providerFormPost } from '../../../../../test-support/context.js';
import { createProviderEdge } from '../../../../app.js';
import { defaultViews } from '../../../../views.js';
import { loginGoogleRoute } from './page.js';
import { completeGoogleLogin } from './pipeline.js';

// The functions of steps.config.ts are wired in by the CLI, so no step of this app answers in place of the screen.
vi.mock('./pipeline.js', async (importActual) => {
  const actual = await importActual<typeof import('./pipeline.js')>();
  return { ...actual, completeGoogleLogin: vi.fn(actual.completeGoogleLogin) };
});

describe('loginGoogleRoute', () => {
  it('should send the response of a function in place of the redirect to the consent screen', async () => {
    vi.mocked(completeGoogleLogin).mockResolvedValueOnce({ kind: 'response', response: { status: 403, headers: { 'X-Policy': 'closed' }, body: { closed: true } } });
    const { deps } = await providerDependencies();
    const response = await loginGoogleRoute.handlers.POST({ request: providerFormPost('/login/google', {}), deps, edge: createProviderEdge({}), views: defaultViews });

    expect(response).toMatchObject({ status: 403, headers: { 'X-Policy': 'closed' }, body: '{"closed":true}' });
  });
});
