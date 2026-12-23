import { useState } from 'react';
import {
  ArrowDown, ArrowRight, ArrowUpRight, AudioLines, Bookmark, Check,
  ChevronRight, CircleCheck, Command, Compass, Copy, FileText, Github,
  Globe2, Layers3, MessageCircle, Radio, Search, ShieldCheck, Sparkles,
  Terminal, Workflow, Zap,
} from 'lucide-react';
import { createDemo } from './demo';
import './home.css';

const demo = createDemo();
const repo = 'https://github.com/asancheza/sre-trends';
const topics = ['Kubernetes', 'Observability', 'Incident response', 'Platform engineering', 'Cloud costs'];

export default function Home() {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const command = 'git clone https://github.com/asancheza/sre-trends.git\ncd sre-trends && npm ci && npm run collect && npm run dev';
  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setCopyError('');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyError('Clipboard access is unavailable. Select and copy the command below.');
    }
  }
  return <div className="landing-page">
    <a className="skip-link" href="#home-content">Skip to content</a>
    <header className="landing-nav">
      <a className="landing-brand" href="#" aria-label="sre-trends home"><span className="landing-logo"><AudioLines size={22} strokeWidth={2.2} /></span>sre-trends</a>
      <nav aria-label="Website navigation"><a href="#product">Product</a><a href="#workflow">How it works</a><a href="#sources">Sources</a><a href={`${repo}#readme`} target="_blank" rel="noreferrer">Resources <ArrowUpRight size={11} /></a></nav>
      <div className="landing-nav-actions"><a className="nav-github" href={repo} target="_blank" rel="noreferrer"><Github size={16} /><span>GitHub</span></a><a className="landing-button small light" href="#/app">Open radar <ArrowUpRight size={12} /></a></div>
    </header>

    <main id="home-content" className="landing-main">
      <section className="landing-hero">
        <a className="hero-announcement" href="#workflow"><span>INTRODUCING SRE-TRENDS</span><span className="announcement-separator" />Your weekly signal, on autopilot<ChevronRight size={13} /></a>
        <h1>The internet moves fast.<br /><span>Find the signal that matters.</span></h1>
        <p>A focused radar for the ideas shaping reliability, infrastructure,<br className="desktop-break" /> and cloud. Less time scrolling. More time understanding.</p>
        <div className="hero-cta"><a className="landing-button light" href="#/app">Explore the radar <ArrowRight size={15} /></a><a className="hero-secondary" href={repo} target="_blank" rel="noreferrer">Make it your own <ArrowUpRight size={14} /></a></div>
        <div className="hero-proof"><span><CircleCheck size={12} /> Source-backed metrics</span><span><Github size={12} /> Public source</span><span><Zap size={12} /> Weekly by GitHub Actions</span></div>

        <div className="product-stage" id="product">
          <div className="stage-glow" />
          <div className="product-window">
            <div className="preview-sidebar">
              <div className="preview-brand"><span className="landing-logo"><AudioLines size={15} /></span>sre-trends<ChevronRight size={11} /></div>
              <div className="preview-search"><Search size={11} />Find a signal...<span>⌘ K</span></div>
              <span className="preview-caption">WORKSPACE</span>
              <div className="preview-nav active"><Compass size={13} />Discover<span>12</span></div>
              <div className="preview-nav"><Bookmark size={12} />Reading list<span>0</span></div>
              <div className="preview-nav"><FileText size={12} />Weekly digest</div>
              <div className="preview-nav"><Layers3 size={12} />Ad libraries<span className="preview-new">NEW</span></div>
              <span className="preview-caption preview-source-caption">YOUR SOURCES</span>
              <div className="preview-nav"><span className="preview-youtube">▶</span>YouTube<i /></div>
              <div className="preview-nav"><span className="preview-x">𝕏</span>X<i /></div>
              <div className="preview-nav"><span className="preview-hn">Y</span>Hacker News<i /></div>
              <div className="preview-sidebar-bottom"><span className="preview-avatar">A</span><div>asancheza<small>Personal workspace</small></div></div>
            </div>
            <div className="preview-main">
              <div className="preview-topbar"><span><Layers3 size={11} /> Workspace <ChevronRight size={10} /> <strong>Discover</strong></span><span className="preview-demo-label"><span />Illustrative demo</span></div>
              <div className="preview-content"><div className="preview-heading"><div><span className="preview-caption">THE RELIABILITY RADAR</span><h2>Discover<span>.</span></h2><p>Less noise. More of what matters in SRE, infrastructure & cloud.</p></div><span className="preview-export"><ArrowUpRight size={10} />Export report</span></div>
                <div className="preview-stats"><div><span>Signals collected</span><strong>12</strong><small>Illustrative preview</small></div><div><span>Topics in focus</span><strong>7</strong><small>Infrastructure & reliability</small></div><div><span>Sources</span><strong>3</strong><small>Demo data only</small></div><div><span>Cadence</span><strong>Weekly</strong><small>Monday · 08:17 UTC</small></div></div>
                <div className="preview-columns"><div className="preview-feed"><div className="preview-tabs"><span><Layers3 size={11} />All signals <small>12</small></span><span>YouTube</span><span>𝕏</span><span>Hacker News</span></div><div className="preview-filter"><Search size={11} />Search signals, creators, topics...<span><Command size={9} />K</span></div><div className="preview-chips"><span>All topics</span><span>Kubernetes</span><span>Observability</span><span>Incidents</span></div><div className="preview-feed-label"><i />ON YOUR RADAR<span>ILLUSTRATIVE CONTENT</span></div>
                  {demo.items.slice(0, 5).map((item, index) => <div className="preview-row" key={item.id}><span className="preview-position">0{index + 1}</span><div><div className="preview-row-meta"><span className={item.source === 'youtube' ? 'preview-youtube' : item.source === 'hackernews' ? 'preview-hn' : 'preview-x'}>{item.source === 'youtube' ? '▶' : item.source === 'hackernews' ? 'Y' : '𝕏'}</span>{item.source === 'youtube' ? 'YouTube' : item.source === 'hackernews' ? 'Hacker News' : 'X'}<span>·</span><span>{item.author}</span><span>· 2h ago</span></div><strong>{item.title}</strong><div className="preview-row-footer"><span>{item.topics[0]}</span><span><MessageCircle size={9} />Demo metrics</span></div></div><Bookmark size={11} /></div>)}
                </div><div className="preview-insights"><div className="preview-pulse"><h3><Radio size={12} />Topic pulse</h3><p>In this illustrative collection</p>{topics.slice(0, 4).map((topic, index) => <div className="preview-pulse-row" key={topic}><span>0{index + 1}</span><div>{topic}<i style={{ width: `${90 - index * 17}%` }} /></div></div>)}</div><div className="preview-weekly"><Radio size={22} /><span>YOUR WEEK, DISTILLED</span><h3>Stay curious.<br />Skip the scrolling.</h3><p>A fresh collection every Monday.</p><span className="preview-weekly-button">Open weekly digest <ArrowRight size={10} /></span></div></div></div>
              </div>
            </div>
          </div>
          <div className="preview-caption-bottom"><span>Product preview · illustrative titles and metrics</span><a href="#/app">Explore the real collected snapshot <ArrowUpRight size={12} /></a></div>
        </div>
      </section>

      <section className="source-strip" id="sources"><p>One radar. More perspective.</p><div><span><span className="strip-youtube">▶</span>YouTube</span><span className="strip-x">𝕏</span><span><span className="strip-hn">Y</span>Hacker News</span><a href="#/app/sources" className="strip-reddit"><MessageCircle size={20} />Reddit<small>Research</small></a><span>Substack<small>RSS</small></span><span>Medium<small>RSS</small></span><span><span className="strip-linkedin">in</span>LinkedIn<small>Research</small></span><span><Globe2 size={22} />Ad libraries<small>Public samples</small></span><span>Instagram<small>Public</small></span><span>Threads<small>Public</small></span></div><small>YouTube, TikTok, Instagram, Threads, Substack, Medium and Meta/LinkedIn ads use public collection. X requires API credentials. LinkedIn posts are manual research links.</small></section>

      <section className="landing-section principles-section">
        <div className="section-lead"><div><span className="section-eyebrow"><span className="section-dot green" />BUILT FOR YOUR CURIOSITY</span><h2>Keep up.<br /><span>Without the catch-up.</span></h2></div><p>Good ideas are scattered across feeds, videos, and discussions. Bring the relevant ones into a single, deliberate workspace. Built for engineers, not engagement algorithms.</p></div>
        <div className="principle-grid">
          <article className="principle-card"><div className="principle-art orbit-art"><div className="orbit-ring one" /><div className="orbit-ring two" /><div className="orbit-ring three" /><span className="orbit-center"><Radio size={31} /></span><span className="orbit-node node-yt">▶</span><span className="orbit-node node-x">𝕏</span><span className="orbit-node node-hn">Y</span><span className="orbit-dot" /></div><div className="principle-caption"><h3>Many feeds. One signal.</h3><span>01</span></div><p>Topic-driven discovery across connected sources. Find the conversation, not just another notification.</p></article>
          <article className="principle-card"><div className="principle-art evidence-art"><div className="evidence-mini"><span><ShieldCheck size={13} />SOURCE EVIDENCE<CircleCheck size={13} /></span><div><small>Sample rank</small><strong>#1 <span>in source</span></strong></div><div className="evidence-mini-rule" /><p>Linked. Timestamped. Verifiable.</p><span className="evidence-mini-tag">No invented growth metrics</span></div></div><div className="principle-caption"><h3>Evidence over hype.</h3><span>02</span></div><p>Actual counts, explicit coverage, and a link to the original. “Popular” isn’t a synonym for “viral.”</p></article>
          <article className="principle-card"><div className="principle-art schedule-art"><div className="schedule-line" /><div className="schedule-mini"><span className="schedule-mini-icon"><Github size={20} /></span><div><strong>Weekly signal</strong><span>Every Monday · 08:17 UTC</span></div><span className="schedule-check"><Check size={12} /></span></div><div className="schedule-output"><FileText size={13} />Your weekly digest<ArrowUpRight size={12} /></div></div><div className="principle-caption"><h3>A habit, automated.</h3><span>03</span></div><p>A scheduled GitHub Actions workflow collects and publishes. Your laptop can take the week off.</p></article>
        </div>
      </section>

      <section className="landing-section workflow-section" id="workflow">
        <div className="section-lead"><div><span className="section-eyebrow"><span className="section-dot purple" />FROM INTERNET TO INSIGHT</span><h2>A small workflow.<br /><span>A clearer perspective.</span></h2></div><p>No sprawling pipelines. No black-box popularity score. Just bounded searches, transparent rankings, and a place to think.</p></div>
        <div className="workflow-layout"><div className="workflow-steps"><div><span>01</span><section><h3>Follow the things you care about.</h3><p>Start with reliability, Kubernetes, observability, or your own topics. Configure the window and sources in one small file.</p><div className="workflow-tags">{topics.slice(0, 3).map((topic) => <span key={topic}>{topic}</span>)}</div></section></div><div><span>02</span><section><h3>Collect. Rank. Keep the receipts.</h3><p>The collector fetches available public metrics and ranks within each source sample. Missing credentials and failures stay visible.</p></section></div><div><span>03</span><section><h3>Make room for the good ideas.</h3><p>Read the digest. Save a reference. Copy a brief for an original explainer. The source is always one click away.</p><a href="#/app/weekly">See the weekly digest <ArrowRight size={13} /></a></section></div></div><div className="code-window"><div className="code-topbar"><span><span /><span /><span /></span><span>config.json</span><Copy size={12} /></div><pre><code><span className="code-comment">// Your radar. Your rules.</span>{'\n{\n'}<span className="code-key">  "topics"</span>{': [\n'}<span className="code-string">    "site reliability",</span>{'\n'}<span className="code-string">    "kubernetes",</span>{'\n'}<span className="code-string">    "observability"</span>{'\n  ],\n'}<span className="code-key">  "days"</span>{': '}<span className="code-number">7</span>{',\n'}<span className="code-key">  "limitPerSource"</span>{': '}<span className="code-number">20</span>{',\n'}<span className="code-key">  "sources"</span>{': [\n'}<span className="code-string">    "youtube",</span>{'\n'}<span className="code-string">    "x",</span>{'\n'}<span className="code-string">    "hackernews"</span>{'\n  ]\n}'}</code></pre><div className="code-footer"><CircleCheck size={12} />Typed inputs. Bounded API reads.<span>JSON</span></div></div></div>
      </section>

      <section className="landing-section connected-section"><div className="section-lead"><div><span className="section-eyebrow"><span className="section-dot amber" />BUILD YOUR OWN PERSPECTIVE</span><h2>Not another feed.<br /><span>A tool you can own.</span></h2></div><p>Run it locally, schedule it in your repository, or expose discovery to an assistant over MCP. The same collector, wherever you work.</p></div><div className="integration-grid"><article><Terminal size={24} /><h3>Your machine.</h3><p>Node.js, a config file, and a local dashboard. Start with public Hacker News data. Add API credentials when you’re ready.</p><a href="#get-started">Start locally <ArrowRight size={13} /></a></article><article><Workflow size={24} /><h3>Your schedule.</h3><p>Weekly reports, durable release assets, and a static Pages site. No always-on server or developer laptop required.</p><a href={`${repo}/actions`} target="_blank" rel="noreferrer">View the workflows <ArrowUpRight size={13} /></a></article><article><Sparkles size={24} /><h3>Your assistant.</h3><p>A read-only MCP tool returns the same source-backed results. No LLM is required to collect or rank content.</p><a href={`${repo}#mcp-tool`} target="_blank" rel="noreferrer">Connect the tool <ArrowUpRight size={13} /></a></article></div></section>

      <section className="landing-section getting-started" id="get-started"><div><span className="section-eyebrow"><span className="section-dot purple" />OPEN BY DESIGN</span><h2>Less noise.<br /><span>More possibilities.</span></h2><p>Take a look around. Then make the radar yours.</p><div className="hero-cta"><a className="landing-button light" href="#/app">Open sre-trends <ArrowRight size={15} /></a><a className="hero-secondary" href={repo} target="_blank" rel="noreferrer"><Github size={15} />View source</a></div></div><div className="install-window"><div><span><Terminal size={13} />GET STARTED LOCALLY</span><button aria-label="Copy setup commands" onClick={copyCommand}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy'}</button></div><pre>{command}</pre><p><ShieldCheck size={12} />Public HN data works without a key. Secrets stay server-side.</p>{copyError && <p role="alert">{copyError}</p>}</div></section>
    </main>
    <footer className="landing-footer"><div><a className="landing-brand" href="#"><span className="landing-logo"><AudioLines size={19} /></span>sre-trends</a><p>A quieter kind of discovery.</p><span>Independent project. Not affiliated with Linear or the source platforms.</span></div><div><strong>Product</strong><a href="#/app">Discover</a><a href="#/app/weekly">Weekly digest</a><a href="#/app/ads">Ad libraries</a></div><div><strong>Resources</strong><a href={`${repo}#readme`} target="_blank" rel="noreferrer">Documentation</a><a href={`${repo}#ranking-and-limitations`} target="_blank" rel="noreferrer">Methodology</a><a href="#/app/sources">Source coverage</a></div><div><strong>Build with it</strong><a href={repo} target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={11} /></a><a href={`${repo}/releases`} target="_blank" rel="noreferrer">Weekly releases</a><a href={`${repo}#mcp-tool`} target="_blank" rel="noreferrer">MCP tool</a></div></footer>
    <div className="landing-bottom"><span>Made for people who keep things running.</span><a href="#home-content">Back to the signal <ArrowDown size={11} style={{ transform: 'rotate(180deg)' }} /></a><span><Globe2 size={11} />Independent. Source-backed. Yours.</span></div>
  </div>;
}
