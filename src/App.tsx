import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownUp, ArrowLeft, ArrowRight, ArrowUpRight,
  AudioLines, Bookmark, Check, ChevronDown, CircleHelp,
  Command, Compass, Copy, Download, ExternalLink, FileText, Github,
  Globe2, Layers3, Menu, MessageCircle, MoreHorizontal, Radio,
  RefreshCw, Search, Settings2, ShieldCheck, Sparkles, Target, TrendingUp, Users, X, Zap,
} from 'lucide-react';
import { reportSchema } from '../lib/schema.mjs';
import { redditResearchLinks } from '../lib/research.mjs';
import { manualReportSchema } from '../lib/manual-schema.mjs';
import { mergeCollectedItems } from '../lib/merge-discovery.mjs';
import { createDemo } from './demo';
import Home from './Home';
import ManualDiscovery, { type ManualReport } from './ManualDiscovery';
import Creators, { CreatorVideos } from './Creators';
import Working from './Working';
import HnThread from './HnThread';
import AdFeed from './Ads';
import ScriptWriter from './ScriptWriter';
import Thumbnail, { playerUrl, thumbnailUrl } from './Thumbnail';
import { contentBrief, creatorFor, formatMultiplier, itemSignals, matchesCreatorSize, matchesSignal, relativeScores, titlePattern, weeklyStrategyBrief } from '../lib/insights.mjs';
import type { Item, Report, Source, View } from './types';

const sourceIds = ['youtube', 'x', 'hackernews', 'reddit', 'tiktok', 'instagram', 'threads', 'substack', 'medium', 'techcrunch', 'devto', 'github'] as const;
const sourceNames: Record<Source, string> = { youtube: 'YouTube', x: 'X', hackernews: 'Hacker News', reddit: 'Reddit', tiktok: 'TikTok', instagram: 'Instagram', threads: 'Threads', substack: 'Substack', medium: 'Medium', techcrunch: 'TechCrunch', devto: 'dev.to', github: 'GitHub' };
const topicNames: Record<string, string> = {
  'site reliability': 'Reliability', 'site reliability engineering': 'Site Reliability Engineering',
  kubernetes: 'Kubernetes', observability: 'Observability',
  'incident management': 'Incidents', 'platform engineering': 'Platform engineering',
  'cloud costs': 'Cloud costs', opentelemetry: 'OpenTelemetry',
  'cloud engineering': 'Cloud engineering', cybersecurity: 'Cybersecurity', 'ai engineering': 'AI engineering', 'llm engineering': 'LLM engineering',
  'software engineer career': 'Developer careers', 'staff engineer career': 'Staff engineering',
  'system design interview': 'System design interviews',
  'sre tools': 'SRE tools', 'devops tools': 'DevOps tools',
  'kubernetes troubleshooting': 'Kubernetes troubleshooting',
  'terraform tutorial': 'Terraform tutorials', 'opentelemetry tutorial': 'OpenTelemetry tutorials',
  cncf: 'CNCF', kubecon: 'KubeCon',
  devsecops: 'DevSecOps', devops: 'DevOps',
};
const number = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const displayCount = (value: number | null) => value === null ? '—' : number.format(value);
const displayDate = (date: string | null) => date ? new Date(date).toLocaleDateString('en', { month: 'short', day: 'numeric' }) : 'Date unavailable';
function age(date: string | null, label?: string | null) {
  if (!date) return label || 'Date unavailable';
  const hours = Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 3_600_000));
  return hours < 1 ? 'Just now' : hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

function SourceIcon({ source, small = false }: { source: Source; small?: boolean }) {
  return <span aria-label={sourceNames[source]} className={`source-icon ${source} ${small ? 'small' : ''}`}>
    {source === 'youtube' ? <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.5 7.1a2.8 2.8 0 0 0-2-2C17.8 4.6 12 4.6 12 4.6s-5.8 0-7.5.5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .5 4.9 2.8 2.8 0 0 0 2 2c1.7.5 7.5.5 7.5.5s5.8 0 7.5-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.5-4.9ZM10 15.2V8.8l5.5 3.2-5.5 3.2Z"/></svg> : source === 'x' ? '𝕏' : source === 'reddit' ? <MessageCircle size={14} /> : source === 'tiktok' ? '♪' : source === 'substack' ? 'S' : source === 'medium' ? 'M' : source === 'instagram' ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/></svg> : source === 'threads' ? '@' : source === 'techcrunch' ? 'TC' : source === 'devto' ? 'DEV' : source === 'github' ? 'GH' : 'Y'}
  </span>;
}

function App() {
  const [live, setLive] = useState<Report | null>(null);
  const [demo, setDemo] = useState(false);
  const demoReport = useMemo(createDemo, []);
  const report = demo ? demoReport : live;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [view, setView] = useState<View>(() => {
    const route = location.hash.split('/')[2];
    return route === 'overview' || route === 'working' || route === 'creators' || route === 'weekly' || route === 'ads' || route === 'sources' || route === 'saved' ? route : 'discover';
  });
  const [platform, setPlatform] = useState<Source | 'all'>('all');
  const [topic, setTopic] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('viral');
  const [signal, setSignal] = useState('all');
  const [size, setSize] = useState('all');
  const [selected, setSelected] = useState<Item | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState('');
  const [saved, setSaved] = useState<Item[]>([]);
  const [manualReport, setManualReport] = useState<ManualReport | null>(null);
  const [publishedManual, setPublishedManual] = useState<ManualReport | null>(null);
  const [manualError, setManualError] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('sre-trends:saved');
      if (!stored) return;
      const parsed: unknown = JSON.parse(stored);
      setSaved(reportSchema.shape.items.parse(parsed));
    } catch {
      setToast('Saved items could not be read. You can still browse the feed.');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetch(`${import.meta.env.BASE_URL}data/latest.json`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Report unavailable (HTTP ${response.status}). Run npm run collect first.`);
        const parsed = reportSchema.safeParse(await response.json());
        if (!parsed.success) throw new Error('The collected report has an invalid format.');
        return parsed.data;
      })
      .then(setLive)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load the report.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    let expires: ReturnType<typeof setTimeout> | undefined;
    setManualError('');
    fetch(`${import.meta.env.BASE_URL}data/manual-latest.json`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`Manual collection unavailable (HTTP ${response.status}).`);
        const snapshot = manualReportSchema.parse(await response.json());
        const remaining = Date.parse(snapshot.generatedAt) + 36 * 3_600_000 - Date.now();
        if (remaining <= 0) throw new Error('The published browser collection has expired. Run the manual workflow to refresh it.');
        if (remaining > 36 * 3_600_000 + 300_000) throw new Error('The browser collection timestamp is in the future.');
        expires = setTimeout(() => {
          setPublishedManual(null);
          setManualError('The published browser collection has expired. Run the manual workflow to refresh it.');
        }, remaining);
        return snapshot;
      })
      .then(setPublishedManual)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setPublishedManual(null);
          setManualError(cause instanceof Error ? cause.message : 'Manual collection could not be loaded.');
        }
      });
    return () => { controller.abort(); clearTimeout(expires); };
  }, [reload]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusSearch();
      }
      if (event.key === 'Escape') { setSelected(null); setMobileNav(false); }
      if (event.key === 'Tab' && selected && detailRef.current) {
        const elements = detailRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select');
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected, view]);

  useEffect(() => {
    if (selected) {
      lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      detailRef.current?.querySelector('button')?.focus();
    } else {
      lastFocus.current?.focus();
    }
  }, [selected]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(timeout);
  }, [toast]);

  function navigate(next: View) {
    setView(next); setMobileNav(false); setQuery(''); setTopic('all'); setPlatform('all'); setSignal('all'); setSize('all');
    window.scrollTo(0, 0);
  }
  function focusSearch() {
    if (view !== 'discover' && view !== 'saved') navigate('discover');
    requestAnimationFrame(() => searchRef.current?.focus());
  }
  function toggleSaved(item: Item) {
    const next = saved.some((entry) => entry.id === item.id)
      ? saved.filter((entry) => entry.id !== item.id) : [...saved, item];
    try {
      localStorage.setItem('sre-trends:saved', JSON.stringify(next));
      setSaved(next);
      setToast(next.length > saved.length ? 'Added to your reading list' : 'Removed from your reading list');
    } catch {
      setToast('Your browser could not save this item. Check available storage.');
    }
  }
  function download() {
    if (!report) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...report, browserCollection: browserReport }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `sre-trends-${report.mode}-${report.generatedAt.slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function copyBrief(item: Item) {
    const brief = contentBrief(item, creators);
    try {
      await navigator.clipboard.writeText(brief);
      setToast('AI prompt copied. No AI generation was performed.');
    } catch {
      setToast('Clipboard access failed. Open the source to create a brief manually.');
    }
  }

  async function copyTranscriptCommand(videoId: string) {
    const command = `npm run transcript -- "https://www.youtube.com/watch?v=${videoId}"`;
    try {
      await navigator.clipboard.writeText(command);
      setToast('Command copied. Run it in a terminal inside the sre-trends folder.');
    } catch {
      setToast(`Clipboard access failed. Run: ${command}`);
    }
  }

  async function copyStrategy() {
    try {
      await navigator.clipboard.writeText(weeklyStrategyBrief(collected, creators));
      setToast('Strategist prompt copied. Paste it into your AI assistant.');
    } catch {
      setToast('Clipboard access failed. Use the weekly_strategy MCP tool instead.');
    }
  }

  const browserReport = demo ? null : manualReport || publishedManual;
  const creators = browserReport?.creators || [];
  const selectedCreator = selected ? creatorFor(selected, creators) : undefined;
  const selectedSignals = selected ? itemSignals(selected, creators) : undefined;
  const collected = useMemo(() => mergeCollectedItems(report, browserReport), [report, browserReport]);
  const signals = useMemo(() => new Map([...collected, ...saved].map((item) => [item.id, itemSignals(item, creators)])), [collected, saved, creators]);
  const scores = useMemo(() => relativeScores([...new Map([...saved, ...collected].map((item) => [item.id, item])).values()]), [collected, saved]);
  const topics = useMemo(() => [...new Set([...(report?.topics || []), ...collected.flatMap((item) => item.topics)])], [report, collected]);
  const facetItems = useMemo(() => (view === 'saved' ? saved : collected)
    .filter((item) => platform === 'all' || item.source === platform), [view, saved, collected, platform]);
  const filterTopics = useMemo(() => [...new Set(facetItems.flatMap((item) => item.topics))], [facetItems]);
  useEffect(() => {
    if (topic !== 'all' && !filterTopics.includes(topic)) setTopic('all');
  }, [topic, filterTopics]);
  const filtered = useMemo(() => {
    const value = (item: Item) => (sort === 'viral' ? scores.get(item.id)
      : sort === 'rising' ? item.growth?.perDay
      : sort === 'outlier' ? signals.get(item.id)?.outlier : signals.get(item.id)?.velocity) ?? -1;
    return facetItems.filter((item) =>
      (topic === 'all' || item.topics.includes(topic)) &&
      matchesSignal(item, signal, signals.get(item.id), scores.get(item.id) ?? 0) &&
      matchesCreatorSize(size, signals.get(item.id)?.creator) &&
      `${item.title} ${item.author} ${item.topics.join(' ')}`.toLowerCase().includes(query.toLowerCase()),
    ).toSorted((a, b) => sort === 'newest' ? (b.publishedAt || '').localeCompare(a.publishedAt || '')
      : (sort === 'score' ? 0 : value(b) - value(a)) ||
        b.score - a.score || a.rank - b.rank || (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  }, [facetItems, signals, scores, topic, signal, size, query, sort]);
  const topicCounts = useMemo(() => topics.map((name) => ({
    name, count: collected.filter((item) => item.topics.includes(name)).length,
  })).toSorted((a, b) => b.count - a.count), [topics, collected]);
  const connected = report?.sources.filter((source) => source.status === 'ok').length || 0;
  const available = new Set(collected.map((item) => item.source)).size;
  const sourceSummaries = sourceIds.map((id) => {
    const api = report?.sources.find((entry) => entry.id === id);
    const browser = browserReport?.sources.find((entry) => entry.id === id);
    const entries = collected.filter((item) => item.source === id);
    return {
      id, label: sourceNames[id], count: entries.length,
      enabled: !!api || !!browser,
      message: entries.some((item) => item.origin) ? browser?.message : api?.message || browser?.message,
    };
  }).filter((entry) => entry.enabled);
  const savedIds = new Set(saved.map((item) => item.id));
  const stale = report && Date.now() - Date.parse(report.generatedAt) > 8 * 86_400_000;
  const latestCollection = [report?.generatedAt, browserReport?.generatedAt]
    .filter((date): date is string => !!date).toSorted((a, b) => Date.parse(b) - Date.parse(a))[0];
  const pageTitle = { overview: 'Overview', discover: 'Discover', working: 'What’s working', creators: 'Creators', saved: 'Reading list', weekly: 'Weekly digest', ads: 'Ad libraries', sources: 'Sources & setup' }[view];
  const compact = view !== 'overview' && view !== 'sources';

  return <div className="app-shell">
    {mobileNav && <button className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
    <aside className={`sidebar ${mobileNav ? 'is-open' : ''}`}>
      <button className="workspace" onClick={() => navigate('discover')} aria-label="sre-trends home">
        <span className="brand-mark"><AudioLines size={19} /></span>
        <span>sre-trends<span className="workspace-label">Your signal, curated.</span></span>
        <ChevronDown size={14} className="muted" />
      </button>
      <button className="sidebar-search" onClick={focusSearch}>
        <Search size={15} /><span>Find a signal...</span><kbd>⌘ K</kbd>
      </button>
      <div className="nav-caption">WORKSPACE</div>
      <nav aria-label="Main navigation">
        <NavButton active={view === 'overview'} onClick={() => navigate('overview')} icon={<Activity size={17} />} label="Overview" />
        <NavButton active={view === 'discover'} onClick={() => navigate('discover')} icon={<Compass size={17} />} label="Discover" count={collected.length} />
        <NavButton active={view === 'working'} onClick={() => navigate('working')} icon={<TrendingUp size={17} />} label="What’s working" badge="NEW" />
        <NavButton active={view === 'creators'} onClick={() => navigate('creators')} icon={<Users size={17} />} label="Creators" count={creators.length} />
        <NavButton active={view === 'saved'} onClick={() => navigate('saved')} icon={<Bookmark size={16} />} label="Reading list" count={saved.length} />
        <NavButton active={view === 'weekly'} onClick={() => navigate('weekly')} icon={<FileText size={16} />} label="Weekly digest" badge="W" />
        <NavButton active={view === 'ads'} onClick={() => navigate('ads')} icon={<Target size={17} />} label="Ad libraries" badge="NEW" />
      </nav>
      <div className="nav-caption sources-caption">YOUR SOURCES <span>{available}/{sourceIds.length}</span></div>
      <div className="sidebar-sources">
        {sourceIds.map((source) => <button key={source} onClick={() => { navigate('discover'); setPlatform(source); }}>
          <SourceIcon source={source} small /><span>{sourceNames[source]}</span>
          <span className={`status-dot ${collected.some((item) => item.source === source) ? 'green' : ''}`} />
        </button>)}
        <button className="connect-source" onClick={() => navigate('sources')}><span className="plus">+</span> Manage sources</button>
      </div>
      <div className="sidebar-bottom">
        <div className="automation-card">
          <span className="automation-icon"><Zap size={15} /></span>
          <strong>A little less scrolling.</strong>
          <p>Your weekly signal, collected<br />with GitHub Actions.</p>
          <button onClick={() => navigate('weekly')}>Explore the digest <ArrowUpRight size={13} /></button>
        </div>
        <button className="bottom-link" onClick={() => navigate('sources')}><Settings2 size={16} /> Settings & connections</button>
        <a className="bottom-link" href="https://github.com/asancheza/sre-trends" target="_blank" rel="noreferrer"><Github size={16} /> View on GitHub <ArrowUpRight size={12} /></a>
        <a className="bottom-link" href="#"><ArrowLeft size={15} /> Project home</a>
        <div className="profile"><span className="avatar">A</span><div><strong>asancheza</strong><small>Personal workspace</small></div><span className="profile-dot" /></div>
      </div>
    </aside>

    <div className="main-shell">
      {!compact && <header className="topbar">
        <div className="page-context"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNav(true)}><Menu size={18} /></button><strong>{pageTitle}</strong></div>
        <div className="top-actions">
          <span className={`connection-label ${demo ? 'demo-label' : ''}`}><span className="status-dot green" />{demo ? 'Demo workspace' : loading ? 'Loading report' : 'Collected snapshot'}</span>
          <button className="icon-button" aria-label="Reload collected report" title="Reload the snapshot, not the source APIs" disabled={loading} onClick={() => setReload((value) => value + 1)}><RefreshCw size={15} className={loading ? 'spin' : ''} /></button>
          <span className="top-divider" />
          <button className={`mode-toggle ${demo ? 'active' : ''}`} onClick={() => { setDemo(!demo); setSelected(null); }}>{demo ? 'View live data' : 'Try demo'}<Sparkles size={13} /></button>
        </div>
      </header>}

      <main>
        {demo && <div className="notice demo-notice"><Sparkles size={14} /><span><strong>Demo mode.</strong> Titles, creators and metrics are illustrative. No live popularity claims.</span><button onClick={() => setDemo(false)}>Exit demo <ArrowRight size={13} /></button></div>}
        {!demo && error && <div className="notice error-notice" role="alert"><CircleHelp size={16} /><span>{error}</span><button onClick={() => setReload((value) => value + 1)}>Retry</button></div>}
        {!demo && stale && <div className="notice error-notice"><Activity size={14} />This report is over eight days old. Check the weekly workflow for collection failures.</div>}

        {compact && <h1 className="sr-only">{pageTitle}</h1>}
        {(view === 'weekly' || view === 'ads') && <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNav(true)}><Menu size={18} /></button>}
        {!compact && <section className="page-heading">
          <div><div className="eyebrow"><span className="tiny-orbit" /> THE RELIABILITY RADAR</div><h1>{pageTitle}<span className="heading-dot">.</span></h1>
            <p>{view === 'overview' ? 'Collection health, source coverage and the topics in your radar.' : 'Know where your signals come from. And what they can tell you.'}</p>
          </div>
          <button className="button secondary export-button" disabled={!report} onClick={download}><Download size={14} />Export report</button>
        </section>}

        {view === 'overview' ? <section aria-label="Collection overview">
          <div className="overview">
            <Stat label="Signals collected" value={collected.length} icon={<Radio size={15} />} note={demo ? 'Illustrative sample' : 'API and public-page results'} />
            <Stat label="Topics in focus" value={topicCounts.filter((entry) => entry.count > 0).length} icon={<Layers3 size={15} />} note={`${topics.length} topics being tracked`} />
            <Stat label="Sources with content" value={`${available} / ${sourceIds.length}`} icon={<Globe2 size={15} />} note={demo ? 'Illustrative sources' : 'API and public-page coverage'} />
            <Stat label="Latest collection" value={latestCollection ? displayDate(latestCollection) : '—'} icon={<RefreshCw size={15} />} note={demo ? 'Illustrative preview' : latestCollection ? `${age(latestCollection)} · snapshot, not live traffic` : 'Waiting for first report'} />
          </div>
          <div className="overview-panels">
            <section className="pulse-panel"><div className="panel-title"><span><Activity size={15} />Topic pulse</span><MoreHorizontal size={17} /></div><p>What’s showing up in this collection.</p><div className="pulse-list">{topicCounts.slice(0, 5).map((entry, index) => <button key={entry.name} onClick={() => { navigate('discover'); setTopic(entry.name); }}><span className="pulse-position">0{index + 1}</span><div><span>{topicNames[entry.name] || entry.name}</span><div className="pulse-track"><span style={{ width: `${entry.count / Math.max(1, topicCounts[0]?.count || 0) * 100}%` }} /></div></div><strong>{entry.count}</strong></button>)}</div><span className="panel-footnote">Counts within this sample, not growth.</span></section>
            <section className="coverage-panel"><div className="panel-title"><span><Globe2 size={14} />API connections</span><span className="coverage-count">{connected}/3</span></div>{report?.sources.map((source) => <div className="coverage-row" key={source.id}><SourceIcon source={source.id} small /><span>{source.label}</span><span className={`source-state ${source.status === 'ok' ? 'ok' : ''}`}>{source.status === 'ok' ? demo ? 'Demo' : 'Collected' : source.status === 'error' ? 'Error' : source.status === 'disabled' ? 'Disabled' : 'Setup needed'}</span></div>)}<button onClick={() => navigate('sources')}>Manage connections <ArrowUpRight size={12} /></button></section>
            <section className="weekly-panel"><div className="weekly-orbit"><Radio size={22} /><span /><span /></div><span className="eyebrow">YOUR WEEK, DISTILLED</span><h3>Stay curious.<br />Skip the scrolling.</h3><p>A fresh collection every Monday.<br />Powered by GitHub Actions.</p><button className="button" onClick={() => navigate('weekly')}>Open weekly digest <ArrowRight size={14} /></button><span className="schedule-label"><span className="status-dot green" /> Scheduled · Mon 08:17 UTC</span></section>
          </div>
          <section className="collection-summary" aria-label="Snapshot metadata">
            <h2>Snapshot metadata</h2>
            <p>API snapshot: {report ? <time dateTime={report.generatedAt}>{new Date(report.generatedAt).toLocaleString('en')}</time> : 'Not available'} · {demo ? 'Illustrative demo' : report?.status || 'No API report'}</p>
            <p>Public-page snapshot: {browserReport ? <time dateTime={browserReport.generatedAt}>{new Date(browserReport.generatedAt).toLocaleString('en')}</time> : demo ? 'Hidden in demo mode' : 'Not available'}</p>
            <a className="text-link" href="https://github.com/asancheza/sre-trends/actions" target="_blank" rel="noreferrer">View workflow runs <ArrowUpRight size={12} /></a>
          </section>
          {!demo && <ManualDiscovery report={manualReport || publishedManual} onChange={setManualReport} published={!manualReport && !!publishedManual} publishedError={manualError} showItems={false} />}
        </section> : view === 'working' ? <Working items={collected} topicName={(name) => topicNames[name] || name} onSelect={setSelected} onCopy={copyStrategy} onMenu={() => setMobileNav(true)} />
          : view === 'creators' ? <Creators creators={creators} collection={browserReport?.creatorCollection} demo={demo} topicName={(name) => topicNames[name] || name} onOverview={() => navigate('overview')} onMenu={() => setMobileNav(true)} />
          : view === 'discover' || view === 'saved' ? <>
          <div className="content-grid feed-only">
            <section className="feed-column" aria-label="Content feed">
              <div className="feed-header">
              <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNav(true)}><Menu size={18} /></button>
              <div className="feed-tabs" role="group" aria-label="Filter by platform">
                <button className={platform === 'all' ? 'selected' : ''} onClick={() => setPlatform('all')}><Layers3 size={14} />All signals <span>{(view === 'saved' ? saved : collected).length}</span></button>
                {sourceIds.map((source) => <button key={source} className={platform === source ? 'selected' : ''} onClick={() => setPlatform(source)}><SourceIcon source={source} small />{sourceNames[source]}</button>)}
              </div>
              <div className="snapshot-actions">
                <button className="icon-button" aria-label="Reload collected report" title="Reload the snapshot, not the source APIs" disabled={loading} onClick={() => setReload((value) => value + 1)}><RefreshCw size={15} className={loading ? 'spin' : ''} /></button>
                <button className="icon-button" aria-label="Export report" title="Export report" disabled={!report} onClick={download}><Download size={15} /></button>
              </div>
              </div>
              <div className="feed-toolbar">
                <div className="search-field"><Search size={15} /><input ref={searchRef} aria-label="Search signals" placeholder="Search signals, creators, topics..." value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></div>
                <label className="sort-control"><Zap size={13} /><select aria-label="Filter by signal" value={signal} onChange={(event) => setSignal(event.target.value)}><option value="all">All signals</option><option value="breakouts">Breakouts (2× channel)</option><option value="gems">Hidden gems</option><option value="viral">Viral now (2×, last 14 days)</option><option value="classic">All-time (2×, over 6 months)</option></select></label>
                <label className="sort-control"><Users size={13} /><select aria-label="Filter by creator size" title="YouTube creators with known subscriber counts" value={size} onChange={(event) => setSize(event.target.value)}><option value="all">Any creator size</option><option value="small">Under 10K subs</option><option value="mid">10K–100K subs</option><option value="large">100K+ subs</option></select></label>
                <label className="sort-control"><ArrowDownUp size={13} /><select aria-label="Sort signals" value={sort} onChange={(event) => setSort(event.target.value)}><option value="viral">Viral first</option><option value="rising">Rising this week</option><option value="score">Sample rank</option><option value="outlier">Outlier score</option><option value="velocity">Views per day</option><option value="newest">Newest first</option></select></label>
              </div>
              <div className="topic-filters" aria-label="Filter by topic"><button className={topic === 'all' ? 'selected' : ''} onClick={() => setTopic('all')}>All topics</button>{filterTopics.map((name) => <button className={topic === name ? 'selected' : ''} key={name} onClick={() => setTopic(name)}>{topicNames[name] || name}</button>)}</div>
              <div className="feed-section-label"><span><span className="status-dot purple" />{view === 'saved' ? 'YOUR READING LIST' : 'ON YOUR RADAR'}<small>{filtered.length} signals</small></span><span title={report?.ranking}><ShieldCheck size={12} /> Source-backed metrics</span></div>
              <div className="signal-list">
                {loading && !demo && !report && !collected.length ? <div className="empty-state"><RefreshCw className="spin" size={22} /><h3>Finding your signal...</h3><p>Loading the latest collected snapshot.</p></div> : !report && !demo && !collected.length ? <div className="empty-state"><Radio size={26} /><h3>No collected report yet</h3><p>Run the collector to see real data, or explicitly explore the demo.</p><button className="button primary" onClick={() => setDemo(true)}>Explore demo <ArrowRight size={14} /></button></div> : filtered.length === 0 ? <div className="empty-state"><Search size={25} /><h3>{view === 'saved' ? 'Your reading list starts here' : 'A quiet corner of the radar'}</h3><p>{view === 'saved' ? 'Bookmark a signal to keep it here for later.' : 'No eligible results match these filters. Videos need more than 1,000 views; check Overview for collection status and source failures.'}</p><button className="button secondary" onClick={() => { setQuery(''); setTopic('all'); setPlatform('all'); setSignal('all'); setSize('all'); if (view === 'saved') navigate('discover'); }}>{view === 'saved' ? 'Discover signals' : 'Clear filters'}</button>{platform === 'reddit' && <RedditResearch links={report?.researchLinks} />}</div> : filtered.map((item, index) => <article className="signal-row" key={item.id}>
                  <div className="signal-rank">{String(index + 1).padStart(2, '0')}</div>
                  <button className="thumbnail-button" tabIndex={-1} aria-hidden="true" onClick={() => setSelected(item)}><Thumbnail src={thumbnailUrl(item)} className={`thumbnail ${item.source}`}><SourceIcon source={item.source} /></Thumbnail></button>
                  <div className="signal-main">
                    <div className="signal-meta"><SourceIcon source={item.source} small /><span>{sourceNames[item.source]}</span><span className="meta-dot">·</span><span className="signal-author">{item.author}</span><span className="meta-dot">·</span><time dateTime={item.publishedAt || undefined}>{age(item.publishedAt, item.publishedLabel)}</time>{item.id.startsWith('demo:') && <span className="mini-demo">DEMO</span>}</div>
                    <button className="signal-title" onClick={() => setSelected(item)}>{item.title}<ArrowUpRight size={14} /></button>
                    <div className="signal-footer"><span className={`topic-tag topic-${item.topics[0]?.replace(/\s/g, '-')}`}>{topicNames[item.topics[0]] || item.topics[0] || 'SRE'}</span>{item.source === 'substack' || item.source === 'medium' ? <span className="signal-metric">No public metrics</span> : <span className="signal-metric"><Activity size={12} />{displayCount(item.source === 'youtube' || item.source === 'tiktok' ? item.metrics.views : item.source === 'hackernews' || item.source === 'reddit' || item.source === 'github' ? item.metrics.points : item.metrics.likes)} <span>{item.source === 'youtube' || item.source === 'tiktok' ? 'views' : item.source === 'hackernews' || item.source === 'reddit' ? 'points' : item.source === 'github' ? 'stars this week' : 'likes'}</span></span>}{item.metrics.comments !== null && <span className="signal-metric"><MessageCircle size={12} />{number.format(item.metrics.comments)}</span>}<GrowthBadge growth={item.growth} /><SignalBadges signals={signals.get(item.id)} /></div>
                  </div>
                  <div className="row-actions"><span className={`rank-badge ${item.rank === 1 ? 'top-rank' : ''}`} title={item.evidence}>{item.rank === 1 ? <Zap size={11} /> : <Activity size={11} />}#{item.rank}<small>in source</small></span><button className={`icon-button bookmark-button ${savedIds.has(item.id) ? 'bookmarked' : ''}`} aria-label={`${savedIds.has(item.id) ? 'Unsave' : 'Save'} ${item.title}`} onClick={() => toggleSaved(item)}><Bookmark size={15} fill={savedIds.has(item.id) ? 'currentColor' : 'none'} /></button></div>
                </article>)}
              </div>
              <div className="feed-bottom"><ShieldCheck size={13} /><span>Popular in the collected sample. Not a guarantee of virality.</span><button onClick={() => navigate('sources')}>How it works <ArrowUpRight size={11} /></button></div>
              {view === 'discover' && <button className="text-link collection-overview-link" onClick={() => navigate('overview')}>Collection status & imports in Overview <ArrowUpRight size={12} /></button>}
            </section>
          </div>
        </> : view === 'weekly' ? <section className="digest-layout">
          <div className="digest-document">
            <div className="document-kicker"><FileText size={16} /> THE WEEKLY SIGNAL <span>{report ? displayDate(report.generatedAt) : 'Not collected'}</span></div>
            <p className="document-intro">Top items by public metrics in our bounded sample; Substack, Medium and TechCrunch are listed newest first. Linked to the original source.</p>
            <div className="digest-meta"><span><Radio size={14} />{collected.length} signals</span><span><Globe2 size={14} />{available} sources</span><span><ShieldCheck size={14} />{demo ? 'Demo data' : report?.status || 'No report'}</span></div>
            <RedditResearch links={report?.researchLinks} />
            {sourceSummaries.map((source) => <section className="digest-source" key={source.id}><h3><SourceIcon source={source.id} small />{source.label}<span>{source.count} signals</span></h3><p>{source.message}</p>{collected.filter((item) => item.source === source.id).slice(0, 5).map((item) => <button className="digest-item" key={item.id} onClick={() => setSelected(item)}><span>{String(item.rank).padStart(2, '0')}</span><strong>{item.title}</strong><ArrowUpRight size={15} /></button>)}</section>)}
            {!demo && <ManualDiscovery report={manualReport || publishedManual} onChange={setManualReport} published={!manualReport && !!publishedManual} publishedError={manualError} showItems={false} />}
          </div>
          <aside className="digest-aside"><Zap size={22} /><h3>One workflow.<br />Every week.</h3><p>Monday at 08:17 UTC, GitHub Actions collects a fresh seven-day sample and publishes an immutable weekly release.</p><p>The run summary includes source status. JSON and Markdown reports, plus a built website, are attached to the release.</p><a className="button secondary" href="https://github.com/asancheza/sre-trends/actions" target="_blank" rel="noreferrer">Open GitHub Actions <ArrowUpRight size={14} /></a><button className="button secondary" onClick={download} disabled={!report}>Download this snapshot <Download size={14} /></button><small>Scheduled workflows can be delayed by GitHub. Missing credentials remain visible; API failures fail the run.</small></aside>
        </section>
          : view === 'ads' ? <AdLibraries ads={browserReport?.ads || []} collection={browserReport?.adCollection} />
          : <Sources report={report} demo={demo} />}
        <footer className="page-footer"><span><AudioLines size={13} />sre-trends <span className="footer-divider">/</span> A quieter kind of discovery.</span><span>Built for the curious engineer <span className="footer-star">✳</span></span></footer>
      </main>
    </div>

    {selected && <div className="detail-backdrop" onClick={() => setSelected(null)}>
      <aside className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="detail-title" ref={detailRef} onClick={(event) => event.stopPropagation()}>
        <div className="detail-top"><button className="icon-button" aria-label="Close signal detail" onClick={() => setSelected(null)}><ArrowLeft size={18} /></button><span>SIGNAL DETAILS</span><button className="icon-button" aria-label="Close detail" onClick={() => setSelected(null)}><X size={18} /></button></div>
        <div className="detail-source"><SourceIcon source={selected.source} /><div><strong>{sourceNames[selected.source]}</strong><span>{selected.author} · {selected.publishedAt ? displayDate(selected.publishedAt) : age(null, selected.publishedLabel)}</span></div></div>
        {selected.id.startsWith('demo:') && <div className="notice demo-notice">Illustrative demo content. All metrics are fictional.</div>}
        <h2 id="detail-title">{selected.title}</h2>
        {playerUrl(selected)
          ? <iframe key={selected.id} className={`detail-player ${selected.source}`} src={playerUrl(selected)} title={`Player: ${selected.title}`} allow="encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          : thumbnailUrl(selected) && <Thumbnail src={thumbnailUrl(selected)} className={`detail-image ${selected.source}`} />}
        {selected.excerpt && selected.source !== 'hackernews' && <p className="detail-excerpt">{selected.excerpt}</p>}
        {selected.source === 'hackernews' && /^hackernews:\d+$/.test(selected.id) && <HnThread key={selected.id} id={selected.id.slice('hackernews:'.length)} />}
        <div className="detail-tags">{selected.topics.map((name) => <span className="topic-tag" key={name}>{topicNames[name] || name}</span>)}</div>
        <div className="detail-metrics">{Object.entries(selected.metrics).filter(([, value]) => value !== null).map(([name, value]) => <div key={name}><strong>{number.format(value!)}</strong><span>{selected.source === 'github' && name === 'points' ? 'stars this week' : name}</span></div>)}</div>
        <div className="evidence-box"><ShieldCheck size={17} /><div><strong>The evidence, not the hype</strong><p>{selected.evidence}</p><small>Measured {new Date(selected.collectedAt).toLocaleString('en')}. Metrics may have changed.</small></div></div>
        <section className="idea-box" aria-label="Analyze idea">
          <h3><Sparkles size={13} />Analyze idea</h3>
          <dl>
            {selectedSignals?.outlier != null && <><dt>Outlier</dt><dd>{formatMultiplier(selectedSignals.outlier)} the median recent video of this channel ({number.format(selectedCreator!.medianViews!)} views).{selectedSignals.outlier >= 100 && ' Ratios this high often reflect paid promotion, so treat the topic with caution.'}</dd></>}
            {selectedSignals?.velocity != null && <><dt>Velocity</dt><dd>About {number.format(selectedSignals.velocity)} views per day since publication (estimate).</dd></>}
            {selected.growth && <><dt>Growth</dt><dd>+{number.format(selected.growth.perDay)} per day over the last {selected.growth.days} days{selected.growth.percent !== null && ` (+${selected.growth.percent}%)`}, measured between collections.</dd></>}
            {selected.hook && <><dt>Spoken opening</dt><dd className="spoken-hook">“{selected.hook}” <small>First seconds of the public transcript, which may be auto-generated.</small></dd></>}
            <dt>Title pattern</dt><dd>{titlePattern(selected.title).name}. {titlePattern(selected.title).angle}</dd>
          </dl>
        </section>
        {selectedCreator && <section className="related-creator" aria-label="More from this creator">
          <h3>More from {selectedCreator.name}</h3>
          <p>From this channel's historical Popular top five, excluding the current video. Counts may be rounded.</p>
          <CreatorVideos creator={selectedCreator} excludeId={selected.id} />
          <button className="text-link" onClick={() => { setSelected(null); navigate('creators'); }}>Explore Creators <ArrowUpRight size={12} /></button>
        </section>}
        {!selected.id.startsWith('demo:') && <ScriptWriter key={`script:${selected.id}`} brief={contentBrief(selected, creators)} />}
        <div className="detail-buttons">{!selected.id.startsWith('demo:') && <a className="button primary" href={selected.url} target="_blank" rel="noreferrer">Open original <ExternalLink size={14} /></a>}<button className="button secondary" onClick={() => toggleSaved(selected)}><Bookmark size={14} />{savedIds.has(selected.id) ? 'Remove from reading list' : 'Save for later'}</button><button className="button secondary" onClick={() => copyBrief(selected)}><Copy size={14} />Copy AI prompt</button>{/^youtube:[\w-]{11}$/.test(selected.id) && <button className="button secondary" onClick={() => copyTranscriptCommand(selected.id.slice('youtube:'.length))}><Copy size={14} />Copy transcript command</button>}{selected.discussionUrl !== selected.url && <a className="text-link" href={selected.discussionUrl} target="_blank" rel="noreferrer">Read the discussion <ArrowUpRight size={13} /></a>}</div>
        <p className="detail-disclaimer">Prompts and title patterns are templates and simple rules; only the script writer uses AI, with your key. Only the opening seconds of a video transcript are quoted, and no external articles are reproduced; Hacker News threads load live from its public API.</p>
      </aside>
    </div>}
    {toast && <div className="toast" role="status"><Check size={15} />{toast}<button className="icon-button" onClick={() => setToast('')} aria-label="Dismiss notification"><X size={13} /></button></div>}
  </div>;
}

function GrowthBadge({ growth }: { growth: Item['growth'] }) {
  if (!growth) return null;
  return <span className="signal-badge breakout" title={`Average daily increase between collections ${growth.days} days apart`}>+{number.format(growth.perDay)}/day measured</span>;
}

function SignalBadges({ signals }: { signals?: ReturnType<typeof itemSignals> }) {
  if (!signals) return null;
  return <>
    {signals.outlier !== null && signals.outlier >= 1.5 && <span className={`signal-badge ${signals.breakout ? 'breakout' : ''}`} title="Views divided by the median of this channel's recent videos"><Zap size={10} />{formatMultiplier(signals.outlier)} outlier</span>}
    {signals.hiddenGem && <span className="signal-badge gem">Hidden gem</span>}
    {signals.velocity !== null && <span className="signal-metric" title="Views divided by approximate age in days">≈{number.format(signals.velocity)}/day</span>}
  </>;
}
function NavButton({ active, onClick, icon, label, count, badge }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; count?: number; badge?: string }) {
  return <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}>{icon}<span>{label}</span>{count !== undefined && <small>{count}</small>}{badge && <small className={badge === 'NEW' ? 'new-badge' : ''}>{badge}</small>}</button>;
}
function Stat({ label, value, note, icon }: { label: string; value: string | number; note: string; icon: React.ReactNode }) {
  return <div className="stat"><div><span>{label}</span>{icon}</div><strong>{value}</strong><small>{note}</small></div>;
}

const adLibraries = [
  { name: 'Meta Ad Library', platform: 'FACEBOOK & INSTAGRAM', letter: '∞', color: 'blue', url: 'https://www.facebook.com/ads/library/', description: 'Explore active creative, copy and formats. Search SRE vendors, observability products and cloud platforms.', tags: ['Creative', 'Copy', 'Advertisers'], limitation: 'Commercial conversion rates and ROAS are not public.' },
  { name: 'Google Ads Transparency', platform: 'SEARCH, DISPLAY & YOUTUBE', letter: 'G', color: 'yellow', url: 'https://adstransparency.google.com/', description: 'Research ads by advertiser or website, with available date, region and format filters.', tags: ['Video', 'Display', 'Search'], limitation: 'A transparency record is not evidence that an ad performs well.' },
  { name: 'TikTok Creative Center', platform: 'TIKTOK TOP ADS', letter: '♪', color: 'pink', url: 'https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en', description: 'Study featured ad creatives and the performance indicators available in Top Ads.', tags: ['Hooks', 'Video', 'Formats'], limitation: 'Featured samples and available indicators do not establish profitability.' },
  { name: 'LinkedIn Ad Library', platform: 'B2B & PROFESSIONAL', letter: 'in', color: 'blue', url: 'https://www.linkedin.com/ad-library/', description: 'Find B2B messaging from cloud and developer-tool advertisers. Review positioning and offers.', tags: ['B2B', 'Positioning', 'Offers'], limitation: 'No global best-converting or highest-ROAS ranking is available here.' },
];

function AdLibraries({ ads, collection }: { ads?: ManualReport['ads']; collection?: ManualReport['adCollection'] }) {
  return <section className="ads-page">{ads && <AdFeed ads={ads} collection={collection} />}<p className="ads-note">Official libraries. Meta and LinkedIn keyword samples are collected; Google and TikTok are links only. No clicks or conversions are public; great creative does not prove performance.</p><div className="library-grid">{adLibraries.map((library) => <a className="library-card" href={library.url} key={library.name} target="_blank" rel="noreferrer"><div className="library-top"><span className={`library-logo ${library.color}`}>{library.letter}</span><ArrowUpRight size={18} /></div><span className="eyebrow">{library.platform}</span><h2>{library.name}</h2><p>{library.description}</p><div className="library-tags">{library.tags.map((tag) => <span key={tag}>{tag}</span>)}</div><div className="library-limitation"><CircleHelp size={13} /><span>{library.limitation}</span></div></a>)}</div><div className="research-checklist"><div><Sparkles size={20} /><h3>Look for patterns.<br />Not promises.</h3><p>A practical lens for researching SRE and cloud ads.</p></div><div>{['Who is the audience: on-call engineer, platform lead, or buyer?', 'What pain does the opening line make concrete?', 'Does the creative demonstrate the product or just promise an outcome?', 'What evidence supports the claim, and what is missing?', 'How could you test an original angle with your own campaign data?'].map((text, index) => <p key={text}><span>0{index + 1}</span>{text}</p>)}</div></div></section>;
}

function Sources({ report, demo }: { report: Report | null; demo: boolean }) {
  return <section className="sources-page"><SourceCatalog /><RedditResearch links={report?.researchLinks} /><div className="section-heading"><h2>Official API connections.</h2><p>These are API statuses, not public-page collection statuses. Credentials stay in the collector; browser results and failures appear below the normal feed.</p></div><div className="source-setup-list">{(['youtube', 'x', 'hackernews'] as const).map((id) => {
    const source = report?.sources.find((entry) => entry.id === id);
    return <article className="setup-card" key={id}><SourceIcon source={id} /><div><h3>{sourceNames[id]}<span className={`source-state ${source?.status === 'ok' ? 'ok' : ''}`}>{demo ? 'Demo only' : source?.status === 'ok' ? 'Collected' : source?.status?.replace('_', ' ') || 'Not collected'}</span></h3><p>{source?.message || 'Run collection to check source status.'}</p><code>{id === 'youtube' ? 'Secret: YOUTUBE_API_KEY' : id === 'x' ? 'Secret: X_BEARER_TOKEN · API access may be billable' : 'Public Algolia API · no credential required'}</code><small>{source?.requests || 0} requests in this snapshot · up to {source?.windowDays || 7} days · bounded sample</small></div></article>;
  })}</div><div className="setup-instructions"><Command size={20} /><div><h3>Run it locally. Schedule it on GitHub.</h3><p>Add credentials as repository Actions secrets, then run the Weekly signal workflow. For local collection, copy .env.example to .env and run:</p><pre>node --env-file=.env scripts/collect.mjs</pre><p>The browser cannot save credentials or run provider searches. Reload only fetches the latest JSON snapshot.</p></div></div><div className="section-heading"><h2>Beyond the connected sources</h2><p>Manual research links. No automated feeds or popularity metrics are claimed.</p></div><div className="research-links"><a href="https://www.linkedin.com/search/results/content/?keywords=site%20reliability%20engineering" target="_blank" rel="noreferrer"><span className="research-letter">in</span><div><strong>LinkedIn</strong><p>Professional SRE discussions. Search may require sign-in; API access is permission-dependent.</p></div><ExternalLink size={16} /></a><a href="https://www.instagram.com/" target="_blank" rel="noreferrer"><span className="research-letter instagram">◎</span><div><strong>Instagram</strong><p>Explore creators and hashtags manually. There is no connected global viral-content search here.</p></div><ExternalLink size={16} /></a><a href="https://ads.tiktok.com/business/creativecenter/" target="_blank" rel="noreferrer"><span className="research-letter tiktok">♪</span><div><strong>TikTok</strong><p>Use Creative Center for research. Research API eligibility is not assumed.</p></div><ExternalLink size={16} /></a></div><div className="methodology"><ShieldCheck size={20} /><div><h3>What “sample rank” actually means</h3><p>YouTube is ordered by views; X by likes + replies + reposts + quotes; Hacker News by points. Percentiles are calculated within each collected source sample, not across the whole platform. A rank of #1 does not prove a trend is viral.</p><p>Collection runs weekly. The outlier score divides a video's views by the median of its channel's recent uploads (only channels in Creators); views per day is views over the approximate age. Neither measures live growth. Missing metrics stay unavailable instead of being invented. No LLM is required, and this version does not claim semantic AI analysis.</p></div></div></section>;
}

function SourceCatalog() {
  return <section className="manual-discovery source-catalog" aria-label="Source catalog">
    <div className="manual-heading"><div><h2><Globe2 size={16} />Platforms and collection methods</h2><p>A platform can have more than one collector. The active method is recorded in each item's evidence.</p></div></div>
    <div className="manual-source-status">
      <details><summary>Official APIs · YouTube, X, Hacker News</summary><p>Configured below. API results are preferred when eligible results exist. YouTube videos must have more than 1,000 known views.</p></details>
      <details><summary>Public HTML / Chromium · YouTube, Reddit</summary><p>The manual workflow publishes available results into normal source tabs. When Reddit blocks collection, titles and links come from the Google News index, without votes or comments. Errors remain visible; no login checks are bypassed.</p></details>
      <details><summary>Official API · dev.to</summary><p>The most-reacted articles of the requested window for DevOps, Kubernetes, SRE, cloud and platform tags, with public reactions and comments.</p></details>
      <details><summary>Public page · GitHub Trending</summary><p>Repositories trending this week (all languages, Go, HCL, Shell, Python, Rust, C++ and Dockerfile), ranked by new stars and filtered to infrastructure, cloud, SRE and LLM terms. A keyword filter can miss or misread projects.</p></details>
      <details><summary>RSS · Substack, Medium, TechCrunch</summary><p>Selected Substack publications, Medium topic tags and TechCrunch tags. Titles, authors, dates and links only, newest first. RSS has no engagement metrics, so no popularity is claimed.</p></details>
      <details><summary>Hashtag embeds · TikTok (experimental)</summary><p>Public embed pages for topic hashtags, with view counts. Samples are not necessarily recent, publish dates are derived from video IDs, and the embeds may stop working without notice.</p></details>
      <details><summary>Instagram, Threads · Public pages (experimental)</summary><p>Public Instagram popular pages and Threads search for a few topic tags, read without any account. Small samples that may stop working; platform terms restrict automated collection.</p></details>
      <details><summary>X · Official API only</summary><p>Needs an X bearer token. No public scraper is connected: the tested alternatives either lack metrics or do not permit republication.</p></details>
      <details><summary>Apify actors · Not integrated</summary><p>An actor can be another provider for a platform, but no actor or token is connected here. Integration needs a verified actor input/output mapping, an account token and an approved spending limit. No paid actors have been run.</p></details>
      <details><summary>Ad libraries · Public samples and links</summary><p>Meta and LinkedIn are sampled by keyword (advertiser, excerpt, thumbnail, EU reach or impressions, and link); see Ad libraries. Competitors' clicks, CTR and conversions are generally private. Actual clicks require access to your own ad account.</p><AdLibraries /></details>
    </div>
  </section>;
}

function RedditResearch({ links }: { links?: Report['researchLinks'] }) {
  const entries = links?.length ? links : redditResearchLinks;
  return <section className="reddit-research" aria-label="Reddit weekly research">
    <div className="panel-title"><span><MessageCircle size={14} />Reddit</span><span className="reddit-research-label">MANUAL RESEARCH</span></div>
    <p>Explore this week’s top community discussions on Reddit.</p>
    {entries.filter((link) => link.platform === 'Reddit').map((link) => <a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.label}<ArrowUpRight size={12} /></a>)}
    {['sre', 'devops', 'kubernetes'].map((community) => <a key={community} href={`https://news.google.com/search?q=${encodeURIComponent(`site:reddit.com/r/${community} when:30d`)}&hl=en-US&gl=US&ceid=US:en`} target="_blank" rel="noreferrer">Search r/{community} on Google News<ArrowUpRight size={12} /></a>)}
    <small>Reddit votes and comments are not collected. Full API access requires Reddit approval, OAuth and deletion-aware retention.</small>
  </section>;
}

export default function Root() {
  const [isApp, setIsApp] = useState(() => location.hash.startsWith('#/app'));
  useEffect(() => {
    const onHashChange = () => {
      setIsApp(location.hash.startsWith('#/app'));
      if (location.hash.startsWith('#/app') || location.hash === '' || location.hash === '#') window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return isApp ? <App /> : <Home />;
}
