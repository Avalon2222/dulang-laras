import { findItem, unitLabel, type Item } from "../content/menu.ts";
import { eventLabel, findZone, site, type EventTypeId, type Lang } from "../content/site.ts";
import { dateStatus, formatDate, isKey, type DateKey, type DateProblem } from "./dates.ts";
import { clock, count, rupiah } from "./format.ts";

export type QuoteLine = { id: string; qty: number };

export type Payment = "transfer" | "qris";

/** What the customer tells us about the event. Kept in their browser only. */
export type EventDetails = {
  name: string;
  type: EventTypeId | "";
  guests: number | null;
  date: DateKey | "";
  /** Minutes since midnight the food should arrive; null = not chosen yet. */
  time: number | null;
  zone: string;
  address: string;
  payment: Payment;
  note: string;
};

export const emptyEvent: EventDetails = { name: "", type: "", guests: null, date: "", time: null, zone: "", address: "", payment: "transfer", note: "" };

export const MAX_QTY = 5000;
export const MAX_LINES = 20;

/** A quantity the kitchen accepts for this item: whole, at least the minimum, at most the cap. */
export function normalizeQty(item: Item, qty: number): number {
  const whole = Math.round(Number.isFinite(qty) ? qty : item.min);
  return Math.min(MAX_QTY, Math.max(item.min, whole));
}

/** Drops unknown items, merges duplicates and fixes quantities. */
export function cleanLines(lines: unknown): QuoteLine[] {
  if (!Array.isArray(lines)) return [];
  const out: QuoteLine[] = [];
  for (const raw of lines) {
    if (!raw || typeof raw !== "object") continue;
    const { id, qty } = raw as { id?: unknown; qty?: unknown };
    const item = findItem(typeof id === "string" ? id : "");
    if (!item) continue;
    const amount = normalizeQty(item, Number(qty));
    const existing = out.find((line) => line.id === item.id);
    if (existing) existing.qty = normalizeQty(item, existing.qty + amount);
    else if (out.length < MAX_LINES) out.push({ id: item.id, qty: amount });
  }
  return out;
}

export function lineTotal(line: QuoteLine): number {
  return (findItem(line.id)?.price ?? 0) * line.qty;
}

export function subtotalOf(lines: QuoteLine[]): number {
  return lines.reduce((sum, line) => sum + lineTotal(line), 0);
}

/** Guests fed by the main dishes: rice boxes, buffets and tumpeng. */
export function portionsOf(lines: QuoteLine[]): number {
  return lines.reduce((sum, line) => {
    const item = findItem(line.id);
    return item && ["nasi-box", "prasmanan", "tumpeng"].includes(item.category) ? sum + item.serves * line.qty : sum;
  }, 0);
}

/** The longest notice any item in the quote needs. */
export function leadDaysOf(lines: QuoteLine[]): number {
  return lines.reduce((max, line) => Math.max(max, findItem(line.id)?.leadDays ?? 0), 0);
}

export function discountFor(subtotal: number): { rate: number; amount: number } {
  const tier = site.discounts.find((entry) => subtotal >= entry.from);
  if (!tier) return { rate: 0, amount: 0 };
  return { rate: tier.rate, amount: Math.round((subtotal * tier.rate) / 1000) * 1000 };
}

/** The next discount tier the quote has not reached yet, if any. */
export function nextDiscount(subtotal: number): { from: number; rate: number; short: number } | null {
  const ascending = [...site.discounts].sort((a, b) => a.from - b.from);
  const next = ascending.find((entry) => subtotal < entry.from);
  return next ? { ...next, short: next.from - subtotal } : null;
}

export type Totals = {
  subtotal: number;
  discountRate: number;
  discount: number;
  /** null until a delivery zone is chosen. */
  delivery: number | null;
  deliveryFree: boolean;
  total: number;
  payInFull: boolean;
  deposit: number;
  balance: number;
  portions: number;
  leadDays: number;
};

export function totalsOf(lines: QuoteLine[], zoneId?: string): Totals {
  const subtotal = subtotalOf(lines);
  const { rate, amount } = discountFor(subtotal);
  const zone = findZone(zoneId);
  const deliveryFree = Boolean(zone && zone.freeFrom !== undefined && subtotal >= zone.freeFrom);
  const delivery = zone ? (deliveryFree ? 0 : zone.fee) : null;
  const total = subtotal - amount + (delivery ?? 0);
  const payInFull = total < site.payment.depositFrom;
  const deposit = payInFull ? total : Math.ceil((total * site.payment.depositRate) / 1000) * 1000;
  return {
    subtotal,
    discountRate: rate,
    discount: amount,
    delivery,
    deliveryFree,
    total,
    payInFull,
    deposit,
    balance: total - deposit,
    portions: portionsOf(lines),
    leadDays: leadDaysOf(lines),
  };
}

/** Short, readable quote number like "DL-1222-4821". */
export function quoteCode(now: Date = new Date(), random: () => number = Math.random): string {
  const shifted = new Date(now.getTime() + 7 * 3_600_000);
  const mmdd = `${String(shifted.getUTCMonth() + 1).padStart(2, "0")}${String(shifted.getUTCDate()).padStart(2, "0")}`;
  return `DL-${mmdd}-${String(Math.floor(random() * 9000) + 1000)}`;
}

export type Missing = "items" | "name" | "date" | "zone" | "address";

/** What still has to be filled in before the quote can be sent. Empty = ready. */
export function missingFields(lines: QuoteLine[], event: EventDetails, now: Date = new Date()): Missing[] {
  const missing: Missing[] = [];
  if (!lines.length) missing.push("items");
  if (event.name.trim().length < 2) missing.push("name");
  if (!dateStatus(event.date, leadDaysOf(lines), now).ok) missing.push("date");
  if (!findZone(event.zone)) missing.push("zone");
  if (event.address.trim().length < 8) missing.push("address");
  return missing;
}

export function dateProblemOf(lines: QuoteLine[], event: EventDetails, now: Date = new Date()): DateProblem | null {
  if (!event.date) return null;
  return dateStatus(event.date, leadDaysOf(lines), now).problem ?? null;
}

export function lineLabel(line: QuoteLine, lang: Lang): string {
  const item = findItem(line.id);
  if (!item) return line.id;
  return `${item.name} × ${count(line.qty)} ${unitLabel[item.unit][lang]}`;
}

const words = {
  id: {
    hello: `Halo ${site.shortName}! Saya mau minta penawaran untuk acara berikut.`,
    event: "Acara",
    guests: "tamu",
    date: "Tanggal",
    arrive: "makanan tiba",
    place: "Lokasi",
    order: "Pesanan",
    subtotal: "Subtotal",
    discount: "Potongan volume",
    delivery: "Ongkir",
    free: "Gratis",
    total: "Total estimasi",
    deposit: "DP",
    full: "Dibayar lunas saat konfirmasi",
    balance: "Pelunasan",
    balanceDue: `paling lambat H-${site.payment.settleDays}`,
    name: "Nama",
    payment: "Pembayaran",
    note: "Catatan",
    code: "No. penawaran",
    thanks: "Mohon konfirmasi ketersediaannya. Terima kasih!",
    pay: { transfer: "Transfer bank", qris: "QRIS" },
  },
  en: {
    hello: `Hi ${site.shortName}! I'd like a quote for this event.`,
    event: "Event",
    guests: "guests",
    date: "Date",
    arrive: "food arrives",
    place: "Location",
    order: "Order",
    subtotal: "Subtotal",
    discount: "Volume discount",
    delivery: "Delivery",
    free: "Free",
    total: "Estimated total",
    deposit: "Deposit",
    full: "Paid in full on confirmation",
    balance: "Balance",
    balanceDue: `due ${site.payment.settleDays} day before the event`,
    name: "Name",
    payment: "Payment",
    note: "Note",
    code: "Quote no.",
    thanks: "Please confirm availability. Thank you!",
    pay: { transfer: "Bank transfer", qris: "QRIS" },
  },
};

/** The WhatsApp message, using WhatsApp's own *bold* formatting. */
export function whatsappMessage(lines: QuoteLine[], event: EventDetails, lang: Lang, code: string): string {
  const w = words[lang];
  const totals = totalsOf(lines, event.zone);
  const zone = findZone(event.zone);
  const sep = lang === "id" ? "." : ":";
  const out: string[] = [w.hello, ""];

  const eventBits = [eventLabel(event.type || undefined, lang), event.guests ? `${count(event.guests)} ${w.guests}` : ""].filter(Boolean);
  if (eventBits.length) out.push(`${w.event}: ${eventBits.join(" · ")}`);
  if (isKey(event.date)) out.push(`${w.date}: ${formatDate(event.date, lang)}${event.time !== null ? ` · ${w.arrive} ${clock(event.time, sep)}` : ""}`);
  if (zone) out.push(`${w.place}: ${zone.name[lang]}${event.address.trim() ? `, ${event.address.trim()}` : ""}`);

  out.push("", `*${w.order}*`);
  lines.forEach((line, index) => out.push(`${index + 1}. ${lineLabel(line, lang)} = ${rupiah(lineTotal(line))}`));
  out.push("", `${w.subtotal}: ${rupiah(totals.subtotal)}`);
  if (totals.discount) out.push(`${w.discount} (${Math.round(totals.discountRate * 100)}%): -${rupiah(totals.discount)}`);
  if (totals.delivery !== null) out.push(`${w.delivery}: ${totals.deliveryFree ? w.free : rupiah(totals.delivery)}`);
  out.push(`*${w.total}: ${rupiah(totals.total)}*`);
  if (totals.payInFull) out.push(w.full);
  else out.push(`${w.deposit} ${Math.round(site.payment.depositRate * 100)}%: ${rupiah(totals.deposit)}`, `${w.balance}: ${rupiah(totals.balance)} (${w.balanceDue})`);

  out.push("", `${w.name}: ${event.name.trim()}`, `${w.payment}: ${w.pay[event.payment]}`);
  if (event.note.trim()) out.push(`${w.note}: ${event.note.trim()}`);
  out.push("", `${w.code}: *${code}*`, w.thanks);
  return out.join("\n");
}

/**
 * wa.me link. With a number it opens a chat with the caterer; without one (this demo)
 * WhatsApp asks which contact to send the prepared message to.
 */
export function whatsappLink(message: string, number: string = site.whatsapp): string {
  const text = encodeURIComponent(message);
  return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`;
}

export type TastingRequest = { name: string; date: DateKey | ""; session: number | null; interest: string };

export function tastingMissing(request: TastingRequest, now: Date = new Date()): ("name" | "date" | "session")[] {
  const missing: ("name" | "date" | "session")[] = [];
  if (request.name.trim().length < 2) missing.push("name");
  if (!tastingDateOk(request.date, now)) missing.push("date");
  if (request.session === null || !site.tasting.sessions.includes(request.session)) missing.push("session");
  return missing;
}

/** Tastings run on set weekdays and need two days' notice. */
export function tastingDateOk(date: unknown, now: Date = new Date()): boolean {
  if (!isKey(date)) return false;
  const status = dateStatus(date, 2, now);
  if (status.problem && status.problem !== "full") return false;
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return site.tasting.days.includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay());
}

export function tastingMessage(request: TastingRequest, lang: Lang): string {
  const sep = lang === "id" ? "." : ":";
  const when = isKey(request.date) ? `${formatDate(request.date, lang)}${request.session !== null ? `, ${clock(request.session, sep)}` : ""}` : "";
  const lines =
    lang === "id"
      ? [
          `Halo ${site.shortName}! Saya mau booking test food.`,
          "",
          `Nama: ${request.name.trim()}`,
          `Jadwal: ${when} WIB`,
          `Untuk: ${site.tasting.people} orang (${rupiah(site.tasting.price)})`,
          request.interest.trim() ? `Menu yang ingin dicoba: ${request.interest.trim()}` : "",
          "",
          "Mohon konfirmasinya. Terima kasih!",
        ]
      : [
          `Hi ${site.shortName}! I'd like to book a tasting.`,
          "",
          `Name: ${request.name.trim()}`,
          `Schedule: ${when} WIB`,
          `For: ${site.tasting.people} people (${rupiah(site.tasting.price)})`,
          request.interest.trim() ? `Menu I'd like to try: ${request.interest.trim()}` : "",
          "",
          "Please confirm. Thank you!",
        ];
  return lines.filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n");
}

/* ---------- sharing a quote as a link ---------- */

export type SharedQuote = { lines: QuoteLine[]; zone: string; date: DateKey | ""; guests: number | null; type: EventTypeId | "" };

const eventIds: EventTypeId[] = ["wedding", "office", "gathering", "birthday", "seminar", "other"];

/**
 * Packs the items and the event basics into a short string for a share link. Personal
 * details (name, address, notes) are never included.
 */
export function encodeQuote(lines: QuoteLine[], event: Pick<EventDetails, "zone" | "date" | "guests" | "type">): string {
  const items = cleanLines(lines)
    .map((line) => `${line.id}.${line.qty}`)
    .join("_");
  const extras = [findZone(event.zone) ? `z.${event.zone}` : "", isKey(event.date) ? `d.${event.date.replaceAll("-", "")}` : "", event.guests ? `g.${event.guests}` : "", event.type ? `e.${event.type}` : ""].filter(Boolean);
  return [items, ...extras].join("~");
}

export function decodeQuote(code: unknown): SharedQuote | null {
  if (typeof code !== "string" || !code || code.length > 600 || !/^[a-z0-9._~-]+$/i.test(code)) return null;
  const [itemPart = "", ...extras] = code.split("~");
  const lines = cleanLines(
    itemPart.split("_").map((chunk) => {
      const cut = chunk.lastIndexOf(".");
      return { id: chunk.slice(0, cut), qty: Number(chunk.slice(cut + 1)) };
    }),
  );
  if (!lines.length) return null;
  const shared: SharedQuote = { lines, zone: "", date: "", guests: null, type: "" };
  for (const extra of extras) {
    const [key, value = ""] = extra.split(".");
    if (key === "z" && findZone(value)) shared.zone = value;
    if (key === "d" && /^\d{8}$/.test(value)) {
      const date = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
      if (isKey(date)) shared.date = date;
    }
    if (key === "g") {
      const guests = Math.round(Number(value));
      if (guests >= 1 && guests <= 10_000) shared.guests = guests;
    }
    if (key === "e" && eventIds.includes(value as EventTypeId)) shared.type = value as EventTypeId;
  }
  return shared;
}
