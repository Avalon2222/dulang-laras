/** "Rp24.000": rupiah with Indonesian thousands separators, no decimals. */
export function rupiah(value: number): string {
  const digits = Math.round(Math.abs(value))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${value < 0 ? "-" : ""}Rp${digits}`;
}

/** "Rp85 rb" or "Rp1,15 jt": a short price for tight spots. */
export function shortRupiah(value: number, lang: "id" | "en" = "id"): string {
  const comma = lang === "id" ? "," : ".";
  const trim = (n: number, digits: number) => n.toFixed(digits).replace(/\.?0+$/, "").replace(".", comma);
  if (value >= 1_000_000) return `Rp${trim(value / 1_000_000, 2)} ${lang === "id" ? "jt" : "M"}`;
  if (value >= 1_000) return `Rp${trim(value / 1_000, 1)} ${lang === "id" ? "rb" : "K"}`;
  return rupiah(value);
}

/** Minutes since midnight to "07.00" (Indonesian style) or "07:00". */
export function clock(minutes: number, sep: "." | ":" = "."): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}${sep}${String(m % 60).padStart(2, "0")}`;
}

/** "1.250": a plain number with Indonesian thousands separators. */
export function count(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
