// Hashtag sources are full of unrelated clips (#terraform for Minecraft, #cncf for Mexico City trains).
const HASHTAG_SOURCES = ['tiktok', 'instagram', 'threads'];
const OFF_TOPIC = /minecraft|roblox|terraria|fnaf|worldpainter|universesandbox|d&d|dnddice|metrocdmx|stcmetro|concarril|derecho|church/i;
// "terraform", "cncf", "observability" and "finops" are missing on purpose: alone they match unrelated content.
const TECHNICAL = /devops|devsecops|sre(?![a-z])|site.?reliab|kubernetes|kubectl|k8s|kubecon|docker|linux|\baws|awscost|azure|\bgcp|cloud.?(comput|engineer|native|architect|cost)|opentelemetry|prometheus|grafana|datadog|microservice|system.?design|backend|software|developer|cod(e|ing)|program|cyber.?sec|infosec|infrastructure|platform.?engineer|engineer|tech.?(career|job|tok)|\btech\b|\bllm|ai.?(agent|engineer)|machine.?learning|server|\bapi\b|redis|ansible|splunk|cisco|logging|monitoring|tracing|\bIT\b/i;

export function isRelevant({ source, title }) {
  if (OFF_TOPIC.test(title)) return false;
  return !HASHTAG_SOURCES.includes(source) || TECHNICAL.test(title);
}

const HASHTAG = /(?<![\p{L}\p{N}&/])#(?=[\p{N}_]*\p{L})[\p{L}\p{M}\p{N}_]+/gu;

// Drops hashtag blocks and keeps single tags used as words inside a sentence.
export function cleanTitle(title) {
  const tag = HASHTAG.source;
  const text = title
    .replace(new RegExp(`(?:${tag}\\s*){2,}`, 'gu'), ' ')
    .replace(new RegExp(`(?:${tag}\\s*)+$`, 'u'), '')
    .replace(HASHTAG, (match) => match.slice(1))
    .replace(/\s+/g, ' ').replace(/[\s|·\-–—]+$/u, '').trim();
  if (/\p{L}/u.test(text)) return text;
  const tags = [...new Set((title.match(HASHTAG) || []).map((match) => match.slice(1)))];
  return tags.slice(0, 4).join(' · ') || title;
}
