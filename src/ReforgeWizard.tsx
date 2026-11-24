import { useState } from "react";
import { loadDeepSeekSettings, suggestReforge, type DeepSeekSettings } from "./ai/deepseek";
import { DeepSeekSettingsDialog } from "./DeepSeekSettingsDialog";
import { MAX_REFORGE_CARDS, REFORGE_COST, validateReplacements } from "./reforge";
import type { Deck, StudyCard } from "./types";

const blankCard = (): StudyCard => ({ id: `reforged-${crypto.randomUUID()}`, prompt: "", answer: "" });

export function ReforgeWizard({ deck, source, embers, close, commit }: { deck: Deck; source: StudyCard; embers: number; close: () => void; commit: (cards: StudyCard[]) => void }) {
  const [cards, setCards] = useState<StudyCard[]>(() => [blankCard(), blankCard()]);
  const [attempted, setAttempted] = useState(false);
  const [settings, setSettings] = useState<DeepSeekSettings>(loadDeepSeekSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [hint, setHint] = useState("");
  const errors = validateReplacements(source, cards);
  const generate = async (config = settings) => {
    if (!config.apiKey) { setSettingsOpen(true); return; }
    setAiBusy(true);
    setAiError("");
    try {
      const suggestion = await suggestReforge(config, deck, source, hint);
      setCards(suggestion.map((card) => ({ id: `reforged-${crypto.randomUUID()}`, prompt: card.front, answer: card.back })));
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "DeepSeek could not suggest cards.");
    } finally {
      setAiBusy(false);
    }
  };
  const update = (id: string, field: "prompt" | "answer", value: string) => setCards((current) => current.map((card) => card.id === id ? { ...card, [field]: value } : card));
  const submit = () => {
    setAttempted(true);
    if (errors.length === 0 && embers >= REFORGE_COST) commit(cards);
  };
  return <div className="editor-overlay reforge-overlay" role="presentation"><section className="deck-editor reforge-wizard" role="dialog" aria-modal="true" aria-label={`Reforge ${source.prompt}`}>
    <header><div><p className="eyebrow">THE REFORGE</p><h2>Break one card into smaller ideas</h2></div><button className="icon-button" onClick={close} aria-label="Close Reforge">×</button></header>
    <div className="reforge-balance"><span>♨ {embers} Embers</span><small>Commit cost: {REFORGE_COST}</small></div>
    <article className="source-card"><p className="eyebrow">STRAINED CARD · {deck.name.toUpperCase()}</p><h3>{source.prompt}</h3><p>{source.answer}</p></article>
    <section className="reforge-ai"><div className="reforge-ai-heading"><div><p className="eyebrow">AI ASSIST</p><small>Optional. Only the source card, deck name/domain, and your guidance are sent to DeepSeek.</small></div><button className="text-button" onClick={() => setSettingsOpen(true)}>DeepSeek settings</button></div><label>Optional guidance<input value={hint} onChange={(event) => setHint(event.target.value)} placeholder="e.g. preserve the Latin terminology" /></label><div className="reforge-ai-actions"><small>Suggestions replace the draft below and remain fully editable.</small><button className="primary" disabled={aiBusy} onClick={() => void generate()}>{aiBusy ? "Consulting DeepSeek…" : settings.apiKey ? "Suggest with DeepSeek" : "Connect DeepSeek"}</button></div>{aiError && <p className="reforge-ai-error" role="alert">{aiError}</p>}</section>
    <div className="reforge-heading"><div><p className="eyebrow">SMALLER CARDS</p><p className="muted">Each card should test one idea that can stand on its own.</p></div><button className="text-button" disabled={cards.length >= MAX_REFORGE_CARDS} onClick={() => setCards((current) => [...current, blankCard()])}>+ Add card</button></div>
    <div className="reforge-cards">{cards.map((card, index) => <article className="editable-card" key={card.id}><span className="reforge-number">{index + 1}</span><label>Front<textarea rows={2} value={card.prompt} onChange={(event) => update(card.id, "prompt", event.target.value)} placeholder="A focused question" /></label><label>Back<textarea rows={2} value={card.answer} onChange={(event) => update(card.id, "answer", event.target.value)} placeholder="One concise answer" /></label><button className="remove-card" disabled={cards.length <= 2} onClick={() => setCards((current) => current.filter((entry) => entry.id !== card.id))} aria-label={`Remove replacement card ${index + 1}`}>×</button></article>)}</div>
    {attempted && errors.length > 0 && <div className="reforge-errors" role="alert">{errors.map((error) => <p key={error}>{error}</p>)}</div>}
    <footer><button className="text-button" onClick={close}>Cancel</button><button className="primary" disabled={embers < REFORGE_COST} onClick={submit}>Spend {REFORGE_COST} Embers · Reforge into {cards.length} cards</button></footer>
    {settingsOpen && <DeepSeekSettingsDialog close={() => setSettingsOpen(false)} save={(next) => { setSettings(next); setSettingsOpen(false); setAiError(""); }} />}
  </section></div>;
}
