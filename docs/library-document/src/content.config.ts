import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

// ライブラリの使い方のページだけを置く。
export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
};
