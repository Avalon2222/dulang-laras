import { categories, findItem, itemsIn, unitLabel, type CategoryId, type Item } from "../../content/menu.ts";
import { days, findZone, site, zones, type EventTypeId } from "../../content/site.ts";
import { adminStatus, dateStatus, formatDate, nextOpenDate, type DateKey } from "../dates.ts";
import { clock, count, rupiah } from "../format.ts";
import { defaultExtras, plan, type Plan, type Style } from "../planner.ts";
import { leadDaysOf, subtotalOf, totalsOf, type QuoteLine } from "../quote.ts";
import { detectLang, findItems, hasQuantity, normalize, outsideArea, parseBudget, parseDate, parseEvent, parseGuests, parseOrder, parseOrderRaw, parseStyle, parseZone } from "./parse.ts";
import type { Card, ChatReply, ChatTurn, DateVerdict, Lang } from "./types.ts";

type Answer = Omit<ChatReply, "mode">;

/** What the quick mode knows about the moment: the message, the clock and the guest's quote. */
export type Context = { history: ChatTurn[]; lang: Lang; now: Date; quote: QuoteLine[] };

const has = (plain: string, re: RegExp) => re.test(plain);

/* ---------- shared wording ---------- */

export function priceText(item: Item, lang: Lang): string {
  return `${rupiah(item.price)}/${unitLabel[item.unit][lang]}`;
}

export function lineText(line: QuoteLine, lang: Lang): string {
  const item = findItem(line.id)!;
  // "30 pax teh" and "30 guest tea" read oddly, so per-guest items are just counted.
  const unit = item.unit === "pax" ? (lang === "id" ? "porsi" : "×") : lang === "id" ? unitLabel[item.unit].id : "×";
  return `${count(line.qty)} ${unit} **${item.name}**`;
}

function listText(parts: string[], lang: Lang): string {
  if (parts.length <= 1) return parts.join("");
  const joiner = lang === "id" ? " dan " : " and ";
  return `${parts.slice(0, -1).join(", ")}${joiner}${parts[parts.length - 1]}`;
}

function leadText(days: number, lang: Lang): string {
  return lang === "id" ? `H-${days}` : `${days} days ahead`;
}

function defaultChips(lang: Lang): string[] {
  return lang === "id"
    ? ["Rekomendasi untuk 100 orang", "Minimal pesan berapa?", "Ongkir ke Depok?", "Bisa untuk Sabtu depan?"]
    : ["Suggest a menu for 100 guests", "What's the minimum order?", "Delivery to Depok?", "Is next Saturday free?"];
}

/* ---------- adding to the quote ---------- */

/** The answer after items went into the quote. Also used by the AI mode. */
export function addedAnswer(lines: QuoteLine[], lang: Lang, bumped: string[] = []): Answer {
  const subtotal = subtotalOf(lines);
  const names = listText(lines.map((line) => lineText(line, lang)), lang);
  const bumpNote = bumped.length
    ? lang === "id"
      ? ` Jumlah ${listText(bumped.map((id) => `**${findItem(id)!.name}**`), lang)} saya naikkan ke minimal pesanannya.`
      : ` I raised ${listText(bumped.map((id) => `**${findItem(id)!.name}**`), lang)} to the minimum order.`
    : "";
  const lead = leadDaysOf(lines);
  // Suggest an add-on that is not in this order yet.
  const extra = ["pl-teh-melati", "pl-es-buah", "pl-puding", "pl-buah-potong"].map((id) => findItem(id)!).find((item) => !lines.some((line) => line.id === item.id))!;
  return {
    reply:
      lang === "id"
        ? `Siap, Kak. Sudah saya masukkan ke penawaran: ${names}, senilai **${rupiah(subtotal)}**.${bumpNote} Pesanan ini perlu masuk paling lambat **${leadText(lead, lang)}**. Mau lanjut isi detail acaranya?`
        : `Done. I've added ${names} to your quote, worth **${rupiah(subtotal)}**.${bumpNote} It needs to be ordered at least **${leadText(lead, lang)}**. Shall we fill in the event details?`,
    cards: [{ type: "added", lines }],
    actions: [{ type: "add", lines }],
    chips: lang === "id" ? ["Lanjut isi detail acara", `Tambah ${extra.name}`, "Cek tanggal"] : ["Fill in event details", `Add ${extra.name}`, "Check a date"],
    memo: `[catatan sistem: masuk penawaran: ${lines.map((line) => `${line.qty}x ${findItem(line.id)!.name}`).join(", ")}]`,
  };
}

/* ---------- planning an event ---------- */

type PlanMemo = { event: EventTypeId; guests: number; style: Style; budget: number | null };

/** How each kind of event reads inside a sentence. */
const EVENT_WORDS: Record<EventTypeId, { id: string; en: string }> = {
  wedding: { id: "resepsi pernikahan", en: "a wedding reception" },
  office: { id: "acara kantor", en: "an office event" },
  gathering: { id: "syukuran", en: "a family gathering" },
  birthday: { id: "acara ulang tahun", en: "a birthday party" },
  seminar: { id: "seminar", en: "a seminar" },
  other: { id: "acara", en: "an event" },
};

function planMemo(memo: PlanMemo): string {
  return `[catatan sistem: rencana e=${memo.event} g=${memo.guests} s=${memo.style} b=${memo.budget ?? 0}]`;
}

/** The last plan the assistant proposed in this conversation, read back from its own record. */
export function lastPlan(history: ChatTurn[]): PlanMemo | undefined {
  for (let index = history.length - 1; index >= 0; index--) {
    const turn = history[index]!;
    if (turn.role !== "assistant") continue;
    const match = turn.content.match(/\[catatan sistem: rencana e=(\w+) g=(\d+) s=(\w+) b=(\d+)\]/);
    if (match) return { event: match[1] as EventTypeId, guests: Number(match[2]), style: match[3] as Style, budget: Number(match[4]) || null };
  }
  return undefined;
}

export function planCard(result: Plan, budget: number | null): Card {
  return { type: "plan", event: result.event, guests: result.guests, lines: result.lines, ...(budget ? { budget } : {}) };
}

export function planAnswer(memo: PlanMemo, lang: Lang): Answer {
  const result = plan({ event: memo.event, guests: memo.guests, style: memo.style, budget: memo.budget, extras: memo.budget ? {} : { ...defaultExtras(memo.event), stall: false } });
  const main = findItem(result.main)!;
  const extras = result.lines.filter((line) => line.id !== main.id).map((line) => `**${findItem(line.id)!.name}**`);
  const event = EVENT_WORDS[memo.event];
  const id: string[] = [];
  const en: string[] = [];

  if (result.notes.includes("buffetMin")) {
    id.push(`Prasmanan kami mulai dari 50 tamu, jadi untuk ${count(result.guests)} tamu saya sarankan nasi box.`);
    en.push(`Our buffets start at 50 guests, so for ${count(result.guests)} guests I'd go with rice boxes.`);
  }
  if (result.overBudget && memo.budget) {
    id.push(`Budget ${rupiah(memo.budget)} per orang belum cukup untuk paket ini, jadi saya pilihkan yang paling hemat.`);
    en.push(`A budget of ${rupiah(memo.budget)} per guest doesn't quite cover this, so here is the most affordable option.`);
  }
  id.push(
    `Untuk ${event.id} **${count(result.guests)} tamu**, saya sarankan **${main.name}**${extras.length ? ` ditambah ${listText(extras, "id")}` : ""}. Estimasinya **${rupiah(result.subtotal)}**, sekitar **${rupiah(result.perGuest)} per orang**, dan perlu dipesan paling lambat **${leadText(result.leadDays, "id")}**.`,
  );
  en.push(
    `For ${event.en} with **${count(result.guests)} guests**, I'd suggest **${main.name}**${extras.length ? ` plus ${listText(extras, "en")}` : ""}. That comes to about **${rupiah(result.subtotal)}**, around **${rupiah(result.perGuest)} per guest**, ordered at least **${leadText(result.leadDays, "en")}**.`,
  );
  if (result.notes.includes("minQty")) {
    const unit = unitLabel[main.unit];
    id.push(`Minimal pesannya ${count(main.min)} ${unit.id}, jadi saya hitung ${count(main.min)} ${unit.id}.`);
    en.push(`The minimum order is ${count(main.min)}, so I've counted ${count(main.min)}.`);
  }
  if (result.servers) {
    id.push(`Sudah termasuk meja buffet, alat makan dan sekitar ${result.servers} pramusaji.`);
    en.push(`Buffet tables, tableware and about ${result.servers} servers are included.`);
  }
  const swap = result.style === "box" ? (lang === "id" ? "Ganti jadi prasmanan" : "Make it a buffet") : lang === "id" ? "Ganti jadi nasi box" : "Make it rice boxes";
  return {
    reply: (lang === "id" ? id : en).join(" "),
    cards: [planCard(result, memo.budget)],
    actions: [],
    chips: lang === "id" ? ["Pakai rencana ini", swap, "Cek tanggal"] : ["Use this plan", swap, "Check a date"],
    memo: planMemo({ ...memo, style: result.style }),
  };
}

/* ---------- dates ---------- */

export function dateCard(date: DateKey, leadDays: number, now: Date): Extract<Card, { type: "date" }> {
  const status = dateStatus(date, leadDays, now);
  const verdict: DateVerdict = status.ok ? (status.availability === "limited" ? "limited" : "open") : status.problem === "full" ? "full" : status.problem === "past" ? "past" : status.problem === "far" ? "far" : "lead";
  const next = verdict === "full" || verdict === "lead" || verdict === "past" ? nextOpenDate(verdict === "full" ? date : status.earliest) : undefined;
  return { type: "date", date, verdict, earliest: status.earliest, leadDays, ...(next ? { next } : {}) };
}

export function dateAnswer(date: DateKey, leadDays: number, lang: Lang, now: Date): Answer {
  const card = dateCard(date, leadDays, now);
  const when = formatDate(date, lang);
  const next = card.next ? formatDate(card.next, lang) : "";
  const text: Record<DateVerdict, [string, string]> = {
    open: [`**${when}** masih tersedia, Kak. Tanggal baru terkunci setelah DP masuk, jadi sebaiknya segera dipesan.`, `**${when}** is still available. A date is only locked once the deposit is in, so it's best to book soon.`],
    limited: [`**${when}** masih bisa, tapi slot dapur hari itu tinggal sedikit. Sebaiknya dikunci dengan DP secepatnya.`, `**${when}** is possible, but the kitchen has only a few slots left that day. Best to lock it with a deposit soon.`],
    full: [`Mohon maaf, **${when}** sudah penuh. Tanggal terdekat yang masih kosong adalah **${next}**.`, `Sorry, **${when}** is fully booked. The nearest free date is **${next}**.`],
    lead: [
      `**${when}** terlalu dekat untuk pesanan ini, karena dapur butuh waktu **${leadText(leadDays, "id")}**. Tanggal paling cepat adalah **${next}**.`,
      `**${when}** is too soon for this order, as the kitchen needs **${leadText(leadDays, "en")}**. The earliest possible date is **${next}**.`,
    ],
    past: [`Tanggal itu sudah lewat, Kak. Tanggal paling cepat yang bisa dipesan adalah **${next}**.`, `That date has passed. The earliest date you can book is **${next}**.`],
    far: [`Kalender kami baru dibuka sampai enam bulan ke depan. Untuk **${when}**, hubungi admin lewat WhatsApp ya.`, `Our calendar is open six months ahead. For **${when}**, please ask the team on WhatsApp.`],
  };
  return {
    reply: text[card.verdict][lang === "id" ? 0 : 1],
    cards: [card],
    actions: [],
    chips: lang === "id" ? ["Rekomendasi untuk 100 orang", "Bayarnya gimana?", "Ongkir ke Jakarta Pusat?"] : ["Suggest a menu for 100 guests", "How do I pay?", "Delivery to Central Jakarta?"],
  };
}

/* ---------- category and item answers ---------- */

const CATEGORY_WORDS: { id: CategoryId; re: RegExp }[] = [
  { id: "pondokan", re: /\b(pondokan|gubukan|gubuk|stall|stalls|stan|food stall|live cooking)\b/ },
  { id: "tumpeng", re: /\b(tumpeng|tumpengan|nasi kuning)\b/ },
  { id: "prasmanan", re: /\b(prasmanan|buffet|bufet)\b/ },
  { id: "snack", re: /\b(snack|kue|jajanan|coffee break|camilan|cemilan|rehat)\b/ },
  { id: "nasi-box", re: /\b(nasi box|nasi kotak|nasi boks|rice box|rice boxes|lunch box|box)\b/ },
  { id: "pelengkap", re: /\b(minuman|minum|drink|drinks|dessert|pencuci mulut|pelengkap|add on|add ons|tambahan)\b/ },
];

function categoryAnswer(id: CategoryId, lang: Lang): Answer {
  const category = categories.find((entry) => entry.id === id)!;
  const items = itemsIn(id);
  const cheapest = items.reduce((low, item) => (item.price < low.price ? item : low));
  const picks = [...items].sort((a, b) => Number(b.tags?.includes("best") ?? false) - Number(a.tags?.includes("best") ?? false)).slice(0, 4);
  const lead = Math.min(...items.map((item) => item.leadDays));
  return {
    reply:
      lang === "id"
        ? `${category.label.id} kami ada ${items.length} pilihan, mulai **${priceText(cheapest, "id")}**. ${category.blurb.id} Pesan paling lambat **${leadText(lead, "id")}**. Ini yang paling sering dipilih:`
        : `We have ${items.length} options under ${category.label.en}, from **${priceText(cheapest, "en")}**. ${category.blurb.en} Order at least **${leadText(lead, "en")}**. These are the most popular:`,
    cards: [{ type: "items", ids: picks.map((item) => item.id) }],
    actions: [],
    chips: lang === "id" ? [`Pesan ${picks[0]!.min} ${picks[0]!.name}`, "Rekomendasi untuk 100 orang", "Cek tanggal"] : [`Order ${picks[0]!.min} ${picks[0]!.name}`, "Suggest a menu for 100 guests", "Check a date"],
  };
}

function itemAnswer(ids: string[], plain: string, lang: Lang): Answer {
  const items = ids.slice(0, 3).map((id) => findItem(id)!);
  const wantsContents = has(plain, /\b(isi|isinya|menu|menunya|lauk|lauknya|dapat apa|dapet apa|termasuk|include|includes|included|contents|inside|what s in|whats in|comes with)\b/);
  const parts = items.map((item) => {
    const base =
      lang === "id"
        ? `**${item.name}** ${priceText(item, "id")}, minimal ${count(item.min)} ${unitLabel[item.unit].id}, pesan paling lambat ${leadText(item.leadDays, "id")}.`
        : `**${item.name}** is ${priceText(item, "en")}, minimum ${count(item.min)}, ordered at least ${leadText(item.leadDays, "en")}.`;
    if (!wantsContents && items.length > 1) return base;
    const contents = item.contents.map((entry) => entry[lang]).join(", ");
    return `${base} ${lang === "id" ? "Isinya" : "It includes"}: ${contents.charAt(0).toLowerCase()}${contents.slice(1)}.`;
  });
  return {
    reply: parts.join("\n\n"),
    cards: [{ type: "items", ids: items.map((item) => item.id) }],
    actions: [],
    chips: lang === "id" ? [`Pesan ${items[0]!.min} ${items[0]!.name}`, "Cek tanggal", "Bayarnya gimana?"] : [`Order ${items[0]!.min} ${items[0]!.name}`, "Check a date", "How do I pay?"],
  };
}

/* ---------- facts ---------- */

function hoursText(lang: Lang, now: Date): string {
  const status = adminStatus(now);
  const sep = lang === "id" ? "." : ":";
  if (status.open) return lang === "id" ? `Admin sedang online sampai **${clock(status.closesAt)}** WIB.` : `The team is online right now until **${clock(status.closesAt, sep)}** WIB.`;
  const when = status.today ? (lang === "id" ? "hari ini" : "today") : days[lang][status.opensDay]!;
  return lang === "id" ? `Admin sedang offline dan kembali ${when} pukul **${clock(status.opensAt)}** WIB, tapi penawaran tetap bisa dikirim kapan saja.` : `The team is offline and back ${status.today ? "today" : `on ${when}`} at **${clock(status.opensAt, sep)}** WIB, but you can send a quote request any time.`;
}

/** "Minggu buka?" asks about one day, so answer for that day. */
function dayHoursText(plain: string, lang: Lang): string | undefined {
  const names = ["minggu|sunday", "senin|monday", "selasa|tuesday", "rabu|wednesday", "kamis|thursday", "jumat|jum at|friday", "sabtu|saturday"];
  const day = names.findIndex((name) => new RegExp(`\\b(${name})\\b`).test(plain));
  if (day < 0) return undefined;
  const hours = site.hours[day];
  const name = days[lang][day]!;
  if (!hours) return lang === "id" ? `Hari ${name} admin libur, tapi penawaran tetap bisa dikirim dan dibalas di hari kerja berikutnya.` : `The team is off on ${name}, but you can still send a quote request and we'll reply on the next working day.`;
  return lang === "id" ? `Hari ${name} admin online pukul **${clock(hours.open)} sampai ${clock(hours.close)}** WIB.` : `On ${name} the team is online from **${clock(hours.open, ":")} to ${clock(hours.close, ":")}** WIB.`;
}

function zonesAnswer(text: string, lang: Lang, quote: QuoteLine[]): Answer {
  const zone = findZone(parseZone(text));
  const outside = outsideArea(text);
  let reply: string;
  if (zone) {
    const subtotal = subtotalOf(quote);
    const free = zone.freeFrom !== undefined && subtotal >= zone.freeFrom;
    const freeNote = zone.freeFrom
      ? lang === "id"
        ? ` Gratis ongkir untuk pesanan mulai ${rupiah(zone.freeFrom)}.`
        : ` Delivery is free for orders from ${rupiah(zone.freeFrom)}.`
      : "";
    reply =
      lang === "id"
        ? `Bisa, Kak. Ongkir ke **${zone.name.id}** ${free ? "**gratis** untuk penawaran Kakak saat ini" : `**${rupiah(zone.fee)}**`}, sekitar ${zone.minutes} menit dari dapur kami di Cipete.${free ? "" : freeNote}`
        : `Yes, we deliver to **${zone.name.en}**. The fee is ${free ? "**free** for your current quote" : `**${rupiah(zone.fee)}**`}, about ${zone.minutes} minutes from our kitchen in Cipete.${free ? "" : freeNote}`;
  } else if (outside) {
    const place = outside.charAt(0).toUpperCase() + outside.slice(1);
    reply =
      lang === "id"
        ? `Mohon maaf, ${place} belum masuk area antar rutin kami. Untuk acara besar di luar area, tanyakan dulu ke admin lewat WhatsApp ya. Ini area yang kami layani:`
        : `Sorry, ${place} is outside our regular delivery area. For large events out of area, please ask the team on WhatsApp first. These are the areas we cover:`;
  } else {
    reply =
      lang === "id"
        ? `Kami mengantar ke ${zones.length} area di Jakarta dan sekitarnya, setiap hari pukul ${clock(site.delivery.from)} sampai ${clock(site.delivery.until)}. Ongkir mulai **${rupiah(Math.min(...zones.map((entry) => entry.fee)))}** dan gratis di atas nilai pesanan tertentu.`
        : `We deliver to ${zones.length} areas in and around Jakarta, every day from ${clock(site.delivery.from, ":")} to ${clock(site.delivery.until, ":")}. Fees start at **${rupiah(Math.min(...zones.map((entry) => entry.fee)))}** and are waived above a certain order value.`;
  }
  return {
    reply,
    cards: [{ type: "zones", ...(zone ? { highlight: zone.id } : {}) }],
    actions: [],
    chips: lang === "id" ? ["Rekomendasi untuk 100 orang", "Cek tanggal", "Bayarnya gimana?"] : ["Suggest a menu for 100 guests", "Check a date", "How do I pay?"],
  };
}

function minimumAnswer(plain: string, lang: Lang): Answer {
  const category = CATEGORY_WORDS.find((entry) => entry.re.test(plain))?.id;
  if (category) return categoryAnswer(category, lang);
  return {
    reply:
      lang === "id"
        ? "Minimal pesanan tergantung paketnya: **nasi box 20 box**, **snack box 30 box**, **prasmanan 50 pax**, **tumpeng besar 1 buah** (tumpeng mini 10 pcs), dan **pondokan 1 pondokan** berisi 100 porsi. Paket pernikahan mulai 200 pax."
        : "The minimum depends on the package: **rice boxes 20**, **snack boxes 30**, **buffet 50 guests**, **one large tumpeng** (mini tumpeng 10 pcs), and **one food stall** of 100 portions. The wedding package starts at 200 guests.",
    cards: [],
    actions: [],
    chips: lang === "id" ? ["Lihat nasi box", "Lihat prasmanan", "Rekomendasi untuk 100 orang"] : ["Show rice boxes", "Show buffets", "Suggest a menu for 100 guests"],
  };
}

function leadAnswer(lang: Lang): Answer {
  return {
    reply:
      lang === "id"
        ? `Waktu pesan paling lambat: **nasi box dan snack box H-2**, **tumpeng dan coffee break H-3**, **prasmanan H-5**, **pondokan H-7**, dan **paket pernikahan H-21**. Pesanan yang masuk setelah pukul ${clock(site.cutoff)} WIB dihitung hari berikutnya. Mau saya cek tanggalnya?`
        : `The latest you can order: **rice and snack boxes 2 days ahead**, **tumpeng and coffee break 3 days**, **buffet 5 days**, **food stalls 7 days**, and the **wedding package 21 days**. Orders after ${clock(site.cutoff, ":")} WIB count as the next day. Shall I check a date?`,
    cards: [],
    actions: [],
    chips: lang === "id" ? ["Bisa untuk besok?", "Bisa untuk Sabtu depan?", "Rekomendasi untuk 100 orang"] : ["Is tomorrow possible?", "Is next Saturday free?", "Suggest a menu for 100 guests"],
  };
}

function paymentAnswer(plain: string, lang: Lang): Answer {
  const cancel = has(plain, /\b(batal|cancel|refund|reschedule|undur|mundur|ganti tanggal|pindah tanggal|uang kembali)\b/);
  const deposit = Math.round(site.payment.depositRate * 100);
  const reply = cancel
    ? lang === "id"
      ? "Pembatalan sampai **H-7**: DP kembali penuh. **H-6 sampai H-3**: DP bisa dipindah ke tanggal lain. Setelah **H-3** DP tidak bisa dikembalikan karena bahan sudah dibeli. Ganti tanggal gratis selama slot dapurnya masih ada."
      : "Cancel up to **7 days before**: the deposit is refunded in full. **6 to 3 days before**: the deposit can be moved to another date. Within **3 days** it is non-refundable because ingredients are already bought. Rescheduling is free while the kitchen has a slot."
    : lang === "id"
      ? `Tanggal terkunci setelah **DP ${deposit}%** masuk, lewat transfer bank atau QRIS. Pelunasan paling lambat **H-${site.payment.settleDays}**. Pesanan di bawah ${rupiah(site.payment.depositFrom)} dibayar lunas saat konfirmasi. Invoice resmi dan faktur untuk kantor bisa kami siapkan.`
      : `Your date is locked once a **${deposit}% deposit** is in, by bank transfer or QRIS. The balance is due **${site.payment.settleDays} day before** the event. Orders under ${rupiah(site.payment.depositFrom)} are paid in full on confirmation. We can issue a formal invoice for companies.`;
  return {
    reply,
    cards: cancel ? [] : [{ type: "payment" }],
    actions: [],
    chips: cancel
      ? lang === "id"
        ? ["Bayarnya gimana?", "Cek tanggal", "Rekomendasi untuk 100 orang"]
        : ["How do I pay?", "Check a date", "Suggest a menu for 100 guests"]
      : lang === "id"
        ? ["Kalau batal gimana?", "Cek tanggal", "Lanjut isi detail acara"]
        : ["What if I cancel?", "Check a date", "Fill in event details"],
  };
}

const FACTS: { re: RegExp; id: string; en: string; cards?: Card[] }[] = [
  {
    re: /\b(halal|babi|pork|lard|alkohol|alcohol|haram)\b/,
    id: "Semua menu kami dimasak **tanpa babi, lard dan alkohol**, dengan daging dan ayam dari pemasok bersertifikat halal. Dapur kami hanya mengolah bahan halal.",
    en: "Everything is cooked **without pork, lard or alcohol**, with meat and poultry from halal-certified suppliers. Our kitchen handles halal ingredients only.",
  },
  {
    re: /\b(vegetarian|vegan|alergi|allergy|allergies|allergic|gluten|kacang|nut|nuts|seafood|pedas|pedes|spicy|anak|anak anak|kids|children|diet|pantangan|tanpa daging|msg|micin)\b/,
    id: "Bisa disesuaikan, Kak. Ada **Nasi Box Sayur & Tempe** untuk vegetarian, tingkat pedas bisa dikurangi, dan satu lauk prasmanan bisa ditukar dengan menu tanpa daging. Tulis alergi atau pantangan di catatan penawaran. Dapur kami juga mengolah kacang, terasi dan seafood, jadi untuk alergi berat mohon kabari admin dulu.",
    en: "We can adapt. There's a vegetarian **Nasi Box Sayur & Tempe**, the heat can be toned down, and one buffet main can be swapped for a meat-free dish. Write allergies in the quote note. Our kitchen also handles peanuts, shrimp paste and seafood, so for severe allergies please tell the team first.",
    cards: [{ type: "items", ids: ["nb-sayur-tempe"] }],
  },
  {
    re: /\b(test food|tes food|testfood|icip|icip icip|tasting|coba dulu|cobain|nyoba|sample|sampel|taste first)\b/,
    id: `Ada **test food** di dapur kami di Cipete: ${rupiah(site.tasting.price)} untuk ${site.tasting.people} orang, Selasa sampai Sabtu pukul 10.00, 13.00 atau 15.00. Biayanya dipotong dari tagihan kalau jadi pesan mulai ${rupiah(site.tasting.refundFrom)}, dan gratis untuk Paket Pernikahan Laras.`,
    en: `We offer **tastings** at our kitchen in Cipete: ${rupiah(site.tasting.price)} for ${site.tasting.people} people, Tuesday to Saturday at 10:00, 13:00 or 15:00. The fee is deducted from orders of ${rupiah(site.tasting.refundFrom)} or more, and it's free with the wedding package.`,
    cards: [{ type: "tasting" }],
  },
  {
    re: /\b(alat|peralatan|meja|piring|sendok|pemanas|chafing|equipment|setup|set up|dekor|dekorasi|taplak|tenda|kursi|termasuk apa|include what|pramusaji|pelayan|waiter|waiters|servers|staff)\b/,
    id: "Paket **prasmanan** sudah termasuk meja buffet, pemanas, alat makan dan pramusaji, dan tim datang 90 menit sebelum acara untuk menata. **Nasi box, tumpeng dan snack box** diantar siap saji. Kalau perlu, ada **Sewa Alat Makan** dan **Pramusaji Tambahan**. Tenda dan kursi belum kami sediakan.",
    en: "**Buffet** packages include buffet tables, warmers, tableware and servers, and the team arrives 90 minutes early to set up. **Rice boxes, tumpeng and snack boxes** are delivered ready to serve. If needed, add **Sewa Alat Makan** (tableware) or **Pramusaji Tambahan** (extra servers). We don't provide tents or chairs.",
    cards: [{ type: "items", ids: ["pl-alat-makan", "pl-pramusaji"] }],
  },
  {
    re: /\b(ganti menu|tukar menu|custom|kustom|request menu|menu sendiri|ubah menu|swap|substitute|customi[sz]e|bisa request)\b/,
    id: "Bisa, Kak. Lauk boleh ditukar dengan menu lain di kelas harga yang sama, dan untuk acara di atas 100 pax kami bisa susun menu khusus. Tulis permintaannya di catatan penawaran, nanti admin konfirmasi.",
    en: "Yes. A dish can be swapped for another in the same price range, and for events over 100 guests we can build a custom menu. Write your request in the quote note and the team will confirm.",
  },
  {
    re: /\b(diskon|discount|promo|potongan|voucher|murah lagi|nego|kurang)\b/,
    id: "Ada **potongan volume** otomatis: 3% untuk pesanan mulai Rp10.000.000, 5% mulai Rp25.000.000 dan 7% mulai Rp50.000.000. Potongannya langsung terlihat di penawaran.",
    en: "There's an automatic **volume discount**: 3% from Rp10.000.000, 5% from Rp25.000.000 and 7% from Rp50.000.000. You'll see it applied in the quote.",
  },
];

const SMALL_TALK: { re: RegExp; id: string; en: string }[] = [
  {
    re: /\b(makasih|terima kasih|trims|thanks|thank you|thx|tengkyu|nuhun|suwun)\b/,
    id: "Sama-sama, Kak! Kalau ada yang mau ditanyakan lagi soal menu atau acaranya, saya di sini.",
    en: "You're welcome! If anything else comes up about the menu or your event, I'm right here.",
  },
  {
    re: /^ (halo|hai|hi|hello|hey|pagi|siang|sore|malam|selamat pagi|selamat siang|selamat sore|selamat malam|assalamualaikum|permisi|p|tes|test|good morning|good afternoon|good evening)( kak| min| laras)? $/,
    id: "Halo, Kak! Saya Laras, asisten Dulang Laras Catering. Ceritakan acaranya, misalnya jumlah tamu dan budget per orang, nanti saya susunkan menunya.",
    en: "Hello! I'm Laras, the assistant at Dulang Laras Catering. Tell me about your event, such as the number of guests and budget per guest, and I'll put a menu together.",
  },
];

/* ---------- intent ---------- */

export type Intent =
  | "order"
  | "usePlan"
  | "plan"
  | "date"
  | "delivery"
  | "minimum"
  | "lead"
  | "payment"
  | "fact"
  | "category"
  | "item"
  | "prices"
  | "event"
  | "recommend"
  | "hours"
  | "place"
  | "total"
  | "checkout"
  | "human"
  | "about"
  | "small"
  | "unknown";

const ORDER_WORDS = /\b(pesan|pesen|order|tambah|tambahin|tambahkan|masukkan|masukin|mau ambil|saya ambil|ambil|beli|add|i ll take|ill take|i want|book)\b/;
const USE_PLAN = /\b(pakai rencana|pake rencana|pakai paket ini|pakai itu|pake itu|pakai ini|pake ini|pakai yang itu|oke pakai|ok pakai|setuju|ambil itu|ambil yang itu|masukkan rencana|use this plan|use that|use it|go with that|go with this|sounds good|let s do that|lets do that)\b/;

export function intentOf(text: string, history: ChatTurn[] = []): Intent {
  const plain = normalize(text);
  const items = findItems(text);
  const guests = parseGuests(text);
  if (has(plain, USE_PLAN) && lastPlan(history)) return "usePlan";
  if (items.length && (hasQuantity(text) || has(plain, ORDER_WORDS))) return "order";
  if (has(plain, /\b(checkout|check out|lanjut isi|isi detail|kirim penawaran|lihat penawaran|buka penawaran|selesai|udah itu aja|sudah itu saja|itu aja|fill in event|event details|send the quote|open (my |the )?quote|that s all|thats all)\b/)) return "checkout";
  if (has(plain, /\b(ongkir|ongkos kirim|biaya kirim|biaya antar|antar ke|kirim ke|diantar|pengiriman|delivery|deliver|jangkauan|area antar|area layanan|wilayah|sampai ke|shipping)\b/) || (parseZone(text) && !guests && !items.length) || outsideArea(text)) return "delivery";
  if (has(plain, /\b(bayar|bayarnya|pembayaran|dp|uang muka|down payment|deposit|transfer|qris|lunas|pelunasan|invoice|faktur|payment|pay|batal|cancel|refund|reschedule|ganti tanggal|pindah tanggal)\b/)) return "payment";
  if (FACTS.some((fact) => fact.re.test(plain)) && !guests) return "fact";
  if (has(plain, /\b(total|totalnya|subtotal|jadi berapa|semuanya berapa|berapa semuanya|how much is (it|my|the quote)|my total|grand total)\b/)) return "total";
  if (guests && !has(plain, /\b(minimal|minimum|min order)\b/)) return "plan";
  if (lastPlan(history) && !items.length && (parseStyle(text) || parseBudget(text)) && has(plain, /\b(ganti|ubah|jadi|kalau|gimana kalau|budget|anggaran|make it|switch|change|instead|what about|how about)\b/)) return "plan";
  if (parseDate(text) && !has(plain, /\b(buka|tutup|open|close|closed)\b/)) return "date";
  if (has(plain, /\b(cek tanggal|tanggal kosong|tanggal tersedia|ketersediaan|available|availability|check a date|jadwal kosong)\b/)) return "date";
  if (has(plain, /\b(minimal|minimum|min order|paling sedikit|least)\b/)) return "minimum";
  if (has(plain, /\b(berapa hari|berapa lama|h min|h minus|pesan kapan|kapan harus pesan|paling lambat|mendadak|dadakan|lead time|how far|in advance|how early|notice|last minute)\b/)) return "lead";
  if (items.length) return "item";
  if (CATEGORY_WORDS.some((entry) => entry.re.test(plain))) return "category";
  if (parseEvent(text)) return "event";
  if (has(plain, /\b(rekomendasi|rekomen|rekom|recommend|saran|saranin|suggest|bingung|pilihin|cocok|best seller|paling laris|terlaris|favorit|favourite|favorite|andalan|what should)\b/)) return "recommend";
  if (has(plain, /\b(jam berapa|jam buka|buka jam|jam operasional|jam kerja|jam admin|jam layanan|opening hours|open hours|what time|are you open|when are you open)\b/)) return "hours";
  if (has(plain, /\b(harga|price|prices|pricelist|price list|daftar harga|berapaan|berapa|biaya|tarif|how much|cost|menu|paket apa|ada apa|jual apa|what do you (have|offer|serve))\b/)) return "prices";
  if (has(plain, /\b(jam|buka|tutup|operasional|hours|open|closed|online|libur|hari apa)\b/)) return "hours";
  if (has(plain, /\b(alamat|lokasi|dimana|di mana|mana dapur|dapur|kitchen|address|where|maps|kontak|contact|telepon|telp|nomor|whatsapp|wa|email|instagram|ig)\b/)) return "place";
  if (has(plain, /\b(admin|cs|customer service|orang asli|manusia|human|real person|staf|staff|marketing|sales)\b/)) return "human";
  if (has(plain, /\b(siapa kamu|kamu siapa|siapa yang bikin|siapa yang buat|siapa pembuat|adfa|website ini|web ini|chatbot|bot|robot|ai|who are you|who made|who built|this website|this site)\b/)) return "about";
  if (SMALL_TALK.some((entry) => entry.re.test(plain))) return "small";
  return "unknown";
}

/** Indonesian or English: follow the message, else the conversation, else the page language. */
export function replyLanguage(history: ChatTurn[], uiLang: Lang): Lang {
  for (let index = history.length - 1; index >= 0; index--) {
    const turn = history[index]!;
    if (turn.role !== "user") continue;
    const lang = detectLang(turn.content);
    if (lang) return lang;
  }
  return uiLang;
}

/* ---------- the quick mode ---------- */

const EVENT_PITCH: Record<EventTypeId, { ids: string[]; id: string; en: string }> = {
  wedding: {
    ids: ["pr-pernikahan", "pr-kenduri", "pd-sate"],
    id: "Untuk pernikahan, yang paling lengkap adalah **Paket Pernikahan Laras** (mulai 200 tamu, sudah dengan dua pondokan dan dekorasi meja). Untuk resepsi yang lebih kecil ada **Prasmanan Kenduri** yang bisa ditambah **Pondokan Sate Ayam**. Kira-kira berapa tamunya, Kak?",
    en: "For weddings, the most complete option is **Paket Pernikahan Laras** (from 200 guests, with two food stalls and table styling). For a smaller reception there's **Prasmanan Kenduri**, which you can pair with **Pondokan Sate Ayam**. Roughly how many guests?",
  },
  office: {
    ids: ["nb-ayam-bakar", "nb-bento-premium", "cb-satu-sesi"],
    id: "Untuk acara kantor, **Nasi Box Ayam Bakar Madu** paling sering dipesan, **Bento Premium Dulang** cocok untuk tamu penting, dan **Coffee Break 1 Sesi** untuk rapat panjang. Invoice dan faktur bisa kami siapkan. Untuk berapa orang, Kak?",
    en: "For office events, **Nasi Box Ayam Bakar Madu** is ordered most, **Bento Premium Dulang** suits important guests, and **Coffee Break 1 Sesi** is good for long meetings. We can issue a formal invoice. How many people?",
  },
  seminar: {
    ids: ["cb-dua-sesi", "nb-ayam-bakar", "sn-box-4"],
    id: "Untuk seminar atau pelatihan seharian, kombinasi yang pas adalah **Coffee Break 2 Sesi** dan **Nasi Box Ayam Bakar Madu** untuk makan siang. Kalau acaranya singkat, cukup **Snack Box Isi 4**. Pesertanya berapa orang, Kak?",
    en: "For a full-day seminar or training, **Coffee Break 2 Sesi** with **Nasi Box Ayam Bakar Madu** for lunch works well. For a short session, **Snack Box Isi 4** is enough. How many participants?",
  },
  birthday: {
    ids: ["tp-kenduri", "pr-nusantara", "sn-tampah"],
    id: "Untuk ulang tahun, **Tumpeng Kenduri** selalu jadi pusat perhatian, **Prasmanan Nusantara** cocok kalau tamunya 50 orang ke atas, dan **Tampah Jajanan Pasar** enak untuk camilan. Tamunya kira-kira berapa, Kak?",
    en: "For a birthday, **Tumpeng Kenduri** is always the centrepiece, **Prasmanan Nusantara** suits 50 guests or more, and **Tampah Jajanan Pasar** makes a lovely snack table. About how many guests?",
  },
  gathering: {
    ids: ["tp-syukuran", "nb-liwet", "pr-nusantara"],
    id: "Untuk syukuran atau arisan, **Tumpeng Syukuran** pas untuk 10 orang, **Nasi Liwet Komplet** praktis untuk dibagikan, dan **Prasmanan Nusantara** kalau tamunya 50 orang ke atas. Untuk berapa orang, Kak?",
    en: "For a family thanksgiving, **Tumpeng Syukuran** feeds 10, **Nasi Liwet Komplet** is easy to hand out, and **Prasmanan Nusantara** suits 50 guests or more. How many people?",
  },
  other: {
    ids: ["nb-ayam-bakar", "pr-nusantara", "tp-kenduri"],
    id: "Tiga yang paling sering dipesan: **Nasi Box Ayam Bakar Madu** untuk acara praktis, **Prasmanan Nusantara** untuk 50 tamu ke atas, dan **Tumpeng Kenduri** untuk syukuran. Ceritakan jumlah tamu dan budget per orang, nanti saya hitungkan.",
    en: "Our three most ordered: **Nasi Box Ayam Bakar Madu** for easy events, **Prasmanan Nusantara** for 50 guests or more, and **Tumpeng Kenduri** for celebrations. Tell me the guest count and budget per guest and I'll work it out.",
  },
};

function eventAnswer(event: EventTypeId, lang: Lang): Answer {
  const pitch = EVENT_PITCH[event];
  return {
    reply: pitch[lang],
    cards: [{ type: "items", ids: pitch.ids }],
    actions: [],
    chips: lang === "id" ? ["Untuk 50 orang", "Untuk 100 orang", "Untuk 300 orang"] : ["For 50 guests", "For 100 guests", "For 300 guests"],
    memo: `[catatan sistem: acara=${event}]`,
  };
}

/** The kind of event mentioned earlier in the conversation, so "untuk 100 orang" keeps its context. */
function rememberedEvent(history: ChatTurn[]): EventTypeId | undefined {
  for (let index = history.length - 1; index >= 0; index--) {
    const turn = history[index]!;
    const memo = turn.content.match(/\[catatan sistem: acara=(\w+)\]/)?.[1] as EventTypeId | undefined;
    if (turn.role === "assistant" && memo) return memo;
    if (turn.role === "user") {
      const event = parseEvent(turn.content);
      if (event) return event;
    }
  }
  return undefined;
}

/**
 * Answers without a language model, from the same data as everything else on the site.
 * It is the fallback when the AI mode is off or busy, and it also runs in the browser.
 */
export function quickReply(history: ChatTurn[], uiLang: Lang, now: Date = new Date(), quote: QuoteLine[] = []): Answer {
  const last = [...history].reverse().find((turn) => turn.role === "user");
  const text = last?.content ?? "";
  const plain = normalize(text);
  const lang = replyLanguage(history, uiLang);
  const before = history.slice(0, Math.max(0, history.lastIndexOf(last!)));
  const intent = intentOf(text, before);
  const date = parseDate(text, now);

  switch (intent) {
    case "order": {
      const raw = parseOrderRaw(text);
      const lines = parseOrder(text);
      const bumped = lines.filter((line) => (raw.find((entry) => entry.id === line.id)?.qty ?? line.qty) < line.qty).map((line) => line.id);
      const answer = addedAnswer(lines, lang, bumped);
      if (date) answer.cards.push(dateCard(date, leadDaysOf([...quote, ...lines]), now));
      return answer;
    }
    case "usePlan": {
      const memo = lastPlan(before)!;
      const result = plan({ event: memo.event, guests: memo.guests, style: memo.style, budget: memo.budget, extras: memo.budget ? {} : { ...defaultExtras(memo.event), stall: false } });
      return {
        reply:
          lang === "id"
            ? `Sip, rencana untuk **${count(result.guests)} tamu** sudah masuk ke penawaran dengan estimasi **${rupiah(result.subtotal)}**. Tinggal isi tanggal, lokasi dan nama, lalu kirim ke WhatsApp.`
            : `Great, the plan for **${count(result.guests)} guests** is in your quote at about **${rupiah(result.subtotal)}**. Just add the date, location and your name, then send it on WhatsApp.`,
        cards: [{ type: "added", lines: result.lines }],
        actions: [{ type: "plan", lines: result.lines, guests: result.guests, event: result.event }, { type: "open" }],
        chips: lang === "id" ? ["Cek tanggal", "Bayarnya gimana?", "Ongkir ke Jakarta Selatan?"] : ["Check a date", "How do I pay?", "Delivery to South Jakarta?"],
        memo: `[catatan sistem: rencana dipakai: ${result.lines.map((line) => `${line.qty}x ${findItem(line.id)!.name}`).join(", ")}]`,
      };
    }
    case "plan": {
      const previous = lastPlan(before);
      const guests = parseGuests(text) ?? previous?.guests ?? 50;
      const memo = {
        event: parseEvent(text) ?? previous?.event ?? rememberedEvent(before) ?? "other",
        guests,
        style: parseStyle(text) ?? (parseGuests(text) ? "auto" : (previous?.style ?? "auto")),
        budget: parseBudget(text, guests) ?? (parseGuests(text) ? null : (previous?.budget ?? null)),
      } satisfies PlanMemo;
      const answer = planAnswer(memo, lang);
      if (date) answer.cards.push(dateCard(date, plan({ event: memo.event, guests, style: memo.style, budget: memo.budget }).leadDays, now));
      return answer;
    }
    case "date": {
      if (!date) {
        return {
          reply: lang === "id" ? "Boleh, Kak. Tanggal berapa acaranya? Tulis saja seperti \"28 Desember\" atau \"Sabtu depan\"." : "Sure. What date is the event? You can write it like \"December 28\" or \"next Saturday\".",
          cards: [],
          actions: [],
          chips: lang === "id" ? ["Besok", "Sabtu depan", "Kapan harus pesan?"] : ["Tomorrow", "Next Saturday", "How early should I order?"],
        };
      }
      const mentioned = findItems(text).map((id) => ({ id, qty: findItem(id)!.min }));
      const lead = leadDaysOf(mentioned.length ? mentioned : quote) || (parseStyle(text) === "buffet" ? 5 : 2);
      const answer = dateAnswer(date, lead, lang, now);
      if (!mentioned.length && !quote.length && answer.cards[0]?.type === "date" && ["open", "limited"].includes(answer.cards[0].verdict) && lead < 5) {
        answer.reply += lang === "id" ? " Catatan: ini berlaku untuk nasi box dan snack box. Prasmanan perlu H-5 dan pondokan H-7." : " Note: this applies to rice and snack boxes. Buffets need 5 days and food stalls 7.";
      }
      return answer;
    }
    case "delivery":
      return zonesAnswer(text, lang, quote);
    case "minimum":
      return minimumAnswer(plain, lang);
    case "lead":
      return leadAnswer(lang);
    case "payment":
      return paymentAnswer(plain, lang);
    case "fact": {
      const fact = FACTS.find((entry) => entry.re.test(plain))!;
      return { reply: fact[lang], cards: fact.cards ?? [], actions: [], chips: defaultChips(lang).slice(0, 3) };
    }
    case "total": {
      if (!quote.length) {
        return {
          reply: lang === "id" ? "Penawaran Kakak masih kosong. Sebutkan jumlah tamu dan budget per orang, nanti saya hitungkan estimasinya." : "Your quote is still empty. Tell me the guest count and budget per guest and I'll estimate it for you.",
          cards: [],
          actions: [],
          chips: defaultChips(lang).slice(0, 3),
        };
      }
      const totals = totalsOf(quote);
      return {
        reply:
          lang === "id"
            ? `Penawaran Kakak saat ini **${rupiah(totals.subtotal - totals.discount)}**${totals.discount ? ` (sudah dipotong ${Math.round(totals.discountRate * 100)}%)` : ""}, belum termasuk ongkir. Ongkir dihitung setelah area antar dipilih.`
            : `Your quote currently stands at **${rupiah(totals.subtotal - totals.discount)}**${totals.discount ? ` (after a ${Math.round(totals.discountRate * 100)}% discount)` : ""}, before delivery. The delivery fee is added once you pick an area.`,
        cards: [{ type: "added", lines: quote }],
        actions: [],
        chips: lang === "id" ? ["Lanjut isi detail acara", "Ongkir ke Jakarta Selatan?", "Bayarnya gimana?"] : ["Fill in event details", "Delivery to South Jakarta?", "How do I pay?"],
      };
    }
    case "checkout":
      return quote.length
        ? {
            reply: lang === "id" ? "Saya bukakan penawarannya ya, Kak. Isi tanggal, lokasi dan nama, lalu kirim ke WhatsApp admin." : "Opening your quote now. Add the date, location and your name, then send it to the team on WhatsApp.",
            cards: [],
            actions: [{ type: "open" }],
            chips: lang === "id" ? ["Bayarnya gimana?", "Cek tanggal"] : ["How do I pay?", "Check a date"],
          }
        : {
            reply: lang === "id" ? "Penawarannya masih kosong, Kak. Mau saya susunkan? Sebutkan jumlah tamu dan budget per orang." : "Your quote is still empty. Shall I put one together? Tell me the guest count and budget per guest.",
            cards: [],
            actions: [],
            chips: defaultChips(lang).slice(0, 3),
          };
    case "item":
      return itemAnswer(findItems(text), plain, lang);
    case "category":
      return categoryAnswer(CATEGORY_WORDS.find((entry) => entry.re.test(plain))!.id, lang);
    case "event":
      return eventAnswer(parseEvent(text)!, lang);
    case "recommend":
      return eventAnswer(rememberedEvent(before) ?? "other", lang);
    case "prices": {
      const from = (id: CategoryId) => priceText(itemsIn(id).reduce((low, item) => (item.price < low.price ? item : low)), lang);
      return {
        reply:
          lang === "id"
            ? `Harga mulai dari: **nasi box ${from("nasi-box")}**, **prasmanan ${from("prasmanan")}**, **tumpeng ${from("tumpeng")}**, **snack box ${from("snack")}**, dan **pondokan ${from("pondokan")}**. Semua harga sudah termasuk pajak. Mau lihat kategori yang mana?`
            : `Prices start at: **rice boxes ${from("nasi-box")}**, **buffet ${from("prasmanan")}**, **tumpeng ${from("tumpeng")}**, **snack boxes ${from("snack")}**, and **food stalls ${from("pondokan")}**. Tax is included. Which category would you like to see?`,
        cards: [{ type: "items", ids: ["nb-ayam-bakar", "pr-nusantara", "tp-kenduri"] }],
        actions: [],
        chips: lang === "id" ? ["Lihat nasi box", "Lihat prasmanan", "Lihat pondokan"] : ["Show rice boxes", "Show buffets", "Show food stalls"],
      };
    }
    case "hours":
      return {
        reply: `${dayHoursText(plain, lang) ?? hoursText(lang, now)} ${lang === "id" ? `Pengantaran berjalan setiap hari, termasuk Minggu, pukul ${clock(site.delivery.from)} sampai ${clock(site.delivery.until)}.` : `Deliveries run every day, Sundays included, from ${clock(site.delivery.from, ":")} to ${clock(site.delivery.until, ":")}.`}`,
        cards: [{ type: "hours" }],
        actions: [],
        chips: defaultChips(lang).slice(0, 3),
      };
    case "place":
      return {
        reply:
          lang === "id"
            ? `Dapur kami di **${site.address.street}**, ${site.address.area}, ${site.address.city}. Kami tidak melayani makan di tempat, tapi Kakak bisa datang untuk test food dengan janji. Pesanan dan pertanyaan lewat WhatsApp dari tombol di penawaran.`
            : `Our kitchen is at **${site.address.street}**, ${site.address.area}, ${site.address.city}. There's no dine-in, but you can visit for a tasting by appointment. Orders and questions go through WhatsApp from the button in your quote.`,
        cards: [{ type: "hours" }],
        actions: [],
        chips: lang === "id" ? ["Mau test food", "Ongkir ke Depok?", "Rekomendasi untuk 100 orang"] : ["Book a tasting", "Delivery to Depok?", "Suggest a menu for 100 guests"],
      };
    case "human":
      return {
        reply: `${lang === "id" ? "Bisa, Kak. Kirim penawaran lewat tombol WhatsApp, nanti admin kami yang lanjutkan." : "Of course. Send your quote with the WhatsApp button and our team takes it from there."} ${hoursText(lang, now)}`,
        cards: [{ type: "hours" }],
        actions: [],
        chips: lang === "id" ? ["Lanjut isi detail acara", "Rekomendasi untuk 100 orang"] : ["Fill in event details", "Suggest a menu for 100 guests"],
      };
    case "about":
      return {
        reply:
          lang === "id"
            ? `Saya Laras, asisten AI di website ${site.name}. ${site.name} sendiri adalah bisnis fiktif: website dan chatbot ini proyek konsep buatan studio **${site.agency.name}**. Kalau Kakak ingin website atau chatbot seperti ini untuk usaha sendiri, mereka bisa bantu.`
            : `I'm Laras, the AI assistant on the ${site.name} website. ${site.name} is a fictional business: this website and chatbot are a concept project by the studio **${site.agency.name}**. If you'd like a website or chatbot like this for your own business, they can help.`,
        cards: [{ type: "studio" }],
        actions: [],
        chips: defaultChips(lang).slice(0, 3),
      };
    case "small": {
      const entry = SMALL_TALK.find((item) => item.re.test(plain))!;
      return { reply: entry[lang], cards: [], actions: [], chips: defaultChips(lang) };
    }
    default:
      // "Ada nasi goreng kambing?" asks for something that is not on the menu.
      if (has(plain, /\b(ada|punya|jual|sedia|menyediakan|bisa bikin|bisa buat|bisa pesan|do you have|have you got|is there|can you make|do you serve|do you sell)\b/)) {
        return {
          reply:
            lang === "id"
              ? "Menu itu belum ada di daftar kami, Kak. Yang tersedia: nasi box, prasmanan, tumpeng, snack dan coffee break, pondokan, serta minuman dan pencuci mulut. Lauk bisa ditukar dengan menu lain di kelas harga yang sama, dan permintaan khusus bisa ditulis di catatan penawaran supaya dicek dapur."
              : "That one isn't on our menu yet. We serve rice boxes, buffets, tumpeng, snacks and coffee breaks, food stalls, plus drinks and desserts. Sides can be swapped within the same price range, and special requests can go in the quote notes for the kitchen to check.",
          cards: [],
          actions: [],
          chips: lang === "id" ? ["Lihat nasi box", "Lihat prasmanan", "Lihat pondokan"] : ["Show rice boxes", "Show buffets", "Show food stalls"],
        };
      }
      return {
        reply:
          lang === "id"
            ? "Maaf, saya belum menangkap maksudnya. Saya bisa bantu menyusun menu dari jumlah tamu dan budget, cek tanggal, hitung ongkir, atau jelaskan isi paket. Untuk hal lain, kirim penawaran lewat WhatsApp dan admin kami akan bantu."
            : "Sorry, I didn't quite get that. I can put a menu together from your guest count and budget, check a date, work out delivery, or explain what's in a package. For anything else, send your quote on WhatsApp and our team will help.",
        cards: [],
        actions: [],
        chips: defaultChips(lang),
      };
  }
}
