"use client";

import Image from "next/image";
import { mapEmbed, mapsLink, site, zones } from "@/content/site";
import { clock, rupiah } from "@/lib/format";
import { images } from "@/lib/images";
import { Icon, type IconName } from "./Icon";
import { useLang } from "./LangProvider";
import { Logo } from "./Logo";
import { useQuote } from "./QuoteProvider";
import { Reveal } from "./Reveal";

export function How() {
  const { t } = useLang();
  const icons: IconName[] = ["clipboard", "calendar", "wa", "truck"];
  return (
    <section className="how" id="cara-pesan" aria-labelledby="how-title">
      <div className="wrap">
        <Reveal className="section-head">
          <p className="kicker">{t.how.kicker}</p>
          <h2 id="how-title">
            {t.how.title[0]} <em>{t.how.title[1]}</em>
          </h2>
        </Reveal>
        <ol className="steps">
          {t.how.steps.map((step, index) => (
            <Reveal as="li" key={step.title} delay={index * 70}>
              <span className="step-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="step-icon">
                <Icon name={icons[index]!} size={22} />
              </span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Kitchen() {
  const { t } = useLang();
  const icons: IconName[] = ["shield", "clock", "tag", "sliders"];
  return (
    <section className="kitchen" id="dapur" aria-labelledby="kitchen-title">
      <div className="wrap kitchen-grid">
        <Reveal className="kitchen-photos">
          <div className="photo photo-tall">
            <Image src={images.wedding!} alt={t.kitchen.photos.wedding} sizes="(max-width: 900px) 60vw, 30vw" placeholder="blur" />
          </div>
          <div className="photo photo-wide">
            <Image src={images.office!} alt={t.kitchen.photos.office} sizes="(max-width: 900px) 60vw, 26vw" placeholder="blur" />
          </div>
          <div className="photo photo-square">
            <Image src={images.tumpeng!} alt={t.kitchen.photos.tumpeng} sizes="(max-width: 900px) 40vw, 20vw" placeholder="blur" />
          </div>
        </Reveal>
        <Reveal className="kitchen-copy" delay={80}>
          <p className="kicker">{t.kitchen.kicker}</p>
          <h2 id="kitchen-title">
            {t.kitchen.title[0]} <em>{t.kitchen.title[1]}</em>
          </h2>
          {t.kitchen.text.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          <ul className="points">
            {t.kitchen.points.map((point, index) => (
              <li key={point.title}>
                <span className="point-icon">
                  <Icon name={icons[index]!} size={20} />
                </span>
                <div>
                  <b>{point.title}</b>
                  <span>{point.text}</span>
                </div>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

export function Reviews() {
  const { t } = useLang();
  return (
    <section className="reviews" aria-labelledby="reviews-title">
      <div className="wrap">
        <Reveal className="section-head">
          <p className="kicker">{t.reviews.kicker}</p>
          <h2 id="reviews-title">
            {t.reviews.title[0]} <em>{t.reviews.title[1]}</em>
          </h2>
        </Reveal>
        <ul className="review-grid">
          {t.reviews.list.map((review, index) => (
            <Reveal as="li" key={review.name} delay={index * 70}>
              <figure className="review">
                <svg className="review-mark" width="34" height="26" viewBox="0 0 34 26" aria-hidden="true">
                  <path d="M0 26V15.6C0 6.8 4.3 1.6 12.8 0l1.6 3.8C9.9 5.1 7.6 8 7.4 12.4H14V26H0Zm19.6 0V15.6C19.6 6.8 23.9 1.6 32.4 0L34 3.8c-4.5 1.3-6.8 4.2-7 8.6h6.6V26h-14Z" fill="currentColor" />
                </svg>
                <blockquote>{review.quote}</blockquote>
                <figcaption>
                  <span className="review-avatar" aria-hidden="true">
                    {review.name.replace(/^(Bu|Mrs) /, "").charAt(0)}
                  </span>
                  <span>
                    <b>{review.name}</b>
                    <small>{review.role}</small>
                  </span>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </ul>
        <p className="review-note">{t.reviews.note}</p>
      </div>
    </section>
  );
}

export function Area() {
  const { t, lang } = useLang();
  const { event, patchEvent } = useQuote();
  return (
    <section className="area" id="area" aria-labelledby="area-title">
      <div className="wrap area-grid">
        <Reveal className="area-copy">
          <p className="kicker">{t.area.kicker}</p>
          <h2 id="area-title">
            {t.area.title[0]} <em>{t.area.title[1]}</em>
          </h2>
          <p className="section-lead">{t.area.lead}</p>
          <div className="zone-table" role="table" aria-label={t.area.kicker}>
            <div className="zone-row zone-head" role="row">
              <span role="columnheader">{t.area.zone}</span>
              <span role="columnheader">{t.area.fee}</span>
              <span role="columnheader">{t.area.free}</span>
            </div>
            {zones.map((zone) => (
              <button type="button" role="row" key={zone.id} className={`zone-row ${event.zone === zone.id ? "is-picked" : ""}`} onClick={() => patchEvent({ zone: zone.id })} aria-pressed={event.zone === zone.id}>
                <span role="cell">
                  <b>{zone.name[lang]}</b>
                  <small>
                    ±{zone.minutes} {t.area.minutes}
                  </small>
                </span>
                <span role="cell">{rupiah(zone.fee)}</span>
                <span role="cell">{zone.freeFrom ? rupiah(zone.freeFrom) : "–"}</span>
              </button>
            ))}
          </div>
          <p className="area-note">{t.area.note}</p>
        </Reveal>
        <Reveal className="area-map" delay={80}>
          <iframe src={mapEmbed()} title={t.area.mapTitle} loading="lazy" referrerPolicy="no-referrer" />
          <div className="map-card">
            <span className="map-pin">
              <Icon name="pin" size={20} />
            </span>
            <div>
              <b>{t.area.kitchen}</b>
              <span>
                {site.address.street}, {site.address.city}
              </span>
            </div>
            <a href={mapsLink()} target="_blank" rel="noopener" className="btn btn-small btn-ghost">
              {t.area.directions} <Icon name="arrow-up" size={14} />
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Faq() {
  const { t } = useLang();
  return (
    <section className="faq" id="faq" aria-labelledby="faq-title">
      <div className="wrap faq-grid">
        <Reveal className="section-head">
          <p className="kicker">{t.faq.kicker}</p>
          <h2 id="faq-title">
            {t.faq.title[0]} <em>{t.faq.title[1]}</em>
          </h2>
        </Reveal>
        <Reveal className="faq-list" delay={80}>
          {t.faq.list.map((entry, index) => (
            <details key={entry.q} open={index === 0}>
              <summary>
                {entry.q}
                <span className="faq-icon" aria-hidden="true">
                  <Icon name="plus" size={18} />
                </span>
              </summary>
              <p>{entry.a}</p>
            </details>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

export function Cta() {
  const { t } = useLang();
  const { setOpen, lines } = useQuote();
  return (
    <section className="cta" aria-labelledby="cta-title">
      <div className="wrap">
        <Reveal className="cta-card">
          <div className="cta-photo" aria-hidden="true">
            <Image src={images.nasibox!} alt="" sizes="(max-width: 900px) 100vw, 40vw" placeholder="blur" />
          </div>
          <div className="cta-copy">
            <h2 id="cta-title">
              {t.cta.title[0]} <em>{t.cta.title[1]}</em>
            </h2>
            <p>{t.cta.text}</p>
            <div className="hero-actions">
              {lines.length ? (
                <button type="button" className="btn btn-accent" onClick={() => setOpen(true)}>
                  {t.drawer.bar} <Icon name="arrow" />
                </button>
              ) : (
                <a className="btn btn-accent" href="#kalkulator">
                  {t.cta.primary} <Icon name="arrow" />
                </a>
              )}
              <button type="button" className="btn btn-outline-light" onClick={() => window.dispatchEvent(new CustomEvent("dulang:chat"))}>
                {t.cta.secondary}
              </button>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Footer() {
  const { t, lang } = useLang();
  const sep = lang === "id" ? "." : ":";
  const weekday = site.hours[1]!;
  const saturday = site.hours[6]!;
  const links: [string, string][] = [
    ["#paket", t.nav.packages],
    ["#kalkulator", t.nav.planner],
    ["#cara-pesan", t.nav.how],
    ["#jadwal", t.nav.schedule],
    ["#area", t.nav.area],
    ["#faq", t.nav.faq],
  ];
  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        <div className="footer-brand">
          <Logo />
          <p>{t.footer.about}</p>
        </div>
        <div>
          <h3>{t.footer.kitchen}</h3>
          <address>
            {site.address.street}
            <br />
            {site.address.area}
            <br />
            {site.address.city} {site.address.postal}
          </address>
          <a href={mapsLink()} target="_blank" rel="noopener" className="footer-link">
            {t.area.directions} <Icon name="arrow-up" size={13} />
          </a>
        </div>
        <div>
          <h3>{t.footer.hours}</h3>
          <dl className="footer-hours">
            <div>
              <dt>{t.footer.weekdays}</dt>
              <dd>
                {clock(weekday.open, sep)}–{clock(weekday.close, sep)}
              </dd>
            </div>
            <div>
              <dt>{t.footer.saturday}</dt>
              <dd>
                {clock(saturday.open, sep)}–{clock(saturday.close, sep)}
              </dd>
            </div>
            <div>
              <dt>{t.footer.sunday}</dt>
              <dd>{t.footer.closed}</dd>
            </div>
          </dl>
          <p className="footer-small">
            {t.footer.delivery}, {clock(site.delivery.from, sep)}–{clock(site.delivery.until, sep)}
          </p>
        </div>
        <div>
          <h3>{t.footer.explore}</h3>
          <ul className="footer-links">
            {links.map(([href, label]) => (
              <li key={href}>
                <a href={href}>{label}</a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="wrap footer-bottom">
        <p>{t.footer.concept}</p>
        <p>
          {t.footer.made}{" "}
          <a href={`${site.agency.url}/?ref=dulang-laras`} target="_blank" rel="noopener">
            {site.agency.name} <Icon name="arrow-up" size={13} />
          </a>
        </p>
      </div>
    </footer>
  );
}
