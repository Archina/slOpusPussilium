import type { Deck, LearnerState, Rating, StudyCard } from "./types";
import { cardKey } from "./scheduler";

export const REFORGE_COST = 3;
export const REFORGE_STRAIN = 3;
export const MAX_REFORGE_CARDS = 8;

export function strainAfterReview(strain: number, rating: Rating) {
  if (rating === "again") return strain + 1;
  if (rating === "good") return Math.max(0, strain - 1);
  if (rating === "easy") return 0;
  return strain;
}

export function validateReplacements(source: StudyCard, replacements: StudyCard[]) {
  const errors: string[] = [];
  if (replacements.length < 2) errors.push("Create at least two smaller cards.");
  if (replacements.length > MAX_REFORGE_CARDS) errors.push(`Use no more than ${MAX_REFORGE_CARDS} cards.`);
  if (replacements.some((card) => !card.prompt.trim() || !card.answer.trim())) errors.push("Every card needs a front and back.");
  const fronts = replacements.map((card) => card.prompt.trim().toLocaleLowerCase());
  if (new Set(fronts).size !== fronts.length) errors.push("Each card needs a distinct front.");
  if (replacements.some((card) => card.prompt.trim() === source.prompt.trim() && card.answer.trim() === source.answer.trim())) errors.push("A replacement must be smaller than the original card.");
  return errors;
}

export function applyManualReforge(state: LearnerState, deck: Deck, source: StudyCard, draft: StudyCard[], now = Date.now()): LearnerState {
  const key = cardKey(deck.id, source.id);
  if (source.retiredAt) throw new Error("This card is already retired.");
  if ((state.cardAdaptation[key]?.strain ?? 0) < REFORGE_STRAIN) throw new Error("This card is not ready to reforge.");
  if (state.embers < REFORGE_COST) throw new Error("Not enough Embers.");
  const errors = validateReplacements(source, draft);
  if (errors.length) throw new Error(errors[0]);
  const reforgeId = crypto.randomUUID();
  const sourceCard: StudyCard = { id: source.id, prompt: source.prompt, answer: source.answer, sourceCardId: source.sourceCardId, reforgeId: source.reforgeId };
  const replacements = draft.map((card) => ({ ...card, prompt: card.prompt.trim(), answer: card.answer.trim(), sourceCardId: source.id, reforgeId }));
  const sourceIndex = deck.questions.findIndex((card) => card.id === source.id);
  if (sourceIndex < 0) throw new Error("The source card is no longer in this deck.");
  const questions = [...deck.questions];
  questions.splice(sourceIndex, 1, ...replacements);
  questions.push({ ...source, retiredAt: now });
  return {
    ...state,
    embers: state.embers - REFORGE_COST,
    deckEdits: { ...state.deckEdits, [deck.id]: { name: deck.name, domain: deck.domain, symbol: deck.symbol, description: deck.description, questions } },
    reforges: { ...state.reforges, [reforgeId]: { id: reforgeId, deckId: deck.id, sourceCard, replacements, cost: REFORGE_COST, createdAt: now, method: "manual" } },
  };
}
