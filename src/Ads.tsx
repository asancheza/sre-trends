import { useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import type { ManualReport } from './ManualDiscovery';
import Thumbnail from './Thumbnail';

const libraryNames = { meta: 'Meta', linkedin: 'LinkedIn' };

function AdCard({ ad }: { ad: ManualReport['ads'][number] }) {
  const [expanded, setExpanded] = useState(false);
  const long = ad.text.length > 200 || ad.text.split('\n').length > 4;
  return <article className="ad-card">
    <a href={ad.url} target="_blank" rel="noreferrer" aria-label={`Open ${ad.advertiser} ad in the library`}>
      <Thumbnail src={ad.imageUrl} className="ad-image"><span>{ad.advertiser.slice(0, 1).toUpperCase()}</span></Thumbnail>
    </a>
    <div className="ad-body">
      <a className="ad-title" href={ad.url} target="_blank" rel="noreferrer">{ad.advertiser}<ArrowUpRight size={13} /></a>
      {ad.reach && <b className="ad-reach">{ad.reach.metric === 'reach' ? `${ad.reach.label} people reached in the EU` : `${ad.reach.label} impressions`}</b>}
      <p className={expanded ? 'ad-text expanded' : 'ad-text'}>{ad.text || 'No text exposed. Open the library record to see the creative.'}</p>
      {long && <button type="button" className="ad-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Full copy'}</button>}
      {ad.link && <a className="ad-link" href={ad.link.url} target="_blank" rel="noreferrer">
        <strong>{ad.link.title}</strong>
        {ad.link.description && <span>{ad.link.description}</span>}
        <small>{new URL(ad.link.url).hostname}{ad.cta ? ` · ${ad.cta}` : ''}</small>
      </a>}
      {ad.audience && <ul className="ad-audience">{ad.audience.map((line) => <li key={line}>{line}</li>)}</ul>}
      <small>{libraryNames[ad.library]}{ad.format ? ` · ${ad.format}` : ''}{ad.startedLabel ? ` · running since ${ad.startedLabel}` : ''}{ad.paidBy && ad.paidBy !== ad.advertiser ? ` · paid by ${ad.paidBy}` : ''} · {ad.topics.join(', ')}</small>
    </div>
  </article>;
}

export default function AdFeed({ ads, collection }: { ads: ManualReport['ads']; collection?: ManualReport['adCollection'] }) {
  const [library, setLibrary] = useState<'all' | keyof typeof libraryNames>('all');
  const [keyword, setKeyword] = useState('all');
  const [query, setQuery] = useState('');
  const keywords = [...new Set(ads.flatMap((ad) => ad.topics))];
  const shown = ads.filter((ad) => (library === 'all' || ad.library === library) &&
    (keyword === 'all' || ad.topics.includes(keyword)) &&
    `${ad.advertiser} ${ad.text} ${ad.link?.title || ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (b.reach?.min ?? -1) - (a.reach?.min ?? -1));

  if (!ads.length) return <p className="ads-note">No ads in the current snapshot. {collection?.message || 'Run the browser discovery workflow to sample the public libraries.'} Search the official libraries below.</p>;
  return <section aria-label="Collected ads">
    <div className="creators-toolbar">
      <div className="search-field"><Search size={15} /><input aria-label="Search ads" placeholder="Search advertisers or copy..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <label className="creators-sort">Library<select value={library} onChange={(event) => setLibrary(event.target.value as typeof library)}><option value="all">All</option><option value="meta">Meta</option><option value="linkedin">LinkedIn</option></select></label>
      <label className="creators-sort">Keyword<select value={keyword} onChange={(event) => setKeyword(event.target.value)}><option value="all">All</option>{keywords.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
      <span>{shown.length} ads</span>
    </div>
    <p className="creators-explanation">{collection?.message}</p>
    <div className="ads-grid">{shown.map((ad) => <AdCard key={ad.id} ad={ad} />)}</div>
  </section>;
}
