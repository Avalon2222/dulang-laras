import { ChatWidget } from "@/components/ChatWidget";
import { DemoBar, Header } from "@/components/Header";
import { Hero, Occasions } from "@/components/Hero";
import { Packages } from "@/components/Packages";
import { Planner } from "@/components/Planner";
import { MobileQuoteBar, PrintSheet, QuoteDrawer } from "@/components/QuoteDrawer";
import { Schedule } from "@/components/Schedule";
import { Area, Cta, Faq, Footer, How, Kitchen, Reviews } from "@/components/Sections";
import { copy } from "@/content/copy";
import { categories, menu } from "@/content/menu";
import { days, site, zones } from "@/content/site";
import { clock } from "@/lib/format";

/** Structured data so search engines can show the address, hours, menu and common questions. */
function jsonLd() {
  const prices = menu.map((item) => item.price);
  return [
    {
      "@context": "https://schema.org",
      "@type": "FoodEstablishment",
      additionalType: "https://schema.org/Caterer",
      name: site.name,
      url: site.url,
      image: `${site.url}/opengraph-image`,
      servesCuisine: ["Indonesian"],
      priceRange: `Rp${Math.min(...prices).toLocaleString("id-ID")}–Rp${Math.max(...prices).toLocaleString("id-ID")}`,
      address: {
        "@type": "PostalAddress",
        streetAddress: site.address.street,
        addressLocality: site.address.city,
        addressRegion: site.address.region,
        postalCode: site.address.postal,
        addressCountry: "ID",
      },
      geo: { "@type": "GeoCoordinates", latitude: site.geo.lat, longitude: site.geo.lon },
      areaServed: zones.map((zone) => zone.name.id),
      openingHoursSpecification: site.hours.flatMap((hours, day) =>
        hours ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${days.en[day]}`, opens: clock(hours.open, ":"), closes: clock(hours.close, ":") }] : [],
      ),
      hasMenu: {
        "@type": "Menu",
        hasMenuSection: categories.map((category) => ({
          "@type": "MenuSection",
          name: category.label.id,
          hasMenuItem: menu
            .filter((item) => item.category === category.id)
            .map((item) => ({ "@type": "MenuItem", name: item.name, description: item.desc.id, offers: { "@type": "Offer", price: item.price, priceCurrency: "IDR" } })),
        })),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: copy.id.faq.list.map((entry) => ({ "@type": "Question", name: entry.q, acceptedAnswer: { "@type": "Answer", text: entry.a } })),
    },
  ];
}

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd()).replace(/</g, "\\u003c") }} />
      {/* Without JavaScript nothing would fade in, so show everything straight away. */}
      <noscript>
        <style>{".reveal{opacity:1!important;transform:none!important}"}</style>
      </noscript>
      <a className="skip" href="#paket">
        {copy.id.skip}
      </a>
      <DemoBar />
      <Header />
      <main>
        <Hero />
        <Occasions />
        <Packages />
        <Planner />
        <How />
        <Schedule />
        <Kitchen />
        <Reviews />
        <Area />
        <Faq />
        <Cta />
      </main>
      <Footer />
      <MobileQuoteBar />
      <ChatWidget />
      <QuoteDrawer />
      <PrintSheet />
    </>
  );
}
