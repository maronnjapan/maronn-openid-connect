import { computeSessionState } from '@maronn-openid-connect/experimental/session-management';
import { describe, expect, it, vi } from 'vitest';
import { CHECK_SESSION_FUNCTIONS, CHECK_SESSION_PAGE_HTML, CHECK_SESSION_SCRIPT } from './check-session-iframe.js';

const CLIENT_ID = 'client-1';
const RP_ORIGIN = 'https://rp.example.com';
const BROWSER_STATE = 'browser-state-1';

/** The functions of the script the tests call. */
interface CheckSessionFunctions {
  sha256Hex: (text: string) => string;
  receive: (event: MessageLike) => void;
}

/** The members of a MessageEvent the script reads. */
interface MessageLike {
  data: unknown;
  origin: string;
  source: { postMessage: (message: unknown, targetOrigin: string) => void } | null;
}

/** What the fake page around the script holds: its cookies, its path and how the server answers GET <path>/origin. */
interface PageSetup {
  cookie?: string;
  pathname?: string;
  originStatus?: (url: string) => number;
}

/**
 * The functions of the script, run as the page runs them, on a fake window,
 * document and XMLHttpRequest. requests holds the URL of every request the
 * script sends; the fake answers it at once with originStatus.
 */
function checkSessionScript(setup: PageSetup = {}) {
  const requests: string[] = [];
  const originStatus = setup.originStatus ?? (() => 204);
  class FakeXMLHttpRequest {
    readyState = 0;
    status = 0;
    onreadystatechange: (() => void) | null = null;
    private url = '';
    open(_method: string, url: string) {
      this.url = url;
      this.readyState = 1;
    }
    send() {
      requests.push(this.url);
      this.status = originStatus(this.url);
      this.readyState = 4;
      this.onreadystatechange?.();
    }
  }
  const window = { location: { pathname: setup.pathname ?? '/session/check' } };
  const document = { cookie: setup.cookie ?? `other=1; oidc_browser_state=${BROWSER_STATE}` };
  const run = new Function(
    'window',
    'document',
    'XMLHttpRequest',
    `'use strict';\n${CHECK_SESSION_FUNCTIONS}\nreturn { sha256Hex: sha256Hex, receive: receive };`,
  ) as (window: unknown, document: unknown, xhr: unknown) => CheckSessionFunctions;
  return { ...run(window, document, FakeXMLHttpRequest), requests };
}

/** A message from the RP's page, and the postMessage of the window it came from. */
function messageFrom(origin: string, data: unknown) {
  const postMessage = vi.fn<(message: unknown, targetOrigin: string) => void>();
  return { event: { data, origin, source: { postMessage } } satisfies MessageLike, postMessage };
}

/** session_state as the provider computes it for client-1 at the RP origin, for the browser state. */
function serverSessionState(browserState = BROWSER_STATE, salt = 'salt-1'): Promise<string> {
  return computeSessionState({ clientId: CLIENT_ID, origin: RP_ORIGIN, browserState, salt });
}

/** The SHA-256 of the UTF-8 bytes of the text, in lowercase hex, by crypto.subtle. */
async function subtleSha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The source text with the string literals and the comments taken out, so only the code is left to read. */
function codeOf(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, '');
}

describe('CHECK_SESSION_FUNCTIONS', () => {
  describe('sha256Hex', () => {
    // FIPS 180-4: the block is 64 bytes and the padding takes 9 bytes at least, so 55, 56, 63, 64 and 65 bytes cross a block.
    it.each([
      ['the empty text', ''],
      ['a short ASCII text', 'abc'],
      ['55 bytes', 'a'.repeat(55)],
      ['56 bytes', 'a'.repeat(56)],
      ['63 bytes', 'a'.repeat(63)],
      ['64 bytes', 'a'.repeat(64)],
      ['65 bytes', 'a'.repeat(65)],
      ['several blocks', 'session '.repeat(200)],
      ['Japanese text (3 bytes a character)', 'こんにちは世界'],
      ['Latin-1 and Greek text (2 bytes a character)', 'café αβ'],
      ['a character outside the BMP (a surrogate pair)', 'smile 😀'],
      ['a lone surrogate (U+FFFD, as TextEncoder encodes it)', 'a\ud800b\udc00'],
    ])('should compute the SHA-256 crypto.subtle computes for %s', async (_name, text) => {
      const { sha256Hex } = checkSessionScript();

      expect(sha256Hex(text)).toBe(await subtleSha256Hex(text));
    });

    // OpenID Connect Session Management 1.0 §3.2: the iframe recomputes the value of the OP.
    it('should compute the hash of the session_state computeSessionState() computes', async () => {
      const { sha256Hex } = checkSessionScript();
      const sessionState = await computeSessionState({
        clientId: 'クライアント 1',
        origin: 'https://rp.example.com:8443',
        browserState: BROWSER_STATE,
        salt: 'c2FsdA',
      });

      expect(`${sha256Hex(`クライアント 1 https://rp.example.com:8443 ${BROWSER_STATE} c2FsdA`)}.c2FsdA`).toBe(sessionState);
    });
  });

  describe('receive', () => {
    // OpenID Connect Session Management 1.0 §3.2: the same browser state gives the same session_state.
    it('should answer unchanged to the origin of the message for the session_state of the browser state cookie', async () => {
      const { receive } = checkSessionScript();
      const { event, postMessage } = messageFrom(RP_ORIGIN, `${CLIENT_ID} ${await serverSessionState()}`);

      receive(event);

      expect(postMessage).toHaveBeenCalledExactlyOnceWith('unchanged', RP_ORIGIN);
    });

    it('should answer changed when the browser state cookie holds another value', async () => {
      const { receive } = checkSessionScript({ cookie: 'oidc_browser_state=overwritten' });
      const { event, postMessage } = messageFrom(RP_ORIGIN, `${CLIENT_ID} ${await serverSessionState()}`);

      receive(event);

      expect(postMessage).toHaveBeenCalledExactlyOnceWith('changed', RP_ORIGIN);
    });

    it('should answer changed to a session_state computed for another client', async () => {
      const { receive } = checkSessionScript();
      const { event, postMessage } = messageFrom(RP_ORIGIN, `client-2 ${await serverSessionState()}`);

      receive(event);

      expect(postMessage).toHaveBeenCalledExactlyOnceWith('changed', RP_ORIGIN);
    });

    it('should read a client_id with spaces up to the last space of the message', async () => {
      const { receive } = checkSessionScript();
      const sessionState = await computeSessionState({ clientId: 'my client', origin: RP_ORIGIN, browserState: BROWSER_STATE, salt: 's' });
      const { event, postMessage } = messageFrom(RP_ORIGIN, `my client ${sessionState}`);

      receive(event);

      expect(postMessage).toHaveBeenCalledExactlyOnceWith('unchanged', RP_ORIGIN);
    });

    // OpenID Connect Session Management 1.0 §3.2: a message that is not "client_id session_state" gets "error".
    it.each([
      ['a message without a space', 'client-1'],
      ['a message without client_id', ' abc.salt'],
      ['a session_state without a period', 'client-1 abcsalt'],
      ['a session_state without the hash', 'client-1 .salt'],
      ['a session_state without the salt', 'client-1 abc.'],
      ['a session_state with two periods', 'client-1 abc.salt.more'],
      ['a message that is not a string', { client_id: 'client-1' }],
    ])('should answer error to %s without asking the provider', (_name, data) => {
      const { receive, requests } = checkSessionScript();
      const { event, postMessage } = messageFrom(RP_ORIGIN, data);

      receive(event);

      expect(postMessage).toHaveBeenCalledExactlyOnceWith('error', RP_ORIGIN);
      expect(requests).toEqual([]);
    });

    // OpenID Connect Session Management 1.0 §3.2: the iframe checks the origin of the message.
    it('should answer error when the provider answers that the origin is not one of the client', async () => {
      const { receive } = checkSessionScript({ originStatus: () => 403 });
      const { event, postMessage } = messageFrom('https://attacker.example.net', `${CLIENT_ID} ${await serverSessionState()}`);

      receive(event);

      expect(postMessage).toHaveBeenCalledExactlyOnceWith('error', 'https://attacker.example.net');
    });

    // OpenID Connect Session Management 1.0 §5.1: a browser that blocks third-party cookies.
    it('should answer error when the page cannot read the browser state cookie', async () => {
      const { receive } = checkSessionScript({ cookie: 'other=1' });
      const { event, postMessage } = messageFrom(RP_ORIGIN, `${CLIENT_ID} ${await serverSessionState()}`);

      receive(event);

      expect(postMessage).toHaveBeenCalledExactlyOnceWith('error', RP_ORIGIN);
    });

    it('should ask the provider at the origin path below the page with client_id and the origin of the message', async () => {
      const { receive, requests } = checkSessionScript({ pathname: '/op/session/check/' });

      receive(messageFrom(RP_ORIGIN, `my client ${await serverSessionState()}`).event);

      expect(requests).toEqual(['/op/session/check/origin?client_id=my%20client&origin=https%3A%2F%2Frp.example.com']);
    });

    it('should ask the provider once for each client and origin', async () => {
      const { receive, requests } = checkSessionScript();
      const sessionState = await serverSessionState();

      receive(messageFrom(RP_ORIGIN, `${CLIENT_ID} ${sessionState}`).event);
      receive(messageFrom(RP_ORIGIN, `${CLIENT_ID} ${sessionState}`).event);
      receive(messageFrom('https://other.example.com', `${CLIENT_ID} ${sessionState}`).event);
      receive(messageFrom(RP_ORIGIN, `client-2 ${sessionState}`).event);

      expect(requests).toEqual([
        '/session/check/origin?client_id=client-1&origin=https%3A%2F%2Frp.example.com',
        '/session/check/origin?client_id=client-1&origin=https%3A%2F%2Fother.example.com',
        '/session/check/origin?client_id=client-2&origin=https%3A%2F%2Frp.example.com',
      ]);
    });

    it('should keep the answer that the origin is not one of the client', async () => {
      const { receive, requests } = checkSessionScript({ originStatus: () => 403 });
      const sessionState = await serverSessionState();
      const second = messageFrom(RP_ORIGIN, `${CLIENT_ID} ${sessionState}`);

      receive(messageFrom(RP_ORIGIN, `${CLIENT_ID} ${sessionState}`).event);
      receive(second.event);

      expect(requests).toHaveLength(1);
      expect(second.postMessage).toHaveBeenCalledExactlyOnceWith('error', RP_ORIGIN);
    });

    it('should answer error and ask again next time when the provider gives neither 204 nor 403', async () => {
      const statuses = [500, 204];
      const { receive, requests } = checkSessionScript({ originStatus: () => statuses.shift() ?? 204 });
      const sessionState = await serverSessionState();
      const first = messageFrom(RP_ORIGIN, `${CLIENT_ID} ${sessionState}`);
      const second = messageFrom(RP_ORIGIN, `${CLIENT_ID} ${sessionState}`);

      receive(first.event);
      receive(second.event);

      expect(first.postMessage).toHaveBeenCalledExactlyOnceWith('error', RP_ORIGIN);
      expect(second.postMessage).toHaveBeenCalledExactlyOnceWith('unchanged', RP_ORIGIN);
      expect(requests).toHaveLength(2);
    });

    it('should answer nothing to a message without a window to answer', async () => {
      const { receive } = checkSessionScript();

      expect(() => receive({ data: `${CLIENT_ID} abc.salt`, origin: RP_ORIGIN, source: null })).not.toThrow();
    });

    it('should not throw when the window of the message refuses the answer', async () => {
      const { receive } = checkSessionScript();
      const postMessage = vi.fn(() => {
        throw new Error('the window is gone');
      });

      expect(() => receive({ data: `${CLIENT_ID} abc.salt`, origin: RP_ORIGIN, source: { postMessage } })).not.toThrow();
      expect(postMessage).toHaveBeenCalledOnce();
    });
  });
});

describe('CHECK_SESSION_SCRIPT', () => {
  it('should listen to the message event of the window with receive()', () => {
    const addEventListener = vi.fn();

    new Function('window', CHECK_SESSION_SCRIPT)({ addEventListener });

    expect(addEventListener).toHaveBeenCalledExactlyOnceWith('message', expect.any(Function), false);
  });

  // The browser of the OIDF Conformance Suite (HtmlUnit) runs ES5 only.
  it.each([
    ['let', /\blet\b/],
    ['const', /\bconst\b/],
    ['class', /\bclass\b/],
    ['an arrow function', /=>/],
    ['a template literal', /`/],
    ['spread or rest', /\.\.\./],
  ])('should be written without %s', (_name, pattern) => {
    expect(codeOf(CHECK_SESSION_SCRIPT)).not.toMatch(pattern);
  });
});

describe('CHECK_SESSION_PAGE_HTML', () => {
  it('should hold the script inline, as the only script of the page', () => {
    expect(CHECK_SESSION_PAGE_HTML.match(/<script\b[^>]*>/g)).toEqual(['<script>']);
    expect(CHECK_SESSION_PAGE_HTML).toContain(`<script>\n${CHECK_SESSION_SCRIPT}\n</script>`);
  });
});
