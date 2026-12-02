import { useState } from "react";
import { CardCracks } from "./CardCracks";
import { REFORGE_COST, REFORGE_STRAIN } from "./reforge";
import { cardKey } from "./scheduler";
import { Sigil, symbolCatalog } from "./Sigil";
import type { Deck, DeckEdit, LearnerState, StudyCard } from "./types";

const PAGE_SIZE = 50;

type DeckEditorViewProps = {
  deck: Deck;
  state: LearnerState;
  close: () => void;
  save: (edit: DeckEdit) => void;
  share: () => void;
  reforge: (card: StudyCard) => void;
};

function SigilDialog({ current, choose, close }: { current: Deck["symbol"]; choose: (symbol: Deck["symbol"], name: string) => void; close: () => void }) {
  return <div className="editor-overlay" role="presentation"><section className="symbol-dialog" role="dialog" aria-modal="true" aria-label="Choose deck sigil">
    <header><div><p className="eyebrow">DOMAIN SIGIL</p><h2>Choose a symbol</h2></div><button className="icon-button" onClick={close} aria-label="Close sigil picker">×</button></header>
    <div className="symbol-picker">{symbolCatalog.map((entry) => <button className={current === entry.id ? "selected" : ""} onClick={() => choose(entry.id, entry.name)} key={entry.id} title={entry.name}><Sigil symbol={entry.id} /><small>{entry.name}</small></button>)}</div>
  </section></div>;
}

function CardEditorDialog({ card, deck, state, save, remove, reforge, close }: { card: StudyCard; deck: Deck; state: LearnerState; save: (card: StudyCard) => void; remove: (id: string) => void; reforge: (card: StudyCard) => void; close: () => void }) {
  const [draft, setDraft] = useState<StudyCard>({ ...card });
  const retired = Boolean(card.retiredAt);
  const strain = state.cardAdaptation[cardKey(deck.id, card.id)]?.strain ?? 0;
  return <div className="editor-overlay" role="presentation"><section className="card-edit-dialog" role="dialog" aria-modal="true" aria-label={`Edit card: ${card.prompt}`}>
    <header><div><p className="eyebrow">CARD WORKSHOP</p><h2>{retired ? "Retired card" : "Edit card"}</h2></div><button className="icon-button" onClick={close} aria-label="Close card editor">×</button></header>
    <div className="card-edit-layout">
      <div className="card-edit-previews">
        <div><span className="card-preview-label">Front preview</span><div className="card-face card-edit-face"><span className="corner-mark">✦</span><Sigil symbol={deck.symbol} /><p className="eyebrow">ARCANE {deck.name.toUpperCase()}</p><h3>{draft.prompt || "Your question"}</h3></div></div>
        <div><span className="card-preview-label">Back preview</span><div className="card-face card-edit-face card-edit-back"><span className="corner-mark">✦</span><Sigil symbol={deck.symbol} /><p className="eyebrow">THE ANSWER</p><p className="answer">{draft.answer || "Your answer"}</p></div></div>
      </div>
      <div className="card-edit-fields">
        <label>Front<textarea rows={6} value={draft.prompt} onChange={(event) => setDraft({ ...draft, prompt: event.target.value })} placeholder="Write the question" /></label>
        <label>Back<textarea rows={6} value={draft.answer} onChange={(event) => setDraft({ ...draft, answer: event.target.value })} placeholder="Write the answer" /></label>
      </div>
    </div>
    <footer><button className="text-button danger-text" onClick={() => { remove(card.id); close(); }}>Delete card</button>{!retired && strain >= REFORGE_STRAIN && <button className="text-button" disabled={state.embers < REFORGE_COST} onClick={() => reforge(draft)}>{state.embers >= REFORGE_COST ? `Reforge · ♨ ${REFORGE_COST}` : `Needs ♨ ${REFORGE_COST}`}</button>}<span className="footer-spacer" /><button className="text-button" onClick={close}>Cancel</button><button className="primary" onClick={() => { save(draft); close(); }}>Save card</button></footer>
  </section></div>;
}

export function DeckEditorView({ deck, state, close, save, share, reforge }: DeckEditorViewProps) {
  const [draft, setDraft] = useState<DeckEdit>({ name: deck.name, domain: deck.domain, symbol: deck.symbol, description: deck.description, questions: deck.questions.map((card) => ({ ...card })) });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [sigilOpen, setSigilOpen] = useState(false);
  const allCards = draft.questions ?? [];
  const activeCount = allCards.filter((card) => !card.retiredAt).length;
  const retiredCount = allCards.length - activeCount;
  const strainedCards = allCards.filter((card) => !card.retiredAt && (state.cardAdaptation[cardKey(deck.id, card.id)]?.strain ?? 0) >= REFORGE_STRAIN);
  const matches = [...allCards].sort((left, right) => Number(Boolean(left.retiredAt)) - Number(Boolean(right.retiredAt))).filter((card) => `${card.prompt} ${card.answer}`.toLowerCase().includes(query.toLowerCase()));
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleCards = matches.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE);
  const selectedCard = selectedCardId ? allCards.find((card) => card.id === selectedCardId) : undefined;
  const updateCard = (card: StudyCard) => setDraft((current) => ({ ...current, questions: (current.questions ?? []).map((entry) => entry.id === card.id ? card : entry) }));
  const removeCard = (id: string) => setDraft((current) => ({ ...current, questions: (current.questions ?? []).filter((card) => card.id !== id) }));
  const addCard = () => {
    const card = { id: `custom-${crypto.randomUUID()}`, prompt: "New question", answer: "New answer" };
    setDraft((current) => ({ ...current, questions: [card, ...(current.questions ?? [])] }));
    setQuery("");
    setPage(0);
    setSelectedCardId(card.id);
  };
  const sigilName = symbolCatalog.find((entry) => entry.id === draft.symbol)?.name ?? draft.symbol;
  return <main className="screen deck-editor-view">
    <header className="editor-view-header"><button className="text-button" onClick={close} aria-label="Back to decks">← Decks</button><div className="title"><p className="eyebrow">DECK WORKSHOP</p><h2>Edit deck</h2></div><div className="editor-view-actions"><button className="text-button" onClick={share} aria-label="Share over LAN">Share</button><button className="primary" onClick={() => save(draft)}>Save deck</button></div></header>
    <div className="editor-view-scroll">
      <section className="editor-identity"><div className="editor-fields"><label>Name<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label><label>Domain<input value={draft.domain} onChange={(event) => setDraft({ ...draft, domain: event.target.value })} /></label><label className="wide-field">Description<textarea rows={2} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label></div><button className="editor-sigil-button" onClick={() => setSigilOpen(true)} aria-label="Change deck sigil"><Sigil symbol={draft.symbol} /><small>{sigilName}</small><span>Change</span></button></section>
      {strainedCards.length > 0 && <section className="needs-attention" aria-labelledby="needs-attention-title"><div><p className="eyebrow">NEEDS ATTENTION</p><h3 id="needs-attention-title">Cards ready to reforge</h3><p className="muted">These cards have repeatedly resisted recall. Splitting them may make each idea easier to learn.</p></div><div className="attention-cards">{strainedCards.map((card) => { const strain = state.cardAdaptation[cardKey(deck.id, card.id)]?.strain ?? 0; return <article key={card.id}><div><strong>{card.prompt}</strong><small>Strain {strain} · ready to reforge</small></div><button disabled={state.embers < REFORGE_COST} onClick={() => reforge(card)}>{state.embers >= REFORGE_COST ? `Reforge · ♨ ${REFORGE_COST}` : `Needs ♨ ${REFORGE_COST}`}</button></article>; })}</div></section>}
      <section className="editor-card-toolbar"><div><p className="eyebrow">LEARNING CARDS</p><h3>{activeCount} cards{retiredCount > 0 ? ` · ${retiredCount} retired` : ""}</h3></div><input className="card-search" type="search" placeholder="Search prompts and answers" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} /><button className="primary" onClick={addCard}>+ Add card</button></section>
      <div className="editor-card-grid">{visibleCards.map((card) => { const retired = Boolean(card.retiredAt); const strain = state.cardAdaptation[cardKey(deck.id, card.id)]?.strain ?? 0; return <button className={`editor-card-preview ${retired ? "is-retired" : ""} ${!retired && strain >= REFORGE_STRAIN ? "is-strained" : ""}`} key={card.id} onClick={() => setSelectedCardId(card.id)} aria-label={`Edit card: ${card.prompt}${retired ? " (retired)" : ""}`}><div className="card-face editor-card-face"><CardCracks strain={strain} /><span className="corner-mark">✦</span><span className="card-status">{retired ? "Retired" : strain >= REFORGE_STRAIN ? "Ready to reforge" : strain > 0 ? `Strain ${strain}` : "Card"}</span><Sigil symbol={draft.symbol} /><p className="eyebrow">ARCANE {draft.name.toUpperCase()}</p><h3>{card.prompt}</h3><small>Tap to edit</small></div></button>; })}</div>
      {matches.length === 0 && <p className="muted editor-limit">No cards match “{query}”.</p>}
    </div>
    <nav className="editor-pagination" aria-label="Card pages"><button onClick={() => setPage(currentPage - 1)} disabled={currentPage === 0} aria-label="Previous card page">←</button><span>Page {currentPage + 1} of {pageCount} · {matches.length} cards</span><button onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount - 1} aria-label="Next card page">→</button></nav>
    {sigilOpen && <SigilDialog current={draft.symbol} close={() => setSigilOpen(false)} choose={(symbol, name) => { setDraft({ ...draft, symbol, domain: name }); setSigilOpen(false); }} />}
    {selectedCard && <CardEditorDialog card={selectedCard} deck={{ ...deck, ...draft }} state={state} save={updateCard} remove={removeCard} reforge={reforge} close={() => setSelectedCardId(null)} />}
  </main>;
}
