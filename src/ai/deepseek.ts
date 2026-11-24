import type { Deck, StudyCard } from "../types";

const SETTINGS_KEY = "opus-pusillium:deepseek:settings:v1";
const SESSION_KEY = "opus-pusillium:deepseek:key";
const REMEMBERED_KEY = "opus-pusillium:deepseek:key:remembered";

export type DeepSeekSettings = {
  apiKey: string;
  model: string;
  baseUrl: string;
  rememberKey: boolean;
};

export type DeepSeekSuggestion = {
  front: string;
  back: string;
};

export const DEFAULT_DEEPSEEK_SETTINGS: DeepSeekSettings = {
  apiKey: "",
  model: "deepseek-chat",
  baseUrl: "https://api.deepseek.com",
  rememberKey: false,
};

function storedSettings(): Partial<DeepSeekSettings> {
  try {
    const value = localStorage.getItem(SETTINGS_KEY);
    if (!value) return {};
    const parsed = JSON.parse(value) as unknown;
    return typeof parsed === "object" && parsed !== null ? parsed as Partial<DeepSeekSettings> : {};
  } catch {
    return {};
  }
}

export function loadDeepSeekSettings(): DeepSeekSettings {
  const stored = storedSettings();
  const rememberKey = stored.rememberKey ?? false;
  return {
    ...DEFAULT_DEEPSEEK_SETTINGS,
    ...stored,
    rememberKey,
    apiKey: sessionStorage.getItem(SESSION_KEY) ?? (rememberKey ? localStorage.getItem(REMEMBERED_KEY) ?? "" : ""),
  };
}

export function saveDeepSeekSettings(settings: DeepSeekSettings) {
  const normalized = { ...settings, apiKey: settings.apiKey.trim(), baseUrl: settings.baseUrl.trim().replace(/\/+$/, "") || DEFAULT_DEEPSEEK_SETTINGS.baseUrl };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ model: normalized.model, baseUrl: normalized.baseUrl, rememberKey: normalized.rememberKey }));
  if (!normalized.apiKey) {
    clearDeepSeekKey();
    return normalized;
  }
  if (normalized.rememberKey) {
    localStorage.setItem(REMEMBERED_KEY, normalized.apiKey);
    sessionStorage.removeItem(SESSION_KEY);
  } else {
    sessionStorage.setItem(SESSION_KEY, normalized.apiKey);
    localStorage.removeItem(REMEMBERED_KEY);
  }
  return normalized;
}

export function clearDeepSeekKey() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(REMEMBERED_KEY);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseSuggestion(content: string): DeepSeekSuggestion[] {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("DeepSeek returned an unreadable response.");
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  const entries = isRecord(parsed) && Array.isArray(parsed.cards) ? parsed.cards : Array.isArray(parsed) ? parsed : [];
  const cards = entries.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.front !== "string" || typeof entry.back !== "string") return [];
    const front = entry.front.trim();
    const back = entry.back.trim();
    return front && back ? [{ front, back }] : [];
  }).slice(0, 8);
  if (cards.length < 2) throw new Error("DeepSeek returned fewer than two usable cards.");
  return cards;
}

export async function suggestReforge(settings: DeepSeekSettings, deck: Pick<Deck, "name" | "domain">, source: Pick<StudyCard, "prompt" | "answer">, hint: string, signal?: AbortSignal) {
  if (!settings.apiKey.trim()) throw new Error("Add a DeepSeek API key first.");
  const endpoint = `${settings.baseUrl.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "")}/chat/completions`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 60_000);
  signal?.addEventListener("abort", () => controller.abort(), { once: true });
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.apiKey.trim()}` },
      signal: controller.signal,
      body: JSON.stringify({
        model: settings.model,
        messages: [
          {
            role: "system",
            content: "You split one difficult flashcard into smaller, independent flashcards. Preserve only facts supported by the source card. Produce 2 to 5 cards. Each front asks one question and each back gives one concise answer. Do not repeat the source card. Return JSON only in the shape {\"cards\":[{\"front\":\"...\",\"back\":\"...\"}]}.",
          },
          {
            role: "user",
            content: JSON.stringify({ deck: { name: deck.name, domain: deck.domain }, source: { front: source.prompt, back: source.answer }, learnerHint: hint.trim() || undefined }),
          },
        ],
        ...(settings.model === "deepseek-reasoner" ? {} : { temperature: 0.3, response_format: { type: "json_object" } }),
      }),
    });
    if (!response.ok) {
      let detail = "";
      try {
        const data = await response.json() as unknown;
        if (isRecord(data) && isRecord(data.error) && typeof data.error.message === "string") detail = data.error.message;
      } catch { /* Status text below is enough when the body is not JSON. */ }
      if (response.status === 401) throw new Error("DeepSeek rejected the API key.");
      if (response.status === 402) throw new Error("The DeepSeek account has insufficient balance.");
      if (response.status === 429) throw new Error("DeepSeek is rate-limiting requests. Try again shortly.");
      throw new Error(detail ? `DeepSeek: ${detail}` : `DeepSeek request failed (${response.status}).`);
    }
    const data = await response.json() as unknown;
    const content = isRecord(data) && Array.isArray(data.choices) && isRecord(data.choices[0]) && isRecord(data.choices[0].message) && typeof data.choices[0].message.content === "string" ? data.choices[0].message.content : "";
    if (!content) throw new Error("DeepSeek returned no card suggestions.");
    return parseSuggestion(content);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw new Error("DeepSeek took too long to respond.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}
