import { afterEach, describe, expect, it, vi } from 'vitest';
import { postLogoutRedirectScript, scriptRedirectTargetOf } from './redirect-script.js';

/** The body of the script element the function returns. */
function bodyOf(script: string): string {
  const match = /^<script>([\s\S]*)<\/script>$/.exec(script);
  if (!match) throw new Error(`not a script element: ${script}`);
  return match[1]!;
}

/** A window that records its load listeners, its timers and the URLs it replaces its location with. */
function fakeWindow() {
  const listeners: Array<[string, () => void]> = [];
  const timers: Array<[() => void, number]> = [];
  const replaced: string[] = [];
  const window = {
    addEventListener: (type: string, listener: () => void) => listeners.push([type, listener]),
    setTimeout: (callback: () => void, delay: number) => timers.push([callback, delay]),
    location: { replace: (url: string) => replaced.push(url) },
  };
  return { window, listeners, timers, replaced };
}

/** Runs the body of the script against the window. */
function run(script: string, window: ReturnType<typeof fakeWindow>['window']): void {
  new Function('window', bodyOf(script))(window);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('postLogoutRedirectScript', () => {
  // RP-Initiated Logout 1.0 §3 / OIDC Front-Channel Logout 1.0 §3: the RP's URI opens after the iframes loaded.
  it('should replace the location with the URL once the page loaded, and only once', () => {
    const fake = fakeWindow();

    run(postLogoutRedirectScript('https://rp.example.com/bye?state=s1'), fake.window);

    expect(fake.replaced).toEqual([]);
    expect(fake.listeners.map(([type]) => type)).toEqual(['load']);
    fake.listeners[0]![1]();
    fake.timers[0]![0]();
    expect(fake.replaced).toEqual(['https://rp.example.com/bye?state=s1']);
  });

  // A front-channel logout URI that never answers does not keep the end-user on the page.
  it('should replace the location with the URL after 5 seconds when the page does not load', () => {
    const fake = fakeWindow();

    run(postLogoutRedirectScript('https://rp.example.com/bye'), fake.window);

    expect(fake.timers.map(([, delay]) => delay)).toEqual([5000]);
    fake.timers[0]![0]();
    expect(fake.replaced).toEqual(['https://rp.example.com/bye']);
  });

  // The URL never closes the script element nor the string literal, and reaches location.replace() unchanged.
  it('should escape the characters that would end the script element or the string, and keep the URL as it is', () => {
    const url = 'https://rp.example.com/bye?state=</script><script>alert(1)</script>&x="\'\u2028\u2029';
    const fake = fakeWindow();

    const script = postLogoutRedirectScript(url);
    run(script, fake.window);
    fake.listeners[0]![1]();

    expect(bodyOf(script)).not.toMatch(/<|>|&|\u2028|\u2029/);
    expect(fake.replaced).toEqual([url]);
  });

  // The conformance suite's browser (HtmlUnit) runs ES5 only.
  it('should write the script in ES5 without arrow functions, let, const nor template literals', () => {
    const body = bodyOf(postLogoutRedirectScript('https://rp.example.com/bye'));

    expect(body).not.toMatch(/=>|\blet\b|\bconst\b|`/);
  });
});

describe('scriptRedirectTargetOf', () => {
  it.each([
    ['an https URL', 'https://rp.example.com/bye?state=s1'],
    ['a loopback http URL', 'http://127.0.0.1:8080/bye'],
    ['a custom scheme of a native app', 'com.example.app:/logout?state=s1'],
  ])('should return %s as it is', (_name, location) => {
    expect(scriptRedirectTargetOf(location)).toBe(location);
  });

  // OAuth 2.0 Security BCP / RFC 8252 §8.5: a javascript: target in location.replace() or a link would run in the
  // OP's origin. A statically registered post_logout_redirect_uri is never checked on its way here.
  it.each([
    ['javascript:', 'javascript:alert(document.domain)//?state=s1'],
    ['an upper-case JAVASCRIPT:', 'JAVASCRIPT:alert(1)'],
    ['javascript: after spaces', '  javascript:alert(1)'],
    ['javascript: with a tab inside the scheme', 'java\tscript:alert(1)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['file:', 'file:///etc/passwd'],
    ['vbscript:', 'vbscript:msgbox(1)'],
    ['blob:', 'blob:https://op.example.com/0b6e2d1c'],
  ])('should return undefined for %s', (_name, location) => {
    expect(scriptRedirectTargetOf(location)).toBeUndefined();
  });

  it('should return undefined for a value URL cannot parse', () => {
    expect(scriptRedirectTargetOf('/relative/bye')).toBeUndefined();
  });
});
