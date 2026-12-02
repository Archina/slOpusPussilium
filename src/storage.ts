import { useEffect, useState } from "react";
import { initializeSyncFoundation } from "./sync/database";
import type { LearnerState } from "./types";

const STORAGE_KEY = "opus-pusillium:learner:v1";

export const todayKey = (date = new Date()) => date.toISOString().slice(0, 10);

export const defaultLearnerState = (): LearnerState => ({
  version: 1,
  difficulty: "adventurer",
  experience: 0,
  streak: 0,
  lastStudyDate: null,
  embers: 0,
  cards: {},
  cardAdaptation: {},
  reforges: {},
  retiredSourceMigration: 1,
  decks: {},
  deckEdits: {},
  customDecks: [],
  librarySort: { field: "name", direction: "asc" },
});

function loadState(): LearnerState {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (!value) return defaultLearnerState();
    const parsed = JSON.parse(value) as Partial<LearnerState> & { points?: number };
    return { ...defaultLearnerState(), ...parsed, experience: parsed.experience ?? parsed.points ?? 0, embers: parsed.embers ?? 0, cards: parsed.cards ?? {}, cardAdaptation: parsed.cardAdaptation ?? {}, reforges: parsed.reforges ?? {}, retiredSourceMigration: parsed.retiredSourceMigration ?? 0, decks: parsed.decks ?? {}, deckEdits: parsed.deckEdits ?? {}, customDecks: parsed.customDecks ?? [], librarySort: parsed.librarySort ?? { field: "name", direction: "asc" } };
  } catch {
    return defaultLearnerState();
  }
}

export function useLearnerState() {
  const [state, setState] = useState<LearnerState>(loadState);
  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(state)), [state]);
  useEffect(() => { void initializeSyncFoundation(state).catch((error) => console.warn("Sync foundation initialization failed", error)); }, []);
  return [state, setState] as const;
}
