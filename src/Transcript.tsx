import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';

// Transcripts belong to the creators, so they live in a private repository that only the owner's token can read.
const repository = 'https://api.github.com/repos/asancheza/sre-trends-transcripts';
const storageKey = 'sre-trends:github-token';
const POLL_MS = 10_000;
const POLLS = 36;

type Saved = { fetchedAt: string; segments?: { time: string; text: string }[]; error?: string };

const readToken = () => { try { return sessionStorage.getItem(storageKey) || ''; } catch { return ''; } };
const writeToken = (value: string) => {
  try { if (value) sessionStorage.setItem(storageKey, value); else sessionStorage.removeItem(storageKey); } catch { /* Storage can be disabled. */ }
};

export default function Transcript({ videoId }: { videoId: string }) {
  const [token, setToken] = useState(readToken);
  const [saved, setSaved] = useState<Saved>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const request = useRef<AbortController>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  async function api(path: string, signal: AbortSignal, init: RequestInit = {}) {
    const response = await fetch(`${repository}${path}`, {
      ...init, signal, cache: 'no-store',
      headers: { authorization: `Bearer ${token.trim()}`, accept: 'application/vnd.github.raw+json' },
    });
    if (response.status === 401) { writeToken(''); throw new Error('GitHub rejected the token.'); }
    return response;
  }

  async function read(signal: AbortSignal): Promise<Saved | undefined> {
    const response = await api(`/contents/transcripts/${videoId}.json`, signal);
    if (response.status === 404) return;
    if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
    return response.json();
  }

  async function load() {
    request.current = new AbortController();
    const { signal } = request.current;
    setError(''); setSaved(undefined); setStatus('Looking for a saved transcript...');
    try {
      const previous = await read(signal);
      if (previous?.segments) { writeToken(token.trim()); setSaved(previous); setStatus(''); return; }
      const started = await api('/actions/workflows/transcript.yml/dispatches', signal, {
        method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { video_id: videoId } }),
      });
      if (!started.ok) throw new Error(`Could not start the workflow (HTTP ${started.status}). The token needs access to sre-trends-transcripts with Actions read and write and Contents read.`);
      writeToken(token.trim());
      setStatus('GitHub is reading the video. This usually takes 1 to 3 minutes; keep this panel open.');
      for (let attempt = 0; attempt < POLLS; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        signal.throwIfAborted();
        const result = await read(signal);
        if (result && result.fetchedAt !== previous?.fetchedAt) {
          setStatus('');
          if (result.segments) setSaved(result); else setError(result.error || 'No transcript could be read.');
          return;
        }
      }
      throw new Error('The workflow has not finished. Check the Actions tab of sre-trends-transcripts and try again.');
    } catch (cause) {
      if (signal.aborted) return;
      setStatus('');
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    }
  }

  const copy = () => navigator.clipboard.writeText(saved!.segments!.map(({ text }) => text).join('\n'))
    .then(() => setCopied(true), () => setError('Could not copy. Select the text instead.'));

  return <section className="idea-box script-writer" aria-label="Transcript">
    <h3><FileText size={13} />Transcript</h3>
    {!saved && <>
      <p>Private: needs a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">fine-grained GitHub token</a> limited to sre-trends-transcripts (Actions: read and write, Contents: read). It is kept only in this browser tab and sent only to GitHub.</p>
      <div className="script-fields">
        <input type="password" aria-label="GitHub token" placeholder="GitHub token" autoComplete="off" value={token} onChange={(event) => { setToken(event.target.value); if (!event.target.value) writeToken(''); }} />
        <button className="button secondary" onClick={load} disabled={!!status || !token.trim()}>View transcript</button>
      </div>
    </>}
    {status && <p role="status">{status}</p>}
    {error && <p className="script-error" role="alert">{error}</p>}
    {saved?.segments && <>
      <div className="script-output transcript-output">{saved.segments.map(({ time, text }, index) => <div key={index}><span>{time}</span>{text}</div>)}</div>
      <button className="text-link" onClick={copy}>{copied ? 'Copied' : 'Copy transcript'}</button>
    </>}
  </section>;
}
