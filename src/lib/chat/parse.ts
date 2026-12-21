import { findItem, menu } from "../../content/menu.ts";
import { months, zones, type EventTypeId, type Lang } from "../../content/site.ts";
import { addDays, isKey, makeKey, partsOf, todayKey, weekdayOf, type DateKey } from "../dates.ts";
import { MAX_QTY, cleanLines as cleanQuoteLines, type QuoteLine } from "../quote.ts";
import type { Style } from "../planner.ts";

/** Lowercase, no accents, punctuation turned into spaces, single spaces. */
export function normalize(text: string): string {
  return ` ${text
    .toLowerCase()
    // "1.000" and "1,000" are one number, not two.
    .replace(/(\d)[.,](?=\d{3}\b)/g, "$1")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

const ID_WORDS = /\b(apa|ada|aja|saja|yang|yg|gak|ga|nggak|enggak|tidak|mau|pengen|pingin|dong|deh|kak|min|kah|berapa|gimana|bagaimana|bisa|jam|pesan|pesen|tolong|boleh|makasih|terima|kasih|halo|hai|selamat|dimana|mana|sama|dan|atau|untuk|buat|lagi|banget|enak|makan|sih|nih|kok|ya|iya|orang|tamu|acara|harga|tanggal|besok|lusa|ongkir|kirim|antar|bayar|pakai|pake|isi|isinya|paket|kantor|nikahan|pernikahan|syukuran|ulang|tahun|hari|ke|di|dari|dengan|minimal|sudah|udah|belum)\b/g;
const EN_WORDS = /\b(what|which|is|are|do|does|you|your|have|has|the|a|an|and|or|for|please|want|would|like|can|could|open|hours|where|how|much|many|price|order|get|me|i|im|recommend|something|any|thanks|thank|hello|hi|hey|food|some|there|we|my|our|people|guests|event|wedding|office|birthday|delivery|deliver|deposit|pay|date|tomorrow|available|book|need|with|to|in|on|of|minimum|included|include)\b/g;

/** "id", "en", or undefined when the message is too short to tell (a menu name, "ok"). */
export function detectLang(text: string): Lang | undefined {
  const plain = normalize(text);
  const id = plain.match(ID_WORDS)?.length ?? 0;
  const en = plain.match(EN_WORDS)?.length ?? 0;
  if (id === en) return undefined;
  return id > en ? "id" : "en";
}

/* ---------- menu names ---------- */

type Span = { start: number; end: number; id: string };

/** Names and aliases, longest first, so "tumpeng kenduri" wins over "kenduri". */
const aliasList = menu
  .flatMap((item) => [item.name, ...(item.alias ?? [])].map((name) => ({ id: item.id, name: ` ${normalize(name).trim()} ` })))
  .sort((a, b) => b.name.length - a.name.length);

/** Menu items named in a text, in reading order, each with where it was found. */
export function findSpans(text: string): Span[] {
  const plain = normalize(text);
  const spans: Span[] = [];
  for (const alias of aliasList) {
    for (let at = plain.indexOf(alias.name); at >= 0; at = plain.indexOf(alias.name, at + 1)) {
      const span = { start: at, end: at + alias.name.length - 1, id: alias.id };
      if (!spans.some((other) => span.start < other.end && span.end > other.start)) spans.push(span);
    }
  }
  return spans.sort((a, b) => a.start - b.start);
}

export function findItems(text: string): string[] {
  return [...new Set(findSpans(text).map((span) => span.id))];
}

/** Exact or close menu names written by the model or a guest, resolved to ids. */
export function resolveItem(name: string): string | undefined {
  const direct = menu.find((item) => normalize(item.name) === normalize(name) || item.id === name.trim());
  if (direct) return direct.id;
  return findItems(name)[0];
}

/* ---------- numbers ---------- */

const NUMBER_WORDS: Record<string, number> = {
  satu: 1, se: 1, sebuah: 1, one: 1, a: 1, an: 1,
  dua: 2, two: 2, tiga: 3, three: 3, empat: 4, four: 4, lima: 5, five: 5,
  enam: 6, six: 6, tujuh: 7, seven: 7, delapan: 8, eight: 8, sembilan: 9, nine: 9,
  sepuluh: 10, ten: 10, selusin: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, seratus: 100, hundred: 100, seribu: 1000,
};

const UNIT_WORDS = new Set(["box", "boks", "kotak", "pax", "porsi", "orang", "buah", "pcs", "biji", "tumpeng", "tampah", "pondokan", "gubukan", "stall", "stalls", "boxes", "portions", "pack", "paket", "x", "unit"]);

/** Reads "50", "50x", "dua", "dua ratus", "lima puluh" from the end of a word list. */
function numberAtEnd(words: string[]): number | undefined {
  const list = words.filter(Boolean);
  while (list.length && UNIT_WORDS.has(list[list.length - 1]!)) list.pop();
  const last = list[list.length - 1];
  if (!last) return undefined;
  if (/^\d{1,4}x?$/.test(last)) return Number(last.replace("x", ""));
  const scale = last === "ratus" ? 100 : last === "puluh" ? 10 : last === "ribu" ? 1000 : 0;
  if (scale) {
    const before = list[list.length - 2];
    const base = before ? (/^\d{1,2}$/.test(before) ? Number(before) : NUMBER_WORDS[before]) : undefined;
    return base ? base * scale : undefined;
  }
  return last.length > 1 || last === "a" ? NUMBER_WORDS[last] : undefined;
}

function numberAtStart(words: string[]): number | undefined {
  const list = words.filter(Boolean);
  const first = list[0];
  if (!first || !/^\d{1,4}$/.test(first)) return undefined;
  // "50 box" after the name counts; "50 orang" belongs to the guest count, "28 desember" to a date.
  const next = list[1];
  return next && UNIT_WORDS.has(next) && next !== "orang" ? Number(first) : undefined;
}

/**
 * "50 nasi box ayam bakar sama 2 tumpeng kenduri" turns into lines. The quantity is read
 * just before the name, or just after it when followed by a unit ("rendang 100 box").
 * Items without a number get their minimum order.
 */
export function parseOrderRaw(text: string): QuoteLine[] {
  const plain = normalize(text);
  const spans = findSpans(text);
  const lines: QuoteLine[] = [];
  spans.forEach((span, index) => {
    const item = findItem(span.id);
    if (!item) return;
    const before = plain.slice(index ? spans[index - 1]!.end : 0, span.start).trim().split(" ").slice(-3);
    const after = plain.slice(span.end, spans[index + 1]?.start ?? plain.length).trim().split(" ").slice(0, 2);
    const qty = numberAtEnd(before) ?? numberAtStart(after) ?? item.min;
    const same = lines.find((line) => line.id === item.id);
    if (same) same.qty += qty;
    else lines.push({ id: item.id, qty: Math.min(MAX_QTY, qty) });
  });
  return lines;
}

/** The same lines with quantities brought within each item's minimum and the overall cap. */
export function parseOrder(text: string): QuoteLine[] {
  return cleanQuoteLines(parseOrderRaw(text));
}

/** True when a menu name has a number right next to it: "50 nasi box rendang", "sate 2 pondokan". */
export function hasQuantity(text: string): boolean {
  const plain = normalize(text);
  const spans = findSpans(text);
  return spans.some((span, index) => {
    const before = plain.slice(index ? spans[index - 1]!.end : 0, span.start).trim().split(" ").slice(-3);
    const after = plain.slice(span.end, spans[index + 1]?.start ?? plain.length).trim().split(" ").slice(0, 2);
    return numberAtEnd(before) !== undefined || numberAtStart(after) !== undefined;
  });
}

/** Checks lines that came from the model: known items, quantities within the rules. */
export function cleanLines(raw: unknown): QuoteLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: QuoteLine[] = [];
  for (const entry of raw.slice(0, 8)) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const id = resolveItem(String(record.item ?? record.id ?? ""));
    const item = id ? findItem(id) : undefined;
    if (!item) continue;
    const qty = Math.round(Number(record.qty));
    lines.push({ id: item.id, qty: Number.isFinite(qty) && qty > 0 ? qty : item.min });
  }
  return cleanQuoteLines(lines);
}

/* ---------- guests, money, event ---------- */

const GUEST_UNITS = "orang|org|tamu|pax|porsi|undangan|peserta|karyawan|kepala|people|persons?|guests?|attendees|heads|pack|pcs|box|boks|kotak";

/** "untuk 150 tamu", "100 pax", "for 80 people". */
export function parseGuests(text: string): number | undefined {
  const plain = normalize(text);
  const match = plain.match(new RegExp(` (\\d{1,4}) ?(?:${GUEST_UNITS}) `)) ?? plain.match(/ (?:untuk|buat|for|sekitar|around|about|kurang lebih) (\d{2,4}) (?!ribu|rb|juta|jt|k |hari|jam|menit|desember|januari)/);
  if (!match) {
    const words = plain.match(/ (\w+) (ratus|puluh) (?:orang|tamu|pax|porsi|undangan|peserta)/);
    const base = words ? NUMBER_WORDS[words[1]!] : undefined;
    if (words && base) return base * (words[2] === "ratus" ? 100 : 10);
    return / seratus (?:orang|tamu|pax|porsi|undangan|peserta)/.test(plain) ? 100 : undefined;
  }
  const guests = Number(match[1]);
  return guests >= 1 && guests <= 9999 ? guests : undefined;
}

/** Money amounts in a text: "50rb", "Rp 50.000", "75k", "1,5 juta", "10jt". */
export function parseMoney(text: string): number[] {
  const out: number[] = [];
  const lower = text.toLowerCase();
  for (const match of lower.matchAll(/(rp\.?\s*)?(\d+(?:[.,]\d+)*)\s*(ribuan|ribu|rb|k\b|juta|jt|million|mio)?/g)) {
    const [, prefix, digits, unit] = match;
    if (!digits) continue;
    let value: number;
    if (unit) {
      const decimal = Number(digits.replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
      value = decimal * (/^(juta|jt|million|mio)$/.test(unit) ? 1_000_000 : 1_000);
    } else {
      const grouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(digits);
      if (!prefix && !grouped) continue;
      value = Number(digits.replace(/[.,]/g, ""));
    }
    if (Number.isFinite(value) && value >= 1_000) out.push(Math.round(value));
  }
  return out;
}

/** The budget per guest, if the text gives one. A total is divided by the guest count. */
export function parseBudget(text: string, guests?: number): number | undefined {
  const amounts = parseMoney(text);
  if (!amounts.length) return undefined;
  const plain = normalize(text);
  const amount = amounts[0]!;
  const perGuest = /\b(per orang|per pax|per porsi|per box|per kepala|seorang|sebox|per person|per guest|per head|each|a head|pp|perorang|perpax)\b/.test(plain);
  const total = !perGuest && (amount > 250_000 || /\b(total|semua|seluruh|keseluruhan|all in|altogether|in total)\b/.test(plain));
  if (total) return guests ? Math.round(amount / guests) : undefined;
  return amount;
}

const EVENT_WORDS: { event: EventTypeId; re: RegExp }[] = [
  { event: "wedding", re: /\b(nikah|nikahan|pernikahan|menikah|resepsi|wedding|kawinan|akad|lamaran|tunangan|engagement|reception)\b/ },
  { event: "seminar", re: /\b(seminar|pelatihan|training|workshop|webinar|konferensi|conference|kuliah|wisuda|bimtek)\b/ },
  { event: "office", re: /\b(kantor|rapat|meeting|office|corporate|perusahaan|karyawan|company|townhall|town hall|raker|makan siang kantor|team lunch)\b/ },
  { event: "birthday", re: /\b(ulang tahun|ultah|birthday|bday|sweet seventeen)\b/ },
  { event: "gathering", re: /\b(syukuran|arisan|pengajian|aqiqah|akikah|selamatan|gathering|reuni|halal bihalal|halalbihalal|buka bersama|bukber|khitanan|sunatan|tasyakuran|keluarga|family)\b/ },
];

export function parseEvent(text: string): EventTypeId | undefined {
  const plain = normalize(text);
  return EVENT_WORDS.find((entry) => entry.re.test(plain))?.event;
}

export function parseStyle(text: string): Style | undefined {
  const plain = normalize(text);
  if (/\b(prasmanan|buffet|bufet|buffe)\b/.test(plain)) return "buffet";
  if (/\b(nasi box|nasi kotak|nasi boks|box|kotakan|rice box|lunch box|bento)\b/.test(plain)) return "box";
  return undefined;
}

/* ---------- delivery zones ---------- */

const ZONE_WORDS: Record<string, RegExp> = {
  jaksel: /\b(jaksel|jakarta selatan|south jakarta|cipete|kemang|blok m|kebayoran|pondok indah|tebet|pasar minggu|cilandak|fatmawati|senopati|scbd|kuningan|pancoran|mampang|lebak bulus|jagakarsa)\b/,
  jakpus: /\b(jakpus|jakarta pusat|central jakarta|menteng|thamrin|sudirman|tanah abang|gambir|senen|cikini|kemayoran|monas)\b/,
  jakbar: /\b(jakbar|jakarta barat|west jakarta|kebon jeruk|puri|grogol|slipi|kembangan|cengkareng|palmerah|tomang)\b/,
  jaktim: /\b(jaktim|jakarta timur|east jakarta|cawang|rawamangun|jatinegara|cibubur|duren sawit|kramat jati|cakung|pulo gadung|matraman)\b/,
  jakut: /\b(jakut|jakarta utara|north jakarta|kelapa gading|pluit|sunter|ancol|pik|pantai indah kapuk|tanjung priok)\b/,
  tangsel: /\b(tangsel|tangerang selatan|south tangerang|bsd|bintaro|serpong|ciputat|pamulang|alam sutera|pondok aren)\b/,
  depok: /\b(depok|margonda|cinere|sawangan|ui)\b/,
  tangerang: /\b(tangerang|karawaci|cipondoh|ciledug|gading serpong)\b/,
  bekasi: /\b(bekasi|harapan indah|summarecon bekasi|jatiasih|pondok gede|cikarang)\b/,
};

/** A place we do not deliver to yet, so the answer can say so instead of guessing. */
const OUTSIDE = /\b(bogor|bandung|karawang|serang|cikampek|puncak|sentul|cilegon|surabaya|semarang|jogja|yogyakarta|bali|medan|sukabumi|cianjur)\b/;

export function parseZone(text: string): string | undefined {
  const plain = normalize(text);
  return zones.find((zone) => ZONE_WORDS[zone.id]?.test(plain))?.id;
}

export function outsideArea(text: string): string | undefined {
  return normalize(text).match(OUTSIDE)?.[1];
}

/* ---------- dates ---------- */

const MONTH_WORDS: Record<string, number> = {};
months.id.forEach((name, index) => {
  MONTH_WORDS[name.toLowerCase()] = index + 1;
  MONTH_WORDS[name.toLowerCase().slice(0, 3)] = index + 1;
});
months.en.forEach((name, index) => {
  MONTH_WORDS[name.toLowerCase()] = index + 1;
  MONTH_WORDS[name.toLowerCase().slice(0, 3)] = index + 1;
});
Object.assign(MONTH_WORDS, { agt: 8, agu: 8, sept: 9, okt: 10, nop: 11, des: 12 });

const WEEKDAY_WORDS: Record<string, number> = {
  minggu: 0, ahad: 0, sunday: 0, senin: 1, monday: 1, selasa: 2, tuesday: 2, rabu: 3, wednesday: 3,
  kamis: 4, thursday: 4, jumat: 5, friday: 5, sabtu: 6, saturday: 6,
};

/** The next time this day and month comes round, this year or next. */
function upcoming(day: number, month: number, today: DateKey, year?: number): DateKey | undefined {
  const base = partsOf(today).year;
  for (const y of year ? [year] : [base, base + 1]) {
    const key = makeKey(y, month, day);
    if (isKey(key) && partsOf(key).day === day && partsOf(key).month === month && (year || key >= today)) return key;
  }
  return undefined;
}

/**
 * A date named in a message: "besok", "lusa", "tanggal 28", "28 Desember", "9 Jan 2027",
 * "28/12", "Sabtu depan", "next Saturday".
 */
export function parseDate(text: string, now: Date = new Date()): DateKey | undefined {
  const today = todayKey(now);
  const lower = text.toLowerCase();
  const plain = normalize(text);

  if (/\b(lusa|day after tomorrow)\b/.test(plain)) return addDays(today, 2);
  if (/\b(besok|bsk|tomorrow)\b/.test(plain)) return addDays(today, 1);
  if (/\b(hari ini|today|malam ini|tonight|siang ini|sore ini)\b/.test(plain)) return today;

  const numeric = lower.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (numeric) {
    const year = numeric[3] ? (numeric[3].length === 2 ? 2000 + Number(numeric[3]) : Number(numeric[3])) : undefined;
    const key = upcoming(Number(numeric[1]), Number(numeric[2]), today, year);
    if (key) return key;
  }

  const monthNames = Object.keys(MONTH_WORDS).sort((a, b) => b.length - a.length).join("|");
  const dayFirst = plain.match(new RegExp(` (\\d{1,2})(?:st|nd|rd|th)? (${monthNames})(?: (\\d{4}))? `));
  const monthFirst = plain.match(new RegExp(` (${monthNames}) (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))? `));
  if (dayFirst) {
    const key = upcoming(Number(dayFirst[1]), MONTH_WORDS[dayFirst[2]!]!, today, dayFirst[3] ? Number(dayFirst[3]) : undefined);
    if (key) return key;
  }
  if (monthFirst) {
    const key = upcoming(Number(monthFirst[2]), MONTH_WORDS[monthFirst[1]!]!, today, monthFirst[3] ? Number(monthFirst[3]) : undefined);
    if (key) return key;
  }

  const dayOnly = plain.match(/ (?:tanggal|tgl|on the) (\d{1,2})(?:st|nd|rd|th)? /);
  if (dayOnly) {
    const day = Number(dayOnly[1]);
    const { year, month } = partsOf(today);
    for (let step = 0; step < 3; step++) {
      const key = makeKey(year, month + step, day);
      if (partsOf(key).day === day && key >= today) return key;
    }
  }

  for (const [word, weekday] of Object.entries(WEEKDAY_WORDS)) {
    const match = plain.match(new RegExp(` (hari |next |this |on )?${word}( depan| besok| ini| nanti)? `));
    if (!match) continue;
    // "minggu depan" and "2 minggu" mean weeks, not Sunday.
    if (word === "minggu" && (!match[1] || / \d+ minggu | (se|dua|tiga) minggu /.test(plain))) continue;
    let ahead = (weekday - weekdayOf(today) + 7) % 7;
    if (ahead === 0) ahead = 7;
    if (/depan|next/.test(`${match[1] ?? ""}${match[2] ?? ""}`) && ahead < 4) ahead += 7;
    return addDays(today, ahead);
  }
  return undefined;
}
