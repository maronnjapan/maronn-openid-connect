/**
 * core の `crypto-utils.ts` から、experimental の機能が使う関数と、その関数が呼ぶ関数を、JSDoc ごと写した。
 *
 * experimental は core を import しないので、使う関数と型の写しを持つ（`packages/experimental/README.md`）。
 * core のこれらを直したときは、ここも同じように直すかを確かめる。
 */

/**
 * 署名を公開鍵で検証し、有効なら true を返す。
 *
 * 署名は base64url として復号し、文字列は UTF-8 のバイト列にしてから検証する。
 * 検証の方式は鍵のアルゴリズムで決まり、ハッシュ関数は `sign()` と同じ規則で選ぶ。
 *
 * @param data 署名された文字列
 * @param signature 署名（base64url）
 * @param publicKey 検証に使う公開鍵（`CryptoKey`）
 * @returns 署名が有効なら true、無効なら false
 * @throws {Error} 鍵のアルゴリズムが RSASSA-PKCS1-v1_5 でも ECDSA でもないとき
 * @throws {DOMException} 署名を base64 として復号できないとき（`atob()` が投げる）
 */
export async function verify(data: string, signature: string, publicKey: CryptoKey): Promise<boolean> {
  const dataBuffer = stringToArrayBuffer(data);
  const signatureBuffer = base64UrlToArrayBuffer(signature);
  const algorithm = publicKey.algorithm;

  let verifyParams: AlgorithmIdentifier | EcdsaParams | RsaPssParams;

  if (algorithm.name === 'RSASSA-PKCS1-v1_5' && 'hash' in algorithm) {
    verifyParams = { name: 'RSASSA-PKCS1-v1_5' };
  } else if (algorithm.name === 'RSA-PSS' && (algorithm as RsaHashedKeyAlgorithm).hash.name === 'SHA-256') {
    // RFC 7518 §3.5: PS256 の salt は SHA-256 の出力と同じ 32 バイト。
    verifyParams = { name: 'RSA-PSS', saltLength: 32 };
  } else if (algorithm.name === 'ECDSA' && 'namedCurve' in algorithm) {
    const namedCurve = (algorithm as EcKeyAlgorithm).namedCurve;
    // 曲線からハッシュ関数を選ぶ（P-256 は SHA-256、P-384 は SHA-384、それ以外は SHA-512）。
    const hash = namedCurve === 'P-256' ? 'SHA-256' : namedCurve === 'P-384' ? 'SHA-384' : 'SHA-512';
    verifyParams = { name: 'ECDSA', hash };
  } else {
    throw new Error(`Unsupported algorithm: ${algorithm.name}`);
  }

  return crypto.subtle.verify(verifyParams, publicKey, signatureBuffer, dataBuffer);
}

/**
 * 指定したバイト数の乱数を base64url で返す。
 *
 * 乱数は、暗号論的に安全な乱数生成器（CSPRNG）である `crypto.getRandomValues()` で作る。
 *
 * @param byteLength 乱数のバイト数（例えば 32 なら 256 ビット）
 * @returns 乱数のバイト列を base64url で符号化した文字列
 * @throws {DOMException} `byteLength` が 65536 を超えるとき（`crypto.getRandomValues()` の上限）
 */
export function generateRandomString(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return arrayBufferToBase64Url(bytes.buffer);
}

/**
 * バイト列を base64url の文字列にして返す。
 *
 * base64 で符号化してから、`+` を `-` に、`/` を `_` に置き換え、末尾のパディング（`=`）を取り除く。
 *
 * @param buffer 符号化するバイト列
 * @returns base64url の文字列（パディングなし）
 */
export function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];

    // `noUncheckedIndexedAccess` で `number | undefined` になる型を `number` に絞り込む。
    // 範囲内の添字なので、実際には `undefined` にならない。
    if (byte === undefined) {
      throw new Error('Unexpected undefined byte in ArrayBuffer');
    }

    binary += String.fromCharCode(byte);
  }
  const base64 = btoa(binary);
  // base64 を base64url にする（`+` を `-` に、`/` を `_` に置き換え、末尾の `=` を取り除く）。
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * base64url の文字列を復号したバイト列を返す。
 *
 * `-` を `+` に、`_` を `/` に戻し、長さが 4 の倍数になるまで `=` を足してから、base64 として復号する。
 * `atob()` は base64url で使わない文字（`+`、`/`、`=`、空白など）の一部も受け付けるので、正規でない符号化を拒否する必要がある値（JWS の各部分など）には {@link base64UrlToArrayBufferStrict} を使う。
 *
 * @param base64url 復号する base64url の文字列
 * @returns 復号したバイト列
 * @throws {DOMException} base64 として復号できないとき（`atob()` が投げる）
 */
export function base64UrlToArrayBuffer(base64url: string): ArrayBuffer {
  // base64url を base64 に戻す（`-` を `+` に、`_` を `/` に置き換える）。
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  // 長さが 4 の倍数になるまで `=` を足す。
  const paddedBase64 = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(paddedBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    // 範囲内の添字では `charCodeAt()` は必ず数値を返すので、`undefined` の確認は要らない。
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// RFC 7515 §2 / Appendix C: base64url uses the URL-safe alphabet with no padding.
// A canonical encoding never contains '+', '/', '=' or whitespace, and its length
// mod 4 is never 1 (an impossible remainder for base64). `atob` silently tolerates
// some of these, so strict decoding is used on security-sensitive JWS segments to
// refuse non-canonical input (RFC 8725 §3.11 strict parsing).
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;

/**
 * 文字と長さを検証してから base64url を復号して返す。
 *
 * base64url で使わない文字（`+`、`/`、`=`、空白など）を含む値と、長さを 4 で割った余りが 1 の値（base64 としてありえない長さ）を拒否してから、{@link base64UrlToArrayBuffer} で復号する。
 * `atob()` はこうした値の一部を受け付けてしまうので、改ざんを拒否する必要がある復号（JWS のヘッダーやペイロードなど）ではこの関数を使う。
 *
 * @throws {Error} base64url で使わない文字を含むとき、または長さを 4 で割った余りが 1 のとき
 */
export function base64UrlToArrayBufferStrict(base64url: string): ArrayBuffer {
  if (!BASE64URL_PATTERN.test(base64url)) {
    throw new Error('Invalid base64url: contains characters outside the base64url alphabet');
  }
  if (base64url.length % 4 === 1) {
    throw new Error('Invalid base64url: malformed length');
  }
  return base64UrlToArrayBuffer(base64url);
}

/**
 * 文字列を UTF-8 で符号化したバイト列を返す。
 *
 * @param str 符号化する文字列
 * @returns UTF-8 のバイト列（`ArrayBuffer`）
 */
export function stringToArrayBuffer(str: string): ArrayBuffer {
  return new TextEncoder().encode(str).buffer;
}

/**
 * JWK の `n` から RSA のモジュラスのビット長を返す。
 *
 * JWK の `n` は、RSA のモジュラスを base64url で符号化した値である（RFC 7518 §6.3.1.1）。
 * 復号したバイト列から先頭のゼロのバイトを除き、残りのバイト数に 8 を掛けた値を返すので、結果は 8 の倍数になる。
 * 先頭のゼロを除くのは、ASN.1 の DER が最上位ビットの立つ値の前に `0x00` を付けるためで、そのゼロも数えるとビット長を大きく見積もってしまう。
 *
 * 鍵の強度の方針（`assertKeyStrength()`）が、RSA の鍵長が下限を満たすかを判定するために使う。
 * 副作用のない関数で、外部の依存を増やさないよう Web 標準の API だけで実装している。
 *
 * @spec RFC 7518 §6.3.1.1
 * @param jwkN JWK の `n`（base64url の文字列）
 * @returns モジュラスのビット長（すべてのバイトがゼロのときは 0）
 */
export function rsaModulusBitLength(jwkN: string): number {
  const bytes = new Uint8Array(base64UrlToArrayBuffer(jwkN));
  let i = 0;
  // 先頭のゼロのバイトを飛ばし、ビット長を大きく見積もらないようにする。
  while (i < bytes.length && bytes[i] === 0) {
    i++;
  }
  return (bytes.length - i) * 8;
}

/**
 * JWK から `importKey()` 用のアルゴリズムの指定を返す。
 *
 * 返す値は `crypto.subtle.importKey()` に渡すアルゴリズムの指定で、JWK の `kty`、`alg`、`crv` から次のように決める。
 * - `kty` が `RSA` で `alg` が `RS256`、`RS384`、`RS512` なら、RSASSA-PKCS1-v1_5 と SHA-256、SHA-384、SHA-512
 * - `kty` が `EC` で `crv` が `P-256`、`P-384`、`P-521` なら、ECDSA とその曲線
 *
 * JWKS のルートで RS256、RS384、RS512 を決め打ちすると ES256 などの鍵を扱えないので、JWK の項目からアルゴリズムを決める。
 *
 * @throws {Error} `kty` が `RSA` でも `EC` でもないとき、RSA の鍵の `alg` が上の 3 つのどれでもないとき（未指定も含む）、または EC の鍵の `crv` が上の 3 つのどれでもないとき（未指定も含む）
 */
export function extractAlgorithmParamsFromJwk(
  jwk: JsonWebKey
): RsaHashedImportParams | EcKeyImportParams {
  if (jwk.kty === 'RSA') {
    const alg = jwk.alg;
    const hash =
      alg === 'RS256'
        ? 'SHA-256'
        : alg === 'RS384'
          ? 'SHA-384'
          : alg === 'RS512'
            ? 'SHA-512'
            : null;
    if (!hash) {
      throw new Error(`Unsupported RSA alg: ${alg ?? '(missing)'}`);
    }
    return { name: 'RSASSA-PKCS1-v1_5', hash };
  }

  if (jwk.kty === 'EC') {
    const crv = jwk.crv;
    if (crv !== 'P-256' && crv !== 'P-384' && crv !== 'P-521') {
      throw new Error(`Unsupported EC curve: ${crv ?? '(missing)'}`);
    }
    return { name: 'ECDSA', namedCurve: crv };
  }

  throw new Error(`Unsupported kty: ${jwk.kty ?? '(missing)'}`);
}

/**
 * `alg` が RS256、RS384、RS512、PS256 なら、その署名に使うハッシュの名前を返し、ほかの alg なら `undefined` を返す。
 *
 * @spec RFC 7518 §3.3
 */
function rsaSigningHashOf(alg: string): 'SHA-256' | 'SHA-384' | 'SHA-512' | undefined {
  switch (alg) {
    case 'RS256':
    case 'PS256':
      return 'SHA-256';
    case 'RS384':
      return 'SHA-384';
    case 'RS512':
      return 'SHA-512';
    default:
      return undefined;
  }
}

/**
 * `alg` が ES256、ES384、ES512 なら、その署名に使う曲線の名前を返し、ほかの alg なら `undefined` を返す。
 *
 * @spec RFC 7518 §3.4
 */
function ecSigningCurveOf(alg: string): 'P-256' | 'P-384' | 'P-521' | undefined {
  switch (alg) {
    case 'ES256':
      return 'P-256';
    case 'ES384':
      return 'P-384';
    case 'ES512':
      return 'P-521';
    default:
      return undefined;
  }
}

/**
 * 曲線 `crv` が P-256、P-384、P-521 なら、その曲線で署名する ES256、ES384、ES512 を返し、ほかの曲線なら `undefined` を返す。
 *
 * @spec RFC 7518 §3.4
 */
function ecSigningAlgOfCurve(crv: string | undefined): 'ES256' | 'ES384' | 'ES512' | undefined {
  switch (crv) {
    case 'P-256':
      return 'ES256';
    case 'P-384':
      return 'ES384';
    case 'P-521':
      return 'ES512';
    default:
      return undefined;
  }
}

/**
 * RFC 7518 §3.3: RS256 / RS384 / RS512 には 2048 ビット以上の鍵を使わなければならない（MUST）。
 */
const MIN_RSA_VERIFICATION_MODULUS_BITS = 2048;

/**
 * JWK で署名を検証してよい、ただ一つの JWS の署名アルゴリズムを返し、決められなければ `undefined` を返す。
 *
 * 鍵はちょうど一つのアルゴリズムで使い、それを処理のときに確かめなければならない（RFC 8725 §3.1 の MUST）。
 * 署名を検証する側は、JOSE ヘッダーの `alg` がこの関数の返す値と一致する鍵だけを使う。
 * - RSA の鍵: `alg` が RS256、RS384、RS512、PS256 ならその値を、`alg` がなければ RS256 を返し、ほかの `alg`（PS512 など）なら `undefined` を返す。`alg` は省略できる（RFC 7517 §4.4）ので、省く JWK Set が多い。DCR の `validateJwks()` の正規化と同じ規則である
 * - EC の鍵: `crv` が P-256、P-384、P-521 ならそれぞれ ES256、ES384、ES512 を返し、`alg` があって `crv` と食い違えば `undefined` を返す
 * - ほかの鍵（`oct`、`OKP` など）: `undefined` を返す
 *
 * @spec RFC 8725 §3.1
 * @spec RFC 7517 §4.4
 * @spec RFC 7518 §3.4
 * @param jwk 公開鍵の JWK
 * @returns その鍵で検証してよい alg。決められなければ `undefined`
 */
export function resolveJwkSigningAlg(jwk: JsonWebKey): string | undefined {
  if (jwk.kty === 'RSA') {
    if (jwk.alg === undefined) {
      return 'RS256';
    }
    return rsaSigningHashOf(jwk.alg) === undefined ? undefined : jwk.alg;
  }
  if (jwk.kty === 'EC') {
    const curveAlg = ecSigningAlgOfCurve(jwk.crv);
    if (curveAlg === undefined || (jwk.alg !== undefined && jwk.alg !== curveAlg)) {
      return undefined;
    }
    return curveAlg;
  }
  return undefined;
}

/**
 * 公開鍵の JWK を、JWS の `alg` の署名の検証にだけ使える、エクスポートできない `CryptoKey` としてインポートして返す。
 *
 * インポートの引数は、JWK ではなく `alg` から組み立てる。
 * RS 系は RSASSA-PKCS1-v1_5 と対応するハッシュ（RFC 7518 §3.3）、PS256 は RSA-PSS と SHA-256、ES 系は対応する曲線の ECDSA（RFC 7518 §3.4）である。
 * `verify()` は EC の曲線からハッシュを選ぶので、曲線を `alg` に固定すれば、検証のアルゴリズムは `alg` と一致する。
 *
 * {@link resolveJwkSigningAlg} が `alg` と同じ値を返さない鍵（`kty`、`crv`、`alg` の食い違いや、`alg` のない RSA の鍵を RS384 で使う場合など）は拒否する（RFC 8725 §3.1）。
 * 2048 ビット未満の RSA の鍵も拒否する（RFC 7518 §3.3 の MUST）。
 * インポートするのは公開鍵のメンバー（RSA は `kty`、`n`、`e`、EC は `kty`、`crv`、`x`、`y`）だけで、`use`、`key_ops`、秘密鍵のメンバーは渡さない。
 *
 * @spec RFC 8725 §3.1
 * @spec RFC 7518 §3.3 / §3.4
 * @param jwk 公開鍵の JWK
 * @param alg 検証する JWS の JOSE ヘッダーの `alg`
 * @returns 検証にだけ使える、エクスポートできない公開鍵
 * @throws {Error} `alg` と鍵が対応しないとき、RSA の鍵が短いとき、鍵のメンバーが欠けているとき
 * @throws {DOMException} WebCrypto が鍵を受け付けないとき（`crypto.subtle.importKey()` が投げる）
 */
export async function importJwkForJwsVerification(
  jwk: JsonWebKey,
  alg: string,
): Promise<CryptoKey> {
  if (resolveJwkSigningAlg(jwk) !== alg) {
    throw new Error(`The JWK cannot be used with ${alg}`);
  }

  const hash = rsaSigningHashOf(alg);
  if (hash !== undefined) {
    if (typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
      throw new Error('The RSA JWK has no n or e');
    }
    if (rsaModulusBitLength(jwk.n) < MIN_RSA_VERIFICATION_MODULUS_BITS) {
      throw new Error('RSA keys shorter than 2048 bits are not accepted (RFC 7518 §3.3)');
    }
    return crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e },
      { name: alg === 'PS256' ? 'RSA-PSS' : 'RSASSA-PKCS1-v1_5', hash },
      false,
      ['verify'],
    );
  }

  const namedCurve = ecSigningCurveOf(alg);
  if (namedCurve !== undefined) {
    if (typeof jwk.x !== 'string' || typeof jwk.y !== 'string') {
      throw new Error('The EC JWK has no x or y');
    }
    return crypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: namedCurve, x: jwk.x, y: jwk.y },
      { name: 'ECDSA', namedCurve },
      false,
      ['verify'],
    );
  }

  // resolveJwkSigningAlg() は RS 系、PS256、ES 系しか返さないので、ここには来ない。
  throw new Error(`The JWK cannot be used with ${alg}`);
}
