import { findItem, menu, unitLabel } from "../../content/menu.ts";
import { eventLabel } from "../../content/site.ts";
import { formatDate } from "../dates.ts";
import { rupiah } from "../format.ts";
import { plan } from "../planner.ts";
import { leadDaysOf, type QuoteLine } from "../quote.ts";
import { cleanLines, detectLang, findItems, parseBudget, parseDate, parseEvent, parseGuests, parseStyle, parseZone } from "./parse.ts";
import { systemPrompt } from "./prompt.ts";
import { addedAnswer, dateCard, intentOf, lastPlan, planCard, replyLanguage, type Intent } from "./quick.ts";
import type { Action, Card, ChatReply, ChatTurn, Lang } from "./types.ts";

/**
 * The AI mode: a language model that can put items in the guest's quote. The model decides
 * what to say; prices, plans, dates, cards and quote lines always come from the site's data.
 * Speaks the OpenAI-compatible chat API (Groq by default).
 */
const API_URL = process.env.CHAT_API_URL || "https://api.groq.com/openai/v1/chat/completions";

type ModelChoice = { id: string; extra?: Record<string, unknown> };

/** Tried in order. Quotas are counted per model, so the later ones add capacity. */
const DEFAULT_MODELS: ModelChoice[] = [
  { id: "openai/gpt-oss-120b", extra: { reasoning_effort: "low" } },
  { id: "openai/gpt-oss-20b", extra: { reasoning_effort: "low" } },
  { id: "qwen/qwen3.8-27b", extra: { reasoning_effort: "none" } },
];

const MAX_TOKENS = 500;
const DEADLINE_MS = 20_000;
const PER_CALL_MS = 10_000;

export const toolDefinitions = [
  {
    type: "function",
    function: {
      name: "add_to_quote",
      description: "Put items in the guest's quote when they ask to order or add specific menu items.",
      parameters: {
        type: "object",
        properties: {
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                item: { type: "string", description: "Exact menu name" },
                qty: { type: "integer", description: "Number of boxes, guests, tumpeng or stalls" },
              },
              required: ["item", "qty"],
            },
          },
        },
        required: ["items"],
      },
    },
  },
] as const;

/* ---------- reply helpers ---------- */

/** Removes reasoning blocks and any internal record the model echoed by mistake. */
export function cleanReply(text: unknown): string {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/<think>[\s\S]*$/, "")
    .replace(/\[catatan sistem[^\]]*\]?/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** House style: Indonesian replies write times as 10.00, never 10:00, and say "penawaran", not "quote". English replies don't say "Kak". */
export function houseStyle(reply: string, lang: Lang): string {
  if ((detectLang(reply) ?? lang) !== "id") return reply.replace(/,?\s+Kak\b(?=[!.,?])/g, "").replace(/\bKak,?\s+/g, "").replace(/^[a-z]/, (letter) => letter.toUpperCase());
  return reply.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, "$1.$2").replace(/\bquote\b/gi, "penawaran");
}

/** Items the reply offers: names in bold first, else any menu name it mentions. At most four. */
export function offeredItems(reply: string): string[] {
  const bold = [...reply.matchAll(/\*\*([^*]+)\*\*/g)].map((match) => match[1]).join(" | ");
  const lower = bold.toLowerCase();
  const fromBold = bold
    ? menu
        .filter((item) => lower.includes(item.name.toLowerCase()))
        .sort((a, b) => lower.indexOf(a.name.toLowerCase()) - lower.indexOf(b.name.toLowerCase()))
        .map((item) => item.id)
    : [];
  const ids = fromBold.length ? fromBold : findItems(bold);
  return ids.length <= 4 ? ids : [];
}

/* ---------- what the site works out before the model speaks ---------- */

export type Prepared = { cards: Card[]; notes: string[]; memo?: string };

/**
 * Plans and date checks are computed here, not by the model, so the numbers are always
 * right and the answer needs a single model call.
 */
export function prepare(history: ChatTurn[], quote: QuoteLine[], now: Date): Prepared {
  const last = history[history.length - 1]?.content ?? "";
  const before = history.slice(0, -1);
  const intent = intentOf(last, before);
  const cards: Card[] = [];
  const notes: string[] = [];
  let memo: string | undefined;
  let planLead = 0;

  if (intent === "plan") {
    const previous = lastPlan(before);
    const guests = parseGuests(last) ?? previous?.guests;
    if (guests) {
      const event = parseEvent(last) ?? previous?.event ?? before.map((turn) => (turn.role === "user" ? parseEvent(turn.content) : undefined)).filter(Boolean).pop() ?? "other";
      const style = parseStyle(last) ?? (parseGuests(last) ? "auto" : (previous?.style ?? "auto"));
      const budget = parseBudget(last, guests) ?? (parseGuests(last) ? null : (previous?.budget ?? null));
      const result = plan({ event, guests, style, budget });
      planLead = result.leadDays;
      cards.push(planCard(result, budget));
      memo = `[catatan sistem: rencana e=${event} g=${result.guests} s=${result.style} b=${budget ?? 0}]`;
      const lines = result.lines.map((line) => `${line.qty} ${unitLabel[findItem(line.id)!.unit].en} ${findItem(line.id)!.name}`).join(" + ");
      notes.push(
        `MENU PLAN for ${result.guests} guests (${eventLabel(event, "en") || "event"}${budget ? `, budget ${rupiah(budget)} per guest` : ""}): ${lines}. Food subtotal ${rupiah(result.subtotal)}, about ${rupiah(result.perGuest)} per guest, order at least ${result.leadDays} days ahead.` +
          (result.notes.includes("buffetMin") ? " Buffets need 50 guests, so rice boxes were chosen." : "") +
          (result.overBudget ? " The budget is below our cheapest fitting option; say so kindly." : "") +
          (result.servers ? ` Includes buffet tables, tableware and about ${result.servers} servers.` : "") +
          " Present it in at most two sentences and invite them to use the plan with the button on the card.",
      );
    }
  }

  const date = parseDate(last, now);
  if (date && (intent === "date" || intent === "plan" || intent === "order")) {
    const mentioned = findItems(last).map((id) => ({ id, qty: findItem(id)!.min }));
    const lead = planLead || leadDaysOf(mentioned.length ? mentioned : quote) || 2;
    const card = dateCard(date, lead, now);
    cards.push(card);
    const verdict = {
      open: "AVAILABLE",
      limited: "AVAILABLE but only a few kitchen slots are left",
      full: `FULLY BOOKED; the nearest free date is ${card.next ? formatDate(card.next, "en") : "later"}`,
      lead: `TOO SOON (this order needs ${lead} days of notice); the earliest possible date is ${card.next ? formatDate(card.next, "en") : formatDate(card.earliest, "en")}`,
      past: `IN THE PAST; the earliest possible date is ${card.next ? formatDate(card.next, "en") : formatDate(card.earliest, "en")}`,
      far: "beyond the six-month calendar; they should ask the team on WhatsApp",
    }[card.verdict];
    notes.push(`DATE CHECK: ${formatDate(date, "en")} is ${verdict}.${lead <= 2 && !mentioned.length && !quote.length && !planLead ? " This check assumes rice or snack boxes (2 days of notice); buffets need 5 days and food stalls 7." : ""}`);
  }

  if (intent === "delivery") cards.push({ type: "zones", ...(parseZone(last) ? { highlight: parseZone(last)! } : {}) });
  return { cards, notes, ...(memo ? { memo } : {}) };
}

/* ---------- talking to the model ---------- */

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type ApiMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
type ModelMessage = { content: string | null; tool_calls?: ToolCall[] };

class HttpError extends Error {
  status: number;
  code: string;
  retryAfter: number;
  constructor(status: number, code = "", retryAfter = 0) {
    super(`HTTP ${status}`);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

class Unavailable extends Error {}

function modelList(): ModelChoice[] {
  const preferred = (process.env.CHAT_MODEL || "").trim();
  if (!preferred) return DEFAULT_MODELS;
  return [DEFAULT_MODELS.find((model) => model.id === preferred) || { id: preferred }, ...DEFAULT_MODELS.filter((model) => model.id !== preferred)];
}

async function call(key: string, body: Record<string, unknown>, remainingMs: number): Promise<ModelMessage> {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Math.max(1000, Math.min(PER_CALL_MS, remainingMs))),
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as { error?: { code?: unknown; type?: unknown } } | null;
    const code = String(problem?.error?.code || problem?.error?.type || "").replace(/[^a-z0-9_]/gi, "").slice(0, 40);
    throw new HttpError(response.status, code, Number(response.headers.get("retry-after")) || 0);
  }
  const data = (await response.json()) as { choices?: { message?: ModelMessage }[] };
  const message = data.choices?.[0]?.message;
  return { content: message?.content ?? null, tool_calls: message?.tool_calls };
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** A model that just answered "rate limited" is left alone until its limit resets. */
const restingUntil = new Map<string, number>();

export type AgentResult = { answer?: Omit<ChatReply, "mode">; model?: string; attempts: { model: string; result: string }[] };

export async function askAgent(key: string, history: ChatTurn[], uiLang: Lang, now: Date = new Date(), quote: QuoteLine[] = []): Promise<AgentResult> {
  const deadline = Date.now() + DEADLINE_MS;
  const attempts: AgentResult["attempts"] = [];
  const models = modelList();
  const lang = replyLanguage(history, uiLang);
  const prepared = prepare(history, quote, now);
  const messages: ApiMessage[] = [{ role: "system", content: systemPrompt(now, lang, quote, prepared.notes) }, ...history.map((turn) => ({ role: turn.role, content: turn.content }) as ApiMessage)];
  const added: QuoteLine[] = [];
  let current = 0;

  async function next(toolChoice: "auto" | "none"): Promise<ModelMessage> {
    for (; current < models.length; current++) {
      const model = models[current]!;
      const remaining = deadline - Date.now();
      if (remaining < 1500) throw new Unavailable("deadline");
      if ((restingUntil.get(model.id) ?? 0) > Date.now()) {
        attempts.push({ model: model.id, result: "resting" });
        continue;
      }
      try {
        const message = await call(
          key,
          { model: model.id, temperature: 0.4, max_completion_tokens: MAX_TOKENS, messages, tools: toolDefinitions, tool_choice: toolChoice, ...(model.extra || {}) },
          remaining,
        );
        if ((message.tool_calls?.length ?? 0) > 0 || cleanReply(message.content)) return message;
        attempts.push({ model: model.id, result: "empty" });
      } catch (error) {
        const http = error instanceof HttpError ? error : null;
        attempts.push({ model: model.id, result: http ? `${http.status}${http.code ? ` ${http.code}` : ""}` : (error as Error).name || "error" });
        if (http?.status === 429) restingUntil.set(model.id, Date.now() + Math.min(60_000, Math.max(5, http.retryAfter) * 1000));
        if (http && (http.status === 401 || http.status === 403)) throw new Unavailable("key");
      }
    }
    throw new Unavailable("models");
  }

  try {
    for (let round = 0; round <= 2; round++) {
      const message = await next(round === 2 ? "none" : "auto");
      const calls = round === 2 ? [] : (message.tool_calls ?? []).slice(0, 2);
      if (!calls.length) {
        const reply = houseStyle(cleanReply(message.content), lang);
        if (!reply) break;
        attempts.push({ model: models[current]!.id, result: "ok" });
        return { answer: finish(reply, added, history, lang, prepared), model: models[current]!.id, attempts };
      }
      messages.push({ role: "assistant", content: message.content ?? "", tool_calls: calls });
      for (const toolCall of calls) {
        let result: unknown = { ok: false, problem: "unknown_tool" };
        if (toolCall.function.name === "add_to_quote") {
          const lines = cleanLines(parseArgs(toolCall.function.arguments).items);
          added.push(...lines);
          result = lines.length
            ? { ok: true, added: lines.map((line) => ({ item: findItem(line.id)!.name, qty: line.qty, unit: unitLabel[findItem(line.id)!.unit].en })) }
            : { ok: false, problem: "Item not on the menu. Offer the closest items from the menu." };
        }
        messages.push({ role: "tool", tool_call_id: toolCall.id, content: JSON.stringify(result) });
      }
    }
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
  }
  return { attempts };
}

const INTENT_CARDS: Partial<Record<Intent, Card>> = {
  payment: { type: "payment" },
  hours: { type: "hours" },
  place: { type: "hours" },
  human: { type: "hours" },
};

function chipsFor(lang: Lang, state: "added" | "plan" | "offer" | "plain", offered: string[]): string[] {
  if (state === "added") return lang === "id" ? ["Lanjut isi detail acara", "Cek tanggal", "Bayarnya gimana?"] : ["Fill in event details", "Check a date", "How do I pay?"];
  if (state === "plan") return lang === "id" ? ["Pakai rencana ini", "Cek tanggal", "Bayarnya gimana?"] : ["Use this plan", "Check a date", "How do I pay?"];
  if (state === "offer") {
    return offered
      .slice(0, 2)
      .map((id) => (lang === "id" ? `Pesan ${findItem(id)!.min} ${findItem(id)!.name}` : `Order ${findItem(id)!.min} ${findItem(id)!.name}`))
      .concat(lang === "id" ? ["Rekomendasi untuk 100 orang"] : ["Suggest a menu for 100 guests"]);
  }
  return lang === "id" ? ["Rekomendasi untuk 100 orang", "Cek tanggal", "Ongkir ke Depok?"] : ["Suggest a menu for 100 guests", "Check a date", "Delivery to Depok?"];
}

/** Cards, actions and chips around the model's words. Everything here comes from checked data. */
export function finish(reply: string, added: QuoteLine[], history: ChatTurn[], lang: Lang, prepared: Prepared = { cards: [], notes: [] }): Omit<ChatReply, "mode"> {
  const cards: Card[] = [];
  const actions: Action[] = [];
  let memo = prepared.memo;
  const hasPlan = prepared.cards.some((card) => card.type === "plan");
  if (added.length) {
    const base = addedAnswer(cleanLines(added.map((line) => ({ id: line.id, qty: line.qty }))), lang);
    cards.push(...base.cards);
    actions.push(...base.actions);
    memo = base.memo;
  }
  cards.push(...prepared.cards.filter((card) => !(added.length && card.type === "plan")));
  const offered = added.length || hasPlan ? [] : offeredItems(reply);
  if (offered.length) cards.push({ type: "items", ids: offered });
  if (!added.length) {
    const last = history[history.length - 1]?.content ?? "";
    const intent = intentOf(last, history.slice(0, -1));
    const extra = INTENT_CARDS[intent];
    if (extra && !cards.some((card) => card.type === extra.type)) cards.push(extra);
    if (/\b(test food|tasting|icip)\b/i.test(last)) cards.push({ type: "tasting" });
    if (intent === "about" || /adfa stones/i.test(reply)) cards.push({ type: "studio" });
  }
  const state = added.length ? "added" : hasPlan ? "plan" : offered.length ? "offer" : "plain";
  return { reply, cards, actions, chips: chipsFor(lang, state, offered), ...(memo ? { memo } : {}) };
}
