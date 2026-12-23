import { z } from 'zod';

const HOSTS = [
  /^substackcdn\.com$/, /^opengraph\.githubassets\.com$/, /^media\d*\.dev\.to$/, /^cdn-images-1\.medium\.com$/, /^miro\.medium\.com$/,
  /(^|\.)tiktokcdn(-us|-eu)?\.com$/, /^media\.licdn\.com$/, /^pbs\.twimg\.com$/, /(^|\.)cdninstagram\.com$/, /^scontent[\w.-]*\.fbcdn\.net$/,
];

export function allowedImageUrl(value) {
  if (typeof value !== 'string' || value.length > 2000 || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    HOSTS.some((host) => host.test(url.hostname));
}

export const imageUrlSchema = z.string().refine(allowedImageUrl, 'Images must use a known platform CDN');
