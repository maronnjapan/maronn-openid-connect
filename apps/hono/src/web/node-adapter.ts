/**
 * Node.js request / response conversion for the Express and Fastify output of
 * `maronn-oidc generate`: express.ts and fastify.ts turn the request of
 * node:http into a Fetch API Request for the provider with toWebRequest(), and
 * express.ts writes the Response of the provider back with writeWebResponse().
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';

/**
 * Node.js のリクエストを `Request` に変換して返す。
 *
 * URL は、受け取ったリクエストのパス（Express では `originalUrl`）を、`baseUrl`（公開している `issuer`）のオリジンにつなげたものである。
 * ヘッダーはすべて写し、同じ名前に複数の値があれば一つずつ加える。
 * GET と HEAD 以外では、`bodyOverride` が渡されればそれを、渡されなければ受け取ったリクエストのストリームをボディにする。
 */
export function toWebRequest(
  incoming: IncomingMessage & { originalUrl?: string },
  baseUrl = 'http://localhost',
  bodyOverride?: BodyInit | null,
): Request {
  const path = incoming.originalUrl ?? incoming.url ?? '/';
  // 受け取ったリクエストからはパスだけを使い、オリジンは `baseUrl`（`applyOidc()` が渡す `issuer`）から取る。
  // そのため、OP が自分のために作る URL（`/login` と `/consent` へのリダイレクトの `Location`）は `Host` ヘッダーに左右されない（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。
  const url = new URL(path, baseUrl);
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else if (value !== undefined) {
      headers.set(name, value);
    }
  }

  const method = incoming.method ?? 'GET';
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const init: RequestInit & { duplex?: 'half' } = {
    method,
    headers,
  };
  if (hasBody) {
    if (bodyOverride !== undefined) {
      init.body = bodyOverride;
    } else {
      init.body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
      init.duplex = 'half';
    }
  }
  return new Request(url, init);
}

/**
 * `Response` を Node.js のレスポンスに書き込む。
 *
 * ステータスコード、ヘッダー（`Set-Cookie` は一つずつ別のヘッダーにする）、ボディを `ServerResponse` に書き込み、レスポンスを終える。
 */
export async function writeWebResponse(
  outgoing: ServerResponse,
  response: Response,
): Promise<void> {
  outgoing.statusCode = response.status;
  const setCookies = response.headers.getSetCookie();
  if (setCookies.length > 0) {
    outgoing.setHeader('Set-Cookie', setCookies);
  }
  response.headers.forEach((value, name) => {
    if (name.toLowerCase() === 'set-cookie') return;
    outgoing.setHeader(name, value);
  });
  const body = Buffer.from(await response.arrayBuffer());
  outgoing.end(body);
}
