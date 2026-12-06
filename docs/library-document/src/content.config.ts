import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

// ライブラリの使い方のページだけを置く。対応の台帳は別のアプリ（apps/ledger）にある。
export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
};
