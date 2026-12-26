import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { LangProvider } from "@/components/LangProvider";
import { QuoteProvider } from "@/components/QuoteProvider";
import { site } from "@/content/site";
import "./globals.css";
import "./chat.css";

const serif = localFont({
  src: [
    { path: "../fonts/instrument-serif.woff2", style: "normal", weight: "400" },
    { path: "../fonts/instrument-serif-italic.woff2", style: "italic", weight: "400" },
  ],
  variable: "--font-serif",
  display: "swap",
});

const sans = localFont({ src: "../fonts/plus-jakarta-sans.woff2", variable: "--font-sans", weight: "200 800", display: "swap" });

const title = `${site.name} · Katering Nusantara di Jakarta Selatan`;
const description =
  "Nasi box, prasmanan, tumpeng dan pondokan untuk rapat, syukuran dan resepsi. Hitung estimasi sendiri, cek tanggal, lalu kirim penawaran lewat WhatsApp. Proyek konsep oleh ADFA STONES.";

export const metadata: Metadata = {
  // Demo untuk bisnis fiktif, jadi tidak perlu muncul di mesin pencari.
  robots: { index: false, follow: false },
  metadataBase: new URL(site.url),
  title,
  description,
  applicationName: site.name,
  alternates: { canonical: "/" },
  openGraph: { type: "website", title, description, url: "/", siteName: site.name, locale: "id_ID", alternateLocale: ["en_US"] },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = { themeColor: "#f7f3ea", colorScheme: "light" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <LangProvider>
          <QuoteProvider>{children}</QuoteProvider>
        </LangProvider>
      </body>
    </html>
  );
}
