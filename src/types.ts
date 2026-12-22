import type { z } from 'zod';
import { reportSchema, itemSchema } from '../lib/schema.mjs';

export type Report = z.infer<typeof reportSchema>;
export type Item = z.infer<typeof itemSchema>;
export type Source = Item['source'];
export type View = 'overview' | 'discover' | 'saved' | 'weekly' | 'ads' | 'sources';
