"use client";

import { useState } from "react";
import { months, site } from "@/content/site";
import { addDays, dateStatus, earliestDate, formatDate, latestDate, monthGrid, nextOpenDate, partsOf, todayKey, type DateKey } from "@/lib/dates";
import { clock } from "@/lib/format";
import { leadDaysOf, tastingDateOk, tastingMessage, tastingMissing, whatsappLink, type TastingRequest } from "@/lib/quote";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";
import { useQuote } from "./QuoteProvider";
import { Reveal } from "./Reveal";
import { useNow } from "./useNow";

type DayState = "open" | "limited" | "full" | "lead" | "past" | "far";

function stateOf(key: DateKey, lead: number, now: Date): DayState {
  const status = dateStatus(key, lead, now);
  if (status.ok) return status.availability === "limited" ? "limited" : "open";
  return status.problem === "full" ? "full" : status.problem === "past" ? "past" : status.problem === "far" ? "far" : "lead";
}

function Calendar() {
  const { t, lang } = useLang();
  const quote = useQuote();
  const now = useNow();
  const [view, setView] = useState<{ year: number; month: number } | null>(null);
  const [selected, setSelected] = useState<DateKey | null>(null);

  const lead = leadDaysOf(quote.lines) || 2;
  const today = now ? todayKey(now) : null;
  const shown = view ?? (today ? { year: partsOf(today).year, month: partsOf(today).month } : null);
  const first = today ? partsOf(today) : null;
  const last = now ? partsOf(latestDate(now)) : null;
  const canPrev = Boolean(shown && first && (shown.year > first.year || shown.month > first.month));
  const canNext = Boolean(shown && last && (shown.year < last.year || shown.month < last.month));

  const move = (step: number) => {
    if (!shown) return;
    const index = shown.year * 12 + (shown.month - 1) + step;
    setView({ year: Math.floor(index / 12), month: (index % 12) + 1 });
  };

  const select = (key: DateKey) => {
    setSelected(key);
    const { year, month } = partsOf(key);
    setView({ year, month });
  };

  const state = selected && now ? stateOf(selected, lead, now) : null;
  const suggestion = selected && now && state ? (state === "full" ? nextOpenDate(addDays(selected, 1)) : state === "lead" || state === "past" ? nextOpenDate(earliestDate(lead, now)) : null) : null;
  const inQuote = Boolean(selected && quote.event.date === selected);

  return (
    <div className="calendar">
      <div className="calendar-head">
        <button type="button" onClick={() => move(-1)} disabled={!canPrev} aria-label={t.schedule.prev}>
          <Icon name="chevron-left" />
        </button>
        <p aria-live="polite">{shown ? `${months[lang][shown.month - 1]} ${shown.year}` : "\u00a0"}</p>
        <button type="button" onClick={() => move(1)} disabled={!canNext} aria-label={t.schedule.next}>
          <Icon name="chevron-right" />
        </button>
      </div>
      <div className="calendar-grid" role="grid" aria-label={shown ? `${months[lang][shown.month - 1]} ${shown.year}` : undefined}>
        <div className="calendar-row calendar-days" role="row">
          {t.schedule.weekdays.map((day) => (
            <span key={day} role="columnheader">
              {day}
            </span>
          ))}
        </div>
        {(shown && now ? monthGrid(shown.year, shown.month) : Array.from({ length: 5 }, () => Array<DateKey | null>(7).fill(null))).map((week, row) => (
          <div className="calendar-row" role="row" key={row}>
            {week.map((key, column) => {
              if (!key || !now) return <span key={column} role="gridcell" className="day is-blank" />;
              const dayState = stateOf(key, lead, now);
              const off = dayState === "past" || dayState === "far";
              return (
                <span role="gridcell" key={column}>
                  <button
                    type="button"
                    className={`day is-${dayState} ${selected === key ? "is-selected" : ""} ${key === today ? "is-today" : ""}`}
                    disabled={off}
                    aria-pressed={selected === key}
                    aria-label={`${formatDate(key, lang)}, ${dayState === "open" || dayState === "limited" || dayState === "full" ? t.schedule.legend[dayState] : t.schedule.legend.off}`}
                    onClick={() => select(key)}
                  >
                    {partsOf(key).day}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <ul className="calendar-legend">
        {(["open", "limited", "full", "off"] as const).map((key) => (
          <li key={key}>
            <i className={`legend-${key}`} aria-hidden="true" />
            {t.schedule.legend[key]}
          </li>
        ))}
      </ul>

      <div className={`calendar-status ${state ? `is-${state}` : ""}`} aria-live="polite">
        {selected && state ? (
          <>
            <p className="calendar-date">{formatDate(selected, lang)}</p>
            <p>
              {t.schedule.status[state]}{" "}
              {suggestion && (
                <button type="button" className="link-btn" onClick={() => select(suggestion)}>
                  {formatDate(suggestion, lang, { short: true })} <Icon name="arrow" size={14} />
                </button>
              )}
            </p>
            {(state === "open" || state === "limited") && (
              <button type="button" className={`btn btn-small ${inQuote ? "btn-done" : "btn-primary"}`} onClick={() => quote.patchEvent({ date: selected })} disabled={inQuote}>
                {inQuote ? (
                  <>
                    <Icon name="check" size={16} /> {t.schedule.used}
                  </>
                ) : (
                  t.schedule.use
                )}
              </button>
            )}
          </>
        ) : (
          <p>{t.schedule.pick}</p>
        )}
        <p className="calendar-basis">
          {t.schedule.basis} {quote.lines.length ? t.schedule.basisQuote : t.schedule.basisDefault} ({t.schedule.leadNote} {lang === "id" ? `H-${lead}` : `${lead} days`}).
        </p>
      </div>
    </div>
  );
}

function Tasting() {
  const { t, lang } = useLang();
  const now = useNow();
  const [request, setRequest] = useState<TastingRequest>({ name: "", date: "", session: null, interest: "" });
  const [touched, setTouched] = useState(false);
  const missing = now ? tastingMissing(request, now) : [];
  const sep = lang === "id" ? "." : ":";
  const min = now ? earliestDate(2, now) : undefined;
  const max = now ? latestDate(now) : undefined;

  const send = () => {
    setTouched(true);
    if (!now || missing.length) return;
    window.open(whatsappLink(tastingMessage(request, lang)), "_blank", "noopener");
  };

  return (
    <div className="tasting">
      <p className="kicker">{t.tasting.kicker}</p>
      <h3>{t.tasting.title}</h3>
      <p>{t.tasting.text}</p>
      <ul className="tasting-points">
        {t.tasting.points.map((point) => (
          <li key={point}>
            <Icon name="check" size={15} />
            {point}
          </li>
        ))}
      </ul>
      <form
        className="tasting-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <label className="input">
          <span>{t.tasting.name}</span>
          <input type="text" value={request.name} maxLength={60} autoComplete="name" placeholder={t.tasting.namePlaceholder} aria-invalid={touched && missing.includes("name")} onChange={(event) => setRequest({ ...request, name: event.target.value })} />
          {touched && missing.includes("name") && <em>{t.tasting.errors.name}</em>}
        </label>
        <div className="input-row">
          <label className="input">
            <span>{t.tasting.date}</span>
            <input type="date" value={request.date} min={min} max={max} aria-invalid={touched && missing.includes("date")} onChange={(event) => setRequest({ ...request, date: event.target.value })} />
          </label>
          <label className="input">
            <span>{t.tasting.session}</span>
            <select value={request.session ?? ""} aria-invalid={touched && missing.includes("session")} onChange={(event) => setRequest({ ...request, session: event.target.value ? Number(event.target.value) : null })}>
              <option value="">–</option>
              {site.tasting.sessions.map((session) => (
                <option key={session} value={session}>
                  {clock(session, sep)} WIB
                </option>
              ))}
            </select>
          </label>
        </div>
        {touched && missing.includes("date") && <em className="input-error">{request.date && now && !tastingDateOk(request.date, now) ? t.tasting.errors.date : t.tasting.errors.date}</em>}
        {touched && !missing.includes("date") && missing.includes("session") && <em className="input-error">{t.tasting.errors.session}</em>}
        <label className="input">
          <span>{t.tasting.interest}</span>
          <input type="text" value={request.interest} maxLength={80} placeholder={t.tasting.interestPlaceholder} onChange={(event) => setRequest({ ...request, interest: event.target.value })} />
        </label>
        <button type="submit" className="btn btn-wa btn-block">
          <Icon name="wa" /> {t.tasting.send}
        </button>
      </form>
    </div>
  );
}

export function Schedule() {
  const { t } = useLang();
  return (
    <section className="schedule" id="jadwal" aria-labelledby="schedule-title">
      <div className="wrap">
        <Reveal className="section-head section-head-split">
          <div>
            <p className="kicker">{t.schedule.kicker}</p>
            <h2 id="schedule-title">
              {t.schedule.title[0]} <em>{t.schedule.title[1]}</em>
            </h2>
          </div>
          <p className="section-lead">{t.schedule.lead}</p>
        </Reveal>
        <div className="schedule-grid">
          <Reveal>
            <Calendar />
            <p className="schedule-note">{t.schedule.simulated}</p>
          </Reveal>
          <Reveal delay={80}>
            <Tasting />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
