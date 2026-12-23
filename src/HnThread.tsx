import { useEffect, useState } from 'react';

type HnNode = {
  id: number; author: string | null; text: string | null; url?: string | null; children?: HnNode[];
};

const TOP_COMMENTS = 30;
const REPLIES = 5;
const DEPTH = 3;

// DOMParser never runs scripts or loads images; only the text is rendered.
const plainText = (html: string) => new DOMParser()
  .parseFromString(html.replace(/<p>/gi, '\n\n'), 'text/html').body.textContent?.trim() || '';

function Comments({ nodes, depth }: { nodes: HnNode[]; depth: number }) {
  const visible = nodes.filter((node) => node.text).slice(0, depth ? REPLIES : TOP_COMMENTS);
  return <ul>{visible.map((node) => <li key={node.id}>
    <strong>{node.author}</strong>
    <p>{plainText(node.text!)}</p>
    {depth + 1 < DEPTH && !!node.children?.length && <Comments nodes={node.children} depth={depth + 1} />}
  </li>)}</ul>;
}

export default function HnThread({ id }: { id: string }) {
  const [thread, setThread] = useState<HnNode | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`https://hn.algolia.com/api/v1/items/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`)))
      .then(setThread)
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id]);

  const link = `https://news.ycombinator.com/item?id=${encodeURIComponent(id)}`;
  const replies = thread?.children?.filter((node) => node.text) || [];
  return <section className="hn-thread" aria-label="Hacker News thread">
    {!thread && <p role="status">{failed ? 'Could not load the thread.' : 'Loading the thread…'}</p>}
    {thread?.text && <p className="hn-post">{plainText(thread.text)}</p>}
    {thread?.url && <p className="hn-note">This story links to an external article, which is not copied here. Use “Open original” to read it.</p>}
    {thread && <>
      <h3>Comments</h3>
      {replies.length ? <Comments nodes={replies} depth={0} /> : <p className="hn-note">No comments yet.</p>}
    </>}
    <a className="text-link" href={link} target="_blank" rel="noreferrer">Full thread on Hacker News ↗</a>
  </section>;
}
