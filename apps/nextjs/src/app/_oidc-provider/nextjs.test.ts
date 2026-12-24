import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formPost, requestTo } from '../../test-support/context';
import { toResponse, type EndpointInput, type ProviderRoute } from './endpoints/handler';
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
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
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
    const handlers = { GET: () => toResponse({ status: 200 }), POST: () => toResponse({ status: 200 }) };

    expect(Object.keys(routeHandlers({ path: '/screen', handlers }))).toEqual(['GET', 'POST']);
  });

  // OAuth 2.1 §4.2: the endpoints a browser calls directly answer the preflight.
  it('should add OPTIONS for a route with a CORS policy', async () => {
    const { OPTIONS, ...rest } = routeHandlers({ path: '/api', handlers: { POST: () => toResponse({ status: 200 }) }, cors: 'public' });

    const response = await OPTIONS(requestTo('/api', { method: 'OPTIONS', headers: { Origin: 'https://rp.example.com' } }));

    expect(Object.keys(rest)).toEqual(['POST']);
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('should hand the request, the dependencies and the edge of provider.ts to the handler of the method', async () => {
    const POST = vi.fn((_input: EndpointInput) => toResponse({ status: 200 }));

    await routeHandlers({ path: '/api', handlers: { POST } }).POST(formPost('/api?a=1&a=2', { b: '3' }, { 'X-Request-Id': 'r-1' }));

    const { request, deps, edge: passedEdge } = POST.mock.calls[0]![0];
    expect(request).toMatchObject({ method: 'POST', query: '?a=1&a=2' });
    expect(request.headers).toMatchObject({ 'content-type': 'application/x-www-form-urlencoded', 'x-request-id': 'r-1' });
    expect(await request.readBody()).toBe('b=3');
    expect(deps.config.issuer).toBe('https://op.example.com');
    expect(passedEdge).toBe(edge);
  });

  // RFC 6265 §3: an origin server does not fold several Set-Cookie headers into one.
  it('should answer with the status, the headers, each cookie and the body the provider answers with', async () => {
    const POST = () => ({ status: 201, headers: { 'Content-Type': 'text/html' }, cookies: ['a=1; Path=/', 'b=2; Path=/'], body: '<p>posted</p>' });

    const response = await routeHandlers({ path: '/api', handlers: { POST } }).POST(requestTo('/api', { method: 'POST' }));

    expect(response.status).toBe(201);
    expect(response.headers.get('Content-Type')).toBe('text/html');
    expect(response.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/']);
    expect(await response.text()).toBe('<p>posted</p>');
  });

  // RFC 9110 §5.1: a field name is case-insensitive.
  it('should send the last value of a header whose name is given in two cases', async () => {
    const { GET } = routeHandlers({
      path: '/probe',
      handlers: { GET: () => ({ status: 200, headers: { 'Cache-Control': 'no-store', 'cache-control': 'max-age=60' }, cookies: [], body: '' }) },
    });

    const response = await GET(new Request('https://op.example.com/probe'));

    expect(response.headers.get('cache-control')).toBe('max-age=60');
  });

  it('should answer 503 without running the handler when the signing keys cannot be loaded', async () => {
    breakSigningKeys();
    const POST = vi.fn(() => toResponse({ status: 200 }));
    const route: ProviderRoute = { path: '/api', handlers: { POST } };

    const response = await routeHandlers(route).POST(requestTo('/api', { method: 'POST' }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(POST).not.toHaveBeenCalled();
  });
});

describe('pageComponent', () => {
  it('should render the page with a request that has the headers and the query of the page', async () => {
    pageHeaders.current = new Headers({ Cookie: '__Host-oidc_txn=txn-1' });
    const render = vi.fn(async (_input: PageInput) => 'the form');
    const Page = pageComponent({ path: '/login', render });

    const content = await Page({ searchParams: Promise.resolve({ transaction_id: 'txn-1', error: 'invalid_credentials' }) });

    const { request, deps } = render.mock.calls[0]![0];
    expect(content).toBe('the form');
    expect(request).toMatchObject({
      method: 'GET',
      query: 'transaction_id=txn-1&error=invalid_credentials',
      headers: { cookie: '__Host-oidc_txn=txn-1' },
    });
    expect(await request.readBody()).toBe('');
    expect(deps.config.issuer).toBe('https://op.example.com');
  });

  // The steps refuse a repeated transaction_id, so the page must not hide the repetition.
  it('should keep every value of a repeated query parameter, and leave out one without a value', async () => {
    const render = vi.fn(async (_input: PageInput) => 'the form');
    const Page = pageComponent({ path: '/login', render });

    await Page({ searchParams: Promise.resolve({ transaction_id: ['txn-1', 'txn-2'], error: undefined }) });

    expect([...new URLSearchParams(render.mock.calls[0]![0].request.query)]).toEqual([
      ['transaction_id', 'txn-1'],
      ['transaction_id', 'txn-2'],
    ]);
  });

  it('should show the not-found screen of Next.js when the page has nothing to show to this browser', async () => {
    const Page = pageComponent({ path: '/login', render: async () => undefined });

    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('should redirect to the URL the page gives in place of a screen', async () => {
    const Page = pageComponent({ path: '/login', render: async () => ({ redirectTo: 'https://op.example.com/login/answer' }) });

    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_REDIRECT https://op.example.com/login/answer');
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
