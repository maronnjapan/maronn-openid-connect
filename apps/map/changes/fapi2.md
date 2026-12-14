# FAPI 2.0 専用 OP の発行と検証を一つの issuer に閉じる

通常 OP の認証・署名ポリシーを保ち、利用者が有効にした FAPI の全経路で同じ登録情報と失効状態を使う。認定項目、外部での検証、試験結果は [機能台帳](../../../docs/fapi2-ledger.md) を参照。

## verifiedCertificateFromPem <!-- experimental:fapi2/authenticate.ts#verifiedCertificateFromPem -->

nginx がエスケープして運んだリーフの PEM から、改行表現に影響されない DER を得る。信頼の判断は変換前に前段で済ませる。

## certificateBinding <!-- experimental:fapi2/authenticate.ts#certificateBinding -->

DN が同じ別証明書への持ち替えを防ぐため DER 全体を SHA-256 にかける。

## verifiedClient <!-- experimental:fapi2/authenticate.ts#verifiedClient -->

アサーションを検証する範囲と、使用済みの印を付ける範囲を分ける。保存できなかったときに、利用者が鍵を交換しても解消しない認証エラーを返すのを防ぐ。

## authenticate <!-- experimental:fapi2/authenticate.ts#authenticate -->

tls_client_auth と private_key_jwt で同じクライアント解決を使う。アサーションの aud にエンドポイント URL や配列を許さない。

## verifiedProof <!-- experimental:fapi2/authenticate.ts#verifiedProof -->

署名とリクエストの照合が終わるまで jti を記録しない。検証した値をまとめて返し、ストアの障害と proof の不備を区別する。

## verifyProof <!-- experimental:fapi2/authenticate.ts#verifyProof -->

リソースの呼出しだけに ath を要求し、PAR と token でも時刻・メソッド・URL・署名・再使用を検証する。

## sender <!-- experimental:fapi2/authenticate.ts#sender -->

mTLS で認証し DPoP で束縛する場合にも、同じ接続で提示された証明書に自動的に束縛しない。

## scopes <!-- experimental:fapi2/authorization.ts#scopes -->

scope の並び順で認可が変化しないようにし、登録範囲と更新前の付与範囲に同じ規則を使う。

## signedRequest <!-- experimental:fapi2/authorization.ts#signedRequest -->

JAR の aud は client assertion と異なり配列も許容する。署名外の値を認可に混ぜず、時刻制約を PAR の受理時に検査する。

## parKey <!-- experimental:fapi2/authorization.ts#parKey -->

dpop_jkt と proof が同時に送られたとき、異なる鍵のどちらかを優先する余地をなくす。

## push <!-- experimental:fapi2/authorization.ts#push -->

認可画面を開く前に、認証・PKCE・スコープ・応答モードを確定させる。認証情報は保存しない。

## redirect <!-- experimental:fapi2/authorization.ts#redirect -->

登録時に指定したクエリの空白やエスケープ表現を維持するため、OP が追加する部分だけを符号化する。利用者の拒否も成功と同じ JARM ポリシーを通し、ブラウザーが資格情報を再 POST しないよう 303 で返す。

## complete <!-- experimental:fapi2/authorization.ts#complete -->

利用者が許可した範囲だけを単回のコードに引き継ぐ。認証時刻はログインを実行した側から受け取る。

## authorize <!-- experimental:fapi2/authorization.ts#authorize -->

同意確定前の再表示を許し、同時に複数の確定操作があってもコードは一度しか発行しない。不明な PAR では任意の戻り先を信用しない。

## requireValid <!-- experimental:fapi2/http.ts#requireValid -->

外部入力の内容を埋め込まずに OAuth の拒否理由を伝える。

## unique <!-- experimental:fapi2/http.ts#unique -->

重複値の先勝ち・後勝ちの違いで認証と認可が別の値を見ることを防ぐ。

## form <!-- experimental:fapi2/http.ts#form -->

URL の資格情報や Basic 認証がクライアント認証を置き換えないようにする。

## respond <!-- experimental:fapi2/http.ts#respond -->

プロキシの共有キャッシュ経由で別の利用者にトークンを渡さない。

## failure <!-- experimental:fapi2/http.ts#failure -->

署名鍵やストアの例外メッセージをクライアントに公開しない。

## encode <!-- experimental:fapi2/jose.ts#encode -->

JOSE とハッシュ値に同じパディングなしの表現を使う。

## decode <!-- experimental:fapi2/jose.ts#decode -->

同じ署名や公開鍵の別表記を認めず、インポート前の処理量にも上限を置く。

## digest <!-- experimental:fapi2/jose.ts#digest -->

署名アルゴリズムから独立した SHA-256 を使用し、ハッシュの対象を呼出側で指定する。

## parameters <!-- experimental:fapi2/jose.ts#parameters -->

通常 OP が扱う RS256 を FAPI に導入せず、PSS の salt 長も固定する。

## publicMembers <!-- experimental:fapi2/jose.ts#publicMembers -->

JWK の秘密成分を外部へ出さず、用途と強度を確かめてから署名検証と鍵の識別に使う。

## fapi2JwkThumbprint <!-- experimental:fapi2/jose.ts#fapi2JwkThumbprint -->

kid や用途の指定が変わっても同一の DPoP 鍵を認識できるよう、必須の公開成分だけを使う。

## unpack <!-- experimental:fapi2/jose.ts#unpack -->

JOSE の共通構文で拒否できるものを最初に落とし、外部 URL からの鍵取得を発生させない。

## verifySignature <!-- experimental:fapi2/jose.ts#verifySignature -->

kid が衝突した場合も、登録された候補から検証可能な公開鍵だけを使う。

## sign <!-- experimental:fapi2/jose.ts#sign -->

JARM、ID Token、introspection のクレーム構築を独立させ、JOSE ヘッダーと鍵選択のずれを防ぐ。

## checkSigningKey <!-- experimental:fapi2/jose.ts#checkSigningKey -->

サーバーが署名した応答を Discovery の公開鍵で検証できなくなる設定を、最初の発行より前に検出する。

## checkUrl <!-- experimental:fapi2/provider.ts#checkUrl -->

HTTP への応答と登録済みクエリによる認可応答の取り違えを防ぐ。redirect_uri の既存の業務用クエリは許容する。

## checkOptions <!-- experimental:fapi2/provider.ts#checkOptions -->

クライアントの重複や未知の送信者制約を、起動後に既定値へ解釈しない。

## endpoints <!-- experimental:fapi2/provider.ts#endpoints -->

mTLS の別名 URL と通常 URL の間で適用される検証を一致させる。

## discovery <!-- experimental:fapi2/provider.ts#discovery -->

クライアントの署名を検証する三つのエンドポイントで同じ方式を公開する。OP が署名する応答用の方式と区別する。署名必須の登録と通常の登録が混在する場合でも、実際に利用できるモードと必須条件を区別する。

## dispatch <!-- experimental:fapi2/provider.ts#dispatch -->

認可と公開鍵の入口は issuer に限定し、mTLS 側には必要なバックチャネルだけを公開する。

## createFapi2Provider <!-- experimental:fapi2/provider.ts#createFapi2Provider -->

通常の OP で有効な旧来の grant、署名方式、認可経路を専用 issuer に持ち込まない。Web 標準の Request/Response と証明書を別の引数にして、利用者側が信頼境界を決める。

## protectedRecord <!-- experimental:fapi2/resource.ts#protectedRecord -->

UserInfo と業務 API の双方で、DPoP から Bearer への切り替えや別の証明書による使用を拒否する。

## userinfo <!-- experimental:fapi2/resource.ts#userinfo -->

利用者の同意と scope に対応する情報だけを応答し、トークンの受取経路を Authorization ヘッダーに固定する。

## now <!-- experimental:fapi2/store.ts#now -->

NumericDate と保存期限を Unix 秒に統一する。

## createFapi2MemoryStore <!-- experimental:fapi2/store.ts#createFapi2MemoryStore -->

単一プロセスのテストでは検査と変更を同じ同期区間で完結させ、複数台の場合の永続化はストア契約に委ねる。

## storeKey <!-- experimental:fapi2/store.ts#storeKey -->

同じ保存先を使う発行者や異なる用途で、秘密値や JTI の衝突を避ける。

## firstUse <!-- experimental:fapi2/store.ts#firstUse -->

観測した証明を別リクエストで使えないよう、署名検証後に JTI を原子的に記録する。

## issue <!-- experimental:fapi2/store.ts#issue -->

予測不能な opaque 値を使って、ブラウザーやクライアントに内部の認可状態を露出しない。

## lookup <!-- experimental:fapi2/store.ts#lookup -->

ストアの期限切れ削除の遅延や認可全体の失効をすべての読出しに反映する。

## familyKey <!-- experimental:fapi2/store.ts#familyKey -->

コードの再使用に対する失効が別のクライアントの認可に及ばないようにする。

## registerFamily <!-- experimental:fapi2/store.ts#registerFamily -->

再使用時に消した有効性の印が遅れて完了した交換で復活しないよう、発行時に一度だけ置く。

## exchangeCode <!-- experimental:fapi2/token.ts#exchangeCode -->

交換を求めるクライアント、PKCE、戻り先と鍵を照合し、コードが再使用されたときは過去に発行したトークンも止める。

## refresh <!-- experimental:fapi2/token.ts#refresh -->

同一クライアントの再認証で新しい送信者鍵に移行できるようにし、更新トークンのローテーションは行わない。

## clientCredentials <!-- experimental:fapi2/token.ts#clientCredentials -->

サービスだけの認可から利用者の ID Token と更新トークンを発行しない。

## idToken <!-- experimental:fapi2/token.ts#idToken -->

認証した利用者と nonce を署名対象に含め、明示的に要求された属性のフィルタリングは core に揃える。

## createAccess <!-- experimental:fapi2/token.ts#createAccess -->

認可コード以外の grant でも送信者の束縛が必ず残るよう、保存の経路を一つにする。

## token <!-- experimental:fapi2/token.ts#token -->

許可した grant からだけ発行し、証明の検査に失敗しても未束縛のトークンに切り替えない。

## revoke <!-- experimental:fapi2/token.ts#revoke -->

別クライアントのトークンの存在を明かさず、更新トークンの失効は同じ認可から発行したトークンにも適用する。

## introspect <!-- experimental:fapi2/token.ts#introspect -->

RS が検証できる範囲を audience に限定し、JWT では active などの情報と署名応答の対象を別の階層に格納する。
