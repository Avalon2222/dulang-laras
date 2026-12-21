"use client";

import { useMemo, useState } from "react";
import { findItem, unitLabel } from "@/content/menu";
import { eventTypes, type EventTypeId } from "@/content/site";
import { count, rupiah, shortRupiah } from "@/lib/format";
import { MAX_GUESTS, MIN_GUESTS, clampGuests, defaultExtras, plan, type Extras, type Style } from "@/lib/planner";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";
import { useQuote } from "./QuoteProvider";
import { Reveal } from "./Reveal";

const SLIDER_MAX = 1000;

export function Planner() {
  const { t, lang } = useLang();
  const quote = useQuote();
  const [event, setEvent] = useState<EventTypeId>("office");
  const [guests, setGuests] = useState(100);
  const [guestDraft, setGuestDraft] = useState<string | null>(null);
  const [style, setStyle] = useState<Style>("auto");
  const [budget, setBudget] = useState<number | null>(null);
  const [budgetDraft, setBudgetDraft] = useState("");
  const [extras, setExtras] = useState<Required<Extras>>(defaultExtras("office"));
  const [used, setUsed] = useState(false);

  const result = useMemo(() => plan({ event, guests, style, budget, extras }), [event, guests, style, budget, extras]);
  const touch = () => setUsed(false);

  const chooseEvent = (next: EventTypeId) => {
    setEvent(next);
    setExtras(defaultExtras(next));
    touch();
  };

  const commitGuests = (value: number) => {
    setGuests(clampGuests(value));
    setGuestDraft(null);
    touch();
  };

  const chooseBudget = (value: number | null) => {
    setBudget(value);
    setBudgetDraft(value ? String(value) : "");
    touch();
  };

  const use = () => {
    quote.replace(result.lines, { type: event, guests: result.guests });
    setUsed(true);
    quote.setOpen(true);
  };

  return (
    <section className="planner" id="kalkulator" aria-labelledby="planner-title">
      <div className="wrap planner-grid">
        <Reveal className="planner-form">
          <p className="kicker">{t.planner.kicker}</p>
          <h2 id="planner-title">
            {t.planner.title[0]} <em>{t.planner.title[1]}</em>
          </h2>
          <p className="section-lead">{t.planner.lead}</p>

          <fieldset className="field">
            <legend>{t.planner.event}</legend>
            <div className="chips">
              {eventTypes.map((type) => (
                <button key={type.id} type="button" aria-pressed={event === type.id} onClick={() => chooseEvent(type.id)}>
                  {type.label[lang]}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="field">
            <label htmlFor="planner-guests">{t.planner.guests}</label>
            <div className="guest-row">
              <input
                className="range"
                type="range"
                min={MIN_GUESTS}
                max={SLIDER_MAX}
                step={10}
                value={Math.min(guests, SLIDER_MAX)}
                onChange={(input) => commitGuests(Number(input.target.value))}
                aria-label={t.planner.guests}
                style={{ "--fill": `${((Math.min(guests, SLIDER_MAX) - MIN_GUESTS) / (SLIDER_MAX - MIN_GUESTS)) * 100}%` } as React.CSSProperties}
              />
              <span className="guest-input">
                <input
                  id="planner-guests"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={guestDraft ?? String(guests)}
                  onChange={(input) => setGuestDraft(input.target.value.replace(/\D/g, "").slice(0, 4))}
                  onBlur={() => (guestDraft ? commitGuests(Number(guestDraft)) : setGuestDraft(null))}
                  onKeyDown={(key) => key.key === "Enter" && (key.target as HTMLInputElement).blur()}
                />
                <small>{t.planner.guestsUnit}</small>
              </span>
            </div>
            <p className="field-hint">
              {MIN_GUESTS}–{count(MAX_GUESTS)} {t.planner.guestsUnit}
            </p>
          </div>

          <fieldset className="field">
            <legend>{t.planner.style}</legend>
            <div className="segmented">
              {(["auto", "box", "buffet"] as const).map((option) => (
                <button key={option} type="button" aria-pressed={style === option} onClick={() => { setStyle(option); touch(); }}>
                  {t.planner.styles[option]}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="field">
            <legend>
              {t.planner.budget} <small>({t.planner.optional})</small>
            </legend>
            <div className="chips">
              <button type="button" aria-pressed={budget === null} onClick={() => chooseBudget(null)}>
                {t.planner.anyBudget}
              </button>
              {t.planner.budgetChips.map((value) => (
                <button key={value} type="button" aria-pressed={budget === value} onClick={() => chooseBudget(value)}>
                  {shortRupiah(value, lang)}
                </button>
              ))}
              <span className="budget-input">
                <span aria-hidden="true">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={budgetDraft}
                  placeholder={t.planner.budgetPlaceholder}
                  aria-label={t.planner.budget}
                  onChange={(input) => {
                    const digits = input.target.value.replace(/\D/g, "").slice(0, 7);
                    setBudgetDraft(digits);
                    setBudget(Number(digits) >= 1000 ? Number(digits) : null);
                    touch();
                  }}
                />
              </span>
            </div>
          </fieldset>

          <fieldset className="field">
            <legend>{t.planner.extras}</legend>
            <div className="toggles">
              {(["snack", "drinks", "stall"] as const).map((key) => (
                <label key={key} className="toggle">
                  <input type="checkbox" checked={extras[key]} onChange={(input) => { setExtras((current) => ({ ...current, [key]: input.target.checked })); touch(); }} />
                  <span className="toggle-box" aria-hidden="true">
                    <Icon name="check" size={13} />
                  </span>
                  {t.planner.extraLabels[key]}
                </label>
              ))}
            </div>
          </fieldset>
        </Reveal>

        <Reveal className="planner-result" delay={80}>
          <div className="result-card" aria-live="polite">
            <p className="result-kicker">
              {t.planner.result} <b>{count(result.guests)}</b> {t.planner.guestsUnit}
            </p>
            <ul className="result-lines">
              {result.lines.map((line) => {
                const item = findItem(line.id)!;
                return (
                  <li key={line.id}>
                    <span>
                      <b>{item.name}</b>
                      <small>
                        {count(line.qty)} {unitLabel[item.unit][lang]} × {rupiah(item.price)}
                      </small>
                    </span>
                    <span className="result-amount">{rupiah(item.price * line.qty)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="result-total">
              <div>
                <small>{t.planner.estimate}</small>
                <b>{rupiah(result.subtotal)}</b>
              </div>
              <div className={result.overBudget ? "is-over" : ""}>
                <small>{t.planner.perGuest}</small>
                <b>{rupiah(result.perGuest)}</b>
              </div>
            </div>
            <ul className="result-facts">
              <li>
                <Icon name="calendar" size={15} />
                {t.planner.orderBy} {lang === "id" ? `H-${result.leadDays}` : `${result.leadDays} days ahead`}
              </li>
              {result.servers > 0 && (
                <li>
                  <Icon name="users" size={15} />±{result.servers} {t.planner.serversLabel}
                </li>
              )}
            </ul>
            {result.notes.length > 0 && (
              <ul className="result-notes">
                {result.notes.map((note) => (
                  <li key={note} className={note === "overBudget" ? "is-warn" : ""}>
                    {t.planner.notes[note]}
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn btn-accent btn-block" onClick={use}>
              {used ? (
                <>
                  <Icon name="check" /> {t.planner.used}
                </>
              ) : (
                <>
                  {t.planner.use} <Icon name="arrow" />
                </>
              )}
            </button>
            <p className="result-foot">{quote.lines.length > 0 && !used ? t.planner.replaces : t.planner.excl}</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
