import { itemSchema } from './schema.mjs';
import { MIN_VIDEO_VIEWS, rankItems } from './ranking.mjs';
import { cleanTitle, isRelevant } from './relevance.mjs';

/** @param {import('zod').infer<typeof import('./schema.mjs').reportSchema> | null} report
 * @param {import('zod').infer<typeof import('./manual-schema.mjs').manualReportSchema> | null} browserReport */
export function mergeCollectedItems(report, browserReport) {
  const eligible = (item) => !['youtube', 'tiktok'].includes(item.source) ||
    (item.metrics.views !== null && item.metrics.views >= MIN_VIDEO_VIEWS);
  /** @template {{ title: string }} T @param {T} item @returns {T} */
  const clean = (item) => ({ ...item, title: cleanTitle(item.title) });
  const items = (report?.items || []).filter((item) => eligible(item) && isRelevant(item)).map(clean);
  if (!browserReport) return items;
  for (const source of browserReport.sources) {
    if (source.status === 'error' || items.some((item) => item.source === source.id)) continue;
    const fallback = browserReport.items.filter((item) => item.source === source.id && eligible(item) && isRelevant(item)).map((item) => ({
      ...clean(item), author: item.author || 'Unknown author', excerpt: '',
      discussionUrl: item.url, collectedAt: browserReport.generatedAt,
      topics: item.topics?.length ? item.topics : [browserReport.query], origin: source.method,
    }));
    items.push(...rankItems(fallback, 200).map((item) => itemSchema.parse({
      ...item, evidence: `${item.evidence} Collected from public pages (${source.method}). ${source.message}`,
    })));
  }
  return items;
}
