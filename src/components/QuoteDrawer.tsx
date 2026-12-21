"use client";

import { useEffect, useRef, useState } from "react";
import { findItem, unitLabel } from "@/content/menu";
import { eventLabel, eventTypes, findZone, site, zones } from "@/content/site";
import { dateStatus, earliestDate, formatDate, latestDate, todayKey } from "@/lib/dates";
import { clock, count, rupiah } from "@/lib/format";
import { encodeQuote, lineTotal, missingFields, nextDiscount, whatsappLink, whatsappMessage, type Missing } from "@/lib/quote";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";
import { Logo } from "./Logo";
import { ItemArt, Stepper } from "./Packages";
import { useQuote } from "./QuoteProvider";
import { useNow } from "./useNow";

/** Arrival times offered in the form: every half hour inside the delivery window. */
const arrivalTimes = Array.from({ length: (site.delivery.until - site.delivery.from) / 30 + 1 }, (_, index) => site.delivery.from + index * 30);

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function Summary() {
  const { t, lang } = useLang();
  const { totals, event } = useQuote();
  const perGuest = event.guests ? Math.round(totals.total / event.guests) : null;
  return (
    <dl className="summary">
      <div>
        <dt>{t.drawer.subtotal}</dt>
        <dd>{rupiah(totals.subtotal)}</dd>
      </div>
      {totals.discount > 0 && (
        <div className="is-saving">
          <dt>
            {t.drawer.discount} {Math.round(totals.discountRate * 100)}%
          </dt>
          <dd>−{rupiah(totals.discount)}</dd>
        </div>
      )}
      <div>
        <dt>
          {t.drawer.delivery}
          {findZone(event.zone) ? ` · ${findZone(event.zone)!.name[lang]}` : ""}
        </dt>
        <dd className={totals.delivery === null ? "is-muted" : totals.deliveryFree ? "is-free" : ""}>{totals.delivery === null ? t.drawer.deliveryPending : totals.deliveryFree ? t.drawer.free : rupiah(totals.delivery)}</dd>
      </div>
      <div className="summary-total">
        <dt>
          {t.drawer.total}
          {perGuest ? (
            <small>
              {rupiah(perGuest)} {t.drawer.perGuest}
            </small>
          ) : null}
        </dt>
        <dd>{rupiah(totals.total)}</dd>
      </div>
      {totals.payInFull ? (
        <div className="summary-pay">
          <dt>{t.drawer.payFull}</dt>
          <dd>{rupiah(totals.total)}</dd>
        </div>
      ) : (
        <>
          <div className="summary-pay">
            <dt>{t.drawer.deposit}</dt>
            <dd>{rupiah(totals.deposit)}</dd>
          </div>
          <div className="summary-pay">
            <dt>
              {t.drawer.balance} <small>{t.drawer.balanceDue}</small>
            </dt>
            <dd>{rupiah(totals.balance)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}

/** A nudge towards the next saving: free delivery first, then the next volume tier. */
function Nudge() {
  const { t } = useLang();
  const { totals, event } = useQuote();
  const zone = findZone(event.zone);
  const toFree = zone?.freeFrom && totals.subtotal < zone.freeFrom ? zone.freeFrom - totals.subtotal : 0;
  const next = nextDiscount(totals.subtotal);
  if (toFree > 0 && zone?.freeFrom) {
    return (
      <div className="nudge">
        <p>
          <Icon name="truck" size={16} />
          <span>
            <b>{rupiah(toFree)}</b> {t.drawer.freeDelivery}
          </span>
        </p>
        <span className="nudge-bar" aria-hidden="true">
          <i style={{ width: `${Math.round((totals.subtotal / zone.freeFrom) * 100)}%` }} />
        </span>
      </div>
    );
  }
  if (next && next.short <= next.from * 0.35) {
    return (
      <div className="nudge">
        <p>
          <Icon name="tag" size={16} />
          <span>
            <b>{rupiah(next.short)}</b> {t.drawer.nextDiscount} {Math.round(next.rate * 100)}%
          </span>
        </p>
        <span className="nudge-bar" aria-hidden="true">
          <i style={{ width: `${Math.round((totals.subtotal / next.from) * 100)}%` }} />
        </span>
      </div>
    );
  }
  return null;
}

export function QuoteDrawer() {
  const { t, lang } = useLang();
  const quote = useQuote();
  const now = useNow();
  const { lines, event, totals, open, setOpen, patchEvent } = quote;
  const [touched, setTouched] = useState(false);
  const [sent, setSent] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  // Open: lock the page behind, move focus in, close on Escape, give focus back on close.
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    document.documentElement.classList.add("drawer-lock");
    const timer = window.setTimeout(() => closeButton.current?.focus(), 80);
    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.classList.remove("drawer-lock");
      document.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
      if (opener.current instanceof HTMLElement && document.contains(opener.current)) opener.current.focus({ preventScroll: true });
    };
  }, [open, setOpen]);

  /* eslint-disable react-hooks/set-state-in-effect -- the drawer resets its own little states when it closes or empties */
  useEffect(() => {
    if (!open) {
      setConfirming(false);
      setCopied(null);
    }
  }, [open]);

  useEffect(() => {
    if (!lines.length) {
      setTouched(false);
      setSent(false);
    }
  }, [lines.length]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const sep = lang === "id" ? "." : ":";
  const lead = totals.leadDays;
  const missing: Missing[] = now ? missingFields(lines, event, now) : [];
  const status = now && event.date ? dateStatus(event.date, lead, now) : null;
  const earliest = now ? earliestDate(lead || 2, now) : undefined;
  const latest = now ? latestDate(now) : undefined;
  const bad = (field: Missing) => touched && missing.includes(field);
  const message = whatsappMessage(lines, event, lang, quote.code);

  const send = () => {
    setTouched(true);
    if (!now || missing.length) {
      // Bring the first problem into view.
      window.setTimeout(() => body.current?.querySelector<HTMLElement>("[aria-invalid='true'], .form-errors")?.scrollIntoView({ block: "center", behavior: "smooth" }), 30);
      return;
    }
    window.open(whatsappLink(message), "_blank", "noopener");
    setSent(true);
    body.current?.scrollTo({ top: 0 });
  };

  const share = async () => {
    const link = `${window.location.origin}/?q=${encodeQuote(lines, event)}`;
    setCopied((await copyText(link)) ? "ok" : "fail");
    window.setTimeout(() => setCopied(null), 2600);
  };

  const fresh = () => {
    quote.clear();
    setSent(false);
    setTouched(false);
    setConfirming(false);
  };

  return (
    <>
      <div className={`drawer-backdrop ${open ? "is-open" : ""}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <aside id="quote-drawer" className={`drawer ${open ? "is-open" : ""}`} role="dialog" aria-modal="true" aria-label={t.drawer.title} inert={!open}>
        <header className="drawer-head">
          <div>
            <h2>{t.drawer.title}</h2>
            {lines.length > 0 && quote.code && (
              <p>
                {t.drawer.code} <b>{quote.code}</b>
              </p>
            )}
          </div>
          <button ref={closeButton} type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label={t.drawer.close}>
            <Icon name="close" size={20} />
          </button>
        </header>

        <div className="drawer-body" ref={body}>
          {quote.shared && lines.length > 0 && (
            <p className="drawer-notice" role="status">
              <Icon name="link" size={16} />
              <span>{t.drawer.shared}</span>
              <button type="button" onClick={quote.dismissShared} aria-label={t.drawer.close}>
                <Icon name="close" size={14} />
              </button>
            </p>
          )}

          {lines.length === 0 ? (
            <div className="drawer-empty">
              <span className="drawer-empty-art" aria-hidden="true">
                <Icon name="clipboard" size={34} />
              </span>
              <h3>{t.drawer.empty}</h3>
              <p>{t.drawer.emptyText}</p>
              <div className="drawer-empty-actions">
                <a className="btn btn-primary" href="#paket" onClick={() => setOpen(false)}>
                  {t.drawer.browse}
                </a>
                <a className="btn btn-ghost" href="#kalkulator" onClick={() => setOpen(false)}>
                  {t.drawer.plan}
                </a>
              </div>
            </div>
          ) : sent ? (
            <div className="drawer-sent" role="status">
              <span className="sent-tick" aria-hidden="true">
                <Icon name="check" size={30} />
              </span>
              <h3>{t.drawer.sentTitle}</h3>
              <p>{t.drawer.sentText}</p>
              <p className="sent-code">
                {t.drawer.code} <b>{quote.code}</b>
              </p>
              <Summary />
              <a className="btn btn-wa btn-block" href={whatsappLink(message)} target="_blank" rel="noopener">
                <Icon name="wa" /> {t.drawer.again}
              </a>
              <button type="button" className="btn btn-ghost btn-block" onClick={() => window.print()}>
                <Icon name="printer" /> {t.drawer.print}
              </button>
              <div className="sent-links">
                <button type="button" className="link-btn" onClick={() => setSent(false)}>
                  {t.drawer.back}
                </button>
                <button type="button" className="link-btn" onClick={fresh}>
                  {t.drawer.fresh}
                </button>
              </div>
            </div>
          ) : (
            <>
              <ul className="quote-lines">
                {lines.map((line) => {
                  const item = findItem(line.id);
                  if (!item) return null;
                  return (
                    <li key={line.id}>
                      <ItemArt item={item} size={26} />
                      <div className="quote-line-main">
                        <b>{item.name}</b>
                        <small>
                          {rupiah(item.price)} / {unitLabel[item.unit][lang]}
                        </small>
                        <Stepper item={item} qty={line.qty} compact />
                      </div>
                      <div className="quote-line-side">
                        <b>{rupiah(lineTotal(line))}</b>
                        <button type="button" className="link-btn" onClick={() => quote.remove(line.id)} aria-label={`${t.packages.remove} ${item.name}`}>
                          {t.packages.remove}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="quote-tools">
                <a href="#paket" className="link-btn" onClick={() => setOpen(false)}>
                  <Icon name="plus" size={14} /> {t.drawer.browse}
                </a>
                {confirming ? (
                  <span className="confirm" role="alert">
                    {t.drawer.clearConfirm}
                    <button type="button" className="link-btn is-danger" onClick={fresh}>
                      {t.drawer.yes}
                    </button>
                    <button type="button" className="link-btn" onClick={() => setConfirming(false)}>
                      {t.drawer.no}
                    </button>
                  </span>
                ) : (
                  <button type="button" className="link-btn" onClick={() => setConfirming(true)}>
                    <Icon name="trash" size={14} /> {t.drawer.clear}
                  </button>
                )}
              </div>

              <Nudge />

              <form
                className="event-form"
                noValidate
                onSubmit={(submitEvent) => {
                  submitEvent.preventDefault();
                  send();
                }}
              >
                <h3>{t.drawer.details}</h3>
                <div className="input-row">
                  <label className="input">
                    <span>{t.drawer.event}</span>
                    <select value={event.type} onChange={(change) => patchEvent({ type: change.target.value as typeof event.type })}>
                      <option value="">{t.drawer.eventNone}</option>
                      {eventTypes.map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.label[lang]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="input">
                    <span>{t.drawer.guests}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={event.guests ?? ""}
                      maxLength={5}
                      placeholder="50"
                      onChange={(change) => {
                        const value = Number(change.target.value.replace(/\D/g, ""));
                        patchEvent({ guests: value >= 1 ? Math.min(value, 10_000) : null });
                      }}
                    />
                  </label>
                </div>

                <div className="input-row">
                  <label className="input">
                    <span>{t.drawer.date}</span>
                    <input type="date" value={event.date} min={earliest} max={latest} aria-invalid={bad("date") || Boolean(status && !status.ok)} aria-describedby="quote-date-status" onChange={(change) => patchEvent({ date: change.target.value })} />
                  </label>
                  <label className="input">
                    <span>{t.drawer.time}</span>
                    <select value={event.time ?? ""} onChange={(change) => patchEvent({ time: change.target.value === "" ? null : Number(change.target.value) })}>
                      <option value="">{t.drawer.timeAny}</option>
                      {arrivalTimes.map((time) => (
                        <option key={time} value={time}>
                          {clock(time, sep)} WIB
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p id="quote-date-status" className={`date-status ${status ? (status.ok ? `is-${status.availability}` : "is-bad") : ""}`} aria-live="polite">
                  {status && now ? (
                    status.ok ? (
                      <>
                        <Icon name="check" size={15} /> {formatDate(event.date, lang)} · {t.drawer.dateOk[status.availability === "limited" ? "limited" : "open"]}
                      </>
                    ) : (
                      <>
                        {t.drawer.dateError[status.problem ?? "invalid"]}
                        {status.problem === "lead" ? ` ${formatDate(status.earliest, lang)}.` : ""}{" "}
                        {(status.problem === "lead" || status.problem === "past") && (
                          <button type="button" className="link-btn" onClick={() => patchEvent({ date: status.earliest })}>
                            {t.schedule.use}
                          </button>
                        )}
                      </>
                    )
                  ) : earliest && now ? (
                    <>
                      {t.drawer.earliest}: {formatDate(earliest, lang, { short: true })} ({lang === "id" ? `H-${lead || 2}` : `${lead || 2} days ahead`})
                    </>
                  ) : (
                    "\u00a0"
                  )}
                </p>

                <label className="input">
                  <span>{t.drawer.zone}</span>
                  <select value={event.zone} aria-invalid={bad("zone")} onChange={(change) => patchEvent({ zone: change.target.value })}>
                    <option value="">{t.drawer.zoneNone}</option>
                    {zones.map((zone) => (
                      <option key={zone.id} value={zone.id}>
                        {zone.name[lang]} · {rupiah(zone.fee)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="input">
                  <span>{t.drawer.address}</span>
                  <textarea rows={2} value={event.address} maxLength={200} autoComplete="street-address" placeholder={t.drawer.addressPlaceholder} aria-invalid={bad("address")} onChange={(change) => patchEvent({ address: change.target.value })} />
                </label>
                <label className="input">
                  <span>{t.drawer.name}</span>
                  <input type="text" value={event.name} maxLength={80} autoComplete="name" placeholder={t.drawer.namePlaceholder} aria-invalid={bad("name")} onChange={(change) => patchEvent({ name: change.target.value })} />
                </label>

                <fieldset className="pay-choice">
                  <legend>{t.drawer.payment}</legend>
                  {(["transfer", "qris"] as const).map((method) => (
                    <label key={method} className={event.payment === method ? "is-on" : ""}>
                      <input type="radio" name="payment" value={method} checked={event.payment === method} onChange={() => patchEvent({ payment: method })} />
                      {t.drawer.pay[method]}
                    </label>
                  ))}
                </fieldset>

                <label className="input">
                  <span>{t.drawer.note}</span>
                  <textarea rows={2} value={event.note} maxLength={400} placeholder={t.drawer.notePlaceholder} onChange={(change) => patchEvent({ note: change.target.value })} />
                </label>
                {/* Enter in a text field submits the form the same way the button does. */}
                <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
              </form>

              <Summary />
            </>
          )}
        </div>

        {lines.length > 0 && !sent && (
          <footer className="drawer-foot">
            {touched && missing.length > 0 && (
              <div className="form-errors" role="alert">
                <b>{t.drawer.fix}</b>
                <ul>
                  {missing.map((field) => (
                    <li key={field}>{t.drawer.missing[field]}</li>
                  ))}
                </ul>
              </div>
            )}
            <button type="button" className="btn btn-wa btn-block" onClick={send}>
              <Icon name="wa" /> {t.drawer.send}
              <b>{rupiah(totals.total)}</b>
            </button>
            <div className="drawer-foot-row">
              <button type="button" className="link-btn" onClick={() => window.print()}>
                <Icon name="printer" size={15} /> {t.drawer.print}
              </button>
              <button type="button" className="link-btn" onClick={() => void share()}>
                <Icon name={copied === "ok" ? "check" : "link"} size={15} /> {copied === "ok" ? t.drawer.copied : t.drawer.share}
              </button>
            </div>
            <p className="drawer-demo">{t.drawer.demoNote}</p>
          </footer>
        )}
      </aside>
    </>
  );
}

/** The bar at the bottom of a phone screen once the quote has something in it. */
export function MobileQuoteBar() {
  const { t, lang } = useLang();
  const { lines, totals, open, setOpen, ready } = useQuote();
  if (!ready || !lines.length || open) return null;
  return (
    <button type="button" className="quote-bar" onClick={() => setOpen(true)} aria-controls="quote-drawer">
      <span className="quote-bar-count">{lines.length}</span>
      <span className="quote-bar-text">
        {t.drawer.bar}
        <small>
          {count(totals.portions)} {lang === "id" ? "porsi" : "portions"}
        </small>
      </span>
      <b>{rupiah(totals.subtotal)}</b>
      <Icon name="arrow" size={18} />
    </button>
  );
}

/** What comes out of the printer (or "Save as PDF"): a one-page quotation. */
export function PrintSheet() {
  const { t, lang } = useLang();
  const { lines, event, totals, code } = useQuote();
  const now = useNow();
  const sep = lang === "id" ? "." : ":";
  const zone = findZone(event.zone);
  if (!lines.length) return null;
  return (
    <div className="print-sheet" aria-hidden="true">
      <header>
        <Logo />
        <div>
          <h1>{t.print.title}</h1>
          <p>
            {t.drawer.code} <b>{code}</b>
          </p>
          {now && (
            <p>
              {t.print.date} {formatDate(todayKey(now), lang)}
            </p>
          )}
        </div>
      </header>
      <section className="print-meta">
        <div>
          <h2>{t.print.forWhom}</h2>
          <p>
            <b>{event.name || "–"}</b>
          </p>
          <p>{event.address || "–"}</p>
          {zone && <p>{zone.name[lang]}</p>}
        </div>
        <div>
          <h2>{t.drawer.details}</h2>
          <p>
            {event.type ? eventLabel(event.type, lang) : "–"}
            {event.guests ? ` · ${count(event.guests)} ${t.planner.guestsUnit}` : ""}
          </p>
          <p>
            {event.date ? formatDate(event.date, lang) : "–"}
            {event.time !== null ? ` · ${clock(event.time, sep)} WIB` : ""}
          </p>
          <p>
            {t.drawer.payment}: {t.drawer.pay[event.payment]}
          </p>
        </div>
      </section>
      <table>
        <thead>
          <tr>
            <th>{t.print.item}</th>
            <th>{t.print.qty}</th>
            <th>{t.print.price}</th>
            <th>{t.print.amount}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const item = findItem(line.id);
            if (!item) return null;
            return (
              <tr key={line.id}>
                <td>
                  <b>{item.name}</b>
                  <small>{item.contents.map((entry) => entry[lang]).join(", ")}</small>
                </td>
                <td>
                  {count(line.qty)} {unitLabel[item.unit][lang]}
                </td>
                <td>{rupiah(item.price)}</td>
                <td>{rupiah(lineTotal(line))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Summary />
      {event.note && (
        <p className="print-note">
          <b>{t.drawer.note}:</b> {event.note}
        </p>
      )}
      <section className="print-terms">
        <h2>{t.print.terms}</h2>
        <ul>
          {t.print.termsList.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ul>
      </section>
      <footer>
        <p>
          {site.name} · {site.address.street}, {site.address.area}, {site.address.city} {site.address.postal}
        </p>
        <p>{t.print.concept}</p>
      </footer>
    </div>
  );
}
