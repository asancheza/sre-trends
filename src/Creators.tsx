import { ArrowUpRight, Search, Users } from 'lucide-react';
import { useState } from 'react';
import type { Creator, CreatorCollection } from './types';

export function CreatorVideos({ creator, excludeId }: { creator: Creator; excludeId?: string }) {
  const videos = creator.topVideos.filter((video) => video.id !== excludeId);
  return <div className="creator-videos">
    {videos.map((video) => <a key={video.id} href={video.url} target="_blank" rel="noreferrer">
      <strong>{video.title}<ArrowUpRight size={12} /></strong>
      <span>{video.viewsLabel}{video.publishedLabel ? ` · ${video.publishedLabel}` : ''}</span>
    </a>)}
    {!videos.length && <p>No other qualifying videos in this creator's collected top five.</p>}
  </div>;
}

export default function Creators({ creators, collection, demo, topicName, onOverview }: {
  creators: Creator[]; collection?: CreatorCollection; demo: boolean;
  topicName: (name: string) => string; onOverview: () => void;
}) {
  const [query, setQuery] = useState('');
  const filtered = creators.filter((creator) =>
    `${creator.name} ${creator.topics.join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="creators-page" aria-label="Creators">
    <div className="creators-toolbar">
      <div className="search-field"><Search size={15} /><input aria-label="Search creators" placeholder="Search creators or topics..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <span>{filtered.length} YouTube creator{filtered.length === 1 ? '' : 's'}</span>
    </div>
    <p className="creators-explanation">Channels with more than 1,000 verified public subscribers. Up to five qualifying videos from each channel's historical Popular tab, not a platform-wide viral ranking. Videos must also exceed 1,000 views.</p>
    {collection && <div className="creator-collection-state">
      <span>{collection.status === 'ok' ? 'Collection complete' : collection.status === 'partial' ? 'Partial creator collection' : 'Creator collection failed'} · {collection.checked} channel URLs checked</span>
      <button className="text-link" onClick={onOverview}>Collection details in Overview <ArrowUpRight size={12} /></button>
    </div>}
    {!filtered.length ? <div className="empty-state"><Users size={26} /><h3>{query ? 'No matching creators' : 'No verified creators yet'}</h3>
      <p>{demo ? 'Creator subscriber counts are not fabricated in demo mode.' : query ? 'Try another creator name or topic.' : 'Run browser discovery to collect public channel metadata. Hidden, ambiguous or insufficient subscriber counts are excluded.'}</p>
      {!demo && <button className="button secondary" onClick={onOverview}>Open collection status <ArrowUpRight size={13} /></button>}
    </div> : <div className="creators-grid">{filtered.map((creator) => <article className="creator-card" key={creator.id}>
      <div className="creator-heading"><span className="creator-avatar"><Users size={20} /></span><div>
        <h2><a href={`${creator.url}/videos`} target="_blank" rel="noreferrer">{creator.name}<ArrowUpRight size={14} /></a></h2>
        <p>{creator.subscriberLabel}</p>
      </div></div>
      <div className="creator-topics">{creator.topics.slice(0, 3).map((topic) => <span className="topic-tag" key={topic}>{topicName(topic)}</span>)}{creator.topics.length > 3 && <span title={creator.topics.map(topicName).join(', ')}>+{creator.topics.length - 3}</span>}</div>
      <h3>Top five · YouTube Popular</h3>
      <CreatorVideos creator={creator} />
      <p className="creator-footnote">Public display counts may be rounded. Popularity across this creator's history is not proof of growth or relevance to every tracked topic.</p>
    </article>)}</div>}
  </section>;
}
