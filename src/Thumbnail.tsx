import { useState } from 'react';

export function thumbnailUrl(item: { id: string; source: string; imageUrl?: string }) {
  return item.imageUrl || (item.source === 'youtube' && /^youtube:[\w-]{11}$/.test(item.id)
    ? `https://i.ytimg.com/vi/${item.id.slice(8)}/mqdefault.jpg` : undefined);
}

export default function Thumbnail({ src, className = 'thumbnail', children }: { src?: string; className?: string; children?: React.ReactNode }) {
  const [failed, setFailed] = useState('');
  return <span className={className} aria-hidden="true">
    {src && failed !== src ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} /> : children}
  </span>;
}
