import { ageInDays } from './insights.mjs';

const SIZE = 10;

// Titles are untrusted: code spans stop @mentions, #references and links from being expanded.
const quote = (text) => `\`${String(text).replace(/[`\r\n]+/g, ' ').trim().slice(0, 140)}\``;
const escapeSlack = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\|/g, '¦').replace(/[\r\n]+/g, ' ').slice(0, 140);
const link = (url) => encodeURI(decodeURI(url)).replace(/[()<>|]/g, (character) => `%${character.charCodeAt(0).toString(16)}`);
const number = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export function digestPicks(report) {
  const rising = report.items.filter((item) => item.growth)
    .toSorted((a, b) => b.growth.perDay - a.growth.perDay).slice(0, SIZE);
  if (rising.length) return { rising: true, items: rising };
  // Without history, list the most viewed videos rather than inventing growth.
  // YouTube search pages only give relative dates, which ageInDays reads.
  const viewed = report.items.filter((item) => item.metrics.views !== null)
    .toSorted((a, b) => b.metrics.views - a.metrics.views);
  const recent = viewed.filter((item) => {
    const age = ageInDays({ ...item, collectedAt: report.generatedAt });
    return age !== null && age <= 7;
  });
  return { rising: false, week: recent.length > 0, items: (recent.length ? recent : viewed).slice(0, SIZE) };
}

const figure = (item, rising) => rising
  ? `+${number.format(item.growth.perDay)}/day over ${item.growth.days} days`
  : `${number.format(item.metrics.views)} views`;

export function digest(report) {
  const { rising, week, items } = digestPicks(report);
  const date = report.generatedAt.slice(0, 10);
  const heading = rising ? 'Fastest growing this week'
    : `Most viewed ${week ? 'among this week\'s videos' : 'in this collection'} (no growth history yet)`;
  const hooks = report.items.filter((item) => item.hook && items.some((pick) => pick.id === item.id));
  const markdown = [
    `## ${heading}`, '',
    ...items.map((item, index) => `${index + 1}. [${quote(item.title)}](${link(item.url)}) · ${item.source} · ${figure(item, rising)}`),
    ...(hooks.length ? ['', '## How they open', '', ...hooks.slice(0, 5).map((item) => `- ${quote(item.hook)} ([source](${link(item.url)}))`)] : []),
    '', `Collected ${date} from a bounded public sample. https://alejandrosanchezacosta.com/sre-trends/#/app`,
  ].join('\n');
  const slack = [
    `*${heading}* (${date})`,
    ...items.map((item, index) => `${index + 1}. <${link(item.url)}|${escapeSlack(item.title)}> · ${figure(item, rising)}`),
  ].join('\n');
  return { count: items.length, title: `Weekly SRE trends · ${date}`, markdown, slack };
}
