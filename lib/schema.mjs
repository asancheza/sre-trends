import { z } from 'zod';

export const sourceIdSchema = z.enum(['youtube', 'x', 'hackernews']);
export const configSchema = z.object({
  topics: z.array(z.string().trim().min(2).max(64)).min(1).max(8),
  days: z.number().int().min(1).max(30),
  limitPerSource: z.number().int().min(1).max(50),
  sources: z.array(sourceIdSchema).min(1).max(3)
    .refine((sources) => new Set(sources).size === sources.length, 'Sources must be unique'),
});

const count = z.number().finite().nonnegative().nullable();
const safeUrl = z.string().url().refine((value) => {
  const url = new URL(value);
  return ['https:', 'http:'].includes(url.protocol);
}, 'Only HTTP(S) links are allowed');

export const itemSchema = z.object({
  id: z.string(),
  source: sourceIdSchema,
  title: z.string(),
  excerpt: z.string(),
  author: z.string(),
  url: safeUrl,
  discussionUrl: safeUrl,
  publishedAt: z.string().datetime(),
  collectedAt: z.string().datetime(),
  topics: z.array(z.string()),
  metrics: z.object({
    views: count,
    likes: count,
    comments: count,
    shares: count,
    points: count,
  }),
  score: z.number().min(0).max(100),
  rank: z.number().int().positive(),
  evidence: z.string(),
});

export const reportSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string().datetime(),
  windowDays: z.number().int().positive(),
  topics: z.array(z.string()),
  status: z.enum(['complete', 'partial', 'failed']),
  mode: z.enum(['live', 'demo']),
  ranking: z.string(),
  researchLinks: z.array(z.object({
    platform: z.string(),
    label: z.string(),
    url: safeUrl,
    note: z.string(),
  })).default([]),
  sources: z.array(z.object({
    id: sourceIdSchema,
    label: z.string(),
    status: z.enum(['ok', 'not_configured', 'error', 'disabled']),
    message: z.string(),
    count: z.number().int().nonnegative(),
    windowDays: z.number().int().positive(),
    requests: z.number().int().nonnegative(),
  })),
  items: z.array(itemSchema),
});
