import { expect, test } from "@playwright/test";
import { strainAfterReview, validateReplacements } from "../src/reforge";

test("strain grows on Again and heals through recall", () => {
  expect(strainAfterReview(0, "again")).toBe(1);
  expect(strainAfterReview(2, "hard")).toBe(2);
  expect(strainAfterReview(2, "good")).toBe(1);
  expect(strainAfterReview(4, "easy")).toBe(0);
});

test("replacement validation requires distinct, complete smaller cards", () => {
  const source = { id: "source", prompt: "Large question", answer: "Large answer" };
  expect(validateReplacements(source, [
    { id: "one", prompt: "First step?", answer: "First answer" },
    { id: "two", prompt: "Second step?", answer: "Second answer" },
  ])).toEqual([]);
  expect(validateReplacements(source, [
    { id: "one", prompt: "Repeated", answer: "Answer" },
    { id: "two", prompt: "Repeated", answer: "" },
  ])).toEqual(expect.arrayContaining(["Every card needs a front and back.", "Each card needs a distinct front."]));
});

test("Again persists an Ember and card strain before requeue", async ({ page }) => {
  await page.addInitScript(() => {
    const nativeTimeout = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => nativeTimeout(handler, timeout && timeout > 500 ? 5 : timeout, ...args)) as typeof window.setTimeout;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Draw a card" }).click();
  await page.getByRole("button", { name: "Flip study card" }).click();
  await page.getByRole("button", { name: "Again" }).click();

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("opus-pusillium:learner:v1") ?? "{}").embers)).toBe(1);
  await expect.poll(() => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("opus-pusillium:learner:v1") ?? "{}").cardAdaptation ?? {}).map((entry) => (entry as { strain: number }).strain))).toContain(1);
  await expect(page.getByLabel("1 embers")).toBeVisible();
});

test("reforges a strained card into persistent unseen cards", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("opus-pusillium:learner:v1", JSON.stringify({
      version: 1,
      difficulty: "adventurer",
      experience: 0,
      streak: 0,
      lastStudyDate: null,
      embers: 3,
      cards: {},
      cardAdaptation: { "latin:latin-1": { strain: 3 } },
      reforges: {},
      decks: {},
      deckEdits: {},
      librarySort: { field: "name", direction: "asc" },
    }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Decks" }).click();
  await expect(page.getByRole("article", { name: "Latin deck" })).toContainText("1 need attention");
  await page.getByRole("button", { name: "Edit Latin deck" }).click();
  const attention = page.getByRole("region", { name: "Cards ready to reforge" });
  await expect(attention).toContainText("Strain 3 · ready to reforge");
  await attention.getByRole("button", { name: "Reforge · ♨ 3" }).click();

  const wizard = page.getByRole("dialog", { name: /Reforge/ });
  await expect(wizard).toContainText("♨ 3 Embers");
  const sourcePrompt = await wizard.locator(".source-card h3").textContent();
  await wizard.getByLabel("Front").nth(0).fill("What is the first smaller idea?");
  await wizard.getByLabel("Back").nth(0).fill("The first idea.");
  await wizard.getByLabel("Front").nth(1).fill("What is the second smaller idea?");
  await wizard.getByLabel("Back").nth(1).fill("The second idea.");
  await wizard.getByRole("button", { name: "Spend 3 Embers · Reforge into 2 cards" }).click();

  await page.getByRole("button", { name: "Edit Latin deck" }).click();
  await expect(page.getByRole("heading", { name: /1 retired/ })).toBeVisible();
  const visibleCards = page.locator(".editable-cards .editable-card");
  await expect(visibleCards.last()).toHaveClass(/is-retired/);
  await expect(visibleCards.last()).toContainText(sourcePrompt ?? "");
  await expect(visibleCards.last()).toHaveCSS("filter", "grayscale(1)");
  await page.getByPlaceholder("Search prompts and answers").fill("smaller idea");
  await expect(page.getByLabel("Front")).toHaveCount(2);
  await expect(page.getByText("♨ Reforge · 3")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("opus-pusillium:learner:v1") ?? "{}").embers)).toBe(0);
  await expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("opus-pusillium:learner:v1") ?? "{}").reforges ?? {}).length)).toBe(1);
});

test("opens Reforge directly when a card cracks during study", async ({ page }) => {
  await page.addInitScript(() => {
    const nativeTimeout = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => nativeTimeout(handler, timeout && timeout > 500 ? 5 : timeout, ...args)) as typeof window.setTimeout;
    const cardAdaptation = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`latin:latin-${index + 1}`, { strain: 2 }]));
    localStorage.setItem("opus-pusillium:learner:v1", JSON.stringify({ version: 1, difficulty: "adventurer", experience: 0, streak: 0, lastStudyDate: null, embers: 2, cards: {}, cardAdaptation, reforges: {}, decks: {}, deckEdits: {} }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Draw a card" }).click();
  await page.getByRole("button", { name: "Flip study card" }).click();
  await page.getByRole("button", { name: "Again" }).click();

  const reforge = page.getByRole("button", { name: "Reforge now · ♨ 3" });
  await expect(reforge).toBeVisible();
  await reforge.click();
  await expect(page.getByRole("dialog", { name: /Reforge/ })).toBeVisible();
  await expect(page.getByText("THE DECK AWAITS")).not.toBeVisible();
});

test("recovers retired sources from earlier reforge records once", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("opus-pusillium:learner:v1")) return;
    localStorage.setItem("opus-pusillium:learner:v1", JSON.stringify({
      version: 1,
      difficulty: "adventurer",
      experience: 0,
      streak: 0,
      lastStudyDate: null,
      embers: 0,
      cards: {},
      cardAdaptation: {},
      reforges: {
        legacy: {
          id: "legacy",
          deckId: "latin",
          sourceCard: { id: "latin-1", prompt: "What is the old broad Latin card?", answer: "An old answer." },
          replacements: [{ id: "replacement", prompt: "Smaller question?", answer: "Smaller answer." }],
          cost: 3,
          createdAt: 1,
          method: "manual",
        },
      },
      decks: {},
      deckEdits: {},
      librarySort: { field: "name", direction: "asc" },
    }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Decks" }).click();
  await page.getByRole("button", { name: "Edit Latin deck" }).click();
  const retired = page.locator(".editable-card.is-retired");
  await expect(retired).toHaveCount(1);
  await expect(retired).toContainText("What is the old broad Latin card?");
  await expect(retired).toHaveCSS("filter", "grayscale(1)");
  await expect(page.getByRole("heading", { name: /1 retired/ })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Decks" }).click();
  await page.getByRole("button", { name: "Edit Latin deck" }).click();
  await expect(page.locator(".editable-card.is-retired")).toHaveCount(1);
});

test("shows the current strain as card fractures", async ({ page }) => {
  await page.addInitScript(() => {
    const cards = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`latin:latin-${index + 1}`, { intervalDays: 1, ease: 2.5, dueAt: 0, lastReviewedAt: 0, successes: 0, failures: 3 }]));
    const cardAdaptation = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`latin:latin-${index + 1}`, { strain: 3 }]));
    localStorage.setItem("opus-pusillium:learner:v1", JSON.stringify({ version: 1, difficulty: "adventurer", experience: 0, streak: 0, lastStudyDate: null, embers: 3, cards, cardAdaptation, reforges: {}, decks: {}, deckEdits: {} }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Draw a card" }).click();
  const card = page.getByRole("button", { name: "Flip study card" });
  await expect(card).toHaveClass(/strain-3/);
  await expect(card.locator(".card-cracks").first()).toBeVisible();
  await expect(card).toContainText("Ready to reforge");
  await expect(page.getByRole("button", { name: "Reforge now · ♨ 3" })).toBeVisible();
});
