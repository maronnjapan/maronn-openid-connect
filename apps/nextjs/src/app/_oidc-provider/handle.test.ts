import { afterEach, describe, expect, it, vi } from 'vitest';
import { providerRequestTo } from '../../test-support/context';
import { loginMethodViewsFor } from './app';
import { ErrorView } from './error-view';
import { handlePage } from './handle';
import type { PageInput } from './pages/react-page';
import { edge, options } from './provider';

afterEach(() => vi.restoreAllMocks());

const Script = () => null;

describe('handlePage', () => {
  it('should answer 200 with the screen, rendered with the request, the dependencies, the edge, the views of the login methods and the Script', async () => {
    const render = vi.fn(async (_input: PageInput) => 'the form');
    const request = providerRequestTo('/login');

    const answer = await handlePage({ path: '/login', render }, request, Script);

    expect(answer).toEqual({ status: 200, screen: 'the form' });
    const input = render.mock.calls[0]![0];
    expect(input.request).toBe(request);
    expect(input.deps.config.issuer).toBe('https://op.example.com');
    expect([input.edge, input.loginMethodViews, input.Script]).toEqual([edge, loginMethodViewsFor(options), Script]);
  });

  it('should answer 404 without a screen when the page has nothing to show to this browser', async () => {
    const answer = await handlePage({ path: '/login', render: async () => undefined }, providerRequestTo('/login'), Script);

    expect(answer).toEqual({ status: 404 });
  });

  // OIDC Core 1.0 §10.1: without its keys the provider starts nothing.
  it('should answer 503 with the error screen, without rendering the page, when the signing keys cannot be loaded', async () => {
    vi.spyOn(options.signingKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('no keys'));
    const render = vi.fn(async () => 'the form');

    const answer = await handlePage({ path: '/login', render }, providerRequestTo('/login'), Script);

    expect(answer.status).toBe(503);
    expect(answer.screen).toMatchObject({
      type: ErrorView,
      props: { error: 'server_error', description: 'Failed to load signing key' },
    });
    expect(render).not.toHaveBeenCalled();
  });
});
