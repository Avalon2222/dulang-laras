import type { EventTypeId, Lang } from "../../content/site.ts";
import type { DateKey } from "../dates.ts";
import type { QuoteLine } from "../quote.ts";

export type { Lang };

export type DateVerdict = "open" | "limited" | "full" | "lead" | "past" | "far";

/** Something the chat shows besides text. Built on the server from checked data only. */
export type Card =
  | { type: "items"; ids: string[] }
  | { type: "added"; lines: QuoteLine[] }
  | { type: "plan"; event: EventTypeId; guests: number; lines: QuoteLine[]; budget?: number }
  | { type: "date"; date: DateKey; verdict: DateVerdict; earliest: DateKey; leadDays: number; next?: DateKey }
  | { type: "zones"; highlight?: string }
  | { type: "payment" }
  | { type: "hours" }
  | { type: "tasting" }
  | { type: "studio" };

/** Something the page does for the guest. */
export type Action = { type: "add"; lines: QuoteLine[] } | { type: "plan"; lines: QuoteLine[]; guests: number; event: EventTypeId } | { type: "open" };

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type ChatReply = {
  reply: string;
  cards: Card[];
  actions: Action[];
  /** Follow-up suggestions shown as tappable chips. */
  chips: string[];
  /** A short internal record of what happened, sent back with the history on the next turn. */
  memo?: string;
  mode: "ai" | "quick";
};
