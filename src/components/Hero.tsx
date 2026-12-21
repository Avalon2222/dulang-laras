"use client";

import Image from "next/image";
import { findItem, unitLabel, type CategoryId } from "@/content/menu";
import { earliestDate, formatDate, nextOpenDate } from "@/lib/dates";
import { rupiah } from "@/lib/format";
import { images } from "@/lib/images";
import { Icon, type IconName } from "./Icon";
import { useLang } from "./LangProvider";
import { useQuote } from "./QuoteProvider";
import { Reveal } from "./Reveal";
import { useNow } from "./useNow";

/** Tells the package list which category to show. */
export function showCategory(category: CategoryId) {
  window.dispatchEvent(new CustomEvent("dulang:category", { detail: category }));
}

export function Hero() {
  const { t, lang } = useLang();
  const { add, lines } = useQuote();
  const now = useNow();
  const featured = findItem("pr-nusantara")!;
  const inQuote = lines.some((line) => line.id === featured.id);
  const earliest = now ? formatDate(nextOpenDate(earliestDate(2, now)), lang, { short: true }) : null;

  return (
    <section className="hero" id="top">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <p className="hero-badge">
            <span className="dot" aria-hidden="true" />
            <span>
              {earliest ? (
                <>
                  {t.hero.earliest} <b>{earliest}</b>
                </>
              ) : (
                t.hero.earliestLoading
              )}
            </span>
          </p>
          <p className="kicker">{t.hero.kicker}</p>
          <h1>
            {t.hero.title[0]} <em>{t.hero.title[1]}</em> {t.hero.title[2]}
          </h1>
          <p className="hero-lead">{t.hero.lead}</p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#kalkulator">
              {t.hero.primary} <Icon name="arrow" />
            </a>
            <a className="btn btn-ghost" href="#paket">
              {t.hero.secondary}
            </a>
          </div>
          <dl className="hero-stats">
            {t.hero.stats.map((stat) => (
              <div key={stat.label}>
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="hero-visual">
          <div className="hero-photo">
            <Image src={images.hero!} alt={t.hero.photoAlt} priority sizes="(max-width: 900px) 92vw, 46vw" placeholder="blur" />
          </div>
          <svg className="hero-ring" viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              <path id="ring-path" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0" />
            </defs>
            <circle cx="60" cy="60" r="59" />
            <text>
              <textPath href="#ring-path" textLength="286">
                {t.hero.ring}
              </textPath>
            </text>
            <path className="hero-ring-leaf" d="M50 68c0-10 8-17 20-17 0 11-8 18-18 18m-2-1c4-5 8-8 13-10" />
          </svg>
          <div className="hero-card">
            <div className="hero-card-text">
              <small>{t.hero.cardKicker}</small>
              <b>{featured.name}</b>
              <span>
                {t.hero.cardFrom} {rupiah(featured.price)}/{unitLabel[featured.unit][lang]}
              </span>
            </div>
            <button type="button" className={`round-add ${inQuote ? "is-done" : ""}`} onClick={() => add(featured.id)} aria-label={`${t.packages.add} ${featured.name}`}>
              <Icon name={inQuote ? "check" : "plus"} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Occasions() {
  const { t } = useLang();
  return (
    <section className="occasions" aria-labelledby="occasions-title">
      <div className="wrap">
        <Reveal className="section-head">
          <p className="kicker">{t.occasions.kicker}</p>
          <h2 id="occasions-title">
            {t.occasions.title[0]} <em>{t.occasions.title[1]}</em>
          </h2>
        </Reveal>
        <ul className="occasion-grid">
          {t.occasions.list.map((occasion, index) => (
            <Reveal as="li" key={occasion.title} delay={index * 50}>
              <a className="occasion" href="#paket" onClick={() => showCategory(occasion.category)}>
                <span className="occasion-icon">
                  <Icon name={occasion.icon as IconName} size={22} />
                </span>
                <b>{occasion.title}</b>
                <span>{occasion.text}</span>
                <Icon name="arrow" size={16} className="occasion-arrow" />
              </a>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
