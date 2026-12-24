## renderDeviceVerificationPage

ユーザーコードの入力フォームを HTML で返す。

ビューは `deviceViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。

@spec RFC 8628 §3.3

## renderInvalidUserCode

入力フォームを、照合に失敗した旨を添えて 400 で返す。

入力欄には `userCode` を残し、失敗の文言には `INVALID_USER_CODE_MESSAGE` を使う。
文言は、未知のコード、期限切れのコード、使用済みのコードのどれでも同じで、理由を示さない。
区別できると、応答そのものからどのコードが存在するかがわかってしまうためである（RFC 8628 §5.1）。

@spec RFC 8628 §5.1

## renderDeviceLoginPage

デバイスフローのログインフォームを HTML で返す。

ビューは `deviceViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。

## renderDeviceApprovalPage

承認と拒否の画面を HTML で返す。

ビューは `deviceViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
既定のビューは、デバイスの表示と見比べられるよう、ユーザーコードをもう一度表示する（RFC 8628 §5.4）。

@spec RFC 8628 §5.4

## renderDeviceCompletedPage

デバイスに戻るよう伝える完了画面を HTML で返す。

ビューは `deviceViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。

## respond

ステップの結果に応じた画面で応答する。

結果の種類（`kind`）ごとに、次の画面を返す。
- `code_entry`: ユーザーコードの入力フォーム
- `invalid_user_code`: 照合に失敗した旨を添えた 400 の入力フォーム
- `error`: 結果のステータスコードの OP のエラーページ
- `session_required`: ログインし直すよう求める 401 のエラーページ
- `locked_out`: 試行回数が多すぎることを示す 429 のエラーページ
- `login`: ログインフォーム（結果の Cookie を設定する）
- `invalid_credentials`: エラーと残りの試行回数を添えたログインフォーム
- `approval`: 承認と拒否の画面（結果の Cookie を設定する）
- `completed`: 完了画面（結果の Cookie を設定する）

[^1]: レコードは拒否の状態になったので、デバイスは次のポーリングで `access_denied` を受け取る。

## showDeviceVerification

ユーザーコードの入力フォームを返す（`GET /device`）。

クエリに `user_code`（`verification_uri_complete`）があれば、入力欄にあらかじめ入れる。
フォームが送られるまで何も調べず、何も書き換えないので、この URL を開くだけでは、コードは使われず、有効かどうかも分からない。

@spec RFC 8628 §3.3.1

## submitUserCode

送られたユーザーコードを照合し、次の画面で応答する（`POST /device`）。

## signInDevice

送られたログインフォームで認証し、次の画面で応答する（`POST /device/login`）。

## decideDevice

送られた承認か拒否を記録し、完了画面で応答する（`POST /device/approve`）。
