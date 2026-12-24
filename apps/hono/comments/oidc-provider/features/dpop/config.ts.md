## dpopSigningAlgsOf

DPoP proof の署名に受け付ける alg を、設定の順に返す。

設定の `dpopSigningAlgValuesSupported` のうち、`jwk.ts` が署名を検証できる alg（`SUPPORTED_DPOP_SIGNING_ALGS`）だけを返す。
検証できない alg（`none`、`HS256` のような MAC、この実装にない `ES256K` など）は、設定に挙げても返さない。
設定に二度挙げた alg は、最初の位置に一度だけ返す。
返す値は、DPoP proof の `alg` の検査と、`dpop_signing_alg_values_supported` に使う値である。

@spec RFC 9449 §4.3
@spec RFC 9449 §5.1
@spec RFC 9449 §11.6
