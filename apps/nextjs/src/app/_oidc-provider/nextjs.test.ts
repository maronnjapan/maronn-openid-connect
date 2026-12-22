import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../test-support/context';
import type { EndpointInput, ProviderRoute } from './endpoints/handler';
import { ErrorView } from './error-view';
import { pageComponent, routeHandlers } from './nextjs';
import type { PageInput } from './pages/react-page';
import { edge, options } from './provider';

const pageHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock('next/headers', () => ({ headers: async () => pageHeaders.current }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

beforeEach(() => {
  pageHeaders.current = new Headers();
});
afterEach(() => vi.restoreAllMocks());

/** Make the signing keys of provider.ts unusable for the running test. */
function breakSigningKeys(): void {
  vi.spyOn(options.signingKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('no keys'));
}

describe('routeHandlers', () => {
  it('should make one Route Handler for each HTTP method of the route', () => {
    const handlers = { GET: () => new Response(), POST: () => new Response() };

    expect(Object.keys(routeHandlers({ path: '/screen', handlers }))).toEqual(['GET', 'POST']);
  });

  // OAuth 2.1 §4.2: the endpoints a browser calls directly answer the preflight.
  it('should add OPTIONS for a route with a CORS policy', async () => {
    const { OPTIONS, ...rest } = routeHandlers({ path: '/api', handlers: { POST: () => new Response() }, cors: 'public' });

    const response = await OPTIONS(requestTo('/api', { method: 'OPTIONS', headers: { Origin: 'https://rp.example.com' } }));

    expect(Object.keys(rest)).toEqual(['POST']);
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('should hand the request, the dependencies and the edge of provider.ts to the handler of the method', async () => {
    const POST = vi.fn((_input: EndpointInput) => new Response('posted'));
    const request = requestTo('/api', { method: 'POST' });

    const response = await routeHandlers({ path: '/api', handlers: { POST } }).POST(request);

    expect(await response.text()).toBe('posted');
    expect(POST.mock.calls[0]?.[0].request).toBe(request);
    expect(POST.mock.calls[0]?.[0].deps.config.issuer).toBe('https://op.example.com');
    expect(POST.mock.calls[0]?.[0].edge).toBe(edge);
  });

  it('should answer 503 without running the handler when the signing keys cannot be loaded', async () => {
    breakSigningKeys();
    const POST = vi.fn(() => new Response());
    const route: ProviderRoute = { path: '/api', handlers: { POST } };

    const response = await routeHandlers(route).POST(requestTo('/api', { method: 'POST' }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(POST).not.toHaveBeenCalled();
  });
});

describe('pageComponent', () => {
  it('should render the page with a Request that has the headers and the query of the page', async () => {
    pageHeaders.current = new Headers({ Cookie: '__Host-oidc_txn=txn-1', Host: 'evil.example.com' });
    const render = vi.fn(async (_input: PageInput) => 'the form');
    const Page = pageComponent({ path: '/login', render });

    const content = await Page({ searchParams: Promise.resolve({ transaction_id: 'txn-1', error: 'invalid_credentials' }) });

    const { request, deps } = render.mock.calls[0]![0];
    expect(content).toBe('the form');
    // OIDC Discovery 1.0 §3: the origin is that of the issuer, never the Host header.
    expect(request.url).toBe('https://op.example.com/login?transaction_id=txn-1&error=invalid_credentials');
    expect(request.headers.get('Cookie')).toBe('__Host-oidc_txn=txn-1');
    expect(deps.config.issuer).toBe('https://op.example.com');
  });

  // The steps refuse a repeated transaction_id, so the page must not hide the repetition.
  it('should keep every value of a repeated query parameter, and leave out one without a value', async () => {
    const render = vi.fn(async (_input: PageInput) => 'the form');
    const Page = pageComponent({ path: '/login', render });

    await Page({ searchParams: Promise.resolve({ transaction_id: ['txn-1', 'txn-2'], error: undefined }) });

    expect([...new URL(render.mock.calls[0]![0].request.url).searchParams]).toEqual([
      ['transaction_id', 'txn-1'],
      ['transaction_id', 'txn-2'],
    ]);
  });

  it('should show the not-found screen of Next.js when the page has nothing to show to this browser', async () => {
    const Page = pageComponent({ path: '/login', render: async () => undefined });

    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('should render the error screen without rendering the page when the signing keys cannot be loaded', async () => {
    breakSigningKeys();
    const render = vi.fn(async () => 'the form');

    const content = await pageComponent({ path: '/login', render })({ searchParams: Promise.resolve({}) });

    expect(content).toMatchObject({
      type: ErrorView,
      props: { error: 'server_error', description: 'Failed to load signing key' },
    });
    expect(render).not.toHaveBeenCalled();
  });
});
