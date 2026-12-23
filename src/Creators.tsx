import { ArrowUpRight, Menu, Search, Users } from 'lucide-react';
import { useState } from 'react';
import type { Creator, CreatorCollection } from './types';

export function CreatorVideos({ creator, excludeId, limit }: { creator: Creator; excludeId?: string; limit?: number }) {
  const videos = creator.topVideos.filter((video) => video.id !== excludeId).slice(0, limit);
  return <div className="creator-videos">
    {videos.map((video) => <a key={video.id} href={video.url} target="_blank" rel="noreferrer">
      <img src={`https://i.ytimg.com/vi/${video.id.slice(8)}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" />
      <div>
        <strong>{video.title}</strong>
        <span>{video.viewsLabel}{video.publishedLabel ? ` · ${video.publishedLabel}` : ''}</span>
      </div>
    </a>)}
    {!videos.length && <p>No other qualifying videos in this creator's collected top five.</p>}
  </div>;
}

const PREVIEW_VIDEOS = 3;
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

function CreatorCard({ creator, topicName }: { creator: Creator; topicName: (name: string) => string }) {
  const [expanded, setExpanded] = useState(false);
  const hidden = creator.topVideos.length - PREVIEW_VIDEOS;
  return <article className="creator-card">
    <div className="creator-heading">{creator.avatarUrl
      ? <img className="creator-avatar" src={creator.avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
      : <span className="creator-avatar" aria-hidden="true">{creator.name.trim().charAt(0).toUpperCase()}</span>}<div>
      <h2><a href={`${creator.url}/videos`} target="_blank" rel="noreferrer">{creator.name}<ArrowUpRight size={13} /></a></h2>
      <p>{creator.subscriberLabel}{creator.medianViews ? ` · typical recent video ${compact.format(creator.medianViews)} views` : ''}</p>
    </div></div>
    <div className="creator-topics">{creator.topics.slice(0, 2).map((topic) => <span className="topic-tag" key={topic}>{topicName(topic)}</span>)}{creator.topics.length > 2 && <span title={creator.topics.map(topicName).join(', ')}>+{creator.topics.length - 2}</span>}</div>
    <CreatorVideos creator={creator} limit={expanded ? undefined : PREVIEW_VIDEOS} />
    {hidden > 0 && <button className="text-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : `Show ${hidden} more`}</button>}
  </article>;
}

export default function Creators({ creators, collection, demo, topicName, onOverview, onMenu }: {
  creators: Creator[]; collection?: CreatorCollection; demo: boolean;
  topicName: (name: string) => string; onOverview: () => void; onMenu: () => void;
}) {
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('all');
  const [sort, setSort] = useState('subscribers');
  const topics = [...new Set(creators.flatMap((creator) => creator.topics))]
    .sort((a, b) => topicName(a).localeCompare(topicName(b)));
  const activeTopic = topics.includes(topic) ? topic : 'all';
  const topViews = (creator: Creator) => Math.max(...creator.topVideos.map((video) => video.viewsLowerBound));
  const filtered = creators.filter((creator) => (activeTopic === 'all' || creator.topics.includes(activeTopic)) &&
    `${creator.name} ${creator.topics.map(topicName).join(' ')} ${creator.topVideos.map((video) => video.title).join(' ')}`
      .toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name)
      : sort === 'views' ? topViews(b) - topViews(a) : b.subscribersLowerBound - a.subscribersLowerBound);
  return <section className="creators-page" aria-label="Creators">
    <div className="creators-toolbar">
      <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={onMenu}><Menu size={18} /></button>
      <div className="search-field"><Search size={15} /><input aria-label="Search creators" placeholder="Search creators, videos or topics..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <label className="creators-sort">Sort by<select value={sort} onChange={(event) => setSort(event.target.value)}>
        <option value="subscribers">Subscribers</option><option value="views">Most-viewed video</option><option value="name">Name</option>
      </select></label>
      <span>{filtered.length} YouTube creator{filtered.length === 1 ? '' : 's'}</span>
    </div>
    {topics.length > 0 && <div className="topic-filters creator-filters" aria-label="Filter creators by topic">
      <button className={activeTopic === 'all' ? 'selected' : ''} onClick={() => setTopic('all')}>All topics</button>
      {topics.map((name) => <button className={activeTopic === name ? 'selected' : ''} key={name} onClick={() => setTopic(name)}>{topicName(name)}</button>)}
    </div>}
    {!filtered.length ? <div className="empty-state"><Users size={26} /><h3>{creators.length ? 'No matching creators' : 'No verified creators yet'}</h3>
      <p>{demo ? 'Creator subscriber counts are not fabricated in demo mode.' : creators.length ? 'Try another creator name or topic.' : 'Run browser discovery to collect public channel metadata. Hidden, ambiguous or insufficient subscriber counts are excluded.'}</p>
      {!demo && !creators.length && <button className="button secondary" onClick={onOverview}>Open collection status <ArrowUpRight size={13} /></button>}
    </div> : <div className="creators-grid">{filtered.map((creator) => <CreatorCard creator={creator} topicName={topicName} key={creator.id} />)}</div>}
    <p className="creators-explanation">Channels with over 1,000 public subscribers, with videos over 1,000 views from their all-time Popular tab. Not a platform-wide ranking.{collection && <> {collection.status === 'ok' ? 'Collection complete' : collection.status === 'partial' ? 'Partial creator collection' : 'Creator collection failed'} · {collection.checked} channels checked. <button className="text-link" onClick={onOverview}>Details <ArrowUpRight size={12} /></button></>}</p>
  </section>;
}
