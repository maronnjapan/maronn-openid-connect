/**
 * 各ページの `<head>` に、同じページの Markdown の URL を足す。
 *
 * ページの URL を受け取った AI やツールが、`<link rel="alternate" type="text/markdown">` から Markdown を見つけられる。
 * トップページは Markdown を公開していないので、目次の llms.txt を指す。
 */
import { defineRouteMiddleware } from '@astrojs/starlight/route-data';
import { rootUrlOf } from './lib/markdown-pages';

export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
  const rootUrl = rootUrlOf();
  const slug = route.id.replace(/\/+$/, '');
  const [type, href] = slug === '' || slug === 'index' ? ['text/plain', `${rootUrl}/llms.txt`] : ['text/markdown', `${rootUrl}/${slug}.md`];
  route.head.push({ tag: 'link', attrs: { rel: 'alternate', type, href } });
});
