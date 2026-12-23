import { z } from 'zod';

export const creatorIdSchema = z.string().regex(/^UC[\w-]{22}$/);
export const youtubeChannelUrlSchema = z.string().url().refine((value) => {
  const url = new URL(value);
  return url.protocol === 'https:' && ['www.youtube.com', 'youtube.com'].includes(url.hostname) &&
    !url.username && !url.password && !url.port && !url.search && !url.hash &&
    /^\/(?:@[\w.-]{1,100}|channel\/UC[\w-]{22})(?:\/videos)?\/?$/.test(url.pathname);
}, 'Use a public YouTube channel or handle URL');

const creatorVideoSchema = z.object({
  id: z.string().regex(/^youtube:[\w-]{11}$/),
  title: z.string().min(1).max(2000),
  url: z.string().url(),
  viewsLabel: z.string().min(1).max(100),
  viewsLowerBound: z.number().int().min(1001),
  publishedLabel: z.string().max(200).nullable(),
}).refine((video) => video.url === `https://www.youtube.com/watch?v=${video.id.slice(8)}`,
  'Creator videos must use their canonical YouTube URL');

export const avatarUrlSchema = z.string().url().max(2000).regex(/^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//);

export const creatorSchema = z.object({
  id: creatorIdSchema,
  name: z.string().min(1).max(200),
  url: youtubeChannelUrlSchema,
  avatarUrl: avatarUrlSchema.optional(),
  subscriberLabel: z.string().min(1).max(200),
  subscribersLowerBound: z.number().int().min(1001),
  medianViews: z.number().int().positive().optional(),
  topVideos: z.array(creatorVideoSchema).min(1).max(5),
  sourceVideoIds: z.array(z.string().regex(/^youtube:[\w-]{11}$/)).max(200),
  topics: z.array(z.string().min(2).max(64)).max(24),
  collectedAt: z.string().datetime(),
  method: z.literal('chromium'),
  basis: z.literal('youtube-popular'),
}).refine((creator) => creator.url === `https://www.youtube.com/channel/${creator.id}`,
  'Creator URLs must match their channel ID');

const channelMessage = z.object({
  url: youtubeChannelUrlSchema,
  message: z.string().min(1).max(1000),
});

export const creatorCollectionSchema = z.object({
  status: z.enum(['ok', 'partial', 'error']),
  checked: z.number().int().min(0).max(100),
  limit: z.number().int().min(1).max(100),
  message: z.string().max(2000),
  errors: z.array(channelMessage).max(100),
  skipped: z.array(channelMessage).max(100),
});
