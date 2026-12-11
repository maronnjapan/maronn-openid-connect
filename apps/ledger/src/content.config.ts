import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

/**
 * 対応の台帳の記録が持つ欄。対応の記録は src/content/docs/<対応>/index.md、実装方針の記録は
 * <対応>/<方針>/index.md、ケースの記録は <対応>/<方針>/<ケース>.md に置く。記録でないページ（台帳の読み方）は持たない。
 * 対応だけが持つ欄は started、実装方針とケースが持つ欄は focus、ケースだけが持つ欄は assessment、specs、tests、
 * untested_reason、conformance である。
 * 欄どうしの決まり（選ぶ必要があるケースは合意してから実装する、など）は scripts/lint-ledger.mjs が確かめる。
 */
const ledger = z.object({
  status: z.enum(['proposed', 'discussing', 'agreed', 'implemented']).optional(),
  // 対応を始めた日。台帳より前からある振る舞いを後から記録した対応では、記録した日。
  started: z.coerce.date().optional(),
  assessment: z.enum(['spec-defined', 'needs-choice']).optional(),
  specs: z.array(z.string()).optional(),
  // 対応の「全体像」の図の箱のうち、このページが扱う箱の id。ページの図は、その箱に色を付けて出す（ledger-markdown.mjs）。
  focus: z.array(z.string()).optional(),
  agreed: z
    .object({
      on: z.coerce.date(),
      how: z.enum(['individual', 'bulk']),
      where: z.enum(['chat', 'board']),
      // before: 合意してから実装した。after: 実装した後に人が確かめた（対応の記録、仕様どおりのケース、台帳より前からある振る舞い）。
      timing: z.enum(['before', 'after']),
      chose: z.string().optional(),
    })
    .optional(),
  tests: z.array(z.string()).optional(),
  untested_reason: z.string().optional(),
  conformance: z.array(z.string()).optional(),
  prs: z.array(z.number().int().positive()).optional(),
});

export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema({ extend: ledger }) }),
};
