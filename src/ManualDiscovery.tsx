import { useId, useState } from 'react';
import { ArrowUpRight, FileUp, Globe2, Trash2 } from 'lucide-react';
import type { z } from 'zod';
import { manualReportSchema } from '../lib/manual-schema.mjs';
import { rankManualItems, redditPostFromAttributes } from '../lib/public-html.mjs';

export type ManualReport = z.infer<typeof manualReportSchema>;
const names = { youtube: 'YouTube', x: 'X', reddit: 'Reddit', tiktok: 'TikTok', substack: 'Substack', medium: 'Medium', instagram: 'Instagram', threads: 'Threads', techcrunch: 'TechCrunch', devto: 'dev.to', github: 'GitHub' };
const count = new Intl.NumberFormat('en');
const attributes = ['post-title', 'permalink', 'author', 'score', 'comment-count', 'created-timestamp', 'is-promoted'];

export function importManualContent(content: string): ManualReport {
  if (!content.trimStart().startsWith('<')) return manualReportSchema.parse(JSON.parse(content));
  const template = document.createElement('template');
  template.innerHTML = content;
  const posts = [...template.content.querySelectorAll('shreddit-post')]
    .map((post) => redditPostFromAttributes(Object.fromEntries(attributes.map((name) => [name, post.getAttribute(name)]))))
    .filter((post) => post !== null);
  if (!posts.length) throw new Error('No Reddit posts found. Save the fully loaded page as HTML, not a login or verification page.');
  const items = rankManualItems(posts, 50);
  return manualReportSchema.parse({
    version: 1, mode: 'manual-discovery', generatedAt: new Date().toISOString(),
    query: 'Saved Reddit HTML', windowDays: null, items,
    sources: [{
      id: 'reddit', method: 'saved-html', status: 'ok', count: items.length,
      message: 'Metadata from your saved page. Its capture time and freshness cannot be independently verified.',
    }],
  });
}

export default function ManualDiscovery({ report, onChange, published = false, publishedError = '', showItems = true }: {
  report: ManualReport | null; onChange: (report: ManualReport | null) => void;
  published?: boolean; publishedError?: string;
  showItems?: boolean;
}) {
  const inputId = useId();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [source, setSource] = useState('all');
  const items = report?.items.filter((item) => source === 'all' || item.source === source) || [];
  return <section className="manual-discovery" aria-label="Manual discovery">
    <div className="manual-heading">
      <div><h2><Globe2 size={16} />Collection status</h2><p>Public-page results appear in the normal platform feeds when API results are unavailable. Videos require more than 1,000 known views.</p></div>
      <span className="manual-badge">{published ? 'PUBLISHED COLLECTION' : 'MANUAL DISCOVERY'}</span>
    </div>
    <div className="manual-controls">
      <a className="button secondary" href="https://github.com/asancheza/sre-trends/actions/workflows/browser-discovery.yml" target="_blank" rel="noreferrer">Run scraper on GitHub <ArrowUpRight size={13} /></a>
      <label className="button secondary" htmlFor={inputId}><FileUp size={14} />{loading ? 'Reading file...' : 'Import JSON / Reddit HTML'}</label>
      <input id={inputId} className="manual-file-input" aria-label="Import discovery results" type="file" accept=".json,.html,.htm" disabled={loading} onChange={async (event) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        if (!file) return;
        setError('');
        setLoading(true);
        try {
          if (file.size > 5 * 1024 * 1024) throw new Error('Choose a file smaller than 5 MiB.');
          if (!/\.(json|html?)$/i.test(file.name)) throw new Error('Choose a JSON report or saved Reddit HTML file.');
          onChange(importManualContent(await file.text()));
          setSource('all');
        } catch (cause) {
          setError(`${cause instanceof Error ? cause.message : 'Import failed.'}${report ? ' The previous import is unchanged.' : ''}`);
        } finally { input.value = ''; setLoading(false); }
      }} />
      {report && !published && <button className="button secondary" onClick={() => { onChange(null); setError(''); setSource('all'); }}><Trash2 size={13} />Clear import</button>}
    </div>
    {error && <p className="manual-error" role="alert">{error}</p>}
    {publishedError && <p className="manual-error" role="status">{publishedError}</p>}
    {!report ? <p className="manual-help">Run the manual workflow to collect and publish results here automatically. You can also import its JSON or saved Reddit HTML for this browser session. Imported files are not uploaded or saved in browser storage.</p> : <>
      <p className="manual-help">{report.query} · Collected {new Date(report.generatedAt).toLocaleString('en')} · {report.items.length} {published ? 'published' : 'imported'} candidates. {published ? 'Refreshed daily; published snapshots are shown for up to 36 hours.' : 'Reloading clears this import.'} Ads keyword samples appear in Ad libraries; X is not supported by this scraper.</p>
      {report.adCollection && <div className="manual-source-status"><details><summary>Ad libraries · {report.ads.length} ads · {report.adCollection.status}</summary><p>{report.adCollection.message}</p></details></div>}
      <div className="manual-source-status">{report.sources.map((entry) => <details key={entry.id}><summary>{names[entry.id]} · {entry.status === 'error' ? 'Extraction failed' : `${entry.status === 'partial' ? 'Partial · ' : ''}${entry.count} items`} · {entry.method}</summary><p>{entry.message}</p></details>)}</div>
      {report.creatorCollection && <div className="manual-source-status"><details>
        <summary>Creators · {report.creators.length} channels · {report.creatorCollection.status}</summary>
        <p>{report.creatorCollection.message}</p>
        {report.creatorCollection.errors.map((entry) => <p key={entry.url}>Failed: <a href={entry.url} target="_blank" rel="noreferrer">{entry.url}</a> · {entry.message}</p>)}
        {report.creatorCollection.skipped.map((entry) => <p key={entry.url}>Excluded: <a href={entry.url} target="_blank" rel="noreferrer">{entry.url}</a> · {entry.message}</p>)}
      </details></div>}
      {showItems && <><div className="manual-filters" role="group" aria-label="Filter imported results">
        <button className={source === 'all' ? 'selected' : ''} onClick={() => setSource('all')}>All results</button>
        {report.sources.map((entry) => <button key={entry.id} className={source === entry.id ? 'selected' : ''} onClick={() => setSource(entry.id)}>{names[entry.id]}</button>)}
      </div>
      {!items.length && <p className="manual-help">No extracted items for this selection. Open the source status above for the failure reason.</p>}
      <div className="manual-items">{items.map((item) => <article className="manual-item" key={item.id}>
        <div className="manual-item-meta">{names[item.source]} · {item.author || 'Author unavailable'} · {item.publishedAt ? new Date(item.publishedAt).toLocaleDateString('en') : item.publishedLabel || 'Publish date unavailable'}</div>
        <a href={item.url} target="_blank" rel="noreferrer">{item.title}<ArrowUpRight size={13} /></a>
        <div className="manual-item-metrics">{Object.entries(item.metrics).filter(([, value]) => value !== null).map(([name, value]) => <span key={name}>{count.format(value!)} {name}</span>)}{Object.values(item.metrics).every((value) => value === null) && <span>Public metrics unavailable</span>}</div>
      </article>)}</div></>}
      <small className="manual-help">Imported data is not independently verified. Items are ordered within each source by available views or Reddit points (Substack, Medium, TechCrunch and Reddit index results by publish date), not conversions, growth or guaranteed virality. A requested time window is not verified for relative or missing dates; TikTok hashtags have no date filter and their dates are derived from video IDs.</small>
    </>}
  </section>;
}
