import { findItem, type Item } from "../content/menu.ts";
import type { EventTypeId } from "../content/site.ts";
import { cleanLines, leadDaysOf, subtotalOf, type QuoteLine } from "./quote.ts";

/**
 * The event planner: from the kind of event, the number of guests and an optional budget
 * per guest it proposes a set of packages. The calculator on the page and the chat
 * assistant both use it, so they always agree.
 */

export type Style = "auto" | "box" | "buffet";
export type Extras = { snack?: boolean; drinks?: boolean; stall?: boolean };
export type PlanInput = { event: EventTypeId; guests: number; style?: Style; budget?: number | null; extras?: Extras };

export type PlanNote = "buffetMin" | "minQty" | "overBudget" | "extrasSkipped" | "stallIncluded" | "vegOption" | "servers";

export type Plan = {
  event: EventTypeId;
  guests: number;
  style: "box" | "buffet";
  main: string;
  lines: QuoteLine[];
  subtotal: number;
  perGuest: number;
  leadDays: number;
  /** Servers that come with a buffet, as a guide. */
  servers: number;
  overBudget: boolean;
  notes: PlanNote[];
};

export const MIN_GUESTS = 10;
export const MAX_GUESTS = 3000;

const BOX_LADDER = ["nb-ayam-kremes", "nb-ayam-bakar", "nb-dori-matah", "nb-liwet", "nb-rendang", "nb-bento-premium"];
const BUFFET_LADDER = ["pr-nusantara", "pr-priangan", "pr-kenduri", "pr-pernikahan"];

export function clampGuests(guests: number): number {
  const whole = Math.round(Number.isFinite(guests) ? guests : MIN_GUESTS);
  return Math.min(MAX_GUESTS, Math.max(MIN_GUESTS, whole));
}

/** The add-ons that usually go with each kind of event. */
export function defaultExtras(event: EventTypeId): Required<Extras> {
  switch (event) {
    case "wedding":
      return { snack: false, drinks: true, stall: true };
    case "seminar":
      return { snack: true, drinks: false, stall: false };
    case "office":
      return { snack: false, drinks: true, stall: false };
    case "birthday":
    case "gathering":
      return { snack: false, drinks: true, stall: false };
    default:
      return { snack: false, drinks: false, stall: false };
  }
}

function pickStyle(event: EventTypeId, guests: number, wanted: Style, budget: number | null): { style: "box" | "buffet"; fellBack: boolean } {
  const cheapestBuffet = findItem(BUFFET_LADDER[0]!)!;
  const buffetPossible = guests >= cheapestBuffet.min;
  if (wanted === "box") return { style: "box", fellBack: false };
  if (wanted === "buffet") return buffetPossible ? { style: "buffet", fellBack: false } : { style: "box", fellBack: true };
  // Left to us, a budget below the cheapest buffet means rice boxes.
  if (budget && budget < cheapestBuffet.price) return { style: "box", fellBack: false };
  if (event === "office" || event === "seminar") return { style: "box", fellBack: false };
  if (event === "wedding") return buffetPossible ? { style: "buffet", fellBack: false } : { style: "box", fellBack: true };
  if (event === "other") return { style: guests >= 80 ? "buffet" : "box", fellBack: false };
  return { style: buffetPossible ? "buffet" : "box", fellBack: false };
}

function usable(item: Item, event: EventTypeId, guests: number): boolean {
  // The wedding package is only offered for weddings big enough to meet its minimum.
  if (item.id === "pr-pernikahan") return event === "wedding" && guests >= item.min;
  return true;
}

function pickMain(style: "box" | "buffet", event: EventTypeId, guests: number, budget: number | null): { item: Item; overBudget: boolean } {
  const ladder = (style === "box" ? BOX_LADDER : BUFFET_LADDER).map((id) => findItem(id)!).filter((item) => usable(item, event, guests));
  if (budget && budget > 0) {
    const affordable = ladder.filter((item) => item.price <= budget);
    if (affordable.length) return { item: affordable[affordable.length - 1]!, overBudget: false };
    return { item: ladder[0]!, overBudget: true };
  }
  if (style === "box") return { item: findItem(event === "wedding" ? "nb-bento-premium" : "nb-ayam-bakar")!, overBudget: false };
  if (event === "wedding") return { item: findItem(guests >= 200 ? "pr-pernikahan" : "pr-kenduri")!, overBudget: false };
  return { item: findItem("pr-nusantara")!, overBudget: false };
}

export function plan(input: PlanInput): Plan {
  const event = input.event;
  const guests = clampGuests(input.guests);
  const budget = input.budget && input.budget > 0 ? input.budget : null;
  const extras = input.extras ?? {};
  const notes: PlanNote[] = [];

  const { style, fellBack } = pickStyle(event, guests, input.style ?? "auto", budget);
  if (fellBack) notes.push("buffetMin");

  const { item: main, overBudget: mainOver } = pickMain(style, event, guests, budget);
  const lines: QuoteLine[] = [{ id: main.id, qty: Math.max(main.min, guests) }];
  if (guests < main.min) notes.push("minQty");

  let skipped = false;
  const addPerGuest = (id: string) => {
    const item = findItem(id)!;
    if (guests < item.min) skipped = true;
    else lines.push({ id, qty: guests });
  };

  if (extras.snack) {
    if (event === "seminar" || event === "office") addPerGuest("cb-satu-sesi");
    else if (guests >= 30) addPerGuest("sn-box-4");
    else lines.push({ id: "sn-tampah", qty: Math.max(1, Math.ceil(guests / 20)) });
  }
  if (extras.drinks) addPerGuest(style === "buffet" ? "pl-es-buah" : "pl-teh-melati");
  if (extras.stall) {
    if (main.id === "pr-pernikahan") notes.push("stallIncluded");
    else if (guests < 80) skipped = true;
    else {
      lines.push({ id: "pd-sate", qty: Math.max(1, Math.round(guests / 300)) });
      if (guests >= 300) lines.push({ id: "pd-bakso", qty: Math.max(1, Math.round(guests / 300)) });
    }
  }
  if (skipped) notes.push("extrasSkipped");

  const clean = cleanLines(lines);
  const subtotal = subtotalOf(clean);
  const perGuest = Math.round(subtotal / guests);
  const overBudget = mainOver || Boolean(budget && perGuest > budget);
  if (overBudget) notes.push("overBudget");
  const servers = style === "buffet" ? Math.ceil(guests / 50) + 1 : 0;
  if (servers) notes.push("servers");
  if (style === "box") notes.push("vegOption");

  return { event, guests, style, main: main.id, lines: clean, subtotal, perGuest, leadDays: leadDaysOf(clean), servers, overBudget, notes };
}
