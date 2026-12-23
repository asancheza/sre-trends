import type { z } from 'zod';
import { reportSchema, itemSchema } from '../lib/schema.mjs';
import { creatorSchema, creatorCollectionSchema } from '../lib/creator-schema.mjs';

export type Report = z.infer<typeof reportSchema>;
export type Item = z.infer<typeof itemSchema>;
export type Source = Item['source'];
export type Creator = z.infer<typeof creatorSchema>;
export type CreatorCollection = z.infer<typeof creatorCollectionSchema>;
export type View = 'overview' | 'discover' | 'working' | 'creators' | 'saved' | 'weekly' | 'ads' | 'sources';
