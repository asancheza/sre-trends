import { z } from 'zod';
import { growthSchema, hookSchema } from './schema.mjs';
import { creatorIdSchema, creatorSchema, creatorCollectionSchema } from './creator-schema.mjs';
import { imageUrlSchema } from './image-url.mjs';
import { adSchema, adCollectionSchema } from './ad-schema.mjs';

export const manualSourceSchema = z.enum(['youtube', 'x', 'reddit', 'tiktok', 'substack', 'medium', 'instagram', 'threads', 'techcrunch', 'devto', 'github']);
const count = z.number().int().nonnegative().nullable();

export const manualItemSchema = z.object({
  id: z.string().min(1).max(200),
  source: manualSourceSchema,
  title: z.string().min(1).max(2000),
  author: z.string().max(200).nullable(),
  creatorId: creatorIdSchema.optional(),
  url: z.string().url(),
  publishedAt: z.string().datetime().nullable(),
  publishedLabel: z.string().max(200).nullable(),
  imageUrl: imageUrlSchema.optional(),
  topics: z.array(z.string().min(2).max(64)).max(24).optional(),
  growth: growthSchema.optional(),
  hook: hookSchema.optional(),
  metrics: z.object({
    views: count, likes: count, comments: count, shares: count,
    points: z.number().int().nullable(),
  }),
}).refine((item) => {
  const url = new URL(item.url);
  const hosts = {
    youtube: ['www.youtube.com', 'youtube.com'],
    reddit: ['www.reddit.com', 'reddit.com', 'news.google.com'],
    tiktok: ['www.tiktok.com', 'tiktok.com'],
    x: ['x.com'],
    instagram: ['www.instagram.com'],
    threads: ['www.threads.com'],
    techcrunch: ['techcrunch.com'],
    devto: ['dev.to'],
    github: ['github.com'],
  };
  return url.protocol === 'https:' && !url.username && !url.password &&
    // Substack and Medium publications use custom domains.
    !url.port && (!hosts[item.source] || hosts[item.source].includes(url.hostname));
}, 'Item links must use the matching platform HTTPS host');

export const manualReportSchema = z.object({
  version: z.literal(1),
  mode: z.literal('manual-discovery'),
  generatedAt: z.string().datetime(),
  query: z.string().min(1).max(600),
  minVideoViews: z.number().int().min(1001).default(1001),
  windowDays: z.number().int().min(1).max(30).nullable(),
  sources: z.array(z.object({
    id: manualSourceSchema,
    method: z.enum(['html', 'chromium', 'saved-html', 'rss', 'embed', 'api']),
    status: z.enum(['ok', 'partial', 'error']),
    message: z.string().max(2000),
    count: z.number().int().nonnegative(),
  })).min(1).max(manualSourceSchema.options.length),
  items: z.array(manualItemSchema).max(1000),
  creators: z.array(creatorSchema).max(100).default([]),
  creatorCollection: creatorCollectionSchema.optional(),
  ads: z.array(adSchema).max(200).default([]),
  adCollection: adCollectionSchema.optional(),
  hookCollection: z.object({ status: z.enum(['ok', 'partial', 'error']), message: z.string().max(2000) }).optional(),
});
