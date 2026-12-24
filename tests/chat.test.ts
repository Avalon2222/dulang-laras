import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanReply, finish, houseStyle, offeredItems, prepare, toolDefinitions } from "../src/lib/chat/agent.ts";
import { originAllowed, rateLimit } from "../src/lib/chat/guard.ts";
import { cleanLines, detectLang, findItems, hasQuantity, parseBudget, parseDate, parseEvent, parseGuests, parseMoney, parseOrder, parseStyle, parseZone } from "../src/lib/chat/parse.ts";
import { knowledgeText, systemPrompt } from "../src/lib/chat/prompt.ts";
import { intentOf, lastPlan, quickReply } from "../src/lib/chat/quick.ts";
import type { ChatTurn } from "../src/lib/chat/types.ts";
import { addDays, availability } from "../src/lib/dates.ts";
import { menu } from "../src/content/menu.ts";

// Monday 21 December 2026, 10:00 WIB.
const now = new Date("2026-12-21T03:00:00Z");
const user = (content: string): ChatTurn[] => [{ role: "user", content }];
const ask = (content: string, lang: "id" | "en" = "id") => quickReply(user(content), lang, now);

test("language is detected from the message", () => {
  assert.equal(detectLang("mau pesan nasi box untuk 50 orang"), "id");
  assert.equal(detectLang("do you deliver to Depok for a wedding?"), "en");
  assert.equal(detectLang("Tumpeng Kenduri"), undefined);
});

test("menu items are recognised by name and by the words people use", () => {
  assert.deepEqual(findItems("nasi box ayam bakar"), ["nb-ayam-bakar"]);
  assert.deepEqual(findItems("ada rendang sama tumpeng kenduri?"), ["nb-rendang", "tp-kenduri"]);
  assert.deepEqual(findItems("Prasmanan Kenduri"), ["pr-kenduri"]);
  assert.deepEqual(findItems("gubukan sate dan bakso"), ["pd-sate", "pd-bakso"]);
  assert.deepEqual(findItems("coffee break 2 sesi"), ["cb-dua-sesi"]);
  assert.deepEqual(findItems("paket pernikahan"), ["pr-pernikahan"]);
  assert.deepEqual(findItems("halo apa kabar"), []);
});

test("every menu name resolves to itself", () => {
  for (const item of menu) assert.deepEqual(findItems(item.name), [item.id], item.name);
});

test("orders are read with their quantities", () => {
  assert.deepEqual(parseOrder("pesan 50 nasi box ayam bakar sama 2 tumpeng kenduri"), [
    { id: "nb-ayam-bakar", qty: 50 },
    { id: "tp-kenduri", qty: 2 },
  ]);
  assert.deepEqual(parseOrder("rendang 100 box"), [{ id: "nb-rendang", qty: 100 }]);
  assert.deepEqual(parseOrder("1.000 snack box isi 4"), [{ id: "sn-box-4", qty: 1000 }]);
  assert.deepEqual(parseOrder("dua ratus prasmanan nusantara"), [{ id: "pr-nusantara", qty: 200 }]);
  assert.deepEqual(parseOrder("order 5 nasi box rendang"), [{ id: "nb-rendang", qty: 20 }]);
  assert.deepEqual(parseOrder("tambah pondokan sate"), [{ id: "pd-sate", qty: 1 }]);
  assert.equal(hasQuantity("50 nasi box ayam bakar"), true);
  assert.equal(hasQuantity("nasi box ayam bakar isinya apa"), false);
});

test("lines from the model are checked against the menu", () => {
  assert.deepEqual(cleanLines([{ item: "Nasi Box Rendang Sapi", qty: 60 }, { item: "Pizza", qty: 2 }, { item: "tumpeng agung", qty: 0 }]), [
    { id: "nb-rendang", qty: 60 },
    { id: "tp-agung", qty: 1 },
  ]);
  assert.deepEqual(cleanLines(null), []);
});

test("guests, money, events, styles and zones are read from free text", () => {
  assert.equal(parseGuests("untuk 150 tamu"), 150);
  assert.equal(parseGuests("acara 80 pax di kantor"), 80);
  assert.equal(parseGuests("for about 200 people"), 200);
  assert.equal(parseGuests("dua ratus orang"), 200);
  assert.equal(parseGuests("budget 50rb"), undefined);
  assert.deepEqual(parseMoney("budget 50rb"), [50_000]);
  assert.deepEqual(parseMoney("Rp 75.000 per orang"), [75_000]);
  assert.deepEqual(parseMoney("sekitar 1,5 juta"), [1_500_000]);
  assert.deepEqual(parseMoney("10jt untuk 100 orang"), [10_000_000]);
  assert.deepEqual(parseMoney("100 orang tanggal 28/12"), []);
  assert.equal(parseBudget("100 orang budget 50rb", 100), 50_000);
  assert.equal(parseBudget("budget 10 juta untuk 100 orang", 100), 100_000);
  assert.equal(parseBudget("budget 500 ribu untuk 20 orang", 20), 25_000);
  assert.equal(parseBudget("budget 5 juta"), undefined);
  assert.equal(parseEvent("buat nikahan adik saya"), "wedding");
  assert.equal(parseEvent("rapat kantor"), "office");
  assert.equal(parseEvent("syukuran rumah baru"), "gathering");
  assert.equal(parseEvent("birthday party"), "birthday");
  assert.equal(parseStyle("mau prasmanan"), "buffet");
  assert.equal(parseStyle("nasi kotak aja"), "box");
  assert.equal(parseZone("antar ke bintaro bisa?"), "tangsel");
  assert.equal(parseZone("delivery to South Jakarta"), "jaksel");
  assert.equal(parseZone("ke bandung"), undefined);
});

test("dates are understood the way people write them", () => {
  assert.equal(parseDate("besok bisa?", now), "2026-12-22");
  assert.equal(parseDate("lusa", now), "2026-12-23");
  assert.equal(parseDate("tanggal 28 desember", now), "2026-12-28");
  assert.equal(parseDate("9 Januari 2027", now), "2027-01-09");
  assert.equal(parseDate("5 jan", now), "2027-01-05");
  assert.equal(parseDate("December 28", now), "2026-12-28");
  assert.equal(parseDate("28/12", now), "2026-12-28");
  assert.equal(parseDate("tgl 3", now), "2027-01-03");
  assert.equal(parseDate("sabtu", now), "2026-12-26");
  assert.equal(parseDate("next saturday", now), "2026-12-26");
  assert.equal(parseDate("hari minggu", now), "2026-12-27");
  assert.equal(parseDate("minggu depan", now), undefined);
  assert.equal(parseDate("untuk 100 orang", now), undefined);
});

test("intents", () => {
  const cases: [string, string][] = [
    ["pesan 50 nasi box ayam bakar", "order"],
    ["tambah pondokan sate", "order"],
    ["untuk 100 orang budget 50rb", "plan"],
    ["acara nikahan 300 tamu", "plan"],
    ["tanggal 28 desember bisa?", "date"],
    ["cek tanggal", "date"],
    ["ongkir ke depok berapa", "delivery"],
    ["bisa antar ke bandung?", "delivery"],
    ["minimal pesan berapa?", "minimum"],
    ["kapan harus pesan paling lambat?", "lead"],
    ["bayarnya gimana?", "payment"],
    ["kalau batal gimana", "payment"],
    ["halal nggak?", "fact"],
    ["ada test food?", "fact"],
    ["ada menu vegetarian?", "fact"],
    ["nasi box rendang isinya apa", "item"],
    ["lihat prasmanan", "category"],
    ["ada tumpeng?", "category"],
    ["katering buat nikahan", "event"],
    ["rekomendasi dong", "recommend"],
    ["daftar harga", "prices"],
    ["jam operasional", "hours"],
    ["alamat dapurnya di mana", "place"],
    ["mau ngomong sama admin", "human"],
    ["siapa yang bikin website ini", "about"],
    ["lanjut isi detail acara", "checkout"],
    ["totalnya berapa", "total"],
    ["makasih ya", "small"],
    ["halo", "small"],
    ["cuaca hari esok", "unknown"],
  ];
  for (const [text, intent] of cases) assert.equal(intentOf(text), intent, text);
});

test("ordering in chat adds lines, raises quantities to the minimum and says so", () => {
  const answer = ask("pesan 50 nasi box ayam bakar sama 5 nasi box rendang");
  assert.deepEqual(answer.actions, [{ type: "add", lines: [{ id: "nb-ayam-bakar", qty: 50 }, { id: "nb-rendang", qty: 20 }] }]);
  assert.equal(answer.cards[0]?.type, "added");
  assert.match(answer.reply, /Rp2\.860\.000/);
  assert.match(answer.reply, /Nasi Box Rendang Sapi\*\* saya naikkan ke minimal/);
  assert.match(answer.memo ?? "", /50x Nasi Box Ayam Bakar Madu/);
});

test("a guest count and budget produce a plan that can be applied", () => {
  const answer = ask("acara kantor 100 orang budget 50rb per orang");
  assert.equal(answer.cards[0]?.type, "plan");
  assert.match(answer.reply, /\*\*100 tamu\*\*/);
  assert.match(answer.reply, /Nasi Box Rendang Sapi/);
  assert.match(answer.reply, /Rp4\.800\.000/);
  assert.deepEqual(answer.actions, []);
  const history: ChatTurn[] = [...user("acara kantor 100 orang budget 50rb per orang"), { role: "assistant", content: `${answer.reply}\n${answer.memo}` }, { role: "user", content: "Pakai rencana ini" }];
  assert.deepEqual(lastPlan(history), { event: "office", guests: 100, style: "box", budget: 50_000 });
  const applied = quickReply(history, "id", now);
  assert.deepEqual(applied.actions, [{ type: "plan", lines: [{ id: "nb-rendang", qty: 100 }], guests: 100, event: "office" }, { type: "open" }]);

  const swapped = quickReply([...history.slice(0, 2), { role: "user", content: "Ganti jadi prasmanan" }], "id", now);
  assert.equal(swapped.cards[0]?.type, "plan");
  assert.match(swapped.reply, /Prasmanan/);
});

test("a plan without a budget adds the usual extras, and tight budgets are said out loud", () => {
  const wedding = ask("nikahan 300 tamu");
  assert.match(wedding.reply, /Paket Pernikahan Laras/);
  const tight = ask("100 orang budget 20rb");
  assert.match(tight.reply, /belum cukup/);
  assert.match(tight.reply, /Nasi Box Ayam Kremes/);
  const small = ask("prasmanan untuk 30 orang");
  assert.match(small.reply, /mulai dari 50 tamu/);
});

test("the event is remembered when the guest count comes later", () => {
  const first = ask("katering buat nikahan");
  assert.equal(first.cards[0]?.type, "items");
  const history: ChatTurn[] = [...user("katering buat nikahan"), { role: "assistant", content: `${first.reply}\n${first.memo}` }, { role: "user", content: "Untuk 300 orang" }];
  const answer = quickReply(history, "id", now);
  assert.match(answer.reply, /pernikahan \*\*300 tamu\*\*/);
  assert.match(answer.reply, /Paket Pernikahan Laras/);
});

test("date checks explain why a date does not work", () => {
  const soon = ask("besok bisa?");
  assert.equal(soon.cards[0]?.type === "date" && soon.cards[0].verdict, "lead");
  assert.match(soon.reply, /terlalu dekat/);
  let free = "2027-01-04";
  while (availability(free) !== "open") free = addDays(free, 1);
  let full = "2027-01-04";
  while (availability(full) !== "full") full = addDays(full, 1);
  const [fy, fm, fd] = free.split("-");
  const ok = ask(`tanggal ${fd}/${fm}/${fy} bisa?`);
  assert.equal(ok.cards[0]?.type === "date" && ok.cards[0].verdict, "open");
  const [y, m, d] = full.split("-");
  const no = ask(`tanggal ${d}/${m}/${y} bisa?`);
  assert.equal(no.cards[0]?.type === "date" && no.cards[0].verdict, "full");
  assert.match(no.reply, /sudah penuh/);
  const asked = ask("cek tanggal");
  assert.match(asked.reply, /Tanggal berapa/);
  // The quote's own lead time is used when there is one.
  const buffet = quickReply(user("tanggal 25 desember bisa?"), "id", now, [{ id: "pr-nusantara", qty: 100 }]);
  assert.equal(buffet.cards[0]?.type === "date" && buffet.cards[0].verdict, "lead");
});

test("delivery answers name the fee, the free threshold and places we don't reach", () => {
  const depok = ask("ongkir ke depok berapa?");
  assert.match(depok.reply, /\*\*Depok\*\* \*\*Rp100\.000\*\*/);
  assert.deepEqual(depok.cards, [{ type: "zones", highlight: "depok" }]);
  const free = quickReply(user("ongkir ke jaksel?"), "id", now, [{ id: "nb-ayam-bakar", qty: 60 }]);
  assert.match(free.reply, /\*\*gratis\*\*/);
  assert.match(ask("bisa kirim ke bandung?").reply, /Bandung belum masuk area/);
  assert.match(ask("do you deliver to Bekasi?", "en").reply, /\*\*Rp150\.000\*\*/);
});

test("facts, prices and small talk come from the site's data", () => {
  assert.match(ask("halal?").reply, /tanpa babi/);
  assert.match(ask("bayarnya gimana").reply, /DP 50%/);
  assert.match(ask("kalau batal gimana").reply, /H-7/);
  assert.match(ask("minimal pesan berapa").reply, /nasi box 20 box/);
  assert.match(ask("daftar harga").reply, /nasi box Rp32\.000\/box/);
  assert.match(ask("nasi box rendang isinya apa").reply, /rendang sapi, gulai daun singkong/i);
  assert.match(ask("jam operasional").reply, /online sampai \*\*17\.00\*\*/);
  assert.match(ask("siapa yang bikin website ini").reply, /ADFA STONES/);
  assert.match(ask("what's in the nusantara buffet?", "en").reply, /Honey-grilled chicken/i);
  assert.match(ask("thanks!", "en").reply, /welcome/);
  assert.match(ask("asdfgh").reply, /belum menangkap/);
});

test("the total and checkout use the guest's current quote", () => {
  const quote = [{ id: "pr-nusantara", qty: 150 }];
  assert.match(quickReply(user("totalnya berapa"), "id", now, quote).reply, /Rp12\.367\.000/);
  assert.match(ask("totalnya berapa").reply, /masih kosong/);
  assert.deepEqual(quickReply(user("lanjut isi detail acara"), "id", now, quote).actions, [{ type: "open" }]);
  assert.deepEqual(ask("lanjut isi detail acara").actions, []);
});

test("replies follow the guest's language", () => {
  assert.match(ask("how do I pay?", "id").reply, /deposit/);
  assert.match(ask("bayarnya gimana?", "en").reply, /DP/);
  assert.match(ask("for 80 guests, office lunch", "en").reply, /I'd suggest/);
});

test("the prompt holds the whole menu and stays compact", () => {
  const knowledge = knowledgeText();
  for (const item of menu) assert.ok(knowledge.includes(item.name), item.name);
  const prompt = systemPrompt(now, "id", [{ id: "nb-ayam-bakar", qty: 50 }], ["DATE CHECK: fine."]);
  assert.match(prompt, /NOW: Monday, December 21, 2026, 10:00 WIB/);
  assert.match(prompt, /THE GUEST'S QUOTE: 50 box Nasi Box Ayam Bakar Madu/);
  assert.match(prompt, /THIS TURN: DATE CHECK: fine\./);
  assert.ok(prompt.length + JSON.stringify(toolDefinitions).length < 12_500, `prompt is ${prompt.length} chars`);
});

test("plans and date checks are computed before the model speaks", () => {
  const prepared = prepare(user("acara kantor 100 orang budget 50rb, tanggal 30 desember"), [], now);
  assert.equal(prepared.cards[0]?.type, "plan");
  assert.equal(prepared.cards[1]?.type, "date");
  assert.match(prepared.notes[0]!, /MENU PLAN for 100 guests/);
  assert.match(prepared.notes[0]!, /Rp4\.800\.000/);
  assert.match(prepared.notes[1]!, /DATE CHECK: Wednesday, December 30, 2026/);
  assert.match(prepared.memo ?? "", /rencana e=office g=100 s=box b=50000/);
  assert.deepEqual(prepare(user("halal?"), [], now), { cards: [], notes: [] });
  assert.deepEqual(prepare(user("ongkir ke depok?"), [], now).cards, [{ type: "zones", highlight: "depok" }]);
});

test("model output is cleaned and wrapped with checked cards", () => {
  assert.equal(cleanReply("<think>hmm</think>Halo [catatan sistem: x] Kak"), "Halo  Kak");
  assert.equal(houseStyle("Admin online sampai 17:00 ya Kak", "id"), "Admin online sampai 17.00 ya Kak");
  assert.equal(houseStyle("Sure, Kak! We deliver.", "en"), "Sure! We deliver.");
  assert.equal(houseStyle("Sudah ditambahkan ke quote ya Kak.", "id"), "Sudah ditambahkan ke penawaran ya Kak.");
  assert.equal(houseStyle("It is in your quote now.", "en"), "It is in your quote now.");
  assert.deepEqual(offeredItems("Coba **Nasi Box Ayam Bakar Madu** atau **Tumpeng Kenduri**."), ["nb-ayam-bakar", "tp-kenduri"]);
  assert.deepEqual(offeredItems("Harganya **Rp38.000**."), []);
  const offer = finish("Coba **Nasi Box Ayam Bakar Madu**.", [], user("rekomendasi dong"), "id");
  assert.deepEqual(offer.cards, [{ type: "items", ids: ["nb-ayam-bakar"] }]);
  assert.equal(offer.chips[0], "Pesan 20 Nasi Box Ayam Bakar Madu");
  const added = finish("Sudah masuk.", [{ id: "nb-ayam-bakar", qty: 50 }], user("pesan 50 nasi box ayam bakar"), "id");
  assert.deepEqual(added.actions, [{ type: "add", lines: [{ id: "nb-ayam-bakar", qty: 50 }] }]);
  assert.equal(added.cards[0]?.type, "added");
  const studio = finish("Website ini dibuat oleh **ADFA STONES**.", [], user("siapa yang bikin?"), "id");
  assert.ok(studio.cards.some((card) => card.type === "studio"));
});

test("the chat API only answers its own site and limits each visitor", () => {
  assert.equal(originAllowed(new Headers({ origin: "https://dulanglaras.adfastones.com", host: "dulanglaras.adfastones.com" })), true);
  assert.equal(originAllowed(new Headers({ origin: "https://evil.example", host: "dulanglaras.adfastones.com" })), false);
  assert.equal(originAllowed(new Headers({ host: "dulanglaras.adfastones.com" })), false);
  let last = rateLimit("203.0.113.7", 1000);
  for (let i = 0; i < 30; i++) last = rateLimit("203.0.113.7", 1000);
  assert.equal(last.blocked, true);
  assert.equal(rateLimit("203.0.113.8", 1000).blocked, false);
});
