import assert from "node:assert/strict";
import { test } from "node:test";
import { findItem, menu } from "../src/content/menu.ts";
import { site, zones } from "../src/content/site.ts";
import { addDays, availability } from "../src/lib/dates.ts";
import { rupiah, shortRupiah } from "../src/lib/format.ts";
import { cleanLines, decodeQuote, discountFor, emptyEvent, encodeQuote, leadDaysOf, missingFields, nextDiscount, normalizeQty, portionsOf, quoteCode, tastingDateOk, tastingMessage, tastingMissing, totalsOf, whatsappLink, whatsappMessage, type EventDetails } from "../src/lib/quote.ts";

const now = new Date("2026-12-21T03:00:00Z");

function openDate(from: string): string {
  let key = from;
  while (availability(key) === "full") key = addDays(key, 1);
  return key;
}

test("the catalogue is consistent", () => {
  const ids = new Set<string>();
  for (const item of menu) {
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
    ids.add(item.id);
    assert.ok(item.price > 0 && item.price % 500 === 0, `${item.id} price`);
    assert.ok(item.min >= 1 && item.step >= 1 && item.leadDays >= 1, `${item.id} rules`);
    assert.ok(item.contents.length > 0 && item.desc.id && item.desc.en, `${item.id} text`);
  }
  assert.ok(zones.every((zone) => zone.fee > 0));
});

test("rupiah formatting", () => {
  assert.equal(rupiah(38000), "Rp38.000");
  assert.equal(rupiah(1150000), "Rp1.150.000");
  assert.equal(shortRupiah(85000), "Rp85 rb");
  assert.equal(shortRupiah(1150000), "Rp1,15 jt");
  assert.equal(shortRupiah(2800000, "en"), "Rp2.8 M");
});

test("quantities respect the minimum order and the cap", () => {
  const box = findItem("nb-ayam-bakar")!;
  assert.equal(normalizeQty(box, 5), 20);
  assert.equal(normalizeQty(box, 37.4), 37);
  assert.equal(normalizeQty(box, 99999), 5000);
  assert.equal(normalizeQty(box, Number.NaN), 20);
});

test("lines are cleaned: unknown items dropped, duplicates merged", () => {
  const lines = cleanLines([{ id: "nb-ayam-bakar", qty: 30 }, { id: "nope", qty: 3 }, { id: "nb-ayam-bakar", qty: 20 }, { id: "tp-kenduri", qty: 0 }, null, "x"]);
  assert.deepEqual(lines, [
    { id: "nb-ayam-bakar", qty: 50 },
    { id: "tp-kenduri", qty: 1 },
  ]);
  assert.deepEqual(cleanLines("nope"), []);
});

test("totals: subtotal, delivery and deposit", () => {
  const lines = [{ id: "nb-ayam-bakar", qty: 50 }];
  const none = totalsOf(lines);
  assert.equal(none.subtotal, 1_900_000);
  assert.equal(none.delivery, null);
  const depok = totalsOf(lines, "depok");
  assert.equal(depok.delivery, 100_000);
  assert.equal(depok.total, 2_000_000);
  assert.equal(depok.deposit, 1_000_000);
  assert.equal(depok.balance, 1_000_000);
  assert.equal(depok.payInFull, false);
  assert.equal(depok.portions, 50);
  assert.equal(depok.leadDays, 2);
});

test("delivery is free above the zone's threshold, and never in zones without one", () => {
  const big = [{ id: "nb-ayam-bakar", qty: 60 }];
  assert.equal(totalsOf(big, "jaksel").deliveryFree, true);
  assert.equal(totalsOf(big, "jaksel").delivery, 0);
  assert.equal(totalsOf(big, "depok").deliveryFree, false);
  const huge = [{ id: "pr-kenduri", qty: 500 }];
  assert.equal(totalsOf(huge, "bekasi").delivery, 150_000);
});

test("small orders are paid in full", () => {
  const totals = totalsOf([{ id: "tp-syukuran", qty: 1 }], "jaksel");
  assert.equal(totals.total, 700_000);
  assert.equal(totals.payInFull, true);
  assert.equal(totals.deposit, 700_000);
  assert.equal(totals.balance, 0);
});

test("volume discount tiers", () => {
  assert.deepEqual(discountFor(9_999_000), { rate: 0, amount: 0 });
  assert.deepEqual(discountFor(10_000_000), { rate: 0.03, amount: 300_000 });
  assert.deepEqual(discountFor(25_000_000), { rate: 0.05, amount: 1_250_000 });
  assert.deepEqual(discountFor(60_000_000), { rate: 0.07, amount: 4_200_000 });
  assert.equal(nextDiscount(8_000_000)?.short, 2_000_000);
  assert.equal(nextDiscount(60_000_000), null);
  const wedding = totalsOf([{ id: "pr-pernikahan", qty: 300 }], "jaksel");
  assert.equal(wedding.subtotal, 49_500_000);
  assert.equal(wedding.discount, 2_475_000);
  assert.equal(wedding.total, 47_025_000);
  assert.equal(wedding.deposit, 23_513_000);
  assert.equal(wedding.leadDays, 21);
});

test("portions count main dishes only, lead time is the longest in the quote", () => {
  const lines = [
    { id: "pr-nusantara", qty: 100 },
    { id: "tp-kenduri", qty: 2 },
    { id: "pd-sate", qty: 1 },
    { id: "pl-es-buah", qty: 100 },
  ];
  assert.equal(portionsOf(lines), 140);
  assert.equal(leadDaysOf(lines), 7);
  assert.equal(leadDaysOf([]), 0);
});

test("the quote number is short and dated in Jakarta time", () => {
  assert.equal(quoteCode(now, () => 0.5), "DL-1221-5500");
  assert.match(quoteCode(), /^DL-\d{4}-\d{4}$/);
});

test("missing fields are reported until the quote is complete", () => {
  const lines = [{ id: "nb-ayam-bakar", qty: 50 }];
  assert.deepEqual(missingFields([], emptyEvent, now), ["items", "name", "date", "zone", "address"]);
  const event: EventDetails = { ...emptyEvent, name: "Dina", date: openDate("2026-12-28"), zone: "jaksel", address: "Jl. Kemang Raya No. 1" };
  assert.deepEqual(missingFields(lines, event, now), []);
  assert.deepEqual(missingFields(lines, { ...event, date: "2026-12-22" }, now), ["date"]);
  assert.deepEqual(missingFields(lines, { ...event, zone: "mars", address: "x" }, now), ["zone", "address"]);
  // A buffet needs more notice than a rice box.
  assert.deepEqual(missingFields([{ id: "pr-nusantara", qty: 50 }], { ...event, date: "2026-12-24" }, now), ["date"]);
});

test("the WhatsApp message lists the event, the order and the money", () => {
  const lines = [
    { id: "pr-nusantara", qty: 150 },
    { id: "pd-sate", qty: 1 },
  ];
  const event: EventDetails = { name: "Dina", type: "wedding", guests: 150, date: "2027-01-09", time: 10 * 60, zone: "jaksel", address: "Gedung Serbaguna, Jl. Kemang Raya 1", payment: "transfer", note: "Tidak pedas" };
  const message = whatsappMessage(lines, event, "id", "DL-1221-5500");
  assert.match(message, /^Halo Dulang Laras!/);
  assert.match(message, /Acara: Pernikahan · 150 tamu/);
  assert.match(message, /Tanggal: Sabtu, 9 Januari 2027 · makanan tiba 10\.00/);
  assert.match(message, /Lokasi: Jakarta Selatan, Gedung Serbaguna/);
  assert.match(message, /1\. Prasmanan Nusantara × 150 pax = Rp12\.750\.000/);
  assert.match(message, /2\. Pondokan Sate Ayam × 1 pondokan = Rp2\.800\.000/);
  assert.match(message, /Potongan volume \(3%\): -Rp467\.000/);
  assert.match(message, /Ongkir: Gratis/);
  assert.match(message, /\*Total estimasi: Rp15\.083\.000\*/);
  assert.match(message, /DP 50%: Rp7\.542\.000/);
  assert.match(message, /Catatan: Tidak pedas/);
  assert.match(message, /No\. penawaran: \*DL-1221-5500\*/);

  const english = whatsappMessage(lines, event, "en", "DL-1221-5500");
  assert.match(english, /Event: Wedding · 150 guests/);
  assert.match(english, /Date: Saturday, January 9, 2027 · food arrives 10:00/);
  assert.match(english, /Deposit 50%: Rp7\.542\.000/);
});

test("the demo never messages a real number", () => {
  assert.equal(site.whatsapp, "");
  assert.equal(whatsappLink("Halo & pesan"), "https://wa.me/?text=Halo%20%26%20pesan");
  assert.equal(whatsappLink("Halo", "628123"), "https://wa.me/628123?text=Halo");
});

test("a quote survives a round trip through a share link, without personal details", () => {
  const lines = [
    { id: "nb-ayam-bakar", qty: 50 },
    { id: "pl-teh-melati", qty: 50 },
  ];
  const code = encodeQuote(lines, { zone: "depok", date: "2027-01-09", guests: 50, type: "office" });
  assert.equal(code, "nb-ayam-bakar.50_pl-teh-melati.50~z.depok~d.20270109~g.50~e.office");
  assert.deepEqual(decodeQuote(code), { lines, zone: "depok", date: "2027-01-09", guests: 50, type: "office" });
  assert.deepEqual(decodeQuote("nb-ayam-bakar.3"), { lines: [{ id: "nb-ayam-bakar", qty: 20 }], zone: "", date: "", guests: null, type: "" });
  assert.equal(decodeQuote("unknown.5"), null);
  assert.equal(decodeQuote("<script>"), null);
  assert.equal(decodeQuote(""), null);
  assert.equal(decodeQuote("nb-ayam-bakar.50~z.mars~d.20279999~g.-4~e.party")?.zone, "");
});

test("tasting requests need a name, a valid weekday and a session", () => {
  assert.deepEqual(tastingMissing({ name: "", date: "", session: null, interest: "" }, now), ["name", "date", "session"]);
  // 27 December 2026 is a Sunday: no tastings.
  assert.equal(tastingDateOk("2026-12-27", now), false);
  // Tuesday 29 December 2026.
  assert.equal(tastingDateOk("2026-12-29", now), true);
  // Tomorrow is too soon.
  assert.equal(tastingDateOk("2026-12-22", now), false);
  assert.deepEqual(tastingMissing({ name: "Dina", date: "2026-12-29", session: 600, interest: "" }, now), []);
  const message = tastingMessage({ name: "Dina", date: "2026-12-29", session: 600, interest: "Prasmanan Kenduri" }, "id");
  assert.match(message, /booking test food/);
  assert.match(message, /Jadwal: Selasa, 29 Desember 2026, 10\.00 WIB/);
  assert.match(message, /Menu yang ingin dicoba: Prasmanan Kenduri/);
});
