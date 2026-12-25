---
'@maronn-openid-connect/google-login': patch
---

README の、認可トランザクションの ID の渡し方の説明を、いまの生成コードに合わせた。生成コードは、ID を HttpOnly Cookie と URL の両方で渡し、両方が同じリクエストだけを受け付ける。
