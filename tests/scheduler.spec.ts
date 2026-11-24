import { expect, test } from "@playwright/test";
import { buildSession, cardKey, dueCount, experienceForReview, freshProgress, mastery, rankForFailures, reviewCard } from "../src/scheduler";
import { defaultLearnerState } from "../src/storage";
import type { Deck } from "../src/types";

test("mixes due reviews with unseen cards", () => {
  const deck: Deck = {
    id: "mixture",
    name: "Mixture",
    domain: "Knowledge",
    symbol: "philosophy",
    description: "Scheduler fixture",
    questions: Array.from({ length: 20 }, (_, index) => ({ id: `card-${index}`, prompt: `Question ${index}`, answer: `Answer ${index}` })),
  };
  const state = defaultLearnerState();
  for (const card of deck.questions.slice(0, 10)) state.cards[cardKey(deck.id, card.id)] = { ...freshProgress(), dueAt: 0 };

  const session = buildSession(deck, state, 10);
  const due = session.filter((card) => state.cards[cardKey(deck.id, card.id)]).length;
  const unseen = session.length - due;

  expect(due).toBe(7);
  expect(unseen).toBe(3);
  expect(session.filter((card) => card.status === "due")).toHaveLength(7);
  expect(session.filter((card) => card.status === "unseen")).toHaveLength(3);
});

test("upgrades difficult cards and increases their experience value", () => {
  expect([0, 1, 2, 4, 5, 8, 9].map(rankForFailures)).toEqual([0, 0, 1, 1, 2, 2, 3]);
  expect(experienceForReview("hard", 0)).toBe(6);
  expect(experienceForReview("hard", 3)).toBe(18);
  expect(experienceForReview("easy", 3)).toBe(6);
  expect(experienceForReview("hard", 3, true)).toBe(5);
});

test("excludes retired cards from sessions, due counts, and mastery", () => {
  const deck: Deck = {
    id: "retired",
    name: "Retired",
    domain: "Knowledge",
    symbol: "philosophy",
    description: "Scheduler fixture",
    questions: [
      { id: "active-one", prompt: "Active one", answer: "One" },
      { id: "active-two", prompt: "Active two", answer: "Two" },
      { id: "retired", prompt: "Retired", answer: "Old", retiredAt: 1 },
    ],
  };
  const state = defaultLearnerState();
  state.cards[cardKey(deck.id, "active-one")] = { ...freshProgress(), successes: 1, dueAt: Date.now() + 86_400_000 };

  expect(buildSession(deck, state, 10).map((card) => card.id)).not.toContain("retired");
  expect(buildSession(deck, state, 10)).toHaveLength(2);
  expect(dueCount(deck, state)).toBe(1);
  expect(mastery(deck, state)).toBe(50);
});

test("uses Anki-like interval ordering", () => {
  const now = Date.now();
  const hard = reviewCard(freshProgress(now), "hard", now);
  const good = reviewCard(freshProgress(now), "good", now);
  const easy = reviewCard(freshProgress(now), "easy", now);
  expect(hard.dueAt).toBeLessThan(good.dueAt);
  expect(good.dueAt).toBeLessThan(easy.dueAt);
});
