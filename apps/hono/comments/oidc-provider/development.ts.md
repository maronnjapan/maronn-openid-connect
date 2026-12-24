## registerDevelopmentUsers

未登録の開発用ユーザーをデータベースに登録する。

開発用のユーザー（`testuser` と `otheruser`）のうち、まだ登録されていないものを `registerUser()` で登録する。
`registerUser()` は PBKDF2 でパスワードのハッシュを作り、CPU の時間がかかるので、登録済みのユーザーは登録し直さずにそのまま残す。
