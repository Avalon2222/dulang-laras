"use client";

import { useEffect, useState } from "react";
import { site } from "@/content/site";
import { shortRupiah } from "@/lib/format";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";
import { Logo } from "./Logo";
import { useQuote } from "./QuoteProvider";

export function DemoBar() {
  const { t } = useLang();
  return (
    <div className="demo-bar" role="note">
      <div className="wrap demo-inner">
        <span className="demo-tag">{t.demo}</span>
        <span className="demo-text">{t.demoText}</span>
        <a href={`${site.agency.url}/?ref=dulang-laras`} target="_blank" rel="noopener">
          <span className="demo-cta">{t.demoCta}</span> <b>{site.agency.name}</b>
          <Icon name="arrow-up" size={14} />
        </a>
      </div>
    </div>
  );
}

const sections = ["packages", "planner", "how", "schedule", "area", "faq"] as const;
const anchors: Record<(typeof sections)[number], string> = { packages: "paket", planner: "kalkulator", how: "cara-pesan", schedule: "jadwal", area: "area", faq: "faq" };

export function Header() {
  const { t, lang, setLang } = useLang();
  const { lines, totals, setOpen, lastAdded } = useQuote();
  const [scrolled, setScrolled] = useState(false);
  const [bump, setBump] = useState(false);
  const [menu, setMenu] = useState(false);
  const [active, setActive] = useState("");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Highlights the section being read.
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id;
          if (entry.isIntersecting) setActive(id);
          else setActive((current) => (current === id ? "" : current));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const id of Object.values(anchors)) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!lastAdded) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- short animation when something is added
    setBump(true);
    const timer = setTimeout(() => setBump(false), 450);
    return () => clearTimeout(timer);
  }, [lastAdded]);

  useEffect(() => {
    if (!menu) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMenu(false);
    const onResize = () => window.innerWidth > 960 && setMenu(false);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [menu]);

  const count = lines.length;

  return (
    <header className={`header ${scrolled ? "is-scrolled" : ""} ${menu ? "is-menu" : ""}`}>
      <div className="wrap header-inner">
        <a href="#top" className="brand" aria-label={site.name} onClick={() => setMenu(false)}>
          <Logo />
        </a>
        <nav className="nav" aria-label="Main">
          {sections.map((key) => (
            <a key={key} href={`#${anchors[key]}`} aria-current={active === anchors[key] ? "location" : undefined}>
              {t.nav[key]}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          <div className="lang" role="group" aria-label={t.lang}>
            {(["id", "en"] as const).map((code) => (
              <button key={code} type="button" aria-pressed={lang === code} onClick={() => setLang(code)}>
                {code.toUpperCase()}
              </button>
            ))}
          </div>
          <button type="button" className={`quote-btn ${bump ? "bump" : ""}`} onClick={() => setOpen(true)} aria-label={`${t.quote}, ${count} ${t.items}`}>
            <Icon name="clipboard" />
            <span className="quote-btn-label">{count ? shortRupiah(totals.subtotal - totals.discount, lang) : t.quote}</span>
            {count ? <span className="quote-count">{count}</span> : null}
          </button>
          <button type="button" className="menu-btn" aria-label={menu ? t.menuClose : t.menuOpen} aria-expanded={menu} aria-controls="mobile-nav" onClick={() => setMenu((value) => !value)}>
            <Icon name={menu ? "close" : "menu"} size={22} />
          </button>
        </div>
      </div>
      <nav id="mobile-nav" className="mobile-nav" aria-label="Mobile" hidden={!menu}>
        <div className="wrap">
          {sections.map((key) => (
            <a key={key} href={`#${anchors[key]}`} onClick={() => setMenu(false)}>
              {t.nav[key]}
              <Icon name="arrow" size={16} />
            </a>
          ))}
          <div className="lang" role="group" aria-label={t.lang}>
            {(["id", "en"] as const).map((code) => (
              <button key={code} type="button" aria-pressed={lang === code} onClick={() => setLang(code)}>
                {code === "id" ? "Indonesia" : "English"}
              </button>
            ))}
          </div>
        </div>
      </nav>
    </header>
  );
}
