import { useState } from 'react';

export function thumbnailUrl(item: { id: string; source: string; imageUrl?: string }) {
  return item.imageUrl || (item.source === 'youtube' && /^youtube:[\w-]{11}$/.test(item.id)
    ? `https://i.ytimg.com/vi/${item.id.slice(8)}/mqdefault.jpg` : undefined);
}

export function playerUrl(item: { id: string; source: string }) {
  const [, youtube] = item.id.match(/^youtube:([\w-]{11})$/) || [];
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube}?cc_load_policy=1`;
  const [, tiktok] = item.id.match(/^tiktok:(\d+)$/) || [];
  if (tiktok) return `https://www.tiktok.com/player/v1/${tiktok}`;
  const [, reel] = item.id.match(/^instagram:([\w-]+)$/) || [];
  if (reel) return `https://www.instagram.com/reel/${reel}/embed/`;
}

export default function Thumbnail({ src, className = 'thumbnail', children }: { src?: string; className?: string; children?: React.ReactNode }) {
  const [failed, setFailed] = useState('');
  return <span className={className} aria-hidden="true">
    {src && failed !== src ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} /> : children}
  </span>;
}
