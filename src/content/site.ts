/**
 * Everything about the business that is not the menu: name, kitchen address, service
 * hours, delivery zones and the ordering rules.
 * Dulang Laras Catering is a fictional business built as a concept project.
 */

export type Lang = "id" | "en";
export type Text = Record<Lang, string>;

export type Zone = {
  id: string;
  name: Text;
  /** Delivery fee in rupiah. */
  fee: number;
  /** Delivery is free once the food subtotal reaches this amount. Omitted = never free. */
  freeFrom?: number;
  /** Typical travel time from the kitchen, in minutes. Shown as a guide only. */
  minutes: number;
};

export const site = {
  name: "Dulang Laras Catering",
  shortName: "Dulang Laras",
  url: "https://dulang-laras.vercel.app",
  tagline: {
    id: "Hidangan Nusantara yang tersaji rapi, dari rapat kecil sampai resepsi besar.",
    en: "Indonesian food served with care, from small meetings to big receptions.",
  } satisfies Text,
  address: {
    street: "Jl. Cipete Raya No. 42",
    area: "Cipete Selatan, Cilandak",
    city: "Jakarta Selatan",
    postal: "12410",
    region: "DKI Jakarta",
  },
  geo: { lat: -6.2725, lon: 106.8036 },
  /**
   * WhatsApp number in international format without "+", e.g. "6281234567890".
   * Left empty on purpose: this is a demo, so the quote opens WhatsApp's contact picker
   * instead of messaging a real person. A real caterer puts its business number here.
   */
  whatsapp: "",
  /** Admin hours in Asia/Jakarta time. Index 0 = Sunday. Minutes since midnight; null = closed. */
  hours: [
    null,
    { open: 8 * 60, close: 17 * 60 },
    { open: 8 * 60, close: 17 * 60 },
    { open: 8 * 60, close: 17 * 60 },
    { open: 8 * 60, close: 17 * 60 },
    { open: 8 * 60, close: 17 * 60 },
    { open: 8 * 60, close: 15 * 60 },
  ] as ({ open: number; close: number } | null)[],
  /** Food can arrive between these times, every day including Sunday. Minutes since midnight. */
  delivery: { from: 6 * 60, until: 21 * 60 },
  /** Orders confirmed after this time (WIB) count as placed the next day. */
  cutoff: 15 * 60,
  /** How far ahead the calendar accepts bookings, in days. */
  bookingWindow: 180,
  payment: {
    /** Share of the total paid to lock the date. */
    depositRate: 0.5,
    /** Orders below this total are paid in full when confirmed. */
    depositFrom: 1_500_000,
    /** The balance is due this many days before the event. */
    settleDays: 1,
  },
  /** Volume discount on the food subtotal, highest matching tier wins. */
  discounts: [
    { from: 50_000_000, rate: 0.07 },
    { from: 25_000_000, rate: 0.05 },
    { from: 10_000_000, rate: 0.03 },
  ],
  tasting: {
    price: 150_000,
    people: 2,
    /** The fee is deducted from orders at or above this total. */
    refundFrom: 5_000_000,
    /** Days of the week with tasting sessions (0 = Sunday). */
    days: [2, 3, 4, 5, 6],
    sessions: [10 * 60, 13 * 60, 15 * 60],
  },
  agency: {
    name: "ADFA STONES",
    url: "https://adfa-stones.vercel.app",
  },
};

export const zones: Zone[] = [
  { id: "jaksel", name: { id: "Jakarta Selatan", en: "South Jakarta" }, fee: 50_000, freeFrom: 2_000_000, minutes: 30 },
  { id: "jakpus", name: { id: "Jakarta Pusat", en: "Central Jakarta" }, fee: 75_000, freeFrom: 4_000_000, minutes: 45 },
  { id: "jakbar", name: { id: "Jakarta Barat", en: "West Jakarta" }, fee: 100_000, freeFrom: 5_000_000, minutes: 60 },
  { id: "jaktim", name: { id: "Jakarta Timur", en: "East Jakarta" }, fee: 100_000, freeFrom: 5_000_000, minutes: 60 },
  { id: "jakut", name: { id: "Jakarta Utara", en: "North Jakarta" }, fee: 125_000, freeFrom: 6_000_000, minutes: 75 },
  { id: "tangsel", name: { id: "Tangerang Selatan", en: "South Tangerang" }, fee: 100_000, freeFrom: 5_000_000, minutes: 50 },
  { id: "depok", name: { id: "Depok", en: "Depok" }, fee: 100_000, freeFrom: 5_000_000, minutes: 50 },
  { id: "tangerang", name: { id: "Kota Tangerang", en: "Tangerang City" }, fee: 150_000, minutes: 80 },
  { id: "bekasi", name: { id: "Bekasi", en: "Bekasi" }, fee: 150_000, minutes: 80 },
];

export function findZone(id: string | undefined | null): Zone | undefined {
  return zones.find((zone) => zone.id === id);
}

export type EventTypeId = "wedding" | "office" | "gathering" | "birthday" | "seminar" | "other";

export const eventTypes: { id: EventTypeId; label: Text }[] = [
  { id: "wedding", label: { id: "Pernikahan", en: "Wedding" } },
  { id: "office", label: { id: "Kantor & rapat", en: "Office & meetings" } },
  { id: "gathering", label: { id: "Syukuran & arisan", en: "Family gathering" } },
  { id: "birthday", label: { id: "Ulang tahun", en: "Birthday" } },
  { id: "seminar", label: { id: "Seminar & pelatihan", en: "Seminar & training" } },
  { id: "other", label: { id: "Acara lain", en: "Other event" } },
];

export function eventLabel(id: EventTypeId | undefined, lang: Lang): string {
  return eventTypes.find((type) => type.id === id)?.label[lang] ?? "";
}

export const days: Record<Lang, string[]> = {
  id: ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

export const months: Record<Lang, string[]> = {
  id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

export function mapsLink(): string {
  const { lat, lon } = site.geo;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
}

export function mapEmbed(): string {
  const { lat, lon } = site.geo;
  const d = 0.16;
  const bbox = [lon - d, lat - d * 0.62, lon + d, lat + d * 0.62].map((n) => n.toFixed(4)).join("%2C");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat}%2C${lon}`;
}
