import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';

const providers = {
  anthropic: {
    name: 'Anthropic', base: 'https://api.anthropic.com/v1',
    headers: (key: string): Record<string, string> => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }),
    models: (data: { id: string }[]) => data.map((model) => model.id),
    path: '/messages',
    body: (model: string, prompt: string) => ({ model, max_tokens: 2000, messages: [{ role: 'user', content: prompt }] }),
    text: (reply: any): string => (reply.content || []).map((part: { text?: string }) => part.text || '').join(''),
  },
  openai: {
    name: 'OpenAI', base: 'https://api.openai.com/v1',
    headers: (key: string): Record<string, string> => ({ authorization: `Bearer ${key}` }),
    models: (data: { id: string; created?: number }[]) => data
      .filter((model) => /^(gpt|o\d)/.test(model.id) && !/audio|realtime|image|tts|transcribe|search|instruct|embedding/.test(model.id))
      .toSorted((a, b) => (b.created || 0) - (a.created || 0)).map((model) => model.id),
    path: '/chat/completions',
    body: (model: string, prompt: string) => ({ model, messages: [{ role: 'user', content: prompt }] }),
    text: (reply: any): string => reply.choices?.[0]?.message?.content || '',
  },
};
type Provider = keyof typeof providers;

// The key stays in this tab only: the site is static and its domain hosts other pages.
const storageKey = (provider: Provider) => `sre-trends:ai-key:${provider}`;
const read = (name: string) => { try { return sessionStorage.getItem(name) || ''; } catch { return ''; } };
const write = (name: string, value: string) => {
  try { if (value) sessionStorage.setItem(name, value); else sessionStorage.removeItem(name); } catch { /* Storage can be disabled. */ }
};

export default function ScriptWriter({ brief }: { brief: string }) {
  const [provider, setProvider] = useState<Provider>(() => read('sre-trends:ai-provider') === 'openai' ? 'openai' : 'anthropic');
  const [key, setKey] = useState(() => read(storageKey(provider)));
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [language, setLanguage] = useState('English');
  const [script, setScript] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  function reset() {
    request.current?.abort();
    setModels([]); setModel(''); setScript(''); setError(''); setBusy(false);
  }

  async function call(path: string, body?: unknown) {
    const api = providers[provider];
    request.current = new AbortController();
    const response = await fetch(`${api.base}${path}`, {
      method: body ? 'POST' : 'GET', signal: request.current.signal,
      headers: { ...api.headers(key.trim()), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const reply = await response.json().catch(() => null);
    if (!response.ok) throw new Error(reply?.error?.message || `${api.name} returned HTTP ${response.status}.`);
    return reply;
  }

  async function run(task: () => Promise<void>) {
    setBusy(true); setError('');
    try { await task(); }
    catch (cause) {
      if ((cause as Error).name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    }
    setBusy(false);
  }

  const connect = () => run(async () => {
    const list = providers[provider].models((await call('/models')).data || []);
    if (!list.length) throw new Error('No text models are available for this key.');
    write(storageKey(provider), key.trim());
    write('sre-trends:ai-provider', provider);
    setModels(list); setModel(list[0]);
  });

  const generate = () => run(async () => {
    setScript('');
    const prompt = `${brief}\n\nThen write the full script for a 60-90 second video with a spoken hook, on-screen notes and a call to action. Answer in ${language}, in plain text.`;
    const text = providers[provider].text(await call(providers[provider].path, providers[provider].body(model, prompt)));
    if (!text) throw new Error('The model returned no text.');
    setScript(text);
  });

  return <section className="idea-box script-writer" aria-label="Write a script">
    <h3><Sparkles size={13} />Write a script with AI</h3>
    <p>Uses your own API key and may cost money. The key is kept only in this browser tab and sent only to the provider.</p>
    <div className="script-fields">
      <select aria-label="AI provider" value={provider} onChange={(event) => { const next = event.target.value as Provider; reset(); setProvider(next); setKey(read(storageKey(next))); }}>
        {Object.entries(providers).map(([id, api]) => <option key={id} value={id}>{api.name}</option>)}
      </select>
      <input type="password" aria-label="API key" placeholder="API key" autoComplete="off" value={key} onChange={(event) => { reset(); setKey(event.target.value); if (!event.target.value) write(storageKey(provider), ''); }} />
      {!models.length && <button className="button secondary" onClick={connect} disabled={busy || !key.trim()}>{busy ? 'Connecting...' : 'Connect'}</button>}
    </div>
    {!!models.length && <div className="script-fields">
      <select aria-label="Model" value={model} onChange={(event) => setModel(event.target.value)}>{models.map((id) => <option key={id}>{id}</option>)}</select>
      <select aria-label="Script language" value={language} onChange={(event) => setLanguage(event.target.value)}><option>English</option><option value="Spanish">Español</option></select>
      <button className="button primary" onClick={generate} disabled={busy}>{busy ? 'Writing...' : 'Write script'}</button>
    </div>}
    {error && <p className="script-error" role="alert">{error}</p>}
    {script && <>
      <pre className="script-output">{script}</pre>
      <button className="text-link" onClick={() => navigator.clipboard.writeText(script).catch(() => setError('Could not copy. Select the text instead.'))}>Copy script</button>
    </>}
  </section>;
}
