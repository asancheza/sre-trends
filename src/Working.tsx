import { useMemo, useState } from 'react';
import { Copy, Menu } from 'lucide-react';
import { MIN_POSTS, PERIODS, formatMultiplier, relativeScores, withinPeriod, workingPatterns } from '../lib/insights.mjs';
import type { Item } from './types';

type Row = ReturnType<typeof workingPatterns>['hooks'][number];

function Column({ title, rows, label = (name: string) => name, onSelect }: {
  title: string; rows: Row[]; label?: (name: string) => string; onSelect: (item: Item) => void;
}) {
  const [open, setOpen] = useState('');
  return <section className="working-card" aria-label={title}>
    <h3>{title}</h3>
    {!rows.length && <p className="working-empty">Not enough posts in this period.</p>}
    <ul>{rows.map((row) => <li key={row.name}>
      <button className="working-row" aria-expanded={open === row.name} onClick={() => setOpen(open === row.name ? '' : row.name)}>
        <span>{label(row.name)}</span>
        <strong className={`working-score ${row.multiplier >= 1 ? 'up' : 'down'}`}>{formatMultiplier(row.multiplier)}</strong>
        <small>{row.count} posts</small>
      </button>
      {open === row.name && <ol className="working-examples">{row.examples.map((item: Item) => <li key={item.id}>
        <button className="working-example" onClick={() => onSelect(item)}>{item.title}</button>
      </li>)}</ol>}
    </li>)}</ul>
  </section>;
}

export default function Working({ items, topicName, onSelect, onCopy, onMenu }: {
  items: Item[]; topicName: (name: string) => string; onSelect: (item: Item) => void; onCopy: () => void; onMenu: () => void;
}) {
  const [period, setPeriod] = useState('30');
  // Scores stay relative to every collected post, so periods remain comparable.
  const scores = useMemo(() => relativeScores(items), [items]);
  const patterns = useMemo(() => workingPatterns(items.filter((item) => withinPeriod(item, period)), scores), [items, scores, period]);
  const winners = patterns.combos.filter((combo) => combo.multiplier > 1);
  const [best, ...ideas] = winners;

  return <div className="working-page">
    <header className="working-heading">
      <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={onMenu}><Menu size={18} /></button>
      <div>
        <h2>What&apos;s working</h2>
        <p>Topics, hooks and structures against the usual post on the same platform.</p>
      </div>
      <button className="button secondary" onClick={onCopy} disabled={!patterns.rated}><Copy size={14} />Copy weekly strategy</button>
    </header>

    <div className="working-periods" role="group" aria-label="Period">
      {PERIODS.map(([value, name]) => <button key={value} className={period === value ? 'selected' : ''} aria-pressed={period === value} onClick={() => setPeriod(value)}>{name}</button>)}
    </div>

    {best && <p className="working-headline">
      <strong>{best.hook}</strong> hooks on <strong>{topicName(best.topic)}</strong> get <em>{formatMultiplier(best.multiplier)}</em> the usual post. Do more.
      <small>Based on {best.count} posts. <button onClick={() => onSelect(best.examples[0] as Item)}>See the best one</button></small>
    </p>}

    <div className="working-grid">
      <Column key={`t${period}`} title="Topics" rows={patterns.topics} label={topicName} onSelect={onSelect} />
      <Column key={`h${period}`} title="Hooks" rows={patterns.hooks} onSelect={onSelect} />
      <Column key={`s${period}`} title="Structures" rows={patterns.structures} onSelect={onSelect} />
      {items.some((item) => item.hook) && <Column key={`o${period}`} title="Spoken openings" rows={patterns.spoken} onSelect={onSelect} />}
    </div>

    {!!ideas.length && <section className="working-ideas" aria-label="Ideas">
      <h3>Ideas to try next</h3>
      <ul>{ideas.slice(0, 4).map((idea) => <li key={`${idea.hook}${idea.topic}`}>
        <strong>{idea.hook} × {topicName(idea.topic)}</strong>
        <span className="working-score up">{formatMultiplier(idea.multiplier)}</span>
        <button className="working-example" onClick={() => onSelect(idea.examples[0] as Item)}>{idea.examples[0].title}</button>
      </li>)}</ul>
    </section>}

    <p className="working-note">1.0× is the median post of its platform, over {patterns.rated} posts with public metrics. Groups need {MIN_POSTS} posts; click a row to see examples. Posts without a date only appear in All time. Hooks and structures are classified from titles, and spoken openings from the first sentence of YouTube transcripts, by simple rules, in a small public sample, not your own analytics.</p>
  </div>;
}
