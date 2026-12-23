import { z } from 'zod';
import { imageUrlSchema } from './image-url.mjs';

const AD_URLS = {
  meta: (id) => `https://www.facebook.com/ads/library/?id=${id}`,
  linkedin: (id) => `https://www.linkedin.com/ad-library/detail/${id}`,
};

export const adLibrarySchema = z.enum(['meta', 'linkedin']);
export const adUrl = (library, id) => AD_URLS[library](id);

export const adSchema = z.object({
  id: z.string().regex(/^(meta|linkedin):\d{5,25}$/),
  library: adLibrarySchema,
  advertiser: z.string().min(1).max(200),
  text: z.string().max(2000),
  link: z.object({
    url: z.string().url().max(1000).regex(/^https?:\/\//),
    title: z.string().max(200),
    description: z.string().max(300).optional(),
  }).optional(),
  cta: z.string().max(30).optional(),
  format: z.string().max(40).optional(),
  paidBy: z.string().max(200).optional(),
  audience: z.array(z.string().max(200)).max(6).optional(),
  startedLabel: z.string().max(60).nullable(),
  url: z.string().url(),
  imageUrl: imageUrlSchema.optional(),
  reach: z.object({
    metric: z.enum(['reach', 'impressions']),
    label: z.string().max(40),
    min: z.number().int().nonnegative(),
  }).optional(),
  topics: z.array(z.string().min(2).max(64)).max(24),
  collectedAt: z.string().datetime(),
}).refine((ad) => ad.id.startsWith(`${ad.library}:`) && ad.url === adUrl(ad.library, ad.id.split(':')[1]),
  'Ad links must point to the matching library record');

export const adCollectionSchema = z.object({
  status: z.enum(['ok', 'partial', 'error']),
  message: z.string().max(2000),
});
