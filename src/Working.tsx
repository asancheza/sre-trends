import { Copy, Menu, TrendingUp } from 'lucide-react';
import { MIN_GROUP, formatMultiplier, workingPatterns } from '../lib/insights.mjs';
import type { Item } from './types';

export default function Working({ items, topicName, onSelect, onCopy, onMenu }: {
  items: Item[]; topicName: (name: string) => string;
  onSelect: (item: Item) => void; onCopy: () => void; onMenu: () => void;
}) {
  const patterns = workingPatterns(items);
  const sections = [
    { title: 'Topics', groups: patterns.topics, label: topicName },
    { title: 'Title hooks', groups: patterns.hooks, label: (name: string) => name },
    { title: 'Title length', groups: patterns.lengths, label: (name: string) => name },
  ];
  return <section className="working-page" aria-label="What's working">
    <div className="working-heading">
      <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={onMenu}><Menu size={18} /></button>
      <div>
        <h2>What’s working</h2>
        <p>Each post is compared with the median of its own platform; 1.0× is a typical post. Based on {patterns.rated} posts with public metrics.</p>
      </div>
      <button className="button primary" disabled={!patterns.rated} onClick={onCopy}><Copy size={14} />Copy weekly strategist prompt</button>
    </div>
    {!patterns.rated ? <div className="empty-state"><TrendingUp size={26} /><h3>Not enough metrics yet</h3><p>At least {MIN_GROUP} posts with public metrics per platform are needed.</p></div>
      : <div className="working-grid">{sections.map((section) => <section className="working-card" key={section.title}>
        <h3>{section.title}</h3>
        {section.groups.slice(0, 8).map((group) => <button key={group.name} onClick={() => onSelect(group.example)} title={`Best example: ${group.example.title}`}>
          <span className={`working-score ${group.multiplier >= 1.2 ? 'up' : group.multiplier < 0.8 ? 'down' : ''}`}>{formatMultiplier(group.multiplier)}</span>
          <span><strong>{section.label(group.name)}</strong><small>{group.count} posts · best: {group.example.title}</small></span>
        </button>)}
        {!section.groups.length && <p>No group reaches {MIN_GROUP} posts.</p>}
      </section>)}</div>}
    <p className="creators-explanation">Correlations inside a small sample, from simple title rules. They do not show that a hook causes reach, and platforms without public metrics are left out.</p>
  </section>;
}
