import { useState } from "react";
import { clearDeepSeekKey, DEFAULT_DEEPSEEK_SETTINGS, loadDeepSeekSettings, saveDeepSeekSettings, type DeepSeekSettings } from "./ai/deepseek";

export function DeepSeekSettingsDialog({ close, save }: { close: () => void; save: (settings: DeepSeekSettings) => void }) {
  const [draft, setDraft] = useState<DeepSeekSettings>(loadDeepSeekSettings);
  const [error, setError] = useState("");
  const submit = () => {
    const apiKey = draft.apiKey.trim();
    const baseUrl = draft.baseUrl.trim();
    if (!apiKey) { setError("Enter a DeepSeek API key."); return; }
    if (!/^https?:\/\//i.test(baseUrl)) { setError("The API base URL must start with http:// or https://."); return; }
    const settings = saveDeepSeekSettings({ ...draft, apiKey, baseUrl });
    save(settings);
    close();
  };
  const forget = () => {
    clearDeepSeekKey();
    save({ ...loadDeepSeekSettings(), apiKey: "" });
    close();
  };
  return <div className="editor-overlay" role="presentation"><section className="deck-editor deepseek-dialog" role="dialog" aria-modal="true" aria-label="DeepSeek settings">
    <header><div><p className="eyebrow">AI ASSIST</p><h2>DeepSeek connection</h2></div><button className="icon-button" onClick={close} aria-label="Close DeepSeek settings">×</button></header>
    <p className="deepseek-note">The API key is sent directly from this browser to DeepSeek. It is kept for this tab unless you choose to remember it on this device.</p>
    <div className="editor-fields">
      <label>API key<input type="password" autoComplete="off" spellCheck={false} value={draft.apiKey} onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })} placeholder="sk-…" /></label>
      <label>Model<select value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })}><option value="deepseek-chat">deepseek-chat</option><option value="deepseek-reasoner">deepseek-reasoner</option></select></label>
      <label className="wide-field">API base URL<input value={draft.baseUrl} onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })} placeholder={DEFAULT_DEEPSEEK_SETTINGS.baseUrl} /></label>
      <label className="deepseek-check wide-field"><input type="checkbox" checked={draft.rememberKey} onChange={(event) => setDraft({ ...draft, rememberKey: event.target.checked })} />Remember API key on this device<small>Convenient, but browser storage cannot keep a long-lived key fully secret. Prefer a restricted key.</small></label>
    </div>
    {error && <p className="reforge-errors" role="alert">{error}</p>}
    <footer className="dialog-footer">{draft.apiKey && <button className="text-button danger-text" onClick={forget}>Remove saved key</button>}<span className="footer-spacer" /><button className="text-button" onClick={close}>Cancel</button><button className="primary" onClick={submit}>Save settings</button></footer>
  </section></div>;
}
